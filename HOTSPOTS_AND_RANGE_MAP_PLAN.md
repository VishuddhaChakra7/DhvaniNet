# 🗺️ DhvaniNet — Hotspots & Species Range Map Implementation Plan

> **File:** `HOTSPOTS_AND_RANGE_MAP_PLAN.md`  
> **Target Stack:** React 19 + MapTiler SDK (MapLibre GL) · Flask + Python · eBird API · GBIF Maps API · Wikimedia REST API  
> **Status:** Approved Architectural Specification  

---

## 📌 1. Overview & Problem Definition

In eBird, a **Hotspot** is an official, public birding destination (state parks, lakes, sanctuaries, wetlands) where multiple birders aggregate their checklists. 

Rather than showing scattered individual pins, mapping **Hotspots**:
1. **Aggregates Multi-Sightings:** One marker represents dozens to hundreds of species recorded at that public park/lake.
2. **Guarantees Public Legality:** Directs users only to public spaces where birding is legal.
3. **Solves the "Missing Range Map & Image" Need:** When a user selects a species from a hotspot's recent checklist, DhvaniNet pulls its verified photo from Wikimedia Commons, an audio sample from the prototype library, and an interactive **Global Occurrence & Range Heatmap** powered by the open GBIF Maps raster tile service.

---

## 🏗️ 2. Architectural Data Flow

```mermaid
flowchart TD
    User([User opens Map in Bangalore / any City]) --> QueryHotspots[Backend: GET /api/map/hotspots]
    QueryHotspots --> eBirdHotspots[eBird API: /v2/ref/hotspot/geo?lat&lng&dist]
    QueryHotspots --> RegionalHotspotCache[Curated Regional Fallback Registry]
    
    eBirdHotspots --> HotspotPins[Map: Render Amber Flame Pins 🔥]
    RegionalHotspotCache --> HotspotPins
    
    HotspotPins -->|User clicks Hotspot Pin| FetchObservations[Backend: GET /api/hotspot/:locId/sightings]
    FetchObservations --> eBirdLocSightings[eBird API: /v2/data/obs/:locId/recent]
    FetchObservations --> HotspotDrawer[Hotspot Drawer: List of All Species Seen Here]
    
    HotspotDrawer -->|User clicks any Species| OpenSpeciesCard[Species Detail Card + Range Heatmap]
    OpenSpeciesCard --> WikiPhoto[Wikimedia REST API: High-Res Photo & Summary]
    OpenSpeciesCard --> GBIFRangeTiles[GBIF Occurrence Density Tile Layer: /v2/map/occurrence/density/{z}/{x}/{y}]
```

---

## 🛠️ 3. Component & Endpoint Breakdown

### A. Backend Endpoints (`backend/app.py`)

#### 1. `GET /api/map/hotspots`
- **Query Parameters:** `lat`, `lng`, `dist` (default `50`), `back` (default `14`).
- **Data Source:** `https://api.ebird.org/v2/ref/hotspot/geo` using `x-ebirdapitoken`.
- **Zero-Key Fallback:** If `EBIRD_API_KEY` is not configured, provides a curated dictionary of major regional hotspots (e.g., Bangalore's *Lalbagh Botanical Garden*, *Hebbal Lake*, *Bannerghatta*, *Kaikondrahalli Lake*, Delhi's *Okhla Bird Sanctuary*, NYC's *Central Park Ramble*, etc.).
- **Response Format:**
  ```json
  {
    "success": true,
    "hotspots": [
      {
        "locId": "L1023912",
        "locName": "Lalbagh Botanical Garden",
        "lat": 12.9507,
        "lng": 77.5848,
        "numSpeciesAllTime": 184,
        "latestObsDt": "2026-11-16"
      }
    ]
  }
  ```

#### 2. `GET /api/hotspot/<loc_id>/sightings`
- **Query Parameters:** `back` (default `14`).
- **Data Source:** `https://api.ebird.org/v2/data/obs/{loc_id}/recent`
- **Returns:** All bird species seen at that hotspot in the past 14–30 days, sorted by observation count and recency.

#### 3. `GET /api/species/range-info`
- **Query Parameters:** `name` or `species_code`.
- **Data Source:** Matches scientific name against `https://api.gbif.org/v1/species/match`.
- **Returns:**
  - `taxonKey`: GBIF taxon ID for the species.
  - `range_tile_url`: `https://api.gbif.org/v2/map/occurrence/density/{z}/{x}/{y}@1x.png?taxonKey={taxonKey}&style=orangeHeat.point`
  - `thumbnail`: High-res photo from Wikimedia REST summary API.
  - `bio`: Concise species habitat & biological summary.

---

### B. Frontend Architecture (`frontend/Dhvaninet`)

#### 1. Hotspot Map Layer (`MapView.jsx`)
- **Toggle Button:** `"🔥 Hotspots"` added to the top action bar alongside `"📍 Sightings"` and `"👁️ My Detections"`.
- **Visual Marker:** Amber/flame pins with badge numbers indicating total species observed.
- **Clustering:** Automatically clusters at broad zoom levels and expands into individual sanctuaries when zoomed in.

#### 2. Multi-Sighting Checklist Drawer (`HotspotModal.jsx`)
- Slides open from the side or center upon clicking a Hotspot pin.
- **Header:** Hotspot Name, Coordinates, and Total Species on Record.
- **Searchable Checklist:** Filter recent birds seen at this location with observation count (`howMany`) and timestamps.
- One-click link to official eBird checklist/hotspot page.

#### 3. Species Detail Card & Range Map Overlay
- Clicking any bird in the hotspot list displays:
  - 📸 High-res verified bird image.
  - 🔬 Scientific classification, habitat, and diet.
  - 🔊 Prototype audio player if available in the model library.
  - 💬 **"Ask AvianAI"** button to jump directly into conversational chat.
  - 🗺️ **"Show Global Range Map"** toggle: Overlays the GBIF density tile layer on the 2D map, highlighting worldwide migration corridors and breeding regions.

---

## 📅 4. Implementation Phasing

1. **Phase 1: Backend Gateway (`backend/app.py`)**
   - Add `/api/map/hotspots`, `/api/hotspot/<loc_id>/sightings`, and `/api/species/range-info`.
   - Test queries for Bangalore, Delhi, and global coordinates.
2. **Phase 2: Hotspot Markers & Toggle (`MapView.jsx` & `MapView.css`)**
   - Add flame marker styling and GeoJSON layer for hotspots.
   - Wire click handler to trigger the checklist modal.
3. **Phase 3: Checklist Drawer & Species Card (`HotspotModal.jsx`)**
   - Build responsive modal for hotspot checklists with search filter and Wikipedia enrichment.
4. **Phase 4: Dynamic Range Heatmap Layer**
   - Add XYZ raster tile source to MapTiler map when a species range is inspected.
   - Verify smooth toggle on/off.
