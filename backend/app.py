import os
import tempfile
import torch
import json
import pandas as pd
from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS

from utils.audio import preprocess_audio
from utils.cnn_predict import load_cnn_model, predict_cnn
from utils.prototype import predict_prototype
from utils.hybrid import combine_predictions
from utils.visualization import generate_spectrogram_base64
from utils.localization import localize_prototype

app = Flask(__name__)
CORS(app)

device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

# Paths
BASE_DIR = os.path.dirname(os.path.abspath(__name__))
MODEL_PATH = os.path.join(BASE_DIR, "model", "convnext_bird_model.pth")
PROTOTYPES_PATH = os.path.join(BASE_DIR, "model", "prototypes.pt")
LABEL_MAP_PATH = os.path.join(BASE_DIR, "model", "label_map.json")
DATASET_DIR = os.path.join(BASE_DIR, "..", "dataset", "birdclef_Conv_30birds")
METADATA_PATH = os.path.join(BASE_DIR, "model", "filtered_metadata.csv")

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
        
        # Preprocess
        mel_db_tensor = preprocess_audio(temp_path)
        
        # Generate Spectrogram Base64
        spectrogram_b64 = generate_spectrogram_base64(mel_db_tensor)
        
        input_tensor = mel_db_tensor.to(device)
        
        # CNN Prediction
        cnn_results = predict_cnn(model, input_tensor, idx_to_label)
        
        # Prototype Prediction
        proto_results = predict_prototype(model, input_tensor, prototypes, idx_to_label)
        
        # Combine
        top_prediction, alternatives = combine_predictions(cnn_results, proto_results, bird_info)
        
        # Localize target prototype in audio
        label_to_idx = {v: k for k, v in idx_to_label.items()}
        target_idx = label_to_idx[top_prediction['code']]
        target_prototype = prototypes[str(target_idx)] if str(target_idx) in prototypes else prototypes[target_idx]
        highlight_time = localize_prototype(temp_path, model, target_prototype, device)
        
        # Add prototype audio
        prototype_audio_path = f"/static/prototypes/{top_prediction['code']}.wav"
        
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

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=8000, debug=True)
