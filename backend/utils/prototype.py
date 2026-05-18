import torch
import torch.nn.functional as F

def extract_features(model, x):
    with torch.no_grad():
        x = model.features(x)
        x = model.avgpool(x)
        x = torch.flatten(x, 1)
    return x

def predict_prototype(model, input_tensor, prototypes, idx_to_label):
    feat = extract_features(model, input_tensor).squeeze()
    
    results = {}
    for label_idx_str, proto in prototypes.items():
        # Depending on how prototypes.pt is stored, keys might be string or int
        label_idx = int(label_idx_str) if isinstance(label_idx_str, str) else label_idx_str
        sim = F.cosine_similarity(feat.cpu(), proto, dim=0)
        label_code = idx_to_label[label_idx]
        results[label_code] = sim.item()
        
    return results