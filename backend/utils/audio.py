import librosa
import numpy as np
import torch
import torch.nn.functional as F

def preprocess_audio(file_path):
    y, sr = librosa.load(file_path, sr=32000)

    max_len = 5 * 32000
    y = y[:max_len] if len(y) > max_len else np.pad(y, (0, max_len - len(y)))

    spec = librosa.feature.melspectrogram(
        y=y,
        sr=32000,
        n_mels=128,
        n_fft=2048,
        hop_length=512
    )

    spec = librosa.power_to_db(spec)
    spec = (spec - spec.min()) / (spec.max() - spec.min() + 1e-6)

    spec = torch.tensor(spec, dtype=torch.float32).unsqueeze(0)
    spec = F.interpolate(spec.unsqueeze(0), size=(224, 224)).squeeze(0)
    spec = spec.repeat(3, 1, 1).unsqueeze(0)
    
    return spec
