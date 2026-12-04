# DhvaniNet Model Artifacts & Training Notebooks (`backend/model/`)

This folder holds trained PyTorch checkpoints, species prototype tensors, label/config files, taxonomy metadata, and the Jupyter notebooks used to build DhvaniNet's acoustic models.

## Model & Config Files

| File | Description |
| :--- | :--- |
| `convnext_bird_model.pth` | Trained ConvNeXt checkpoint (legacy/fallback 30-species weights) |
| `convnext_bird_model_50birds_best.pth/` | 50-species ConvNeXt model directory |
| `prototypes.pt` / `prototypes_v2.pt` | Extracted embedding prototypes (30-species versions) |
| `prototypes_50birds_inference.pt` | Per-species mean embedding prototypes for 50-species hybrid inference |
| `label_map.json` / `label_map_50birds.json` | Mapping from eBird species code to integer class index |
| `hybrid_config_50birds.json` | Default fusion weights (`cnn_weight: 0.9`, `prototype_weight: 0.1`) & temperatures |
| `species_encyclopedia.json` | Offline bird metadata & ecology descriptions |
| `train_metadata.csv` / `filtered_metadata.csv` | Taxonomic & recording metadata joined at inference time |

## Training Notebooks

- `ConvNext_model.ipynb` — Initial ConvNeXt training notebook
- `ConvNext_model_v2.ipynb` — Updated ConvNeXt training iteration
- `Convnext_model3.ipynb` — Extended ConvNeXt pipeline on the 50-species dataset
- `Prototype_match_50.ipynb` — Extracts per-class prototype embeddings and calibrates hybrid temperatures (`hybrid_config_50birds.json`)

For earlier ResNet baseline experiments, see `../../notebooks/README.md`.
