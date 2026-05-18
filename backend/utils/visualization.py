import base64
import cv2
import numpy as np

def generate_spectrogram_base64(mel_db_normalized):
    import torch
    if isinstance(mel_db_normalized, torch.Tensor):
        mel_db_normalized = mel_db_normalized.cpu().numpy()
        
    mel_vis = mel_db_normalized.squeeze()
    if mel_vis.ndim == 3:
        mel_vis = mel_vis[0] # take first channel
        
    # It has been normalized, let's map back to 0-255
    mel_vis = mel_vis - mel_vis.min()
    if mel_vis.max() > 0:
        mel_vis = mel_vis / mel_vis.max()
    mel_vis = (mel_vis * 255).astype(np.uint8)
    
    # flip vertically so low frequencies are at the bottom
    mel_vis = np.flipud(mel_vis)
    
    # apply colormap
    mel_color = cv2.applyColorMap(mel_vis, cv2.COLORMAP_VIRIDIS)
    
    # encode to base64
    _, buffer = cv2.imencode('.png', mel_color)
    return base64.b64encode(buffer).decode('utf-8')
