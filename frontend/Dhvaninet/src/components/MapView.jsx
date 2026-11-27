import React, { useState, useEffect, useRef } from 'react';
import * as maptilersdk from '@maptiler/sdk';
import '@maptiler/sdk/dist/maptiler-sdk.css';
import { 
  MapPin, 
  Navigation, 
  Eye, 
  EyeOff, 
  Calendar, 
  RotateCw, 
  Search, 
  Radio, 
  ExternalLink,
  ChevronDown,
  Flame,
  Globe,
  Layers
} from 'lucide-react';
import { 
  getMapSightings, 
  getMapHotspots, 
  getSpeciesImage, 
  getSpeciesList 
} from '../services/api';
import HotspotModal from './HotspotModal';
import HotspotPopupCard from './HotspotPopupCard';
import './MapView.css';

// Default initial location: Bangalore, India (or Central Park NYC fallback)
const DEFAULT_CENTER = { lat: 12.9716, lng: 77.5946 };

const MapView = ({ species, standalone = false }) => {
  const mapContainer = useRef(null);
  const mapInstance = useRef(null);
  const mapLoadedRef = useRef(false);
  const sightingsDataRef = useRef([]);

  // Clean, intuitive state
  const [center, setCenter] = useState(DEFAULT_CENTER);
  const [radiusKm, setRadiusKm] = useState(50);
  const [daysBack, setDaysBack] = useState(14);
  const [selectedSpecies, setSelectedSpecies] = useState(species?.code || '');
  const [speciesSearchQuery, setSpeciesSearchQuery] = useState(species?.name || '');
  
  // Layer visibility toggles
  const [showSightings, setShowSightings] = useState(true);
  const [showHotspots, setShowHotspots] = useState(true);
  const [showUserDetections, setShowUserDetections] = useState(true);
  
  // Data states
  const [isLoading, setIsLoading] = useState(false);
  const [sightings, setSightings] = useState([]);
  const [hotspots, setHotspots] = useState([]);
  const [userDetections, setUserDetections] = useState([]);
  const [speciesList, setSpeciesList] = useState([]);
  const [filteredSpeciesList, setFilteredSpeciesList] = useState([]);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  
  // Modals & Active Selections
  const [activePopupData, setActivePopupData] = useState(null);
  const [activeHotspot, setActiveHotspot] = useState(null);
  const [selectedHotspotPopup, setSelectedHotspotPopup] = useState(null);
  const [activeRangeSpecies, setActiveRangeSpecies] = useState(null);
  const [showScaleLegend, setShowScaleLegend] = useState(true);

  // 1. Fetch species taxonomy for autocomplete
  useEffect(() => {
    getSpeciesList()
      .then(data => {
        if (Array.isArray(data)) setSpeciesList(data);
      })
      .catch(err => console.warn("Could not fetch species list:", err));
  }, []);

  // Sync prop changes when user navigates from PredictionCard
  useEffect(() => {
    if (species?.name) {
      setSelectedSpecies(species.code || species.name);
      setSpeciesSearchQuery(species.name);
    }
  }, [species]);

  // Keep sightingsDataRef in sync for click lookups
  useEffect(() => {
    sightingsDataRef.current = [...sightings, ...userDetections];
  }, [sightings, userDetections]);

  // Helper to push GeoJSON data into the WebGL map layer safely
  const updateSightingsSource = (allSightings, allUserDetections, sightingsVisible, userLayerVisible) => {
    if (!mapInstance.current || !mapLoadedRef.current) return;
    const map = mapInstance.current;
    const source = map.getSource && map.getSource('bird-sightings');
    if (!source) return;

    const records = [
      ...(sightingsVisible ? allSightings : []),
      ...(userLayerVisible ? allUserDetections : [])
    ];

    const geojsonData = {
      type: 'FeatureCollection',
      features: records.map(item => ({
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: [item.lng, item.lat]
        },
        properties: {
          id: item.id,
          species_name: item.species_name,
          sci_name: item.sci_name || '',
          species_code: item.species_code || '',
          locName: item.locName || '',
          howMany: item.howMany || 1,
          obsDt: item.obsDt || '',
          subId: item.subId || '',
          confidence: item.confidence || null,
          filename: item.filename || null,
          source: item.source || 'ebird',
          thumbnail: item.thumbnail || null
        }
      }))
    };

    source.setData(geojsonData);
  };

  // Helper to push Hotspots GeoJSON data
  const updateHotspotsSource = (allHotspots, hotspotsVisible) => {
    if (!mapInstance.current || !mapLoadedRef.current) return;
    const map = mapInstance.current;
    const source = map.getSource && map.getSource('ebird-hotspots');
    if (!source) return;

    const geojsonData = {
      type: 'FeatureCollection',
      features: (hotspotsVisible ? allHotspots : []).map(h => ({
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: [h.lng, h.lat]
        },
        properties: {
          locId: h.locId,
          locName: h.locName,
          subnational2Name: h.subnational2Name || 'Bengaluru Urban, IN-KA',
          numSpeciesAllTime: Number(h.numSpeciesAllTime) || 50,
          numChecklistsAllTime: Number(h.numChecklistsAllTime) || Math.round((Number(h.numSpeciesAllTime) || 50) * 2.2),
          latestObsDt: h.latestObsDt || 'Recent',
          lat: h.lat,
          lng: h.lng
        }
      }))
    };

    source.setData(geojsonData);
  };

  // Toggle Global Range Heatmap Layer
  const handleToggleRangeMap = (speciesDetail) => {
    if (!mapInstance.current || !mapLoadedRef.current) return;
    const map = mapInstance.current;

    // If already active on this species, remove it
    if (activeRangeSpecies?.taxon_key === speciesDetail.taxon_key) {
      if (map.getLayer('species-range-layer')) map.removeLayer('species-range-layer');
      if (map.getSource('species-range-source')) map.removeSource('species-range-source');
      setActiveRangeSpecies(null);
      return;
    }

    // Remove any previous range layer
    if (map.getLayer('species-range-layer')) map.removeLayer('species-range-layer');
    if (map.getSource('species-range-source')) map.removeSource('species-range-source');

    // Add new GBIF density raster tile source
    const tileUrl = speciesDetail.range_tile_url;
    map.addSource('species-range-source', {
      type: 'raster',
      tiles: [tileUrl],
      tileSize: 512
    });

    // Insert layer below clusters & pins
    map.addLayer({
      id: 'species-range-layer',
      type: 'raster',
      source: 'species-range-source',
      paint: {
        'raster-opacity': 0.75
      }
    }, 'hotspot-clusters');

    setActiveRangeSpecies(speciesDetail);
  };

  // 2. Initialize Clean 2D Map with WebGL GeoJSON layers
  useEffect(() => {
    if (!mapContainer.current) return;

    const apiKey = import.meta.env.VITE_MAPTILER_KEY || 'get_your_own_OpIi9ZULNHzrESv6T2vL';
    maptilersdk.config.apiKey = apiKey;

    const map = new maptilersdk.Map({
      container: mapContainer.current,
      style: maptilersdk.MapStyle.OUTDOOR,
      center: [center.lng, center.lat],
      zoom: 11,
      pitch: 0,
      bearing: 0,
      maxPitch: 0,
      terrain: false,
    });

    map.addControl(new maptilersdk.NavigationControl({ showCompass: true }), 'top-right');

    map.on('load', () => {
      mapLoadedRef.current = true;

      // -------------------------------------------------------------
      // Layer A: eBird Hotspots (Golden / Amber Flame Pins)
      // -------------------------------------------------------------
      map.addSource('ebird-hotspots', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
        cluster: true,
        clusterMaxZoom: 13,
        clusterRadius: 40
      });

      // Hotspot cluster circles
      map.addLayer({
        id: 'hotspot-clusters',
        type: 'circle',
        source: 'ebird-hotspots',
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': [
            'step',
            ['get', 'point_count'],
            '#22c55e',
            10, '#84cc16',
            25, '#eab308',
            50, '#ea580c',
            100, '#dc2626'
          ],
          'circle-radius': [
            'step',
            ['get', 'point_count'],
            18,
            10, 22,
            25, 26,
            50, 32
          ],
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#ffffff'
        }
      });

      map.addLayer({
        id: 'hotspot-cluster-count',
        type: 'symbol',
        source: 'ebird-hotspots',
        filter: ['has', 'point_count'],
        layout: {
          'text-field': '{point_count_abbreviated}',
          'text-size': 12,
          'text-font': ['DIN Offc Pro Bold', 'Arial Unicode MS Bold']
        },
        paint: {
          'text-color': '#ffffff'
        }
      });

      // Individual Hotspot Pin - Styled with eBird's 8-Tier Species Observed Spectrum
      map.addLayer({
        id: 'unclustered-hotspot',
        type: 'circle',
        source: 'ebird-hotspots',
        filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-color': [
            'step',
            ['get', 'numSpeciesAllTime'],
            '#0ea5e9', // 0-50 species (Cyan / Blue)
            50, '#22c55e', // 50-100 (Green)
            100, '#84cc16', // 100-150 (Lime Green, e.g. Ulsoor Kere = 120)
            150, '#eab308', // 150-200 (Yellow)
            200, '#f59e0b', // 200-250 (Amber)
            250, '#ea580c', // 250-300 (Deep Orange)
            300, '#dc2626', // 300-400 (Red)
            400, '#991b1b'  // 400+ (Dark Crimson)
          ],
          'circle-radius': [
            'interpolate', ['linear'], ['zoom'],
            8, 5,
            11, 8,
            14, 12,
            17, 16
          ],
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#ffffff'
        }
      });

      // Click on Hotspot cluster -> expand
      map.on('click', 'hotspot-clusters', async (e) => {
        const features = map.queryRenderedFeatures(e.point, { layers: ['hotspot-clusters'] });
        const clusterId = features[0].properties.cluster_id;
        const zoom = await map.getSource('ebird-hotspots').getClusterExpansionZoom(clusterId);
        map.easeTo({
          center: features[0].geometry.coordinates,
          zoom: Math.min(zoom + 0.5, 16),
          duration: 500
        });
      });

      // Click on Individual Hotspot -> Open Hotspot Quick Popup Card (Image 2)
      map.on('click', 'unclustered-hotspot', (e) => {
        if (!e.features || !e.features[0]) return;
        const props = e.features[0].properties;
        const coords = e.features[0].geometry.coordinates;
        setSelectedHotspotPopup({
          ...props,
          lat: coords[1],
          lng: coords[0]
        });
      });

      // -------------------------------------------------------------
      // Layer B: Regular Bird Sightings & Audio Recordings
      // -------------------------------------------------------------
      map.addSource('bird-sightings', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
        cluster: true,
        clusterMaxZoom: 14,
        clusterRadius: 50
      });

      map.addLayer({
        id: 'clusters',
        type: 'circle',
        source: 'bird-sightings',
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': [
            'step',
            ['get', 'point_count'],
            '#10b981',
            10, '#059669',
            25, '#0284c7',
            50, '#7c3aed'
          ],
          'circle-radius': [
            'step',
            ['get', 'point_count'],
            18,
            10, 24,
            25, 30,
            50, 36
          ],
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#ffffff'
        }
      });

      map.addLayer({
        id: 'cluster-count',
        type: 'symbol',
        source: 'bird-sightings',
        filter: ['has', 'point_count'],
        layout: {
          'text-field': '{point_count_abbreviated}',
          'text-size': 13,
          'text-font': ['DIN Offc Pro Bold', 'Arial Unicode MS Bold']
        },
        paint: {
          'text-color': '#ffffff'
        }
      });

      map.addLayer({
        id: 'unclustered-point',
        type: 'circle',
        source: 'bird-sightings',
        filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-color': [
            'case',
            ['==', ['get', 'source'], 'dhvaninet_user'],
            '#8b5cf6',
            '#10b981'
          ],
          'circle-radius': 8,
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#ffffff'
        }
      });

      map.on('click', 'clusters', async (e) => {
        const features = map.queryRenderedFeatures(e.point, { layers: ['clusters'] });
        const clusterId = features[0].properties.cluster_id;
        const zoom = await map.getSource('bird-sightings').getClusterExpansionZoom(clusterId);
        map.easeTo({
          center: features[0].geometry.coordinates,
          zoom: Math.min(zoom + 0.5, 17),
          duration: 500
        });
      });

      map.on('click', 'unclustered-point', async (e) => {
        if (!e.features || !e.features[0]) return;
        const props = e.features[0].properties;
        const coords = e.features[0].geometry.coordinates;

        let thumb = props.thumbnail || null;
        if (!thumb && props.species_name) {
          try {
            const imgData = await getSpeciesImage(props.species_name);
            if (imgData?.thumbnail) thumb = imgData.thumbnail;
          } catch (err) {
            console.warn(err);
          }
        }

        setActivePopupData({
          ...props,
          lat: coords[1],
          lng: coords[0],
          thumbnail: thumb,
          type: props.source === 'dhvaninet_user' ? 'user' : 'ebird'
        });
      });

      // Hover states
      ['clusters', 'unclustered-point', 'hotspot-clusters', 'unclustered-hotspot'].forEach(layer => {
        map.on('mouseenter', layer, () => { map.getCanvas().style.cursor = 'pointer'; });
        map.on('mouseleave', layer, () => { map.getCanvas().style.cursor = ''; });
      });

      // Initial synchronization
      if (sightingsDataRef.current.length > 0) {
        updateSightingsSource(sightings, userDetections, showSightings, showUserDetections);
      }
      if (hotspots.length > 0) {
        updateHotspotsSource(hotspots, showHotspots);
      }
    });

    map.on('moveend', () => {
      const c = map.getCenter();
      setCenter({ lat: c.lat, lng: c.lng });
    });

    mapInstance.current = map;

    return () => {
      mapLoadedRef.current = false;
      map.remove();
      mapInstance.current = null;
    };
  }, []);

  // 3. Fetch Sightings & Hotspots concurrently
  const loadMapData = async (targetLat = center.lat, targetLng = center.lng, radius = radiusKm, back = daysBack, spec = selectedSpecies) => {
    setIsLoading(true);
    try {
      const [sightingsRes, hotspotsRes] = await Promise.allSettled([
        getMapSightings(targetLat, targetLng, radius, back, spec),
        getMapHotspots(targetLat, targetLng, radius, back)
      ]);

      if (sightingsRes.status === 'fulfilled' && sightingsRes.value?.success) {
        const newSightings = sightingsRes.value.sightings || [];
        const newUserDetections = sightingsRes.value.user_detections || [];
        setSightings(newSightings);
        setUserDetections(newUserDetections);
        updateSightingsSource(newSightings, newUserDetections, showSightings, showUserDetections);
      }

      if (hotspotsRes.status === 'fulfilled' && hotspotsRes.value?.success) {
        const newHotspots = hotspotsRes.value.hotspots || [];
        setHotspots(newHotspots);
        updateHotspotsSource(newHotspots, showHotspots);
      }
    } catch (err) {
      console.error("Failed to load map feeds:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadMapData(center.lat, center.lng, radiusKm, daysBack, selectedSpecies);
  }, [center.lat, center.lng, radiusKm, daysBack, selectedSpecies]);

  // Sync layer toggle changes
  useEffect(() => {
    updateSightingsSource(sightings, userDetections, showSightings, showUserDetections);
  }, [sightings, userDetections, showSightings, showUserDetections]);

  useEffect(() => {
    updateHotspotsSource(hotspots, showHotspots);
  }, [hotspots, showHotspots]);

  // 4. Geolocation ("Locate Me" button)
  const handleLocateUser = () => {
    if (!navigator.geolocation) {
      alert("Geolocation is not supported by your browser");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const newCoords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setCenter(newCoords);
        if (mapInstance.current) {
          mapInstance.current.flyTo({
            center: [newCoords.lng, newCoords.lat],
            zoom: 12,
            pitch: 0,
            bearing: 0,
            duration: 1500
          });
        }
      },
      (err) => {
        console.warn("Geolocation denied or unavailable:", err.message);
        alert("Could not access your location. Using current map coordinates.");
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  // 5. Species Search Filter
  const handleSearchChange = (e) => {
    const q = e.target.value;
    setSpeciesSearchQuery(q);
    if (!q.trim()) {
      setFilteredSpeciesList([]);
      setIsSearchOpen(false);
      setSelectedSpecies('');
      return;
    }
    const matches = speciesList.filter(s => 
      s.name.toLowerCase().includes(q.toLowerCase()) || 
      s.code.toLowerCase().includes(q.toLowerCase())
    );
    setFilteredSpeciesList(matches.slice(0, 8));
    setIsSearchOpen(true);
  };

  const handleSelectSpecies = (sp) => {
    setSelectedSpecies(sp.name || sp.code);
    setSpeciesSearchQuery(sp.name);
    setIsSearchOpen(false);

    setTimeout(() => {
      if (sightings.length > 0 && mapInstance.current) {
        mapInstance.current.flyTo({
          center: [sightings[0].lng, sightings[0].lat],
          zoom: 11,
          pitch: 0,
          duration: 1600
        });
      }
    }, 400);
  };

  const handleQuickSearchSubmit = (e) => {
    if (e.key === 'Enter' && speciesSearchQuery.trim()) {
      setSelectedSpecies(speciesSearchQuery.trim());
      setIsSearchOpen(false);
    }
  };

  return (
    <div className={`avian-map-container ${standalone ? 'standalone' : ''}`}>
      {/* Clean, Streamlined Top Bar */}
      <div className="map-glass-controls card">
        {/* Search Bar */}
        <div className="map-search-row">
          <div className="map-search-input-wrapper">
            <Search size={18} className="map-search-icon" />
            <input 
              type="text" 
              placeholder="Search bird sightings (e.g. Barn Swallow, Bald Eagle, Robin)..." 
              value={speciesSearchQuery}
              onChange={handleSearchChange}
              onKeyDown={handleQuickSearchSubmit}
              onFocus={() => speciesSearchQuery && setIsSearchOpen(true)}
              className="map-search-input"
            />
            {speciesSearchQuery && (
              <button 
                className="clear-species-btn"
                title="Clear search"
                onClick={() => {
                  setSelectedSpecies('');
                  setSpeciesSearchQuery('');
                  setIsSearchOpen(false);
                }}
              >
                ✕
              </button>
            )}
          </div>

          {/* Autocomplete Dropdown */}
          {isSearchOpen && filteredSpeciesList.length > 0 && (
            <div className="species-autocomplete-dropdown">
              {filteredSpeciesList.map(sp => (
                <div 
                  key={sp.code} 
                  className="species-option"
                  onClick={() => handleSelectSpecies(sp)}
                >
                  <span className="species-option-name">{sp.name}</span>
                  <span className="species-option-code">{sp.code}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Filters & Actions Bar */}
        <div className="map-filters-row">
          {/* Radius selector */}
          <div className="filter-pill-group">
            <Radio size={14} className="pill-icon" />
            <span className="pill-label">Radius:</span>
            {[25, 50, 100, 250, 500].map(r => (
              <button 
                key={r}
                className={`filter-chip ${radiusKm === r ? 'active' : ''}`}
                onClick={() => setRadiusKm(r)}
              >
                {r}km
              </button>
            ))}
          </div>

          {/* Recency Selector */}
          <div className="filter-pill-group">
            <Calendar size={14} className="pill-icon" />
            <span className="pill-label">Period:</span>
            {[
              { label: 'Today', days: 1 },
              { label: '7 Days', days: 7 },
              { label: '30 Days', days: 30 }
            ].map(item => (
              <button 
                key={item.days}
                className={`filter-chip ${daysBack === item.days ? 'active' : ''}`}
                onClick={() => setDaysBack(item.days)}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Layer Quick Toggles */}
          <div className="map-action-buttons">
            {/* Hotspots Toggle */}
            <button 
              className={`action-btn hotspot-toggle-btn ${showHotspots ? 'btn-active-hotspot' : ''}`}
              onClick={() => setShowHotspots(!showHotspots)}
              title="Toggle public birding sanctuaries and lakes"
            >
              <Flame size={15} />
              <span>Hotspots ({hotspots.length})</span>
            </button>

            {/* Individual Sightings Toggle */}
            <button 
              className={`action-btn ${showSightings ? 'btn-active' : ''}`}
              onClick={() => setShowSightings(!showSightings)}
              title="Toggle individual bird observations"
            >
              {showSightings ? <Eye size={15} /> : <EyeOff size={15} />}
              <span>Sightings</span>
            </button>

            {/* Supabase User Recordings */}
            <button 
              className={`action-btn ${showUserDetections ? 'btn-active' : ''}`}
              onClick={() => setShowUserDetections(!showUserDetections)}
              title="Show / hide your personal audio recordings"
            >
              <Layers size={15} />
              <span>My Recordings</span>
            </button>

            {/* Locate Me */}
            <button 
              className="action-btn"
              onClick={handleLocateUser}
              title="Jump to current location"
            >
              <Navigation size={15} />
              <span>Locate Me</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2D Map Viewport */}
      <div ref={mapContainer} className="maptiler-map-viewport" />

      {/* Floating Info & Status Footer */}
      <div className="map-legend-overlay">
        {showHotspots && (
          <div className="legend-item">
            <span className="legend-dot hotspot-dot"></span>
            <span>Hotspots ({hotspots.length})</span>
          </div>
        )}
        {showSightings && (
          <div className="legend-item">
            <span className="legend-dot ebird-dot"></span>
            <span>Sightings ({sightings.length})</span>
          </div>
        )}
        {showUserDetections && (
          <div className="legend-item">
            <span className="legend-dot user-dot"></span>
            <span>Recordings ({userDetections.length})</span>
          </div>
        )}
        {activeRangeSpecies && (
          <div className="legend-item range-active-badge">
            <Globe size={12} />
            <span>Range Map: {activeRangeSpecies.name}</span>
          </div>
        )}
        {isLoading && (
          <div className="map-loading-indicator">
            <RotateCw size={13} className="spinning" />
            <span>Scanning observations...</span>
          </div>
        )}
      </div>

      {/* eBird Species Observed Color Ramp Legend (Matching Image 1) */}
      {showHotspots && (
        <div className={`ebird-scale-legend ${showScaleLegend ? 'open' : 'collapsed'}`}>
          <div className="scale-legend-header" onClick={() => setShowScaleLegend(!showScaleLegend)}>
            <span className="scale-title">SPECIES OBSERVED</span>
            <span className="scale-toggle">{showScaleLegend ? '▾' : '▸'}</span>
          </div>
          {showScaleLegend && (
            <div className="scale-gradient-list">
              <div className="scale-item"><span className="scale-swatch" style={{ background: '#991b1b' }}></span><span>300+</span></div>
              <div className="scale-item"><span className="scale-swatch" style={{ background: '#ea580c' }}></span><span>250 - 300</span></div>
              <div className="scale-item"><span className="scale-swatch" style={{ background: '#f59e0b' }}></span><span>200 - 250</span></div>
              <div className="scale-item"><span className="scale-swatch" style={{ background: '#eab308' }}></span><span>150 - 200</span></div>
              <div className="scale-item"><span className="scale-swatch" style={{ background: '#84cc16' }}></span><span>100 - 150</span></div>
              <div className="scale-item"><span className="scale-swatch" style={{ background: '#22c55e' }}></span><span>50 - 100</span></div>
              <div className="scale-item"><span className="scale-swatch" style={{ background: '#0ea5e9' }}></span><span>0 - 50</span></div>
            </div>
          )}
        </div>
      )}

      {/* Hotspot Quick Inspection Card (Matches eBird Image 2) */}
      {selectedHotspotPopup && !activeHotspot && (
        <div className="hotspot-popup-backdrop" onClick={() => setSelectedHotspotPopup(null)}>
          <HotspotPopupCard 
            hotspot={selectedHotspotPopup}
            onClose={() => setSelectedHotspotPopup(null)}
            onViewDetails={(spot) => {
              setSelectedHotspotPopup(null);
              setActiveHotspot(spot);
            }}
          />
        </div>
      )}

      {/* Hotspot Multi-Sighting Checklist Drawer */}
      {activeHotspot && (
        <HotspotModal 
          hotspot={activeHotspot}
          onClose={() => setActiveHotspot(null)}
          onToggleRangeMap={handleToggleRangeMap}
          activeRangeSpecies={activeRangeSpecies}
        />
      )}

      {/* Single Observation Card Popup */}
      {activePopupData && !activeHotspot && (
        <div className="observation-modal-backdrop" onClick={() => setActivePopupData(null)}>
          <div className="observation-detail-card" onClick={e => e.stopPropagation()}>
            <button className="close-popup-btn" onClick={() => setActivePopupData(null)}>✕</button>

            {activePopupData.thumbnail && (
              <div className="popup-image-header">
                <img src={activePopupData.thumbnail} alt={activePopupData.species_name} />
                <div className="popup-image-badge">
                  {activePopupData.type === 'user' 
                    ? 'DhvaniNet Audio Match' 
                    : 'Field Bird Sighting'}
                </div>
              </div>
            )}

            <div className="popup-body">
              <div className="popup-title-area">
                <h3 className="popup-species-name">{activePopupData.species_name}</h3>
                {activePopupData.sci_name && <p className="popup-sci-name">{activePopupData.sci_name}</p>}
              </div>

              <div className="popup-meta-grid">
                <div className="meta-box">
                  <span className="meta-label">Location</span>
                  <span className="meta-val">
                    {activePopupData.locName || `${activePopupData.lat.toFixed(4)}, ${activePopupData.lng.toFixed(4)}`}
                  </span>
                </div>
                
                {activePopupData.type !== 'user' ? (
                  <>
                    <div className="meta-box">
                      <span className="meta-label">Birds Observed</span>
                      <span className="meta-val highlight">{activePopupData.howMany} individual(s)</span>
                    </div>
                    <div className="meta-box">
                      <span className="meta-label">Date</span>
                      <span className="meta-val">{activePopupData.obsDt || 'Recent'}</span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="meta-box">
                      <span className="meta-label">Confidence</span>
                      <span className="meta-val highlight">{activePopupData.confidence}%</span>
                    </div>
                    <div className="meta-box">
                      <span className="meta-label">Audio File</span>
                      <span className="meta-val">{activePopupData.filename}</span>
                    </div>
                  </>
                )}
              </div>

              {activePopupData.subId && (
                <a 
                  href={`https://ebird.org/checklist/${activePopupData.subId}`} 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="ebird-checklist-link"
                >
                  <span>View Official Checklist on eBird</span>
                  <ExternalLink size={14} />
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default MapView;
