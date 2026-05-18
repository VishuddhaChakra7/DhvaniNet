import torch
import torch.nn as nn
from torchvision import models

def load_cnn_model(model_path, num_classes, device):
    model = models.convnext_tiny(weights=None)
    model.classifier[2] = nn.Linear(model.classifier[2].in_features, num_classes)
    checkpoint = torch.load(model_path, map_location=device)
    if 'model_state_dict' in checkpoint:
        model.load_state_dict(checkpoint['model_state_dict'])
    else:
        model.load_state_dict(checkpoint)
    model.to(device)
    model.eval()
    return model

def predict_cnn(model, input_tensor, idx_to_label):
    with torch.no_grad():
        output = model(input_tensor)
        probs = torch.softmax(output, dim=1)[0]
    
    results = {}
    for i in range(len(probs)):
        results[idx_to_label[i]] = probs[i].item()
    return results
