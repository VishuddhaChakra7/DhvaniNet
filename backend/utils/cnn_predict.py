
import torch
import torch.nn as nn
from torchvision import models


def load_cnn_model(model_path, num_classes, device):
    model = models.convnext_tiny(weights=None)

    model.classifier[2] = nn.Linear(
        model.classifier[2].in_features,
        num_classes
    )

    checkpoint = torch.load(
        model_path,
        map_location=device,
        weights_only=True
    )

    # Support either a raw state_dict or a checkpoint wrapper.
    if isinstance(checkpoint, dict) and "model_state_dict" in checkpoint:
        state_dict = checkpoint["model_state_dict"]
    elif isinstance(checkpoint, dict) and "state_dict" in checkpoint:
        state_dict = checkpoint["state_dict"]
    else:
        state_dict = checkpoint

    model.load_state_dict(state_dict)
    model = model.to(device)
    model.eval()

    return model


def predict_cnn(model, input_tensor, idx_to_label):
    """
    Return raw CNN logits for every species.
    Temperature scaling and softmax are applied in hybrid.py.
    """
    model.eval()

    with torch.no_grad():
        logits = model(input_tensor)[0].detach().float().cpu()

    results = {}

    for i, logit in enumerate(logits.tolist()):
        results[idx_to_label[i]] = float(logit)

    return results
