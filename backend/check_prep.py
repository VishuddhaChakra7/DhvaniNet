import librosa
import numpy as np
import torch
import torch.nn.functional as F
import json

from utils.cnn_predict import load_cnn_model, predict_cnn

device = torch.device("cpu")
MODEL_PATH = "model/convnext_bird_model_50birds_best.pth"
LABEL_MAP_PATH = "model/label_map_v2.json"
FILE_PATH = r"D:\FY_Project\DhvaniNet\dataset\birdclef_Conv_30birds\audio\carcha1\XC194472.ogg"

with open(LABEL_MAP_PATH, "r") as f:
    label_map = json.load(f)
idx_to_label = {v: k for k, v in label_map.items()}
num_classes = len(label_map)

model = load_cnn_model(MODEL_PATH, num_classes, device)

# Original prototype.py preprocessing
y, sr = librosa.load(FILE_PATH, sr=32000)
max_len = 5 * 32000
y = y[:max_len] if len(y) > max_len else np.pad(y, (0, max_len - len(y)))

spec = librosa.feature.melspectrogram(y=y, sr=32000, n_mels=128, n_fft=2048, hop_length=512)
spec = librosa.power_to_db(spec)
spec = (spec - spec.min()) / (spec.max() - spec.min() + 1e-6)

spec = torch.tensor(spec, dtype=torch.float32).unsqueeze(0)
spec = F.interpolate(spec.unsqueeze(0), size=(224, 224)).squeeze(0)
spec = spec.repeat(3, 1, 1).unsqueeze(0).to(device)

cnn_results = predict_cnn(model, spec, idx_to_label)
print("Using original prototype.py prep:")
print("CNN carcha1:", cnn_results.get('carcha1'))
print("CNN ratcis1:", cnn_results.get('ratcis1'))

# Original app.py preprocessing
from utils.audio import preprocess_audio
mel_db = preprocess_audio(FILE_PATH)
input_tensor = torch.tensor(mel_db, dtype=torch.float32).to(device)
cnn_results_2 = predict_cnn(model, input_tensor, idx_to_label)
print("Using app.py prep:")
print("CNN carcha1:", cnn_results_2.get('carcha1'))
print("CNN ratcis1:", cnn_results_2.get('ratcis1'))

