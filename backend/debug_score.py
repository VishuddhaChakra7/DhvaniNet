import os
import torch
import json
import numpy as np

from utils.audio import preprocess_audio
from utils.cnn_predict import load_cnn_model, predict_cnn
from utils.prototype import predict_prototype
from utils.hybrid import combine_predictions

device = torch.device("cpu")
MODEL_PATH = "model/convnext_bird_model_50birds_best.pth"
PROTOTYPES_PATH = "model/prototypes_50birds_inference.pt"
LABEL_MAP_PATH = "model/label_map_50birds.json"
FILE_PATH = r"D:\FY_Project\DhvaniNet\dataset\birdclef_Conv_30birds\audio\carcha1\XC194472.ogg"

with open(LABEL_MAP_PATH, "r") as f:
    label_map = json.load(f)
idx_to_label = {v: k for k, v in label_map.items()}
num_classes = len(label_map)

model = load_cnn_model(MODEL_PATH, num_classes, device)
prototypes = torch.load(PROTOTYPES_PATH, map_location=device)

mel_db = preprocess_audio(FILE_PATH)
input_tensor = torch.tensor(mel_db, dtype=torch.float32).to(device)

cnn_results = predict_cnn(model, input_tensor, idx_to_label)
proto_results = predict_prototype(model, input_tensor, prototypes, idx_to_label)

print("CNN carcha1:", cnn_results.get('carcha1'))
print("CNN ratcis1:", cnn_results.get('ratcis1'))
print("Proto carcha1:", proto_results.get('carcha1'))
print("Proto ratcis1:", proto_results.get('ratcis1'))

combined, alts = combine_predictions(cnn_results, proto_results, {})
print("Top:", combined)
