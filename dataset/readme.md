# DhvaniNet Bioacoustics Dataset (`Bird_dataset_50`)

This directory stores the 50-species bird vocalization audio clips, precomputed log-mel spectrograms, and dataset splits used to train and evaluate DhvaniNet's acoustic models.

## Directory Layout

```text
dataset/
├── readme.md
└── Bird_dataset_50/
    └── Bird_dataset/
        ├── train_audio/    # 2,000 raw recordings across 50 eBird species folders
        ├── mels/           # 2,000 corresponding spectrogram files (.npy) across 50 folders
        └── splits/
            ├── train.csv                  # 1,400 samples (70%)
            ├── validation.csv             #   300 samples (15%)
            ├── test.csv                   #   300 samples (15%)
            └── train_val_test_split.json  # JSON split manifest
```

## Summary Statistics

- **Classes:** 50 bird species organized by 6-letter eBird species code (e.g., `abhori1`, `barswa`, `hoopoe`, `somgre1`, `thrnig1`).
- **Audio Recordings:** 2,000 recordings in `train_audio/` sourced primarily from [Xeno-canto](https://xeno-canto.org/) (`.ogg` format).
- **Precomputed Mel-Spectrograms:** 2,000 `.npy` spectrogram arrays in `mels/`, mirrored 1-to-1 with `train_audio/`.
- **Dataset Splits (`splits/`):**
  - `train.csv` — 1,400 rows
  - `validation.csv` — 300 rows
  - `test.csv` — 300 rows

## Split CSV Schema

Each CSV in `splits/` includes the following columns:

| Column | Description |
| :--- | :--- |
| `primary_label` | Primary 6-letter eBird species code |
| `secondary_labels` | Additional co-occurring species codes detected in the clip |
| `type` | Raw vocalization tag list (e.g., `['call']`, `['song']`) |
| `latitude`, `longitude` | Recording coordinates |
| `scientific_name` | Binomial scientific name (e.g., *Oriolus larvatus*) |
| `common_name` | English common name (e.g., *African Black-headed Oriole*) |
| `author`, `license`, `rating`, `url` | Recordist attribution, CC license, quality rating, and Xeno-canto link |
| `filename` | Relative path under `train_audio/` (e.g., `abhori1/XC294766.ogg`) |
| `type_list`, `is_song`, `is_call`, `vocalization_family` | Parsed vocalization flags and grouping (`call_only`, etc.) |
| `label` | Integer class index (`0`–`49`) matching `backend/model/label_map_50birds.json` |
| `mel_path` | Path to the corresponding `.npy` spectrogram array |

## Usage in DhvaniNet

- **Training & Prototype Extraction:** Notebooks in `../backend/model/` consume these splits and spectrograms to train the ConvNeXt classifier (`convnext_bird_model_50birds_best.pth`) and extract per-species prototypes (`prototypes_50birds_inference.pt`).
- **Runtime Prototype Playback:** `backend/app.py` serves reference species calls via `GET /static/prototypes/<filename>` during acoustic identification.
