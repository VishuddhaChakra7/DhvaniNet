import torch
prototypes = torch.load('model/prototypes_v2.pt', map_location='cpu')
print("Keys type:", type(list(prototypes.keys())[0]))
print("Value shape:", list(prototypes.values())[0].shape)
print("Num prototypes:", len(prototypes))
