import torch
import json

from utils.cnn_predict import load_cnn_model
from utils.localization import localize_prototype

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

# test carcha1 (index 3)
target_idx = 3
target_prototype = prototypes[str(target_idx)] if str(target_idx) in prototypes else prototypes[target_idx]

highlight = localize_prototype(FILE_PATH, model, target_prototype, device)
print("Highlight result:", highlight)
