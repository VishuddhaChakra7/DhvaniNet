import librosa
import numpy as np
import torch
import torch.nn.functional as F
from utils.prototype import extract_features

def get_sliding_windows(y, sr, window_sec, stride_sec):
    window_length = int(window_sec * sr)
    stride_length = int(stride_sec * sr)
    windows = []
    times = []
    
    for start_idx in range(0, len(y) - window_length + 1, stride_length):
        end_idx = start_idx + window_length
        windows.append(y[start_idx:end_idx])
        times.append({
            "start": round(start_idx / sr, 2),
            "end": round(end_idx / sr, 2)
        })
        
    return windows, times

def process_chunk(chunk, sr=32000):
    spec = librosa.feature.melspectrogram(
        y=chunk,
        sr=sr,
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

def localize_prototype(file_path, model, target_prototype, device):
    y, sr = librosa.load(file_path, sr=32000)
    max_len = 5 * 32000
    y = y[:max_len] if len(y) > max_len else np.pad(y, (0, max_len - len(y)))
    
    windows, times = get_sliding_windows(y, sr, window_sec=1.0, stride_sec=0.5)
    
    # Batch process chunks for efficiency
    chunk_specs = []
    for chunk in windows:
        chunk_specs.append(process_chunk(chunk, sr))
    
    batch_tensor = torch.cat(chunk_specs, dim=0).to(device)
    
    # Extract features for all chunks at once
    feats = extract_features(model, batch_tensor)
    
    best_sim = -float('inf')
    best_time = {"start": 0.0, "end": 1.0}
    
    for i in range(len(times)):
        feat = feats[i].squeeze()
        sim = F.cosine_similarity(feat.cpu(), target_prototype, dim=0).item()
        
        if sim > best_sim:
            best_sim = sim
            best_time = times[i]
            
    return best_time
