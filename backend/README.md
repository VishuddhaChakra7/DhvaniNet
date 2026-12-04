# DhvaniNet Backend API (`backend/`)

Flask REST API serving DhvaniNet's explainable bioacoustic inference (ConvNeXt CNN + Prototype Matching), temporal segment localization, species metadata/range lookup, live eBird-via-GBIF hotspots, Supabase history endpoints, and the Gemini-powered **AvianAI** chat/photo-ID service.

## Directory Structure

```text
backend/
├── app.py                   # Main Flask server & all API routes (default port 8000)
├── requirements.txt         # Python dependencies
├── .env.example             # Environment variable template
├── data/
│   └── bird_common_names.json  # Binomial-to-common-name registry
├── model/                   # Checkpoints, prototypes, label maps, metadata & training notebooks
├── utils/
│   ├── audio.py             # Audio loading & log-mel spectrogram preprocessing (preprocess_audio)
│   ├── cnn_predict.py       # ConvNeXt model loader & forward pass (load_cnn_model, predict_cnn)
│   ├── prototype.py         # Cosine similarity prototype scoring (predict_prototype)
│   ├── hybrid.py            # Weighted CNN + prototype fusion (combine_predictions)
│   ├── localization.py      # Temporal prototype segment localization (localize_prototype)
│   └── visualization.py     # Base64 spectrogram image rendering (generate_spectrogram_base64)
└── temp/                    # Temporary uploaded audio scratch storage
```

Diagnostic / local test scripts at the `backend/` root include `check_convnext.py`, `check_prep.py`, `check_prototypes.py`, `debug_score.py`, `inspect_model.py`, and `test_local.py`.

## Environment Setup

1. Install Python dependencies (`Python 3.10+` recommended):

```bash
cd backend
pip install -r requirements.txt
```

2. Copy `.env.example` to `.env` and fill in your keys:

```env
SUPABASE_URL=your-supabase-project-url
SUPABASE_KEY=your-supabase-service-role-key
FLASK_ENV=development
PORT=8000
EBIRD_API_KEY=your-ebird-api-key
GEMINI_API_KEY=your-gemini-api-key
```

> **Note on `EBIRD_API_KEY`:** If `EBIRD_API_KEY` is omitted or left as placeholder, `/api/map/hotspots` and `/api/hotspot/<loc_id>/sightings` automatically fall back to live querying of the official **eBird Observation Dataset** on GBIF (`datasetKey=4fa7b334-ce0d-4e88-aaae-2e0c138d049e`) paired with Photon/OSM place-name resolution.

3. Start the server (from repo root or inside `backend/`):

```bash
python backend/app.py
```

## Model Loading Behavior

On startup, `app.py` checks whether `backend/model/convnext_bird_model_50birds_best.pth` is a file on disk:
- **If present as a file:** loads the 50-species checkpoint (`prototypes_50birds_inference.pt`, `label_map_50birds.json`, `train_metadata.csv`).
- **Fallback:** loads `convnext_bird_model.pth`, `prototypes.pt`, `label_map.json`, and `filtered_metadata.csv`, together with `hybrid_config_50birds.json`.

## API Endpoints

| Method | Route | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/predict` | Bearer JWT (`require_auth`) | Runs ConvNeXt + prototype inference, localization, and spectrogram generation |
| `GET` | `/history` | Bearer JWT (`require_auth`) | Returns authenticated user's analyses & top predictions from Supabase |
| `GET` | `/species` | Public | Lists supported species (`code`, `name`, `sci_name`) |
| `GET` | `/species/<ebird_code>` | Public | Encyclopedia details & sightings for a species |
| `GET` | `/static/prototypes/<filename>` | Public | Serves reference audio clip for matched species |
| `GET` | `/api/species/image` | Public | Resolves cached Wikipedia thumbnail, scientific name & summary |
| `GET` | `/api/species/range-info` | Public | Resolves GBIF `taxonKey`, Web-Mercator density tile URL, bounds & bio |
| `GET` | `/api/map/sightings` | Public | Returns live eBird / GBIF sightings and user detections |
| `GET` | `/api/map/hotspots` | Public | Returns real eBird hotspots (live eBird API v2 or GBIF EOD + OSM) |
| `GET` | `/api/hotspot/<loc_id>/sightings` | Public | Lists bird species observed at a specific eBird hotspot `locId` |
| `POST` | `/api/explore/search` | Public | Structured bird lookup via Gemini + encyclopedia |
| `POST` | `/api/explore/chat` | Public | Conversational AvianAI ornithology chat & base64 bird photo identification |
