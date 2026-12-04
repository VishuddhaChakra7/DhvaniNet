# DhvaniNet Frontend (`frontend/Dhvaninet/`)

React 19 + Vite single-page application for explainable bird audio identification, personal life-list journaling, interactive global maps, and **AvianAI** ornithology exploration.

## Tech Stack

- **Core:** React 19, Vite 8, React Router DOM 7, Axios, Framer Motion
- **Icons & Markdown:** `lucide-react`, `react-markdown`
- **Maps & Charts:** `@maptiler/sdk`, `leaflet` + `react-leaflet`, `chart.js` + `react-chartjs-2`
- **Auth & Cloud Sync:** `@supabase/supabase-js`

## Setup & Scripts

1. Install dependencies (`Node.js 18+` recommended):

```bash
cd frontend/Dhvaninet
npm install
```

2. Create `.env` from `.env.example`:

```env
VITE_SUPABASE_URL=your-supabase-project-url
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
VITE_API_URL=http://localhost:8000
# Optional: VITE_MAPTILER_KEY=your-maptiler-key
```

3. Run or build:

```bash
npm run dev       # Start Vite dev server (http://localhost:5173)
npm run build     # Build production bundle into dist/
npm run lint      # Run ESLint across src/
npm run preview   # Preview production dist/ bundle locally
```

## Source Overview (`src/`)

- **`App.jsx`**: Protected routes (`/identify`, `/dashboard`, `/map`, `/explorer`, `/history`), auth state (`/login`, `/register`), local history sync (`dhvaninet_history`), and auto-collapsing floating sidebar shell.
- **`context/AuthContext.jsx`**: Supabase Auth session context and Axios Bearer JWT interceptor.
- **`services/`**:
  - `api.js` — Backend API client (`/predict`, `/history`, `/species`, `/api/map/*`, `/api/hotspot/*`, `/api/species/*`, `/api/explore/*`)
  - `supabaseClient.js` — Supabase JS client initialization
  - `mockData.js` — Species reference metadata & badge/ecology lookup helpers
- **`components/`**:
  - `IdentificationView.jsx` / `FileUpload.jsx` / `AudioPlayer.jsx` / `PredictionCard.jsx` / `SpectrogramView.jsx` / `TopPredictions.jsx` — Audio upload/recording, waveform playback, ConvNeXt + prototype breakdown, spectrogram visualization, and embedded range preview
  - `Dashboard.jsx` — Collapsible **Acoustic Overview**, Birder's Journal with photo-first expandable species cards, **Grid / Table** layout toggle, per-species & Clear All removal, Field Milestones, and Chart.js telemetry
  - `MapView.jsx` / `HotspotPopupCard.jsx` / `HotspotModal.jsx` — Interactive MapTiler WebGL map with 8-tier eBird hotspots, species checklists, fuzzy species search, and GBIF range heatmaps
  - `Explorer.jsx` — Minimalist **AvianAI** chat with bird photo upload/drag-and-drop/`Ctrl+V` paste and rich species cards
  - `History.jsx`, `Sidebar.jsx`, `SettingsModal.jsx`, `Login.jsx`, `Register.jsx` — Archive, collapsible navigation dock, colormap/fusion weight preferences, and authentication
