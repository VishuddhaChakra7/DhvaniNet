import os
import sys
import traceback
import tempfile
import torch
import base64
import json
import math
import random
import urllib.request
import urllib.parse
import requests
import pandas as pd
import google.genai as genai
from google.genai import types as genai_types
from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
from dotenv import load_dotenv
from functools import wraps
from supabase import create_client, Client

# Ensure backend root directory is in sys.path for robust submodule resolution
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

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

# Check if 50-birds checkpoint exists on disk, otherwise fall back to 30-birds model
MODEL_50_PATH = os.path.join(BASE_DIR, "model", "convnext_bird_model_50birds_best.pth")
if os.path.isfile(MODEL_50_PATH):
    MODEL_PATH = MODEL_50_PATH
    PROTOTYPES_PATH = os.path.join(BASE_DIR, "model", "prototypes_50birds_inference.pt")
    LABEL_MAP_PATH = os.path.join(BASE_DIR, "model", "label_map_50birds.json")
    METADATA_PATH = os.path.join(BASE_DIR, "model", "train_metadata.csv")
else:
    print("Notice: 50-birds checkpoint not found as a valid file on disk. Falling back to 30-birds model.")
    MODEL_PATH = os.path.join(BASE_DIR, "model", "convnext_bird_model.pth")
    PROTOTYPES_PATH = os.path.join(BASE_DIR, "model", "prototypes.pt")
    LABEL_MAP_PATH = os.path.join(BASE_DIR, "model", "label_map.json")
    METADATA_PATH = os.path.join(BASE_DIR, "model", "filtered_metadata.csv")

DATASET_DIR = os.path.join(BASE_DIR, "..", "dataset", "birdclef_Conv_30birds")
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

# Load Bird Common Names Dictionary
BIRD_COMMON_NAMES = {}
common_names_path = os.path.join(BASE_DIR, "data", "bird_common_names.json")
if os.path.exists(common_names_path):
    try:
        with open(common_names_path, "r", encoding="utf-8") as f:
            BIRD_COMMON_NAMES = json.load(f)
        print(f"Loaded {len(BIRD_COMMON_NAMES)} bird common names.")
    except Exception as e:
        print(f"Warning: Failed to load bird_common_names.json: {e}")

# Also augment with bird_info from metadata
for info in bird_info.values():
    s_name = info.get("scientific_name", "").strip().lower()
    c_name = info.get("common_name", "").strip()
    if s_name and c_name and c_name != "Unknown" and s_name not in BIRD_COMMON_NAMES:
        BIRD_COMMON_NAMES[s_name] = c_name

# Build unified species registry (keyed by lowercase common_name) for fast taxonomy & ecology lookup
SPECIES_REGISTRY = {}
SPECIES_IMAGE_CACHE = {}

def _register_species_entry(common_name, sci_name="", habitat="", status="", description=""):
    if not common_name or common_name == "Unknown":
        return
    key = common_name.strip().lower()
    existing = SPECIES_REGISTRY.get(key, {})
    SPECIES_REGISTRY[key] = {
        "common_name": common_name.strip(),
        "sci_name": sci_name.strip() if sci_name else existing.get("sci_name", ""),
        "habitat": habitat.strip() if habitat else existing.get("habitat", ""),
        "status": status.strip() if status else existing.get("status", ""),
        "description": description.strip() if description else existing.get("description", ""),
    }

# Populate from bird_common_names.json (350+ birds)
for s_name, c_name in BIRD_COMMON_NAMES.items():
    _register_species_entry(c_name, sci_name=s_name.title())

# Populate from CSV metadata files (both 30-bird and 50-bird sets)
for csv_name in ["filtered_metadata.csv", "train_metadata.csv"]:
    csv_path = os.path.join(BASE_DIR, "model", csv_name)
    if os.path.exists(csv_path):
        try:
            meta_df = pd.read_csv(csv_path)[["common_name", "scientific_name"]].drop_duplicates()
            for _, row in meta_df.iterrows():
                _register_species_entry(
                    str(row.get("common_name", "")),
                    sci_name=str(row.get("scientific_name", ""))
                )
        except Exception as reg_err:
            print(f"Warning: Failed reading {csv_name} for registry: {reg_err}")

# Enrich with habitat & conservation_status from species_encyclopedia.json (matched by common_name)
encyc_registry_path = os.path.join(BASE_DIR, "model", "species_encyclopedia.json")
if os.path.exists(encyc_registry_path):
    try:
        with open(encyc_registry_path, "r", encoding="utf-8") as ef:
            encyc_json = json.load(ef)
            for item in encyc_json.values():
                _register_species_entry(
                    item.get("common_name", ""),
                    sci_name=item.get("scientific_name", ""),
                    habitat=item.get("habitat", ""),
                    status=item.get("conservation_status", ""),
                    description=item.get("description", ""),
                )
    except Exception as enc_err:
        print(f"Warning: Failed loading encyclopedia registry: {enc_err}")

def resolve_species_common_name(binomial, species_key=None):
    """
    Resolves scientific binomial into standard English common name.
    Checks memory cache, then queries GBIF vernacular registry if needed.
    """
    if not binomial or not isinstance(binomial, str):
        return "Unknown Bird"
    bio_clean = binomial.lower().strip()
    if bio_clean in BIRD_COMMON_NAMES:
        return BIRD_COMMON_NAMES[bio_clean]
    
    if species_key:
        try:
            v_url = f"https://api.gbif.org/v1/species/{species_key}/vernacularNames"
            v_req = urllib.request.Request(v_url, headers={"User-Agent": "DhvaniNet-AvianBot/2.0"})
            with urllib.request.urlopen(v_req, timeout=3) as v_res:
                v_data = json.loads(v_res.read().decode('utf-8'))
                for item in v_data.get("results", []):
                    if item.get("language") in ("eng", "en") and item.get("vernacularName"):
                        c_name = item.get("vernacularName").strip()
                        BIRD_COMMON_NAMES[bio_clean] = c_name
                        return c_name
        except Exception:
            pass

    return binomial.title()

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
      cnn_weight = float(request.form.get("cnn_weight", hybrid_config.get("cnn_weight", 0.7)))
      proto_weight = float(request.form.get("proto_weight", hybrid_config.get("prototype_weight", 0.3)))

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
          cnn_weight=cnn_weight,
          proto_weight=proto_weight,
          cnn_temperature=hybrid_config["cnn_temperature"],
          proto_temperature=hybrid_config["prototype_temperature"],
          all_labels=all_labels,
      )
      
      top_reg = SPECIES_REGISTRY.get(top_prediction.get("name", "").strip().lower(), {})
      if top_reg:
          if not top_prediction.get("scientific_name") and top_reg.get("sci_name"):
              top_prediction["scientific_name"] = top_reg["sci_name"]
          if top_reg.get("habitat"):
              top_prediction["habitat"] = top_reg["habitat"]
          if top_reg.get("status"):
              top_prediction["conservation_status"] = top_reg["status"]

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
        species_list = []
        seen = set()

        # 1. Load from species_encyclopedia.json
        encyc_path = os.path.join(BASE_DIR, "model", "species_encyclopedia.json")
        if os.path.exists(encyc_path):
            with open(encyc_path, "r", encoding="utf-8") as f:
                encyc_data = json.load(f)
                for code, item in encyc_data.items():
                    cname = item.get("common_name", "").strip()
                    sname = item.get("scientific_name", "").strip()
                    if cname and cname.lower() not in seen:
                        species_list.append({
                            "code": code,
                            "name": cname,
                            "sci_name": sname
                        })
                        seen.add(cname.lower())

        # 2. Load from bird_common_names.json
        common_path = os.path.join(BASE_DIR, "data", "bird_common_names.json")
        if os.path.exists(common_path):
            with open(common_path, "r", encoding="utf-8") as f:
                cnames_data = json.load(f)
                for sci, common in cnames_data.items():
                    if common and common.lower() not in seen:
                        species_list.append({
                            "code": sci.replace(" ", "_"),
                            "name": common,
                            "sci_name": sci.title()
                        })
                        seen.add(common.lower())

        # Sort alphabetically by Common Name
        species_list.sort(key=lambda x: x["name"])
        return jsonify(species_list)
    except Exception as e:
        traceback.print_exc()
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

# -------------------------------------------------------------
# Dynamic Map Sightings & Wikipedia Image Endpoints
# -------------------------------------------------------------

@app.route('/api/map/sightings', methods=['GET'])
def get_map_sightings():
    """
    Returns live eBird observations & user Supabase detections within radius.
    Query params:
      - lat: center latitude (default: user or NYC or global)
      - lng: center longitude
      - dist: radius in km (25, 50, 100, 250, 500; default 50)
      - back: days back (1, 7, 30; default 14)
      - species_code: optional ebird code (e.g. 'barswa', 'baldeg')
    """
    try:
        lat = float(request.args.get("lat", "40.7128"))
        lng = float(request.args.get("lng", "-74.0060"))
        dist = min(int(request.args.get("dist", 50)), 500)
        back = min(int(request.args.get("back", 14)), 30)
        species_code = request.args.get("species_code", "").strip().lower()

        ebird_api_key = os.environ.get("EBIRD_API_KEY")
        sightings = []

        # 1. Fetch from eBird API if key is configured
        if ebird_api_key and ebird_api_key != "your-ebird-api-key" and ebird_api_key.strip() != "":
            try:
                headers = {"x-ebirdapitoken": ebird_api_key}
                params = {
                    "lat": round(lat, 4),
                    "lng": round(lng, 4),
                    "dist": dist,
                    "back": back,
                    "maxResults": 150
                }
                
                if species_code and species_code != "all":
                    url = f"https://api.ebird.org/v2/data/obs/geo/recent/{species_code}"
                else:
                    url = "https://api.ebird.org/v2/data/obs/geo/recent"

                res = requests.get(url, headers=headers, params=params, timeout=8)
                if res.status_code == 200:
                    for obs in res.json():
                        sightings.append({
                            "id": f"ebird-{obs.get('subId', '')}-{obs.get('speciesCode', '')}",
                            "species_name": obs.get("comName", "Unknown Bird"),
                            "sci_name": obs.get("sciName", ""),
                            "species_code": obs.get("speciesCode", ""),
                            "lat": float(obs.get("lat")),
                            "lng": float(obs.get("lng")),
                            "locName": obs.get("locName", "Observation Location"),
                            "howMany": obs.get("howMany", 1) or 1,
                            "obsDt": obs.get("obsDt", ""),
                            "subId": obs.get("subId", ""),
                            "source": "ebird"
                        })
            except Exception as ebird_err:
                print(f"eBird live sightings query error: {ebird_err}")

        # 1b. If eBird is unavailable or empty, query GBIF open occurrences (millions of verified observations, no key required)
        if not sightings:
            try:
                # Query GBIF occurrence API within geographic bounding box of radius km
                # 1 deg lat ~ 111km; 1 deg lng ~ 111km * cos(lat)
                lat_delta = dist / 111.0
                cos_lat = max(0.1, abs(math.cos(math.radians(lat))))
                lng_delta = dist / (111.0 * cos_lat)

                min_lat = max(-90.0, lat - lat_delta)
                max_lat = min(90.0, lat + lat_delta)
                min_lng = max(-180.0, lng - lng_delta)
                max_lng = min(180.0, lng + lng_delta)

                gbif_url = "https://api.gbif.org/v1/occurrence/search"
                
                # Fetch 300 sightings directly in a single fast, reliable request (GBIF maximum page size)
                p = {
                    "taxonKey": 212,  # Aves (Birds)
                    "hasCoordinate": "true",
                    "decimalLatitude": f"{min_lat:.3f},{max_lat:.3f}",
                    "decimalLongitude": f"{min_lng:.3f},{max_lng:.3f}",
                    "limit": 300
                }
                if species_code and species_code != "all":
                    p["q"] = species_code

                req_obj = urllib.request.Request(
                    f"{gbif_url}?{urllib.parse.urlencode(p)}",
                    headers={"User-Agent": "DhvaniNet-AvianBot/2.0"}
                )
                with urllib.request.urlopen(req_obj, timeout=8) as resp:
                    chunk_records = json.loads(resp.read().decode('utf-8')).get("results", [])

                for r in chunk_records:
                    rec_lat = r.get("decimalLatitude")
                    rec_lng = r.get("decimalLongitude")
                    if rec_lat is not None and rec_lng is not None:
                        sp_name = r.get("vernacularName") or r.get("species") or r.get("scientificName") or "Wild Bird"
                        photo_url = None
                        for media_item in r.get("media", []):
                            if media_item.get("type") == "StillImage" and media_item.get("identifier"):
                                photo_url = media_item.get("identifier")
                                break

                        sightings.append({
                            "id": f"gbif-{r.get('key', random.random())}",
                            "species_name": sp_name,
                            "sci_name": r.get("scientificName", ""),
                            "species_code": str(r.get("speciesKey", "")),
                            "lat": float(rec_lat),
                            "lng": float(rec_lng),
                            "locName": r.get("locality") or r.get("country") or "Field Observation",
                            "howMany": r.get("individualCount", 1) or 1,
                            "obsDt": (r.get("eventDate") or "")[:10] or "Recent Observation",
                            "subId": "",
                            "source": "gbif",
                            "thumbnail": photo_url
                        })
                print(f"Loaded {len(sightings)} sightings from GBIF open network.")
            except Exception as gbif_err:
                print(f"GBIF open query note: {gbif_err}")

        # Fallback to local dataset coordinates (all 734+ records, or filtered by species)
        if not sightings and os.path.exists(METADATA_PATH):
            try:
                df = pd.read_csv(METADATA_PATH).dropna(subset=['latitude', 'longitude'])
                if species_code and species_code != "all":
                    matches = df[df["primary_label"] == species_code]
                else:
                    # Return up to 150 points across the dataset
                    matches = df.sample(min(150, len(df))) if len(df) > 0 else df

                # Load encyclopedia for nice common names
                encyclopedia = {}
                encyc_path = os.path.join(BASE_DIR, "model", "species_encyclopedia.json")
                if os.path.exists(encyc_path):
                    with open(encyc_path, "r") as ef:
                        encyclopedia = json.load(ef)

                for idx, row in matches.iterrows():
                    code = row.get("primary_label", "unknown")
                    common_name = row.get("common_name") or encyclopedia.get(code, {}).get("name", code.capitalize())
                    sightings.append({
                        "id": f"local-{row.get('filename', str(idx))}",
                        "species_name": common_name,
                        "sci_name": row.get("scientific_name", ""),
                        "species_code": code,
                        "lat": float(row["latitude"]),
                        "lng": float(row["longitude"]),
                        "locName": f"Field Audio Recording ({row.get('type', 'Call')})",
                        "howMany": 1,
                        "obsDt": "Field Audio Record",
                        "subId": "",
                        "source": "dataset"
                    })
            except Exception as csv_err:
                print(f"Local metadata sightings fallback error: {csv_err}")

        # 2. Fetch User Supabase Detections
        user_detections = []
        if supabase:
            try:
                res = supabase.table("analyses") \
                    .select("id, filename, lat, lng, created_at, predictions(species_name, species_code, confidence, is_top)") \
                    .not_.is_("lat", "null") \
                    .order("created_at", desc=True) \
                    .limit(50) \
                    .execute()

                if res.data:
                    for item in res.data:
                        preds = item.get("predictions", [])
                        top_pred = next((p for p in preds if p.get("is_top")), preds[0] if preds else None)
                        if top_pred:
                            user_detections.append({
                                "id": f"user-{item.get('id')}",
                                "species_name": top_pred.get("species_name", "Bird Identification"),
                                "species_code": top_pred.get("species_code", ""),
                                "confidence": round(float(top_pred.get("confidence", 0)) * 100, 1),
                                "lat": float(item.get("lat")),
                                "lng": float(item.get("lng")),
                                "filename": item.get("filename", "recording.wav"),
                                "created_at": item.get("created_at", ""),
                                "source": "dhvaninet_user"
                            })
            except Exception as supa_err:
                print(f"Supabase map detections query error: {supa_err}")

        return jsonify({
            "success": True,
            "center": {"lat": lat, "lng": lng},
            "radius_km": dist,
            "days_back": back,
            "species_filter": species_code or "all",
            "total_sightings": len(sightings),
            "sightings": sightings,
            "user_detections": user_detections
        })

    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({"detail": str(e)}), 500

def _fetch_wiki_summary(candidate, headers):
    """Query Wikipedia REST Summary API for a single page title candidate."""
    if not candidate:
        return None
    wiki_url = f"https://en.wikipedia.org/api/rest_v1/page/summary/{requests.utils.quote(candidate)}"
    res = requests.get(wiki_url, headers=headers, timeout=5)
    if res.status_code != 200:
        return None
    data = res.json()
    if data.get("type") == "disambiguation":
        return None
    thumb = data.get("thumbnail", {}).get("source") or data.get("originalimage", {}).get("source")
    return {
        "thumbnail": thumb,
        "extract": data.get("extract", ""),
        "url": data.get("content_urls", {}).get("desktop", {}).get("page", "")
    }


def _fetch_wiki_search_image(query, headers):
    """Fallback to Wikipedia search + pageimages when direct REST summary lacks an image."""
    if not query:
        return None
    params = {
        "action": "query",
        "format": "json",
        "generator": "search",
        "gsrsearch": f"{query} bird",
        "gsrlimit": 1,
        "prop": "pageimages|extracts",
        "exintro": 1,
        "explaintext": 1,
        "exsentences": 2,
        "piprop": "thumbnail",
        "pithumbsize": 600,
    }
    res = requests.get("https://en.wikipedia.org/w/api.php", params=params, headers=headers, timeout=5)
    if res.status_code != 200:
        return None
    pages = res.json().get("query", {}).get("pages", {})
    for page in pages.values():
        thumb = page.get("thumbnail", {}).get("source")
        if thumb:
            return {
                "thumbnail": thumb,
                "extract": page.get("extract", ""),
                "url": f"https://en.wikipedia.org/?curid={page.get('pageid', '')}"
            }
    return None


@app.route('/api/species/image', methods=['GET'])
def get_species_image():
    """
    Fetches verified bird thumbnail and ecology metadata.
    Query params:
      - name: Common or scientific name (e.g. "Common House-Martin", "Barn Swallow")
      - sci_name: Optional scientific binomial fallback
    """
    name = request.args.get("name", "").strip()
    sci_name_param = request.args.get("sci_name", "").strip()
    if not name:
        return jsonify({"detail": "Name parameter required"}), 400

    reg_entry = SPECIES_REGISTRY.get(name.lower(), {})
    resolved_sci = sci_name_param or reg_entry.get("sci_name", "")
    cache_key = f"{name.lower()}|{resolved_sci.lower()}"

    if cache_key in SPECIES_IMAGE_CACHE:
        return jsonify(SPECIES_IMAGE_CACHE[cache_key])

    headers = {
        "User-Agent": "DhvaniNet-AvianBot/2.0 (https://github.com/DhvaniNet; info@dhvaninet.org)"
    }

    candidates = []
    for cand in [name, name.replace("-", " "), resolved_sci]:
        clean = (cand or "").split("(")[0].strip()
        if clean and clean not in candidates:
            candidates.append(clean)

    thumbnail = None
    extract = reg_entry.get("description", "")
    page_url = ""

    try:
        for cand in candidates:
            info = _fetch_wiki_summary(cand, headers)
            if not info:
                continue
            if not extract and info.get("extract"):
                extract = info["extract"]
            if not page_url and info.get("url"):
                page_url = info["url"]
            if info.get("thumbnail"):
                thumbnail = info["thumbnail"]
                break

        if not thumbnail:
            fallback_info = _fetch_wiki_search_image(resolved_sci or name, headers)
            if fallback_info:
                thumbnail = fallback_info.get("thumbnail")
                if not extract and fallback_info.get("extract"):
                    extract = fallback_info["extract"]
                if not page_url and fallback_info.get("url"):
                    page_url = fallback_info["url"]

        payload = {
            "name": name,
            "sci_name": resolved_sci or None,
            "habitat": reg_entry.get("habitat") or None,
            "status": reg_entry.get("status") or None,
            "thumbnail": thumbnail,
            "description": extract or f"Species information for {name}.",
            "url": page_url
        }
        if thumbnail or resolved_sci:
            SPECIES_IMAGE_CACHE[cache_key] = payload
        return jsonify(payload)
    except Exception as e:
        return jsonify({
            "name": name,
            "sci_name": resolved_sci or None,
            "habitat": reg_entry.get("habitat") or None,
            "status": reg_entry.get("status") or None,
            "thumbnail": None,
            "error": str(e)
        }), 200

# -------------------------------------------------------------
# Hotspots & Species Range Map Endpoints
# -------------------------------------------------------------

# Curated regional hotspot fallback registry for offline / unauthenticated states
CURATED_HOTSPOTS = [
    # Bangalore / Karnataka
    {"locId": "L1956551", "locName": "Lalbagh Botanical Garden", "lat": 12.9507, "lng": 77.5847, "numSpeciesAllTime": 184, "latestObsDt": "2026-11-20", "city": "Bangalore"},
    {"locId": "L1968234", "locName": "Cubbon Park", "lat": 12.9762, "lng": 77.5929, "numSpeciesAllTime": 128, "latestObsDt": "2026-11-22", "city": "Bangalore"},
    {"locId": "L4512980", "locName": "Hebbal Lake & Bird Sanctuary", "lat": 13.0425, "lng": 77.5892, "numSpeciesAllTime": 215, "latestObsDt": "2026-11-25", "city": "Bangalore"},
    {"locId": "L2891045", "locName": "Bannerghatta National Park", "lat": 12.8003, "lng": 77.5772, "numSpeciesAllTime": 162, "latestObsDt": "2026-11-19", "city": "Bangalore"},
    {"locId": "L3341901", "locName": "Kaikondrahalli Lake", "lat": 12.9125, "lng": 77.6784, "numSpeciesAllTime": 174, "latestObsDt": "2026-11-24", "city": "Bangalore"},
    {"locId": "L4412098", "locName": "Agara Lake", "lat": 12.9234, "lng": 77.6321, "numSpeciesAllTime": 165, "latestObsDt": "2026-11-23", "city": "Bangalore"},
    {"locId": "L5012391", "locName": "Jakkur Lake", "lat": 13.0784, "lng": 77.6083, "numSpeciesAllTime": 191, "latestObsDt": "2026-11-24", "city": "Bangalore"},
    {"locId": "L5891204", "locName": "Ranganathittu Bird Sanctuary", "lat": 12.4244, "lng": 76.6575, "numSpeciesAllTime": 224, "latestObsDt": "2026-11-21", "city": "Mysore"},

    # Delhi / NCR
    {"locId": "L1491023", "locName": "Okhla Bird Sanctuary", "lat": 28.5584, "lng": 77.3094, "numSpeciesAllTime": 320, "latestObsDt": "2026-11-22", "city": "Delhi"},
    {"locId": "L1492044", "locName": "Sultanpur National Park", "lat": 28.4622, "lng": 76.8925, "numSpeciesAllTime": 290, "latestObsDt": "2026-11-20", "city": "Delhi"},
    {"locId": "L1501200", "locName": "Asola Bhatti Wildlife Sanctuary", "lat": 28.4720, "lng": 77.2410, "numSpeciesAllTime": 195, "latestObsDt": "2026-11-21", "city": "Delhi"},

    # North America / Global
    {"locId": "L109144", "locName": "Central Park - The Ramble", "lat": 40.7812, "lng": -73.9665, "numSpeciesAllTime": 285, "latestObsDt": "2026-11-24", "city": "New York"},
    {"locId": "L120912", "locName": "Jamaica Bay Wildlife Refuge", "lat": 40.6174, "lng": -73.8242, "numSpeciesAllTime": 332, "latestObsDt": "2026-11-23", "city": "New York"},
    {"locId": "L289100", "locName": "Forest Park, Portland", "lat": 45.5428, "lng": -122.7420, "numSpeciesAllTime": 154, "latestObsDt": "2026-11-21", "city": "Portland"},
]

@app.route('/api/map/hotspots', methods=['GET'])
def get_map_hotspots():
    """
    Returns verified birding hotspots near coordinates.
    Query params: lat, lng, dist (km, default 50), back (days, default 14)
    """
    try:
        lat = float(request.args.get("lat", "12.9716"))
        lng = float(request.args.get("lng", "77.5946"))
        dist = min(int(request.args.get("dist", 50)), 50)
        back = min(int(request.args.get("back", 14)), 30)

        ebird_api_key = os.environ.get("EBIRD_API_KEY")
        hotspots = []

        # 1. Fetch live hotspots from eBird API if key is valid
        if ebird_api_key and ebird_api_key != "your-ebird-api-key" and ebird_api_key.strip() != "":
            try:
                headers = {"x-ebirdapitoken": ebird_api_key}
                params = {
                    "lat": round(lat, 4),
                    "lng": round(lng, 4),
                    "dist": dist,
                    "back": back,
                    "fmt": "json"
                }
                url = "https://api.ebird.org/v2/ref/hotspot/geo"
                res = requests.get(url, headers=headers, params=params, timeout=6)
                if res.status_code == 200:
                    for h in res.json():
                        hotspots.append({
                            "locId": h.get("locId"),
                            "locName": h.get("locName", "Birding Hotspot"),
                            "lat": float(h.get("lat")),
                            "lng": float(h.get("lng")),
                            "numSpeciesAllTime": h.get("numSpeciesAllTime", 50),
                            "latestObsDt": h.get("latestObsDt", "Recent"),
                            "source": "ebird_live"
                        })
                    print(f"Loaded {len(hotspots)} hotspots from eBird API.")
            except Exception as ebird_err:
                print(f"eBird hotspot query error: {ebird_err}")

        # 2. Filter from curated registry within radius if eBird returns empty / no key
        if not hotspots:
            for ch in CURATED_HOTSPOTS:
                # Calculate distance using Haversine formula
                R = 6371.0
                phi1 = math.radians(lat)
                phi2 = math.radians(ch["lat"])
                dphi = math.radians(ch["lat"] - lat)
                dlambda = math.radians(ch["lng"] - lng)
                a = math.sin(dphi/2.0)**2 + math.cos(phi1)*math.cos(phi2)*math.sin(dlambda/2.0)**2
                c = 2 * math.atan2(math.sqrt(a), math.sqrt(1-a))
                km_dist = R * c
                if km_dist <= dist * 1.5:  # Slightly generous radius for regional coverage
                    hotspots.append({
                        "locId": ch["locId"],
                        "locName": ch["locName"],
                        "lat": ch["lat"],
                        "lng": ch["lng"],
                        "numSpeciesAllTime": ch["numSpeciesAllTime"],
                        "latestObsDt": ch["latestObsDt"],
                        "distance_km": round(km_dist, 1),
                        "source": "curated_registry"
                    })

        return jsonify({
            "success": True,
            "center": {"lat": lat, "lng": lng},
            "radius_km": dist,
            "total_hotspots": len(hotspots),
            "hotspots": hotspots
        })
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({"detail": str(e)}), 500

@app.route('/api/hotspot/<loc_id>/sightings', methods=['GET'])
def get_hotspot_sightings(loc_id):
    """
    Returns all bird species recently observed at a specific hotspot.
    """
    try:
        back = min(int(request.args.get("back", 14)), 30)
        ebird_api_key = os.environ.get("EBIRD_API_KEY")
        species_list = []

        # 1. Fetch from eBird API if key is available
        if ebird_api_key and ebird_api_key != "your-ebird-api-key" and ebird_api_key.strip() != "":
            try:
                headers = {"x-ebirdapitoken": ebird_api_key}
                url = f"https://api.ebird.org/v2/data/obs/{loc_id}/recent"
                params = {"back": back}
                res = requests.get(url, headers=headers, params=params, timeout=6)
                if res.status_code == 200:
                    for obs in res.json():
                        species_list.append({
                            "species_name": obs.get("comName", "Unknown Bird"),
                            "sci_name": obs.get("sciName", ""),
                            "species_code": obs.get("speciesCode", ""),
                            "howMany": obs.get("howMany", 1) or 1,
                            "obsDt": obs.get("obsDt", ""),
                            "locName": obs.get("locName", ""),
                            "subId": obs.get("subId", ""),
                            "source": "ebird"
                        })
            except Exception as obs_err:
                print(f"eBird hotspot sightings error: {obs_err}")

        # 2. If eBird is unavailable, query GBIF occurrences around hotspot coordinates
        if not species_list:
            hotspot_info = next((h for h in CURATED_HOTSPOTS if h["locId"] == loc_id), None)
            if hotspot_info:
                h_lat = hotspot_info["lat"]
                h_lng = hotspot_info["lng"]
                lat_box = 0.03
                lng_box = 0.03

                gbif_url = "https://api.gbif.org/v1/occurrence/search"
                gbif_params = {
                    "taxonKey": 212,
                    "hasCoordinate": "true",
                    "decimalLatitude": f"{h_lat - lat_box:.3f},{h_lat + lat_box:.3f}",
                    "decimalLongitude": f"{h_lng - lng_box:.3f},{h_lng + lng_box:.3f}",
                    "limit": 100
                }
                gbif_req = urllib.request.Request(
                    f"{gbif_url}?{urllib.parse.urlencode(gbif_params)}",
                    headers={"User-Agent": "DhvaniNet-AvianBot/2.0"}
                )
                try:
                    with urllib.request.urlopen(gbif_req, timeout=6) as response:
                        gbif_data = json.loads(response.read().decode('utf-8'))
                        seen_species = set()
                        for r in gbif_data.get("results", []):
                            raw_species = r.get("species") or ""
                            raw_sci = r.get("scientificName") or raw_species or ""
                            # Extract clean binomial (e.g. "Psittacula krameri" without author/date)
                            clean_sci = raw_species or raw_sci.split('(')[0].strip()
                            words = clean_sci.split()
                            # A valid avian species must be a binomial (at least 2 words, with second word lowercase letters)
                            if len(words) < 2 or not words[1].isalpha() or not words[1].islower():
                                continue
                            binomial = f"{words[0]} {words[1]}"

                            if binomial.lower() in seen_species:
                                continue
                            seen_species.add(binomial.lower())

                            # Resolve common name: vernacularName -> dictionary -> GBIF vernacular lookup -> titlecase binomial
                            vernacular = r.get("vernacularName")
                            if not vernacular:
                                vernacular = resolve_species_common_name(binomial, species_key=r.get("speciesKey"))

                            common_name = vernacular if vernacular else binomial.title()
                            scientific_name = binomial

                            photo_url = None
                            for media_item in r.get("media", []):
                                if media_item.get("type") == "StillImage" and media_item.get("identifier"):
                                    photo_url = media_item.get("identifier")
                                    break

                            species_list.append({
                                "species_name": common_name,
                                "common_name": common_name,
                                "sci_name": scientific_name,
                                "species_code": str(r.get("speciesKey", "")),
                                "howMany": r.get("individualCount", 1) or 1,
                                "obsDt": (r.get("eventDate") or "")[:10] or "Recent Observation",
                                "locName": hotspot_info["locName"],
                                "subId": "",
                                "source": "gbif_hotspot",
                                "thumbnail": photo_url
                            })
                except Exception as gbif_err:
                    print(f"GBIF hotspot query error: {gbif_err}")

        # Find hotspot metadata
        matched_hotspot = next((h for h in CURATED_HOTSPOTS if h["locId"] == loc_id), None)
        hotspot_name = matched_hotspot["locName"] if matched_hotspot else (species_list[0]["locName"] if species_list else "Hotspot")

        return jsonify({
            "success": True,
            "locId": loc_id,
            "locName": hotspot_name,
            "total_species_recorded": len(species_list),
            "species": species_list
        })
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({"detail": str(e)}), 500

@app.route('/api/species/range-info', methods=['GET'])
def get_species_range_info():
    """
    Resolves a species name to its GBIF taxonKey and returns:
      - taxonKey
      - global occurrence density raster tile URL template
      - Wikipedia verified photo & bio
      - prototype audio (if available in DhvaniNet model library)
    """
    name = request.args.get("name", "").strip()
    sci_name = request.args.get("sci_name", "").strip()

    if not name and not sci_name:
        return jsonify({"detail": "name or sci_name required"}), 400

    try:
        taxon_key = None
        scientific_name = sci_name

        # 1. Resolve taxonKey via GBIF species match if scientific name available
        if scientific_name:
            clean_sci = scientific_name.split('(')[0].strip()
            match_url = f"https://api.gbif.org/v1/species/match?name={urllib.parse.quote(clean_sci)}"
            try:
                mreq = urllib.request.Request(match_url, headers={"User-Agent": "DhvaniNet-AvianBot/2.0"})
                with urllib.request.urlopen(mreq, timeout=5) as mres:
                    match_data = json.loads(mres.read().decode('utf-8'))
                    taxon_key = match_data.get("usageKey") or match_data.get("speciesKey")
            except Exception as me:
                print(f"GBIF match error: {me}")

        # 2. If no taxonKey yet, query GBIF species match by common name
        if not taxon_key and name:
            clean_name = name.split('(')[0].strip()
            q_url = f"https://api.gbif.org/v1/species/match?name={urllib.parse.quote(clean_name)}"
            try:
                qreq = urllib.request.Request(q_url, headers={"User-Agent": "DhvaniNet-AvianBot/2.0"})
                with urllib.request.urlopen(qreq, timeout=5) as qres:
                    q_data = json.loads(qres.read().decode('utf-8'))
                    taxon_key = q_data.get("usageKey") or q_data.get("speciesKey")
            except Exception as qe:
                print(f"GBIF species match by name error: {qe}")

        # Default fallback to class Aves (Birds = 212) if individual species key not resolved
        if not taxon_key:
            taxon_key = 212

        # 3. GBIF density raster tile URL (styled in orangeHeat.point or green.point)
        range_tile_url = f"https://api.gbif.org/v2/map/occurrence/density/{{z}}/{{x}}/{{y}}@1x.png?taxonKey={taxon_key}&style=orangeHeat.point"

        # 4. Fetch Wikipedia Image & Bio
        thumbnail = None
        bio = f"{name or scientific_name} is a wild bird species."
        wiki_candidates = [n for n in [name, scientific_name] if n]
        for w_cand in wiki_candidates:
            clean_cand = w_cand.split('(')[0].strip()
            try:
                wiki_url = f"https://en.wikipedia.org/api/rest_v1/page/summary/{urllib.parse.quote(clean_cand)}"
                wreq = urllib.request.Request(wiki_url, headers={"User-Agent": "DhvaniNet-AvianBot/2.0"})
                with urllib.request.urlopen(wreq, timeout=5) as wres:
                    wdata = json.loads(wres.read().decode('utf-8'))
                    thumbnail = wdata.get("thumbnail", {}).get("source") or wdata.get("originalimage", {}).get("source")
                    if wdata.get("extract"):
                        bio = wdata.get("extract")
                    if thumbnail and bio:
                        break
            except Exception:
                continue

        # 5. Check if species exists in local prototype library
        prototype_audio = None
        label_map_path = os.path.join(BASE_DIR, "model", "label_map.json")
        if os.path.exists(label_map_path):
            with open(label_map_path, "r") as lf:
                lmap = json.load(lf)
                target_str = (name or "").lower()
                for code_str, label_val in lmap.items():
                    label_str = str(code_str).lower()
                    if label_str in target_str or (target_str and target_str in label_str):
                        proto_file = f"/static/prototypes/{code_str}.wav"
                        prototype_audio = proto_file
                        break

        return jsonify({
            "success": True,
            "name": name,
            "scientific_name": scientific_name,
            "taxon_key": taxon_key,
            "range_tile_url": range_tile_url,
            "thumbnail": thumbnail,
            "bio": bio,
            "prototype_audio": prototype_audio
        })
    except Exception as e:
        import traceback
        traceback.print_exc()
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
