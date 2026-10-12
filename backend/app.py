import os
import tempfile
import torch
import base64
import json
import requests
import pandas as pd
import google.genai as genai
from google.genai import types as genai_types
from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
from dotenv import load_dotenv
from functools import wraps
from supabase import create_client, Client

from utils.audio import preprocess_audio
from utils.cnn_predict import load_cnn_model, predict_cnn
from utils.prototype import predict_prototype
from utils.hybrid import combine_predictions
from utils.visualization import generate_spectrogram_base64
from utils.localization import localize_prototype

# Load Environment Variables
load_dotenv()

app = Flask(__name__)
CORS(app)

device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

# Initialize Supabase Client
SUPABASE_URL = os.environ.get("SUPABASE_URL")
SUPABASE_KEY = os.environ.get("SUPABASE_KEY")
supabase: Client = None

if SUPABASE_URL and SUPABASE_KEY:
    try:
        supabase = create_client(SUPABASE_URL, SUPABASE_KEY)
        print("Supabase client initialized successfully.")
    except Exception as e:
        print(f"Error initializing Supabase client: {e}")
else:
    print("Warning: SUPABASE_URL or SUPABASE_KEY missing from environment variables.")

# Authentication Decorator
def require_auth(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        if not supabase:
            return jsonify({"detail": "Supabase client is not configured on the backend."}), 503
            
        auth_header = request.headers.get("Authorization")
        if not auth_header or not auth_header.startswith("Bearer "):
            return jsonify({"detail": "Missing or invalid authorization token"}), 401
            
        token = auth_header.split(" ")[1]
        try:
            user_response = supabase.auth.get_user(token)
            request.user = user_response.user
        except Exception as e:
            return jsonify({"detail": f"Invalid or expired authorization token: {str(e)}"}), 401
            
        return f(*args, **kwargs)
    return decorated

# Paths
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MODEL_PATH = os.path.join(BASE_DIR, "model", "convnext_bird_model_50birds_best.pth")
PROTOTYPES_PATH = os.path.join(BASE_DIR, "model", "prototypes_50birds_inference.pt")
LABEL_MAP_PATH = os.path.join(BASE_DIR, "model", "label_map_50birds.json")
DATASET_DIR = os.path.join(BASE_DIR, "..", "dataset", "birdclef_Conv_30birds")
METADATA_PATH = os.path.join(BASE_DIR, "model", "train_metadata.csv")
HYBRID_CONFIG_PATH = os.path.join(
    BASE_DIR, "model", "hybrid_config_50birds.json"
)

with open(HYBRID_CONFIG_PATH, "r") as f:
    hybrid_config = json.load(f)
# Load Label Map
print("Loading label map...")
with open(LABEL_MAP_PATH, "r") as f:
    label_map = json.load(f)
idx_to_label = {v: k for k, v in label_map.items()}
num_classes = len(label_map)

# Load Models
print("Loading ConvNeXt and Prototypes...")
model = load_cnn_model(MODEL_PATH, num_classes, device)
prototypes = torch.load(PROTOTYPES_PATH, map_location=device)

# Load Metadata
print("Loading taxonomy...")
bird_info = {}
if os.path.exists(METADATA_PATH):
    taxonomy_df = pd.read_csv(METADATA_PATH)
    for _, row in taxonomy_df.iterrows():
        bird_info[row["primary_label"]] = {
            "common_name": row.get("common_name", row.get("common_names", "Unknown")),
            "scientific_name": row.get("scientific_name", "Unknown")
        }
else:
    print(f"Warning: Metadata file not found at {METADATA_PATH}")

@app.route('/static/prototypes/<filename>')
def serve_prototype(filename):
    bird_code = filename.split('.')[0]
    bird_dir = os.path.join(DATASET_DIR, "audio", bird_code)
    if os.path.exists(bird_dir):
        files = [f for f in os.listdir(bird_dir) if f.endswith('.ogg') or f.endswith('.wav')]
        if files:
            return send_from_directory(bird_dir, files[0])
    return jsonify({"detail": "Prototype not found"}), 404

@app.route('/predict', methods=['POST'])
@require_auth
def predict():
    if 'file' not in request.files:
        return jsonify({"detail": "No file part"}), 400
        
    file = request.files['file']
    if file.filename == '':
        return jsonify({"detail": "No selected file"}), 400

    # Save temp file
    temp_fd, temp_path = tempfile.mkstemp(suffix=".wav")
    os.close(temp_fd)
    
    try:
      file.save(temp_path)
      
      # Retrieve settings parameters from client request body/form
      colormap_name = request.form.get("colormap", "VIRIDIS")
      cnn_weight = float(request.form.get("cnn_weight", 0.7))
      proto_weight = float(request.form.get("proto_weight", 0.3))

      # Preprocess
      mel_db_tensor = preprocess_audio(temp_path)
      
      # Generate Spectrogram Base64
      spectrogram_b64 = generate_spectrogram_base64(mel_db_tensor, colormap_name)
      
      input_tensor = mel_db_tensor.to(device)
      
      # CNN Prediction
      cnn_results = predict_cnn(model, input_tensor, idx_to_label)
      
      # Prototype Prediction
      proto_results = predict_prototype(model, input_tensor, prototypes, idx_to_label)
      
      # Combine
      all_labels = list(label_map.keys())
      top_prediction, alternatives = combine_predictions(
          cnn_results=cnn_results,
          proto_results=proto_results,
          bird_info=bird_info,
          cnn_weight=hybrid_config["cnn_weight"],
          proto_weight=hybrid_config["prototype_weight"],
          cnn_temperature=hybrid_config["cnn_temperature"],
          proto_temperature=hybrid_config["prototype_temperature"],
          all_labels=all_labels,
    )
      
      # Localize target prototype in audio
      label_to_idx = {v: k for k, v in idx_to_label.items()}
      target_idx = label_to_idx[top_prediction['code']]
      target_prototype = prototypes[str(target_idx)] if str(target_idx) in prototypes else prototypes[target_idx]
      highlight_time = localize_prototype(temp_path, model, target_prototype, device)
      
      # Add prototype audio
      prototype_audio_path = f"/static/prototypes/{top_prediction['code']}.wav"
      
      # Save to Supabase Database (if available)
      if supabase:
          try:
              # Get optional coordinates from client
              lat = request.form.get("lat")
              lng = request.form.get("lng")
              
              analysis_data = {
                  "user_id": request.user.id,
                  "filename": file.filename,
                  "duration": "5.0s",
                  "lat": float(lat) if lat else None,
                  "lng": float(lng) if lng else None
              }
              
              analysis_res = supabase.table("analyses").insert(analysis_data).execute()
              
              if analysis_res.data:
                  analysis_id = analysis_res.data[0]["id"]
                  
                  # Top prediction
                  top_pred_data = {
                      "analysis_id": analysis_id,
                      "species_name": top_prediction["name"],
                      "confidence": float(top_prediction["confidence"]),
                      "species_code": top_prediction["code"],
                      "is_top": True,
                      "highlight_start": float(highlight_time["start"]),
                      "highlight_end": float(highlight_time["end"])
                  }
                  
                  predictions_list = [top_pred_data]
                  for alt in alternatives:
                      predictions_list.append({
                          "analysis_id": analysis_id,
                          "species_name": alt["name"],
                          "confidence": float(alt["confidence"]),
                          "species_code": alt["code"],
                          "is_top": False
                      })
                      
                  supabase.table("predictions").insert(predictions_list).execute()
                  print("Analysis and predictions saved to Supabase DB.")
          except Exception as db_err:
              print(f"Failed to log analysis to database: {db_err}")

      return jsonify({
          "top_prediction": top_prediction,
          "alternatives": alternatives,
          "highlight": highlight_time,
          "prototype_audio": prototype_audio_path,
          "spectrogram": spectrogram_b64
      })

    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({"detail": str(e)}), 500
        
    finally:
        # Cleanup
        if os.path.exists(temp_path):
            os.remove(temp_path)

@app.route('/history', methods=['GET'])
@require_auth
def get_history():
    try:
        # Fetch analyses with their linked predictions
        res = supabase.table("analyses") \
            .select("*, predictions(*)") \
            .eq("user_id", request.user.id) \
            .order("created_at", desc=True) \
            .execute()
            
        formatted_history = []
        for row in res.data:
            top_pred = next((p for p in row.get("predictions", []) if p.get("is_top")), None)
            formatted_history.append({
                "id": row["id"],
                "name": row["filename"],
                "bird": top_pred["species_name"] if top_pred else "Unknown",
                "conf": round(top_pred["confidence"] * 100) if top_pred else 0,
                "time": row["created_at"],
                "lat": float(row["lat"]) if row["lat"] is not None else None,
                "lng": float(row["lng"]) if row["lng"] is not None else None
            })
            
        return jsonify(formatted_history)
    except Exception as e:
        print(f"History fetch note (e.g. database schema not yet run in Supabase): {e}")
        return jsonify([]), 200
        import traceback
        traceback.print_exc()
        return jsonify([])

@app.route('/species', methods=['GET'])
def get_species_list():
    try:
        path = os.path.join(BASE_DIR, "model", "species_encyclopedia.json")
        with open(path, "r") as f:
            data = json.load(f)
        return jsonify(data)
    except Exception as e:
        return jsonify({"detail": str(e)}), 500

@app.route('/species/<ebird_code>', methods=['GET'])
def get_species_detail(ebird_code):
    try:
        path = os.path.join(BASE_DIR, "model", "species_encyclopedia.json")
        with open(path, "r") as f:
            data = json.load(f)
        if ebird_code in data:
            details = data[ebird_code].copy()
            
            # Read location params passed from client default settings
            lat = request.args.get("lat", "-1.2921") # default Nairobi, Kenya
            lng = request.args.get("lng", "36.8219")
            
            ebird_api_key = os.environ.get("EBIRD_API_KEY")
            sightings = []
            
            if ebird_api_key and ebird_api_key != "your-ebird-api-key" and ebird_api_key.strip() != "":
                try:
                    url = f"https://api.ebird.org/v2/data/obs/geo/recent/{ebird_code}"
                    headers = {"x-ebirdapitoken": ebird_api_key}
                    params = {
                        "lat": float(lat),
                        "lng": float(lng),
                        "dist": 500 # search within 500km
                    }
                    response = requests.get(url, headers=headers, params=params, timeout=5)
                    if response.status_code == 200:
                        ebird_data = response.json()
                        for obs in ebird_data:
                            sightings.append({
                                "lat": obs["lat"],
                                "lng": obs["lng"],
                                "type": f"Observed ({obs.get('howMany', 1)})",
                                "author": obs.get("locName", "eBird Sighting"),
                                "date": obs.get("obsDt", "Recent")
                            })
                        print(f"Loaded {len(sightings)} sightings from eBird API.")
                except Exception as api_err:
                    print(f"eBird API call failed, falling back to local metadata: {api_err}")
            
            # Fallback to local dataset coordinates if eBird API returns nothing/no key
            if not sightings and os.path.exists(METADATA_PATH):
                try:
                    df = pd.read_csv(METADATA_PATH)
                    # Filter by primary_label
                    species_df = df[df["primary_label"] == ebird_code].head(12)
                    for _, row in species_df.iterrows():
                        if pd.notna(row["latitude"]) and pd.notna(row["longitude"]):
                            sightings.append({
                                "lat": float(row["latitude"]),
                                "lng": float(row["longitude"]),
                                "type": row.get("type", "Call"),
                                "author": row.get("author", "Researcher"),
                                "date": "Dataset Record"
                            })
                except Exception as csv_err:
                    print(f"Error reading CSV sightings: {csv_err}")
            
            details["sightings"] = sightings
            return jsonify(details)
        return jsonify({"detail": "Species not found"}), 404
    except Exception as e:
        return jsonify({"detail": str(e)}), 500

@app.route('/api/explore/search', methods=['POST'])
def search_explorer():
    try:
        user_query = request.json.get('query', '').strip()
        user_lat = request.json.get('lat', '-1.2921')
        user_lng = request.json.get('lng', '36.8219')
        
        if not user_query:
            return jsonify({"detail": "Query cannot be empty"}), 400
            
        # Load local species list
        path = os.path.join(BASE_DIR, "model", "species_encyclopedia.json")
        with open(path, "r") as f:
            species_dict = json.load(f)
            
        details = None
        species_code = None
        
        # 1. Try Gemini API
        gemini_api_key = os.environ.get("GEMINI_API_KEY")
        if gemini_api_key and gemini_api_key != "your-gemini-api-key" and gemini_api_key.strip() != "":
            try:
                client = genai.Client(api_key=gemini_api_key)
                keys_list = list(species_dict.keys())
                
                # Check if this query matches one of our 30 local species
                prompt_match = f"""
                You are an ornithology assistant.
                Does the query: "{user_query}" match one of these 30 local species codes?
                {keys_list}

                Analyze the query (e.g. if the user says "Hoopoe", it matches hoopoe. If they say "Barn Swallow", it matches barswa).
                If it matches one, return ONLY the 6-letter species code (no quotes, no extra words).
                If it does NOT match any of these 30, return "EXTERNAL".
                """
                
                response_match = client.models.generate_content(
                    model="gemini-flash-lite-latest",
                    contents=prompt_match
                )
                match_text = response_match.text.strip().lower()
                
                if match_text in species_dict:
                    species_code = match_text
                    details = species_dict[species_code].copy()
                    details["code"] = species_code
                    print(f"Gemini routed query to local species: {species_code}")
                elif "external" in match_text.upper() or match_text == "external":
                    # Query is for a global/external bird! Ask Gemini to generate structured info for it!
                    prompt_info = f"""
                    You are a world-class ornithology expert.
                    The user is looking up a bird species described as: "{user_query}"
                    Identify this bird and return a JSON object with the following fields:
                    {{
                      "common_name": "Standard English common name (e.g., Bald Eagle)",
                      "scientific_name": "Scientific binomial name (e.g., Haliaeetus leucocephalus)",
                      "ebird_code": "Standard 6-letter eBird taxon code (e.g., baldeg). Must be valid in eBird API.",
                      "description": "A rich 2-3 sentence description of the bird's appearance, size, markings, and notable behaviors.",
                      "habitat": "The typical ecological environments where this bird is found.",
                      "region": "The geographical ranges and migration paths of this species.",
                      "diet": "What this bird primarily feeds on (e.g. Carnivore (fish), Herbivore (seeds)).",
                      "conservation_status": "IUCN status (e.g., Least Concern, Near Threatened, Vulnerable, Endangered)"
                    }}
                    Only return the raw JSON object inside code delimiters. Do not add any conversational text.
                    """
                    
                    response_info = client.models.generate_content(
                        model="gemini-flash-lite-latest",
                        contents=prompt_info
                    )
                    info_text = response_info.text.strip()
                    
                    # Clean markdown code block if present
                    if info_text.startswith("```json"):
                        info_text = info_text[7:]
                    if info_text.endswith("```"):
                        info_text = info_text[:-3]
                    info_text = info_text.strip()
                    
                    parsed_info = json.loads(info_text)
                    details = parsed_info
                    species_code = str(parsed_info.get("ebird_code", "external")).strip().lower()
                    details["code"] = species_code
                    print(f"Gemini generated external profile for global bird: {parsed_info['common_name']}")
            except Exception as gemini_err:
                print(f"Gemini lookup/generation failed: {gemini_err}")
                
        # 2. Local Fallback Search (if Gemini is offline/no key, search local 30)
        if not details:
            query_lower = user_query.lower()
            for code, info in species_dict.items():
                if (query_lower in info["common_name"].lower() or 
                    query_lower in info["scientific_name"].lower() or
                    query_lower in info["description"].lower() or
                    query_lower in info["habitat"].lower() or
                    query_lower in code.lower()):
                    species_code = code
                    details = species_dict[code].copy()
                    details["code"] = code
                    print(f"Local fallback matched query to species: {code}")
                    break
                    
        if not details:
            return jsonify({"detail": "No matching bird found. Try describing its features!"}), 404
            
        # 3. Retrieve sightings for the species (works for both local and external ebird_codes!)
        ebird_api_key = os.environ.get("EBIRD_API_KEY")
        sightings = []
        
        if ebird_api_key and ebird_api_key != "your-ebird-api-key" and ebird_api_key.strip() != "":
            try:
                url = f"https://api.ebird.org/v2/data/obs/geo/recent/{species_code}"
                headers = {"x-ebirdapitoken": ebird_api_key}
                params = {
                    "lat": float(user_lat),
                    "lng": float(user_lng),
                    "dist": 500
                }
                response = requests.get(url, headers=headers, params=params, timeout=5)
                if response.status_code == 200:
                    ebird_data = response.json()
                    for obs in ebird_data:
                        sightings.append({
                            "lat": obs["lat"],
                            "lng": obs["lng"],
                            "type": f"Observed ({obs.get('howMany', 1)})",
                            "author": obs.get("locName", "eBird Sighting"),
                            "date": obs.get("obsDt", "Recent")
                        })
            except Exception as api_err:
                print(f"eBird API call failed in search: {api_err}")
                
        # Fallback to local dataset observations *only* if it is a local species
        if not sightings and species_code in species_dict and os.path.exists(METADATA_PATH):
            try:
                df = pd.read_csv(METADATA_PATH)
                species_df = df[df["primary_label"] == species_code].head(12)
                for _, row in species_df.iterrows():
                    if pd.notna(row["latitude"]) and pd.notna(row["longitude"]):
                        sightings.append({
                            "lat": float(row["latitude"]),
                            "lng": float(row["longitude"]),
                            "type": row.get("type", "Call"),
                            "author": row.get("author", "Researcher"),
                            "date": "Dataset Record"
                        })
            except Exception as csv_err:
                print(f"Error reading CSV sightings in search: {csv_err}")
                
        details["sightings"] = sightings
        return jsonify(details)
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({"detail": str(e)}), 500

@app.route('/api/explore/chat', methods=['POST'])
def chat_explorer():
    try:
        user_message = request.json.get('message', '').strip()
        history = request.json.get('history', [])
        user_lat = request.json.get('lat', '-1.2921')
        user_lng = request.json.get('lng', '36.8219')
        image_b64 = request.json.get('image_b64', None)  # Optional base64 image

        if not user_message and not image_b64:
            return jsonify({"detail": "Message or image is required"}), 400
        if not user_message:
            user_message = "What bird is in this image? Identify it and give me full details."

        gemini_api_key = os.environ.get("GEMINI_API_KEY")
        if not gemini_api_key or gemini_api_key == "your-gemini-api-key" or gemini_api_key.strip() == "":
            return jsonify({
                "reply": "Please configure your `GEMINI_API_KEY` in `backend/.env` to chat with the Avian AI assistant.",
                "species_meta": None,
                "suggested_prompts": []
            })

        genai_client = genai.Client(api_key=gemini_api_key)
        MODEL_NAME = "gemini-3.8-flash"

        # Format conversation context
        system_instruction = """
You are AvianGPT (DhvaniAI), an intelligent, conversational ornithology and wildlife AI assistant.
You specialize in bird identification, behaviors, vocalizations, migration patterns, habitats, anatomy, and global conservation.
Provide clear, engaging, beautifully structured answers with markdown formatting (bullet points, bold text).

If the user uploads an image, first identify what bird is in the image (or confirm there is no bird), then answer their question.

IMPORTANT INSTRUCTION FOR BIRD IDENTIFICATION OR SPECIES FOCUS:
Whenever the conversation focuses on a specific bird species (or when identifying a bird for the user), identify its valid 6-letter eBird taxon code (e.g., 'baldeg' for Bald Eagle, 'barswa' for Barn Swallow, 'peregr' for Peregrine Falcon, 'hoopoe' for Eurasian Hoopoe, 'amerob' for American Robin).
At the very end of your response, attach a hidden JSON block formatted exactly like this:
```json:species_meta
{
  "common_name": "Common Name",
  "scientific_name": "Scientific Binomial Name",
  "ebird_code": "6-letter eBird taxon code",
  "conservation_status": "IUCN Status (e.g. Least Concern, Vulnerable)",
  "habitat": "Primary habitat description",
  "diet": "Primary diet",
  "fun_fact": "One fascinating trivia fact"
}
```
Also provide 3 suggested short follow-up questions at the very end in:
```json:suggested_prompts
["Question 1?", "Question 2?", "Question 3?"]
```
"""

        # Build prompt history as text
        messages_prompt = system_instruction + "\n\n"
        for msg in history[-6:]:
            role = "User" if msg.get("role") == "user" else "AvianGPT"
            messages_prompt += f"{role}: {msg.get('content')}\n"
        messages_prompt += f"User: {user_message}\nAvianGPT:"

        # Build content parts for the new SDK
        content_parts = []
        if image_b64:
            try:
                b64_data = image_b64.split(',')[-1]
                image_bytes = base64.b64decode(b64_data)
                mime_type = "image/jpeg"
                if image_b64.startswith("data:image/png"):
                    mime_type = "image/png"
                elif image_b64.startswith("data:image/webp"):
                    mime_type = "image/webp"
                content_parts.append(
                    genai_types.Part.from_bytes(data=image_bytes, mime_type=mime_type)
                )
                print(f"Image received: {mime_type}, {len(image_bytes)} bytes")
            except Exception as img_err:
                print(f"Failed to decode image: {img_err}")
        content_parts.append(messages_prompt)

        candidate_models = ["gemini-flash-lite-latest", "gemini-3.1-flash-lite", "gemini-3.8-flash"]
        response = None
        last_err = None
        for m in candidate_models:
            try:
                response = genai_client.models.generate_content(
                    model=m,
                    contents=content_parts
                )
                if response and response.text:
                    print(f"Gemini responded using model: {m}")
                    break
            except Exception as model_err:
                print(f"Model {m} failed: {model_err}")
                last_err = model_err

        if not response or not response.text:
            raise last_err or Exception("All Gemini models failed to respond.")

        raw_reply = response.text.strip()

        species_meta = None
        suggested_prompts = []

        # Parse species_meta JSON block
        if "```json:species_meta" in raw_reply:
            parts = raw_reply.split("```json:species_meta")
            main_text = parts[0]
            meta_json_part = parts[1].split("```")[0].strip()
            try:
                species_meta = json.loads(meta_json_part)
            except Exception as parse_err:
                print(f"Error parsing species meta JSON: {parse_err}")
            raw_reply = main_text

        # Parse suggested_prompts JSON block
        if "```json:suggested_prompts" in raw_reply:
            parts = raw_reply.split("```json:suggested_prompts")
            main_text = parts[0]
            prompts_part = parts[1].split("```")[0].strip()
            try:
                suggested_prompts = json.loads(prompts_part)
            except Exception as parse_err:
                print(f"Error parsing suggested prompts JSON: {parse_err}")
            raw_reply = main_text

        # If species_meta was identified with an ebird_code, fetch live sightings from eBird API!
        if species_meta and species_meta.get("ebird_code"):
            ebird_code = str(species_meta.get("ebird_code")).strip().lower()
            ebird_api_key = os.environ.get("EBIRD_API_KEY")
            sightings = []

            if ebird_api_key and ebird_api_key != "your-ebird-api-key" and ebird_api_key.strip() != "":
                try:
                    url = f"https://api.ebird.org/v2/data/obs/geo/recent/{ebird_code}"
                    headers = {"x-ebirdapitoken": ebird_api_key}
                    params = {
                        "lat": float(user_lat),
                        "lng": float(user_lng),
                        "dist": 500
                    }
                    ebird_res = requests.get(url, headers=headers, params=params, timeout=5)
                    if ebird_res.status_code == 200:
                        obs_data = ebird_res.json()
                        for obs in obs_data:
                            sightings.append({
                                "lat": obs["lat"],
                                "lng": obs["lng"],
                                "type": f"Observed ({obs.get('howMany', 1)})",
                                "author": obs.get("locName", "eBird Sighting"),
                                "date": obs.get("obsDt", "Recent")
                            })
                except Exception as api_err:
                    print(f"eBird API call in chat failed: {api_err}")

            species_meta["sightings"] = sightings

        return jsonify({
            "reply": raw_reply.strip(),
            "species_meta": species_meta,
            "suggested_prompts": suggested_prompts
        })

    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({"detail": str(e)}), 500

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=8000, debug=True)
