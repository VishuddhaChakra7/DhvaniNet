# DhvaniNet — Explainable Avian Acoustic Identification & Ornithology Platform

DhvaniNet is a full-stack bird bioacoustics and ornithology web application built around **explainable prototype-based deep learning** (ConvNeXt CNN + AudioProtoPNet-style prototype matching). Beyond predicting bird species from audio clips, DhvaniNet shows *why* a classification was made—visualizing log-mel spectrograms, localizing the matched acoustic segment, and connecting every detection to a personal Birder's Journal, global GBIF/eBird distribution maps, and a multimodal **AvianAI** assistant.

---

## Core Features

### 1. Audio Identification Studio (`/identify`)
- **Hybrid Acoustic Inference**: Combines a ConvNeXt backbone (`utils/cnn_predict.py`) with learned class prototypes (`utils/prototype.py`) via temperature-scaled weighted fusion (`utils/hybrid.py`).
- **Explainable Localization**: Highlights the exact timestamp window (`utils/localization.py`) inside the clip that best matches the predicted species prototype and lets you play back a reference prototype call.
- **Spectrogram Visualization**: Renders log-mel spectrograms (`utils/visualization.py`) with user-configurable colormaps and CNN/Prototype weight tuning in Settings.
- **Embedded Range Map**: Displays the identified species' GBIF distribution range and filtered sightings right below the results.

### 2. Avian Insights & Birder's Journal (`/dashboard`)
- **Birder's Journal (Life List)**: Builds a personal species catalog from your detections with species-specific Wikipedia photos, scientific binomials, habitats, conservation statuses, and chorus periods (`Dawn Chorus`, `Midday`, `Dusk Activity`, `Night Vocalization`).
- **Photo-First Cards & Table Toggle**: Compact photo-overlay species cards keep habitat/telemetry details tucked away until clicked, with an instant **Grid / Table** layout switcher and per-species or Clear All removal.
- **Search, Chorus Filters & Sorting**: Filter by species name, scientific name, habitat, or singing chorus period, and sort by recency, AI confidence, frequency, or alphabetical order.
- **Avian Field Milestones & Telemetry**: Tracks 12 ecological achievements, Chart.js detection/species/chorus charts, and a collapsible **Acoustic Overview** accordion bar.

### 3. Global Avian Map & Hotspots (`/map`)
- **Interactive WebGL Map**: Powered by `@maptiler/sdk` (`Outdoor V2`) with clustered sightings, 8-tier species-richness birding hotspots (`HotspotPopupCard`, `HotspotModal`), and DhvaniNet user audio logs.
- **Live eBird + GBIF Hotspots**: Uses `EBIRD_API_KEY` when configured and otherwise queries the live **eBird Observation Dataset** on GBIF (`datasetKey=4fa7b334-ce0d-4e88-aaae-2e0c138d049e`) with Photon/OSM place resolution—no hardcoded hotspot lists.
- **GBIF Global Range Heatmaps**: Resolves species strictly within *Aves* (`_resolve_gbif_taxon`), overlays Web-Mercator (`EPSG:3857`) density tiles, and automatically frames the species' global bounding box.
- **Fuzzy Species Search**: Autocomplete and typo-tolerant matching across 350+ species with one-click range overlays.

### 4. AvianAI Ornithology Explorer (`/explorer`)
- **Conversational Bird Assistant**: Powered by Google Gemini (`gemini-3.5-flash-lite` primary with fallbacks) for natural-language ornithology Q&A, behaviors, vocalizations, and ecology.
- **Photo Bird Identification**: Upload, drag-and-drop, or paste (`Ctrl+V`) bird photos directly into the chat for visual identification.
- **Seamless Cross-App Context**: Clicking **Ask AvianAI** from Dashboard cards, History rows, Hotspot checklists, or Identification results opens `/explorer` with a pre-populated species prompt ready in the input bar.
- **Structured Metadata & Mini Map**: Extracts IUCN status, habitat, diet, trivia, and nearby eBird sightings into an inline species card.

### 5. Analysis History (`/history`) & Floating Dock Sidebar
- Searchable and sortable archive of past audio classifications with quick **Range** and **AvianAI** row actions.
- Uses Supabase PostgreSQL (`analyses` and `predictions` tables) when configured, paired with resilient browser `localStorage` caching (`dhvaninet_history`).
- Floating rounded sidebar dock that automatically collapses when clicking into the main workspace.

---

## System Architecture

```text
React 19 + Vite Frontend (frontend/Dhvaninet)
   ├── IdentificationView  ──► POST /predict (Audio + Settings)
   ├── Dashboard           ──► GET  /api/species/image, History State
   ├── MapView             ──► GET  /api/map/sightings, /hotspots, /species/range-info
   ├── Explorer            ──► POST /api/explore/chat (Text + Base64 Image)
   └── History             ──► GET  /history (Supabase JWT Auth)
            │
            ▼
Flask REST API (backend/app.py)
   ├── Preprocessing       ──► Log-Mel Spectrogram (librosa)
   ├── Hybrid Classifier   ──► ConvNeXt CNN + Prototype Cosine Similarity (PyTorch)
   ├── Localization        ──► Temporal Prototype Alignment
   ├── Taxon & Media       ──► Local Registries + GBIF + Wikipedia + eBird APIs
   ├── Persistence         ──► Supabase (Auth + PostgreSQL RLS)
   └── AI Assistant        ──► Google GenAI SDK (Gemini Flash Lite)
```

---

## Tech Stack

- **Machine Learning & Audio**: Python, PyTorch, Torchvision, Librosa, OpenCV (`opencv-python-headless`), NumPy, Pandas
- **Backend API**: Flask, Flask-CORS, `python-dotenv`, `supabase`, `google-genai`
- **Frontend UI**: React 19, Vite 8, React Router 7, Framer Motion, Lucide React, React Markdown
- **Maps & Charts**: MapTiler SDK (`@maptiler/sdk`), Leaflet (`leaflet`, `react-leaflet`), Chart.js (`chart.js`, `react-chartjs-2`)
- **Database & Auth**: Supabase Auth (JWT) + PostgreSQL (`supabase_schema.sql`)

---

## Project Structure

```text
DhvaniNet/
├── backend/                       # Flask API & ML inference ([backend/README.md](./backend/README.md))
│   ├── app.py                     # Main Flask API server (ML inference, maps, species & AI routes)
│   ├── requirements.txt           # Python dependencies
│   ├── .env.example               # Backend environment variable template
│   ├── data/
│   │   └── bird_common_names.json # Binomial-to-common-name avian registry (350+ species)
│   ├── model/                     # Checkpoints, prototypes, metadata & notebooks ([backend/model/README.md](./backend/model/README.md))
│   └── utils/
│       ├── audio.py               # Audio loading & log-mel spectrogram preprocessing
│       ├── cnn_predict.py         # ConvNeXt model loader & forward inference
│       ├── prototype.py           # Prototype similarity scoring
│       ├── hybrid.py              # Weighted CNN + prototype fusion
│       ├── localization.py        # Temporal prototype highlight localization
│       └── visualization.py       # Base64 spectrogram image rendering
├── frontend/
│   └── Dhvaninet/                 # React 19 + Vite UI ([frontend/Dhvaninet/README.md](./frontend/Dhvaninet/README.md))
│       ├── package.json           # Frontend dependencies & Vite scripts
│       ├── .env.example           # Frontend environment variable template
│       └── src/
│           ├── App.jsx            # Routing, auth guard, history cache & auto-collapsing shell
│           ├── context/           # AuthContext (Supabase session + Axios JWT interceptor)
│           ├── services/          # api.js, supabaseClient.js, mockData.js
│           └── components/        # IdentificationView, Dashboard, MapView, Explorer, History, Sidebar, Modals
├── dataset/                       # 50-species audio & mel-spectrogram dataset ([dataset/readme.md](./dataset/readme.md))
├── notebooks/                     # Experimental ResNet baseline notebook ([notebooks/README.md](./notebooks/README.md))
├── supabase_schema.sql            # PostgreSQL schema & RLS policies for analyses and predictions
└── readme.md
```

---

## Setup & Installation

### 1. Prerequisites
- **Python 3.10+** (PyTorch, Librosa)
- **Node.js 18+** and `npm`
- Optional API keys for full features:
  - **Supabase** project URL & keys (for authentication and persistent cloud history)
  - **Google Gemini API key** (for AvianAI chat & image identification in Explorer)
  - **eBird API key** (for live regional eBird sightings & hotspots; falls back automatically to the live eBird Observation Dataset via GBIF if omitted)
  - **MapTiler key** (optional `VITE_MAPTILER_KEY` for map tiles)

### 2. Backend Setup (`http://localhost:8000`)

```bash
cd backend
pip install -r requirements.txt
```

Create `backend/.env` based on `backend/.env.example`:

```env
SUPABASE_URL=your-supabase-project-url
SUPABASE_KEY=your-supabase-service-role-key
FLASK_ENV=development
PORT=8000
EBIRD_API_KEY=your-ebird-api-key
GEMINI_API_KEY=your-gemini-api-key
```

Start the Flask server from the repository root (or inside `backend/`):

```bash
python backend/app.py
```

### 3. Frontend Setup (`http://localhost:5173`)

```bash
cd frontend/Dhvaninet
npm install
```

Create `frontend/Dhvaninet/.env` based on `frontend/Dhvaninet/.env.example`:

```env
VITE_SUPABASE_URL=your-supabase-project-url
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
VITE_API_URL=http://localhost:8000
# Optional: VITE_MAPTILER_KEY=your-maptiler-key
```

Run the Vite development server:

```bash
npm run dev
```

### 4. Database Setup (Optional Cloud History)
To store detection logs in Supabase instead of browser `localStorage` alone, run the SQL script in [`supabase_schema.sql`](./supabase_schema.sql) inside your Supabase project's **SQL Editor** to create the `analyses` and `predictions` tables along with Row Level Security policies.

---

## Key Backend API Endpoints

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/predict` | Bearer JWT | Runs hybrid ConvNeXt + Prototype prediction, localization & spectrogram generation |
| `GET` | `/history` | Bearer JWT | Fetches authenticated user's past analyses from Supabase |
| `GET` | `/species` | Public | Lists available bird species (`code`, `name`, `sci_name`) |
| `GET` | `/species/<ebird_code>` | Public | Returns encyclopedia entry & sightings for a species |
| `GET` | `/api/species/image` | Public | Resolves cached Wikipedia thumbnail, scientific name & summary |
| `GET` | `/api/species/range-info` | Public | Resolves GBIF `taxonKey`, Web-Mercator range tile URL, global bounds & bio |
| `GET` | `/api/map/sightings` | Public | Fetches eBird / GBIF / user detections (supports species filtering) |
| `GET` | `/api/map/hotspots` | Public | Fetches nearby birding hotspots (live eBird API v2 or GBIF EOD + OSM) |
| `GET` | `/api/hotspot/<loc_id>/sightings` | Public | Lists species recently observed at a hotspot |
| `POST` | `/api/explore/search` | Public | Natural-language species lookup backed by Gemini & local encyclopedia |
| `POST` | `/api/explore/chat` | Public | Multimodal AvianAI conversation supporting text & base64 bird images |
