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

# Build unified species registry (keyed by lowercase common_name and code) for fast taxonomy & ecology lookup
SPECIES_REGISTRY = {}
SPECIES_CODE_REGISTRY = {}
SPECIES_IMAGE_CACHE = {}
GBIF_TAXON_CACHE = {}

def _register_species_entry(common_name, sci_name="", habitat="", status="", description="", code=""):
    if not common_name or common_name == "Unknown":
        return
    key = common_name.strip().lower()
    existing = SPECIES_REGISTRY.get(key, {})
    entry = {
        "common_name": common_name.strip(),
        "sci_name": sci_name.strip() if sci_name else existing.get("sci_name", ""),
        "habitat": habitat.strip() if habitat else existing.get("habitat", ""),
        "status": status.strip() if status else existing.get("status", ""),
        "description": description.strip() if description else existing.get("description", ""),
        "code": code.strip().lower() if code else existing.get("code", ""),
    }
    SPECIES_REGISTRY[key] = entry
    if entry["code"]:
        SPECIES_CODE_REGISTRY[entry["code"]] = entry

# Populate from bird_common_names.json (350+ birds)
for s_name, c_name in BIRD_COMMON_NAMES.items():
    _register_species_entry(c_name, sci_name=s_name.title())

# Populate from CSV metadata files (both 30-bird and 50-bird sets)
for csv_name in ["filtered_metadata.csv", "train_metadata.csv"]:
    csv_path = os.path.join(BASE_DIR, "model", csv_name)
    if os.path.exists(csv_path):
        try:
            cols = ["primary_label", "common_name", "scientific_name"]
            meta_df = pd.read_csv(csv_path)[cols].drop_duplicates()
            for _, row in meta_df.iterrows():
                _register_species_entry(
                    str(row.get("common_name", "")),
                    sci_name=str(row.get("scientific_name", "")),
                    code=str(row.get("primary_label", ""))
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


def _clean_species_field(val):
    s = (val or "").strip()
    if s.lower() in ("", "unknown", "aves", "aves sp.", "all", "none", "null", "undefined"):
        return ""
    return s.split("(")[0].strip()


def _resolve_gbif_taxon(name="", sci_name="", code=""):
    """
    Resolves a bird's common name, scientific name, or eBird code to its accepted
    GBIF species taxonKey (strictly within class Aves, never falling back to taxonKey=212).
    Returns (taxon_key, resolved_scientific_name, resolved_common_name).
    """
    raw_name = _clean_species_field(name)
    raw_sci = _clean_species_field(sci_name)
    raw_code = _clean_species_field(code).lower()

    # Check local registries first (by eBird code, then by common name)
    reg = None
    if raw_code and raw_code in SPECIES_CODE_REGISTRY:
        reg = SPECIES_CODE_REGISTRY[raw_code]
    elif raw_name:
        reg = (
            SPECIES_REGISTRY.get(raw_name.lower())
            or SPECIES_REGISTRY.get(raw_name.replace("-", " ").lower())
            or SPECIES_CODE_REGISTRY.get(raw_name.lower())
        )

    resolved_common = (reg.get("common_name") if reg else "") or raw_name
    resolved_sci = raw_sci or (reg.get("sci_name") if reg else "")

    cache_key = f"{resolved_common.lower()}|{resolved_sci.lower()}|{raw_code}"
    if cache_key in GBIF_TAXON_CACHE:
        return GBIF_TAXON_CACHE[cache_key]

    taxon_key = None
    headers = {"User-Agent": "DhvaniNet-AvianBot/2.0"}

    # 1. Exact scientific name match within Aves (preferred & unambiguous)
    if resolved_sci:
        try:
            match_url = (
                f"https://api.gbif.org/v1/species/match"
                f"?name={urllib.parse.quote(resolved_sci)}&class=Aves"
            )
            mreq = urllib.request.Request(match_url, headers=headers)
            with urllib.request.urlopen(mreq, timeout=5) as mres:
                mdata = json.loads(mres.read().decode("utf-8"))
                if (
                    mdata.get("matchType") != "NONE"
                    and mdata.get("rank") in ("SPECIES", "SUBSPECIES", "VARIETY", "GENUS")
                ):
                    candidate_key = mdata.get("acceptedUsageKey") or mdata.get("speciesKey") or mdata.get("usageKey")
                    if candidate_key and int(candidate_key) != 212:
                        taxon_key = int(candidate_key)
                        resolved_sci = mdata.get("species") or mdata.get("canonicalName") or resolved_sci
        except Exception as me:
            print(f"GBIF scientific match error ({resolved_sci}): {me}")

    # 2. Vernacular / common-name search scoped strictly to Class Aves (taxonKey 212)
    if not taxon_key and resolved_common:
        for query_str in [resolved_common, resolved_common.replace("-", " ")]:
            if not query_str:
                continue
            try:
                search_url = (
                    f"https://api.gbif.org/v1/species/search"
                    f"?q={urllib.parse.quote(query_str)}&rank=SPECIES&higherTaxonKey=212&limit=5"
                )
                sreq = urllib.request.Request(search_url, headers=headers)
                with urllib.request.urlopen(sreq, timeout=5) as sres:
                    results = json.loads(sres.read().decode("utf-8")).get("results", [])
                    accepted = next((r for r in results if r.get("taxonomicStatus") == "ACCEPTED" and (r.get("nubKey") or r.get("key"))), None)
                    pick = accepted or (results[0] if results else None)
                    if pick:
                        candidate_key = pick.get("nubKey") or pick.get("speciesKey") or pick.get("key")
                        if candidate_key and int(candidate_key) != 212:
                            taxon_key = int(candidate_key)
                            resolved_sci = resolved_sci or pick.get("species") or pick.get("canonicalName") or ""
                            break
            except Exception as se:
                print(f"GBIF species search error ({query_str}): {se}")

    result = (taxon_key, resolved_sci, resolved_common)
    if taxon_key:
        GBIF_TAXON_CACHE[cache_key] = result
    return result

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
        species_code = request.args.get("species_code", "").strip()
        species_name = request.args.get("species_name", "").strip()
        sci_name = request.args.get("sci_name", "").strip()

        has_species_filter = bool(
            (species_code and species_code.lower() != "all") or species_name or sci_name
        )
        filter_taxon_key = None
        filter_sci = ""
        filter_name = ""
        filter_code = species_code.lower() if species_code and species_code.lower() != "all" else ""

        if has_species_filter:
            filter_taxon_key, filter_sci, filter_name = _resolve_gbif_taxon(
                name=species_name or species_code,
                sci_name=sci_name,
                code=filter_code
            )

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
                
                if filter_code and filter_code in SPECIES_CODE_REGISTRY:
                    url = f"https://api.ebird.org/v2/data/obs/geo/recent/{filter_code}"
                elif not has_species_filter:
                    url = "https://api.ebird.org/v2/data/obs/geo/recent"
                else:
                    url = None

                if url:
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

        # 1b. If eBird is unavailable or empty, query GBIF open occurrences
        if not sightings and (not has_species_filter or filter_taxon_key):
            try:
                gbif_url = "https://api.gbif.org/v1/occurrence/search"
                p = {
                    "taxonKey": filter_taxon_key if filter_taxon_key else 212,
                    "hasCoordinate": "true",
                    "limit": 150 if has_species_filter else 300
                }
                if not has_species_filter:
                    # Scope general feed to the local radius around map center
                    lat_delta = dist / 111.0
                    cos_lat = max(0.1, abs(math.cos(math.radians(lat))))
                    lng_delta = dist / (111.0 * cos_lat)
                    p["decimalLatitude"] = f"{max(-90.0, lat - lat_delta):.3f},{min(90.0, lat + lat_delta):.3f}"
                    p["decimalLongitude"] = f"{max(-180.0, lng - lng_delta):.3f},{min(180.0, lng + lng_delta):.3f}"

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
                        sp_name = r.get("vernacularName") or filter_name or r.get("species") or r.get("scientificName") or "Wild Bird"
                        photo_url = None
                        for media_item in r.get("media", []):
                            if media_item.get("type") == "StillImage" and media_item.get("identifier"):
                                photo_url = media_item.get("identifier")
                                break

                        sightings.append({
                            "id": f"gbif-{r.get('key', random.random())}",
                            "species_name": sp_name,
                            "sci_name": r.get("scientificName", "") or filter_sci,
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

        # Fallback to local dataset coordinates (strictly filtered by species if species filter is active)
        if not sightings and os.path.exists(METADATA_PATH):
            try:
                df = pd.read_csv(METADATA_PATH).dropna(subset=['latitude', 'longitude'])
                if has_species_filter:
                    mask = pd.Series(False, index=df.index)
                    if filter_code:
                        mask = mask | (df["primary_label"].astype(str).str.lower() == filter_code)
                    target_name = (filter_name or species_name).lower()
                    if target_name:
                        mask = mask | (df["common_name"].astype(str).str.lower() == target_name)
                    if filter_sci:
                        mask = mask | (df["scientific_name"].astype(str).str.lower() == filter_sci.lower())
                    matches = df[mask].head(150)
                else:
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
# -------------------------------------------------------------
# Hotspots & Species Range Map Endpoints
# -------------------------------------------------------------

# Official eBird Observation Dataset (EOD) published openly on GBIF
EBIRD_GBIF_DATASET_KEY = "4fa7b334-ce0d-4e88-aaae-2e0c138d049e"

# In-memory caches for live hotspot discovery & reverse-geocoded place names
_HOTSPOT_GEO_CACHE = {}       # (lat_key, lng_key, dist) -> {"ts": float, "hotspots": list}
_HOTSPOT_DETAIL_CACHE = {}    # locId -> {"locId", "locName", "lat", "lng", "numSpeciesAllTime", ...}
_HOTSPOT_SIGHTINGS_CACHE = {} # locId -> {"ts": float, "species": list, "locName": str}
_HOTSPOT_CACHE_TTL = 1800     # 30 minutes


def _reverse_geocode_place(lat, lng, fallback_label):
    """Resolve a human-readable natural/place name for hotspot coordinates via Photon (OSM)."""
    try:
        url = f"https://photon.komoot.io/reverse?lat={lat}&lon={lng}&limit=1"
        req = urllib.request.Request(url, headers={"User-Agent": "DhvaniNet-AvianBot/2.0"})
        with urllib.request.urlopen(req, timeout=4) as res:
            data = json.loads(res.read().decode("utf-8"))
        features = data.get("features") or []
        if features:
            props = features[0].get("properties") or {}
            name = (
                props.get("name")
                or props.get("locality")
                or props.get("district")
                or props.get("city")
            )
            if name:
                return str(name).strip()
    except Exception:
        pass
    return fallback_label


def _fetch_gbif_ebird_hotspot_detail(loc_id, obs_count):
    """Fetch real coordinates, species count, and region metadata for a real eBird locId via GBIF EOD."""
    cached = _HOTSPOT_DETAIL_CACHE.get(loc_id)
    if cached:
        updated = dict(cached)
        updated["obsCount"] = max(int(obs_count or 0), int(updated.get("obsCount") or 0))
        return updated

    gbif_url = "https://api.gbif.org/v1/occurrence/search"
    params = {
        "datasetKey": EBIRD_GBIF_DATASET_KEY,
        "locality": loc_id,
        "facet": "speciesKey",
        "facetLimit": 500,
        "limit": 1,
    }
    full_url = f"{gbif_url}?{urllib.parse.urlencode(params)}"

    for attempt in range(2):
        try:
            req = urllib.request.Request(full_url, headers={"User-Agent": "DhvaniNet-AvianBot/2.0"})
            with urllib.request.urlopen(req, timeout=8) as res:
                data = json.loads(res.read().decode("utf-8"))
            results = data.get("results") or []
            if not results:
                return None

            row = results[0]
            h_lat = row.get("decimalLatitude")
            h_lng = row.get("decimalLongitude")
            if h_lat is None or h_lng is None:
                return None

            facets = data.get("facets") or []
            species_counts = facets[0].get("counts", []) if facets else []
            num_species = len(species_counts) if species_counts else 1

            county = (row.get("county") or "").strip()
            state = (row.get("stateProvince") or "").strip()
            country = (row.get("countryCode") or "").strip()
            region_parts = [p for p in (county, state, country) if p]
            subnational_label = ", ".join(region_parts) if region_parts else "eBird Region"

            fallback_name = f"eBird Hotspot {loc_id}" + (f" · {county or state}" if (county or state) else "")
            loc_name = _reverse_geocode_place(float(h_lat), float(h_lng), fallback_name)

            detail = {
                "locId": loc_id,
                "locName": loc_name,
                "subnational2Name": subnational_label,
                "lat": float(h_lat),
                "lng": float(h_lng),
                "numSpeciesAllTime": int(num_species),
                "obsCount": int(obs_count or data.get("count") or 0),
                "latestObsDt": (row.get("eventDate") or "")[:10] or "Recent",
                "source": "ebird_gbif_live",
            }
            _HOTSPOT_DETAIL_CACHE[loc_id] = detail
            return detail
        except Exception as err:
            if attempt == 0:
                import time as _t
                _t.sleep(0.35)
                continue
            print(f"GBIF eBird hotspot detail lookup failed for {loc_id}: {err}")
            return None


@app.route('/api/map/hotspots', methods=['GET'])
def get_map_hotspots():
    """
    Returns real eBird birding hotspots near coordinates.
    Priority 1: Live eBird API v2 (/v2/ref/hotspot/geo) when EBIRD_API_KEY is configured.
    Priority 2: Official eBird Observation Dataset via GBIF (datasetKey 4fa7b334-...) + OSM place resolution.
    Query params: lat, lng, dist (km, default 50), back (days, default 14)
    """
    try:
        lat = float(request.args.get("lat", "12.9716"))
        lng = float(request.args.get("lng", "77.5946"))
        dist = min(int(request.args.get("dist", 50)), 50)
        back = min(int(request.args.get("back", 14)), 30)

        ebird_api_key = os.environ.get("EBIRD_API_KEY")
        hotspots = []

        # 1. Fetch live hotspots directly from eBird API v2 if key is configured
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
                        region_parts = [p for p in (h.get("subnational2Code"), h.get("subnational1Code"), h.get("countryCode")) if p]
                        hotspots.append({
                            "locId": h.get("locId"),
                            "locName": h.get("locName", "eBird Hotspot"),
                            "subnational2Name": ", ".join(region_parts) if region_parts else "eBird Region",
                            "lat": float(h.get("lat")),
                            "lng": float(h.get("lng")),
                            "numSpeciesAllTime": int(h.get("numSpeciesAllTime") or 0),
                            "latestObsDt": h.get("latestObsDt", "Recent"),
                            "source": "ebird_live"
                        })
                    print(f"Loaded {len(hotspots)} hotspots from live eBird API.")
            except Exception as ebird_err:
                print(f"eBird hotspot query error: {ebird_err}")

        # 2. Live eBird Observation Dataset via GBIF (zero-key global real eBird hotspots)
        if not hotspots:
            import time as _t
            from concurrent.futures import ThreadPoolExecutor

            cache_key = (round(lat, 2), round(lng, 2), dist)
            cached_geo = _HOTSPOT_GEO_CACHE.get(cache_key)
            if cached_geo and (_t.time() - cached_geo["ts"] < _HOTSPOT_CACHE_TTL):
                hotspots = cached_geo["hotspots"]
            else:
                deg_lat = max(0.08, min(dist / 111.0, 0.45))
                deg_lng = max(0.08, min(dist / (111.0 * max(math.cos(math.radians(lat)), 0.25)), 0.45))
                facet_url = "https://api.gbif.org/v1/occurrence/search?" + urllib.parse.urlencode({
                    "datasetKey": EBIRD_GBIF_DATASET_KEY,
                    "hasCoordinate": "true",
                    "decimalLatitude": f"{lat - deg_lat:.4f},{lat + deg_lat:.4f}",
                    "decimalLongitude": f"{lng - deg_lng:.4f},{lng + deg_lng:.4f}",
                    "facet": "locality",
                    "facetLimit": 35,
                    "limit": 0,
                })
                try:
                    req = urllib.request.Request(facet_url, headers={"User-Agent": "DhvaniNet-AvianBot/2.0"})
                    with urllib.request.urlopen(req, timeout=10) as res:
                        facet_data = json.loads(res.read().decode("utf-8"))
                    facets = facet_data.get("facets") or []
                    loc_counts = facets[0].get("counts", []) if facets else []
                    # Keep authentic eBird locality IDs (L...) ordered by observation activity
                    top_locs = [item for item in loc_counts if str(item.get("name", "")).startswith("L")][:24]

                    if top_locs:
                        with ThreadPoolExecutor(max_workers=3) as pool:
                            resolved = list(pool.map(
                                lambda it: _fetch_gbif_ebird_hotspot_detail(it["name"], it.get("count", 0)),
                                top_locs
                            ))
                        hotspots = [h for h in resolved if h is not None]
                        if hotspots:
                            _HOTSPOT_GEO_CACHE[cache_key] = {"ts": _t.time(), "hotspots": hotspots}
                except Exception as gbif_hs_err:
                    print(f"GBIF eBird hotspot discovery error: {gbif_hs_err}")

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
    Returns bird species observed at a specific eBird hotspot (locId).
    Priority 1: Live eBird API v2 (/v2/data/obs/{locId}/recent) when EBIRD_API_KEY is configured.
    Priority 2: Official eBird Observation Dataset via GBIF filtered directly by locality=locId.
    """
    try:
        import time as _t

        back = min(int(request.args.get("back", 14)), 30)
        ebird_api_key = os.environ.get("EBIRD_API_KEY")
        species_list = []

        cached_meta = _HOTSPOT_DETAIL_CACHE.get(loc_id)
        hotspot_name = (cached_meta or {}).get("locName") or request.args.get("locName") or f"eBird Hotspot {loc_id}"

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
                            "common_name": obs.get("comName", "Unknown Bird"),
                            "sci_name": obs.get("sciName", ""),
                            "species_code": obs.get("speciesCode", ""),
                            "howMany": obs.get("howMany", 1) or 1,
                            "obsDt": obs.get("obsDt", ""),
                            "locName": obs.get("locName", hotspot_name),
                            "subId": obs.get("subId", ""),
                            "source": "ebird"
                        })
                    if species_list and species_list[0].get("locName"):
                        hotspot_name = species_list[0]["locName"]
            except Exception as obs_err:
                print(f"eBird hotspot sightings error: {obs_err}")

        # 2. If eBird API is unavailable, query GBIF eBird dataset directly for this exact locality ID
        if not species_list:
            cached_s = _HOTSPOT_SIGHTINGS_CACHE.get(loc_id)
            if cached_s and (_t.time() - cached_s["ts"] < _HOTSPOT_CACHE_TTL):
                species_list = cached_s["species"]
                hotspot_name = cached_s.get("locName", hotspot_name)
            else:
                gbif_url = "https://api.gbif.org/v1/occurrence/search"
                gbif_params = {
                    "datasetKey": EBIRD_GBIF_DATASET_KEY,
                    "locality": loc_id,
                    "limit": 120,
                }
                gbif_req = urllib.request.Request(
                    f"{gbif_url}?{urllib.parse.urlencode(gbif_params)}",
                    headers={"User-Agent": "DhvaniNet-AvianBot/2.0"}
                )
                try:
                    with urllib.request.urlopen(gbif_req, timeout=8) as response:
                        gbif_data = json.loads(response.read().decode('utf-8'))
                        seen_species = set()
                        for r in gbif_data.get("results", []):
                            raw_species = r.get("species") or ""
                            raw_sci = r.get("scientificName") or raw_species or ""
                            clean_sci = raw_species or raw_sci.split('(')[0].strip()
                            words = clean_sci.split()
                            if len(words) < 2 or not words[1].isalpha() or not words[1].islower():
                                continue
                            binomial = f"{words[0]} {words[1]}"

                            if binomial.lower() in seen_species:
                                continue
                            seen_species.add(binomial.lower())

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
                                "locName": hotspot_name,
                                "subId": r.get("eventID", ""),
                                "source": "ebird_gbif",
                                "thumbnail": photo_url
                            })
                    if species_list:
                        _HOTSPOT_SIGHTINGS_CACHE[loc_id] = {
                            "ts": _t.time(),
                            "species": species_list,
                            "locName": hotspot_name
                        }
                except Exception as gbif_err:
                    print(f"GBIF eBird hotspot sightings error for {loc_id}: {gbif_err}")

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
    Resolves a species name/code to its accepted GBIF taxonKey and returns:
      - taxon_key & range_available flag (never falls back to generic Class Aves 212)
      - Web-Mercator (EPSG:3857) global occurrence density raster tile URL
      - Global geographic bounding box & total occurrence count from GBIF capabilities
      - Wikipedia verified photo & bio
      - prototype audio (if available in DhvaniNet model library)
    """
    name = request.args.get("name", "").strip()
    sci_name = request.args.get("sci_name", "").strip()
    code = request.args.get("code", "").strip()

    if not name and not sci_name and not code:
        return jsonify({"detail": "name or sci_name required"}), 400

    try:
        taxon_key, scientific_name, resolved_common = _resolve_gbif_taxon(
            name=name, sci_name=sci_name, code=code
        )
        display_name = resolved_common or _clean_species_field(name) or scientific_name

        range_tile_url = None
        bounds = None
        total_occurrences = 0

        if taxon_key:
            range_tile_url = (
                f"https://api.gbif.org/v2/map/occurrence/density/{{z}}/{{x}}/{{y}}@1x.png"
                f"?taxonKey={taxon_key}&srs=EPSG:3857&bin=hex&hexPerTile=40&style=classic-noborder.poly"
            )
            try:
                cap_url = f"https://api.gbif.org/v2/map/occurrence/density/capabilities.json?taxonKey={taxon_key}"
                creq = urllib.request.Request(cap_url, headers={"User-Agent": "DhvaniNet-AvianBot/2.0"})
                with urllib.request.urlopen(creq, timeout=5) as cres:
                    cap = json.loads(cres.read().decode("utf-8"))
                    total_occurrences = int(cap.get("total", 0) or 0)
                    min_lat = cap.get("minLat")
                    max_lat = cap.get("maxLat")
                    min_lng = cap.get("minLng")
                    max_lng = cap.get("maxLng")
                    if all(v is not None for v in (min_lat, max_lat, min_lng, max_lng)):
                        c_min_lng = max(-175.0, min(175.0, float(min_lng)))
                        c_max_lng = max(-175.0, min(175.0, float(max_lng)))
                        c_min_lat = max(-65.0, min(72.0, float(min_lat)))
                        c_max_lat = max(-65.0, min(72.0, float(max_lat)))
                        if c_min_lng < c_max_lng and c_min_lat < c_max_lat:
                            bounds = [[c_min_lng, c_min_lat], [c_max_lng, c_max_lat]]
            except Exception as cap_err:
                print(f"GBIF capabilities lookup note: {cap_err}")

        # Fetch Wikipedia Image & Bio cleanly via shared helpers
        headers = {"User-Agent": "DhvaniNet-AvianBot/2.0 (https://github.com/DhvaniNet; info@dhvaninet.org)"}
        thumbnail = None
        bio = ""
        for cand in [display_name, display_name.replace("-", " "), scientific_name]:
            clean_cand = _clean_species_field(cand)
            if not clean_cand:
                continue
            try:
                info = _fetch_wiki_summary(clean_cand, headers)
                if not info:
                    continue
                if not bio and info.get("extract"):
                    bio = info["extract"]
                if info.get("thumbnail"):
                    thumbnail = info["thumbnail"]
                    break
            except Exception:
                continue

        if not thumbnail:
            try:
                fb = _fetch_wiki_search_image(scientific_name or display_name, headers)
                if fb:
                    thumbnail = fb.get("thumbnail")
                    if not bio and fb.get("extract"):
                        bio = fb["extract"]
            except Exception:
                pass

        if not bio:
            bio = f"{display_name or scientific_name} is a wild bird species."

        # Check if species exists in local prototype library
        prototype_audio = None
        reg_code = (SPECIES_REGISTRY.get(display_name.lower(), {}).get("code") or code or "").lower()
        if reg_code and reg_code in label_map:
            prototype_audio = f"/static/prototypes/{reg_code}.wav"

        return jsonify({
            "success": True,
            "name": display_name,
            "scientific_name": scientific_name,
            "taxon_key": taxon_key,
            "range_available": bool(taxon_key and range_tile_url),
            "range_tile_url": range_tile_url,
            "bounds": bounds,
            "total_occurrences": total_occurrences,
            "thumbnail": thumbnail,
            "bio": bio,
            "prototype_audio": prototype_audio
        })
    except Exception as e:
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

        genai_client = getattr(app, "_genai_client", None)
        if genai_client is None:
            genai_client = genai.Client(api_key=gemini_api_key, http_options={"timeout": 15000})
            app._genai_client = genai_client

        # Format conversation context
        system_instruction = """
You are AvianGPT (DhvaniAI), a fast, concise ornithology and wildlife AI assistant.
You specialize in bird identification, behaviors, vocalizations, migration patterns, habitats, anatomy, and global conservation.
Provide clear, crisp, well-structured answers with markdown formatting (bullet points, bold text) without unnecessary filler.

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

        candidate_models = ["gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-3.5-flash"]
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
                    ebird_res = requests.get(url, headers=headers, params=params, timeout=2.5)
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
