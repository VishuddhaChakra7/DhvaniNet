
import torch
import torch.nn.functional as F


def extract_features(model, input_tensor):
    """Extract the 768-dimensional ConvNeXt Tiny feature embedding."""
    with torch.no_grad():
        features = model.features(input_tensor)
        pooled = model.avgpool(features)
        embedding = torch.flatten(pooled, start_dim=1)

    return embedding


def predict_prototype(model, input_tensor, prototypes, idx_to_label):
    """
    Return raw cosine similarities for all available prototypes.
    Keys in prototypes are class indices, such as '0' through '49'.
    """
    embedding = extract_features(model, input_tensor)
    embedding = F.normalize(
        embedding.float(), p=2, dim=1
    )[0].detach().cpu()

    results = {}

    for key, prototype in prototypes.items():
        class_idx = int(key)

        if class_idx not in idx_to_label:
            continue

        prototype = torch.as_tensor(
            prototype, dtype=torch.float32
        ).detach().cpu().reshape(-1)

        if prototype.numel() != embedding.numel():
            raise ValueError(
                f"Prototype {key} has {prototype.numel()} features; "
                f"expected {embedding.numel()}."
            )

        prototype = F.normalize(prototype, p=2, dim=0)

        similarity = torch.dot(embedding, prototype).item()
        results[idx_to_label[class_idx]] = float(similarity)

    return results
