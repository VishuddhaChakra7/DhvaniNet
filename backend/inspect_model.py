import torch
checkpoint = torch.load('model/convnext_bird_model_50birds_best.pth', map_location='cpu')
print("Keys:", list(checkpoint.keys())[:10])
if 'model_state_dict' in checkpoint:
    print("Model keys (first 10):", list(checkpoint['model_state_dict'].keys())[:10])
elif isinstance(checkpoint, dict):
    print("Assuming checkpoint is state dict. First 10 keys:", list(checkpoint.keys())[:10])
print("Num classes:", len(checkpoint['label_map']))
