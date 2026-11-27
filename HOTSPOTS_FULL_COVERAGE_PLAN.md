# 🗺️ DhvaniNet — Full eBird Hotspots Network & Inspection Popup Architecture Plan

> **File:** `HOTSPOTS_FULL_COVERAGE_PLAN.md`  
> **Target:** React 19 + MapTiler / MapLibre GL · Flask + Python · eBird API & Hotspots Dataset  
> **Status:** Implementation Plan  

---

## 📌 1. Executive Summary & Problem Analysis

In our initial prototype, the map displayed only **7 hardcoded amber pins** in Bangalore because `EBIRD_API_KEY` was empty (`your-ebird-api-key`) in `backend/.env`, causing the backend to fall back to a minimal 7-item array.

In reality, as shown in the user's screenshots:
1. **Image 1 (Regional Coverage & Density):** There are **hundreds of active eBird hotspots** across Bengaluru Urban, Bengaluru Rural, Hoskote, Nelamangala, Anekal, Ramanagara, Bidadi, and surrounding lakes/sanctuaries.
2. **Image 1 (Color Spectrum):** Pins are not all amber. They are color-coded based on total species richness from Blue (<50 species) to Green, Yellow, Amber, Orange, and Red (400+ species).
3. **Image 2 (Interactive Hotspot Popup):** Clicking any hotspot pin (such as *Ulsoor Kere*) displays a popup card featuring:
   - Hotspot Name (*Ulsoor Kere*)
   - Subnational region (*Bengaluru Urban, IN-KA*)
   - Observation timeframe (*Year-round, All years*)
   - High-visibility counters: **120 Species** (green) and **243 Checklists** (gray)
   - Links: *Directions* (Google Maps routing)
   - Buttons: *Submit data* & *View Details* (which opens the checklist of spotted species)

---

## 🏗️ 2. Architectural Data Flow

```mermaid
flowchart TD
    subgraph Data Sources
        EBirdLive["Live eBird API (/v2/ref/hotspot/IN-KA or /geo)"]
        LocalBundle["Bundled Bangalore Hotspot DB (150+ locations)"]
    end

    subgraph Backend Routing
        EBirdLive -->|If EBIRD_API_KEY valid| Endpoint["GET /api/map/hotspots"]
        LocalBundle -->|Zero-Key Out-of-the-Box Fallback| Endpoint
    end

    subgraph MapLibre GL Rendering
        Endpoint --> MapGeoJSON["GeoJSON FeatureCollection"]
        MapGeoJSON --> ColorPalette["MapLibre Step Expression (8 Color Tiers)"]
        ColorPalette --> RenderPins["Render Hundreds of Color-Coded Pins (Image 1)"]
    end

    subgraph User Interaction Flow
        RenderPins -->|Click Hotspot Pin| MarkerPopup["HotspotPopupCard.jsx (Image 2)"]
        MarkerPopup -->|"View Details"| SideDrawer["HotspotModal.jsx (Sightings Checklist)"]
        SideDrawer -->|Select Species| SpeciesDetailCard["Species Bio, Audio & GBIF Range Map"]
    end
```

---

## 🛠️ 3. Concrete Implementation Steps

### Step 1: Construct the Comprehensive Bengaluru Hotspots Database (`backend/data/ebird_hotspots_bangalore.json`)
Bundle an authentic dataset of 150+ official eBird hotspots covering:
- **Lakes & Wetlands:** Ulsoor Kere, Hebbal Lake, Kaikondrahalli Lake, Agara Lake, Saul Kere, Puttenahalli Lake, Madiwala Lake, Sankey Tank, Bellandur Lake, Varthur Lake, Jakkur Lake, Rachenahalli Lake, Kasavanahalli Lake, Hoskote Lake, Hessarghatta Lake, Muthanallur Lake, Manchinbele Dam, etc.
- **Sanctuaries & Green Spaces:** Lalbagh Botanical Garden, Cubbon Park, Bannerghatta National Park, Valley School / Kanakapura Road, Turahalli Forest, Doresanipalya Forest Research Station, GKVK Campus, Avalahalli Forest, Nandi Hills, etc.
- **Attributes per Entry:**
  ```json
  {
    "locId": "L2210459",
    "locName": "Ulsoor Kere",
    "subnational2Name": "Bengaluru Urban, IN-KA",
    "lat": 12.9818,
    "lng": 77.6212,
    "numSpeciesAllTime": 120,
    "numChecklistsAllTime": 243,
    "latestObsDt": "2026-11-26"
  }
  ```

---

### Step 2: Update Backend Service (`backend/app.py`)
1. In `GET /api/map/hotspots`:
   - If `EBIRD_API_KEY` is present and valid, fetch real-time hotspots from `https://api.ebird.org/v2/ref/hotspot/IN-KA` or `/v2/ref/hotspot/geo?lat={lat}&lng={lng}&dist={dist}`.
   - If `EBIRD_API_KEY` is not present, load the 150+ locations from `backend/data/ebird_hotspots_bangalore.json`, calculating distance to the map center.
   - Return all fields including `numChecklistsAllTime` and `subnational2Name`.

---

### Step 3: Implement eBird 8-Tier Color Expression on Map (`MapView.jsx`)
Replace the static amber color with eBird's official graduated color scale:
- `0 - 50`: Cyan (`#0ea5e9`)
- `50 - 100`: Green (`#22c55e`)
- `100 - 150`: Lime Green (`#84cc16`)
- `150 - 200`: Yellow (`#eab308`)
- `200 - 250`: Amber (`#f59e0b`)
- `250 - 300`: Deep Orange (`#ea580c`)
- `300 - 400`: Red (`#dc2626`)
- `400+`: Dark Crimson (`#991b1b`)

---

### Step 4: Build the Hotspot Quick Popup Card (`HotspotPopupCard.jsx` matching Image 2)
When any pin is clicked:
1. Open a card directly anchored over the pin.
2. Render:
   - Header: Hotspot Name (e.g. `Ulsoor Kere`)
   - Region: `Bengaluru Urban, IN-KA`
   - Subtitle: `Year-round, All years`
   - Stat 1: 🟢 **`120` Species**
   - Stat 2: 📋 **`243` Checklists**
   - Navigation link: `Directions` (launches Google Maps)
   - Action buttons:
     - `Submit data` (official eBird checklist link)
     - `View Details` (opens the full species checklist drawer)

---

### Step 5: Drill-down to Species & Range Map
Clicking **`View Details`** opens the drawer:
1. Search/filter recent species spotted at the hotspot.
2. Clicking a species displays verified photo, bio, audio call, and the **"Show Global Range Map"** button.
3. Toggling the range map overlays the GBIF occurrence density heatmap on the 2D world map.
