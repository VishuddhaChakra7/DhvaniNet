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
  Layers,
  X,
  SlidersHorizontal,
  RotateCcw,
  Sparkles
} from 'lucide-react';
import { 
  getMapSightings, 
  getMapHotspots, 
  getSpeciesImage, 
  getSpeciesList,
  getSpeciesRangeInfo
} from '../services/api';
import HotspotModal from './HotspotModal';
import './MapView.css';

// Levenshtein distance for fuzzy autocorrect search
const levenshtein = (a, b) => {
  if (!a) return b ? b.length : 0;
  if (!b) return a.length;
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > 3) return 99;
  const row = Array.from({ length: lb + 1 }, (_, i) => i);
  for (let i = 1; i <= la; i++) {
    let prev = i - 1;
    row[0] = i;
    for (let j = 1; j <= lb; j++) {
      const cur = row[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + cost);
      prev = cur;
    }
  }
  return row[lb];
};

// Fast fuzzy matching with typo tolerance & autocorrect suggestions
const fuzzySearchSpecies = (query, list) => {
  if (!query || !query.trim()) return [];
  const q = query.trim().toLowerCase();
  const qClean = q.replace(/[^a-z0-9]/g, '');
  if (!qClean) return [];

  const results = [];

  for (let i = 0; i < list.length; i++) {
    const sp = list[i];
    const common = (sp.name || '').toLowerCase();
    const sci = (sp.sci_name || '').toLowerCase();
    const commonClean = common.replace(/[^a-z0-9]/g, '');
    const sciClean = sci.replace(/[^a-z0-9]/g, '');

    let score = 0;
    let matchType = 'exact';
    let suggestedCorrection = null;

    if (common === q || sci === q) {
      score = 1000;
      matchType = 'exact';
    } else if (common.startsWith(q) || sci.startsWith(q)) {
      score = 800;
      matchType = 'prefix';
    } else if (
      common.split(/[\s-]+/).some(w => w.startsWith(q)) || 
      sci.split(/[\s-]+/).some(w => w.startsWith(q))
    ) {
      score = 650;
      matchType = 'word-prefix';
    } else if (common.includes(q) || sci.includes(q)) {
      score = 500;
      matchType = 'substring';
    } else if (commonClean.includes(qClean) || sciClean.includes(qClean)) {
      score = 400;
      matchType = 'clean-substring';
    } else if (q.length >= 3) {
      const words = [...common.split(/[\s-]+/), ...sci.split(/[\s-]+/)];
      let bestDist = 99;
      let matchedWord = '';

      for (const w of words) {
        if (Math.abs(w.length - q.length) <= 2) {
          const d = levenshtein(q, w);
          if (d < bestDist) {
            bestDist = d;
            matchedWord = w;
          }
        }
      }

      if (bestDist === 1) {
        score = 300;
        matchType = 'autocorrect';
        suggestedCorrection = matchedWord;
      } else if (bestDist === 2 && q.length >= 5) {
        score = 200;
        matchType = 'autocorrect';
        suggestedCorrection = matchedWord;
      } else {
        let qi = 0;
        for (let c = 0; c < commonClean.length && qi < qClean.length; c++) {
          if (commonClean[c] === qClean[qi]) qi++;
        }
        if (qi === qClean.length && qClean.length >= 4) {
          score = 150;
          matchType = 'fuzzy';
        }
      }
    }

    if (score > 0) {
      results.push({ ...sp, score, matchType, suggestedCorrection });
    }
  }

  results.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return results.slice(0, 8);
};

// Default initial location: Bangalore, India
const DEFAULT_CENTER = { lat: 12.9716, lng: 77.5946 };

const MapView = ({ species, autoShowRange = false, standalone = false }) => {
  const mapContainer = useRef(null);
  const mapInstance = useRef(null);
  const mapLoadedRef = useRef(false);
  const sightingsDataRef = useRef([]);

  const initialRangeMode = Boolean(autoShowRange || species?.showRange);

  // Clean, intuitive state
  const [center, setCenter] = useState(DEFAULT_CENTER);
  const [radiusKm, setRadiusKm] = useState(50);
  const [daysBack, setDaysBack] = useState(14);
  const [selectedSpecies, setSelectedSpecies] = useState(species?.code || species?.name || '');
  const [selectedSpeciesName, setSelectedSpeciesName] = useState(species?.name || '');
  const [selectedSciName, setSelectedSciName] = useState(species?.scientific_name || species?.sci_name || '');
  const [speciesSearchQuery, setSpeciesSearchQuery] = useState(species?.name || '');
  
  // Layer visibility toggles (hide generic regional hotspots by default in dedicated range mode)
  const [showSightings, setShowSightings] = useState(true);
  const [showHotspots, setShowHotspots] = useState(!initialRangeMode);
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
  const [activeRangeSpecies, setActiveRangeSpecies] = useState(null);
  const [rangeMapVisible, setRangeMapVisible] = useState(true);

  // Filter dropdown state & outside click tracking
  const [isFilterDropdownOpen, setIsFilterDropdownOpen] = useState(false);
  const searchContainerRef = useRef(null);
  const filterDropdownRef = useRef(null);

  // 1. Fetch species taxonomy for autocomplete
  useEffect(() => {
    getSpeciesList()
      .then(data => {
        if (Array.isArray(data)) setSpeciesList(data);
      })
      .catch(err => console.warn("Could not fetch species list:", err));
  }, []);

  // Sync prop changes and auto-load range map if requested
  useEffect(() => {
    if (!species?.name && !species?.code) return;

    const spName = species.name || species.species_name || '';
    const spSci = species.scientific_name || species.sci_name || '';
    const spCode = species.code || species.species_code || '';
    const shouldShowRange = Boolean(autoShowRange || species?.showRange);

    setSelectedSpecies(spCode || spName);
    setSelectedSpeciesName(spName);
    setSelectedSciName(spSci);
    setSpeciesSearchQuery(spName);

    if (shouldShowRange) {
      setShowHotspots(false);
      let isMounted = true;
      let timerId = null;

      getSpeciesRangeInfo(spName, spSci, spCode)
        .then(data => {
          if (isMounted && data?.success && data?.range_tile_url) {
            const checkMapReady = () => {
              if (!isMounted) return;
              if (mapInstance.current && mapLoadedRef.current) {
                activateRangeMap(data, { fitMap: true });
              } else {
                timerId = setTimeout(checkMapReady, 200);
              }
            };
            checkMapReady();
          }
        })
        .catch(err => console.warn("Failed to auto-display range map:", err));

      return () => { 
        isMounted = false; 
        if (timerId) clearTimeout(timerId);
      };
    }
  }, [species, autoShowRange]);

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
          subnational2Name: h.subnational2Name || '',
          numSpeciesAllTime: h.numSpeciesAllTime || 0,
          numChecklistsAllTime: h.numChecklistsAllTime ?? null,
          obsCount: h.obsCount ?? null,
          latestObsDt: h.latestObsDt || 'Recent',
          source: h.source || '',
          lat: h.lat,
          lng: h.lng
        }
      }))
    };

    source.setData(geojsonData);
  };

  // Always activate / replace Global Range Heatmap Layer (safe for StrictMode & auto-load)
  const activateRangeMap = (speciesDetail, { fitMap = true } = {}) => {
    if (!mapInstance.current || !mapLoadedRef.current || !speciesDetail) return;
    const map = mapInstance.current;

    if (map.getLayer('species-range-layer')) map.removeLayer('species-range-layer');
    if (map.getSource('species-range-source')) map.removeSource('species-range-source');

    const tileUrl = speciesDetail.range_tile_url;
    if (!tileUrl) return;

    map.addSource('species-range-source', {
      type: 'raster',
      tiles: [tileUrl],
      tileSize: 512
    });

    const beforeLayerId = map.getLayer('hotspot-clusters') ? 'hotspot-clusters' : undefined;
    map.addLayer({
      id: 'species-range-layer',
      type: 'raster',
      source: 'species-range-source',
      layout: {
        'visibility': 'visible'
      },
      paint: {
        'raster-opacity': 0.78
      }
    }, beforeLayerId);

    setActiveRangeSpecies(speciesDetail);
    setRangeMapVisible(true);

    if (fitMap) {
      if (Array.isArray(speciesDetail.bounds) && speciesDetail.bounds.length === 2) {
        try {
          map.fitBounds(speciesDetail.bounds, {
            padding: standalone ? 50 : 28,
            maxZoom: 4.5,
            duration: 950
          });
        } catch (fitErr) {
          map.flyTo({ center: [15, 15], zoom: 1.5, pitch: 0, duration: 950 });
        }
      } else {
        map.flyTo({ center: [15, 15], zoom: 1.5, pitch: 0, duration: 950 });
      }
    }
  };

  // Toggle Global Range Heatmap Layer (for interactive toggle buttons like HotspotModal)
  const handleToggleRangeMap = (speciesDetail) => {
    if (!mapInstance.current || !mapLoadedRef.current || !speciesDetail) return;
    const map = mapInstance.current;

    const isSameSpecies = Boolean(
      (speciesDetail.taxon_key && activeRangeSpecies?.taxon_key === speciesDetail.taxon_key) ||
      (speciesDetail.name && (activeRangeSpecies?.common_name || activeRangeSpecies?.name)?.toLowerCase() === (speciesDetail.common_name || speciesDetail.name)?.toLowerCase()) ||
      (speciesDetail.scientific_name && activeRangeSpecies?.scientific_name?.toLowerCase() === speciesDetail.scientific_name?.toLowerCase())
    );

    if (isSameSpecies) {
      if (map.getLayer('species-range-layer')) map.removeLayer('species-range-layer');
      if (map.getSource('species-range-source')) map.removeSource('species-range-source');
      setActiveRangeSpecies(null);
      setRangeMapVisible(true);
      return;
    }

    activateRangeMap(speciesDetail, { fitMap: true });
  };

  // 1-Click Hide/Show Toggle on the Active Range Map Layer
  const handleToggleRangeVisibility = () => {
    if (!mapInstance.current || !mapLoadedRef.current || !activeRangeSpecies) return;
    const map = mapInstance.current;
    if (!map.getLayer('species-range-layer')) return;
    const currentVis = map.getLayoutProperty('species-range-layer', 'visibility') || 'visible';
    const nextVis = currentVis === 'visible' ? 'none' : 'visible';
    map.setLayoutProperty('species-range-layer', 'visibility', nextVis);
    setRangeMapVisible(nextVis === 'visible');
  };

  // 1-Click Dismiss / Clear Range Map Layer
  const handleClearRangeMap = () => {
    if (!mapInstance.current || !mapLoadedRef.current) return;
    const map = mapInstance.current;
    if (map.getLayer('species-range-layer')) map.removeLayer('species-range-layer');
    if (map.getSource('species-range-source')) map.removeSource('species-range-source');
    setActiveRangeSpecies(null);
    setRangeMapVisible(true);
    setShowHotspots(true);
  };

  // 2. Initialize Clean 2D Map with WebGL GeoJSON layers
  useEffect(() => {
    if (!mapContainer.current) return;

    const apiKey = import.meta.env.VITE_MAPTILER_KEY || 'get_your_own_OpIi9ZULNHzrESv6T2vL';
    maptilersdk.config.apiKey = apiKey;

    const map = new maptilersdk.Map({
      container: mapContainer.current,
      style: maptilersdk.MapStyle.OUTDOOR_V2 || maptilersdk.MapStyle.OUTDOOR || 'outdoor-v2',
      center: [center.lng, center.lat],
      zoom: 11,
      pitch: 0,
      bearing: 0,
      maxPitch: 0,
      terrain: false,
      navigationControl: 'top-right',
      geolocateControl: false,
    });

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
          'circle-color': '#f59e0b', // warm amber for hotspots
          'circle-radius': 22,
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
          'text-field': '🔥 {point_count_abbreviated}',
          'text-size': 12,
          'text-font': ['DIN Offc Pro Bold', 'Arial Unicode MS Bold']
        },
        paint: {
          'text-color': '#ffffff'
        }
      });

      // Individual Hotspot Pin — eBird 8-tier species richness spectrum
      map.addLayer({
        id: 'unclustered-hotspot',
        type: 'circle',
        source: 'ebird-hotspots',
        filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-color': [
            'step',
            ['coalesce', ['get', 'numSpeciesAllTime'], 0],
            '#0ea5e9',
            50, '#22c55e',
            100, '#16a34a',
            150, '#eab308',
            200, '#f59e0b',
            250, '#ea580c',
            300, '#dc2626',
            400, '#991b1b'
          ],
          'circle-radius': 11,
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#ffffff'
        }
      });

      map.addLayer({
        id: 'hotspot-icon-label',
        type: 'symbol',
        source: 'ebird-hotspots',
        filter: ['!', ['has', 'point_count']],
        layout: {
          'text-field': '🔥',
          'text-size': 11,
          'text-allow-overlap': true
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

      // Click on Individual Hotspot -> Open Hotspot Drawer
      map.on('click', 'unclustered-hotspot', (e) => {
        if (!e.features || !e.features[0]) return;
        const props = e.features[0].properties;
        const coords = e.features[0].geometry.coordinates;
        setActiveHotspot({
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
  const loadMapData = async (
    targetLat = center.lat,
    targetLng = center.lng,
    radius = radiusKm,
    back = daysBack,
    spec = selectedSpecies,
    spName = selectedSpeciesName,
    sciName = selectedSciName
  ) => {
    setIsLoading(true);
    try {
      const [sightingsRes, hotspotsRes] = await Promise.allSettled([
        getMapSightings(targetLat, targetLng, radius, back, spec, spName, sciName),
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
    loadMapData(center.lat, center.lng, radiusKm, daysBack, selectedSpecies, selectedSpeciesName, selectedSciName);
  }, [radiusKm, daysBack, selectedSpecies, selectedSpeciesName, selectedSciName]);

  useEffect(() => {
    if (!selectedSpecies && !activeRangeSpecies) {
      loadMapData(center.lat, center.lng, radiusKm, daysBack, '', '', '');
    }
  }, [center.lat, center.lng]);

  // Sync layer toggle changes
  useEffect(() => {
    updateSightingsSource(sightings, userDetections, showSightings, showUserDetections);
  }, [sightings, userDetections, showSightings, showUserDetections]);

  useEffect(() => {
    updateHotspotsSource(hotspots, showHotspots);
  }, [hotspots, showHotspots]);

  // Close dropdowns on outside click
  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target)) {
        setIsSearchOpen(false);
      }
      if (
        filterDropdownRef.current && 
        !filterDropdownRef.current.contains(e.target) && 
        !e.target.closest('.minimal-filter-btn')
      ) {
        setIsFilterDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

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

  // 5. Improved Species Search with Autocorrect / Fuzzy matching
  const handleSearchChange = (e) => {
    const q = e.target.value;
    setSpeciesSearchQuery(q);
    if (!q.trim()) {
      setFilteredSpeciesList([]);
      setIsSearchOpen(false);
      setSelectedSpecies('');
      setSelectedSpeciesName('');
      setSelectedSciName('');
      return;
    }
    const matches = fuzzySearchSpecies(q, speciesList);
    setFilteredSpeciesList(matches);
    setIsSearchOpen(true);
  };

  const handleSelectSpecies = (sp) => {
    setSelectedSpecies(sp.code || sp.name);
    setSelectedSpeciesName(sp.name || '');
    setSelectedSciName(sp.sci_name || '');
    setSpeciesSearchQuery(sp.name);
    setIsSearchOpen(false);
  };

  const handleClearSearch = () => {
    setSelectedSpecies('');
    setSelectedSpeciesName('');
    setSelectedSciName('');
    setSpeciesSearchQuery('');
    setFilteredSpeciesList([]);
    setIsSearchOpen(false);
    setShowHotspots(true);
  };

  const handleQuickSearchSubmit = (e) => {
    if (e.key === 'Enter') {
      if (filteredSpeciesList.length > 0) {
        handleSelectSpecies(filteredSpeciesList[0]);
      } else if (speciesSearchQuery.trim()) {
        setSelectedSpecies(speciesSearchQuery.trim());
        setSelectedSpeciesName(speciesSearchQuery.trim());
        setSelectedSciName('');
        setIsSearchOpen(false);
      }
    }
  };

  // Instant 1-click Range map from search suggestion
  const handleViewSpeciesRange = async (sp, e) => {
    if (e) e.stopPropagation();
    try {
      setIsLoading(true);
      setSelectedSpecies(sp.code || sp.name);
      setSelectedSpeciesName(sp.name || '');
      setSelectedSciName(sp.sci_name || '');
      setSpeciesSearchQuery(sp.name || '');
      setShowHotspots(false);
      const data = await getSpeciesRangeInfo(sp.name, sp.sci_name, sp.code);
      if (data?.success && data?.range_tile_url) {
        activateRangeMap(data, { fitMap: true });
        setIsSearchOpen(false);
      } else {
        alert(`Global range data is not currently available for ${sp.name}.`);
      }
    } catch (err) {
      console.warn("Failed to load range for species:", err);
    } finally {
      setIsLoading(false);
    }
  };

  // Filter Reset & Active Count
  const activeFilterCount = (
    (radiusKm !== 50 ? 1 : 0) +
    (daysBack !== 14 ? 1 : 0) +
    (!showHotspots || !showSightings || !showUserDetections ? 1 : 0)
  );

  const handleResetFilters = () => {
    setRadiusKm(50);
    setDaysBack(14);
    setShowHotspots(true);
    setShowSightings(true);
    setShowUserDetections(true);
  };

  return (
    <div className={`avian-map-container ${standalone ? 'standalone' : ''}`}>
      {/* Minimalist Search Bar & Collapsible Controls Header */}
      <div className="map-glass-controls-container" ref={searchContainerRef}>
        <div className="minimal-search-bar">
          <Search size={18} className="minimal-search-icon" />
          <input 
            type="text" 
            placeholder="Search birds (e.g. Parakeet, Swallow, Myna)..." 
            value={speciesSearchQuery}
            onChange={handleSearchChange}
            onKeyDown={handleQuickSearchSubmit}
            onFocus={() => { if (speciesSearchQuery) setIsSearchOpen(true); }}
            className="minimal-search-input"
          />
          
          {speciesSearchQuery && (
            <button 
              className="minimal-clear-btn"
              title="Clear search"
              onClick={handleClearSearch}
            >
              <X size={14} />
            </button>
          )}

          {/* Filter Dropdown Toggle Button */}
          <button 
            className={`minimal-filter-btn ${isFilterDropdownOpen || activeFilterCount > 0 ? 'active' : ''}`}
            onClick={() => setIsFilterDropdownOpen(!isFilterDropdownOpen)}
            title="Filter radius, period & layers"
          >
            <SlidersHorizontal size={15} />
            <span className="minimal-filter-label">Filters</span>
            {activeFilterCount > 0 && (
              <span className="minimal-filter-badge">{activeFilterCount}</span>
            )}
            <ChevronDown size={13} className={`filter-chevron ${isFilterDropdownOpen ? 'open' : ''}`} />
          </button>

          {/* Quick Locate Me Button */}
          <button 
            className="minimal-locate-btn"
            onClick={handleLocateUser}
            title="Locate my position on map"
          >
            <Navigation size={15} />
          </button>
        </div>

        {/* Effortless Active Range Map Controller Bar (Attached Neatly Under Search Bar, Never Overlapping!) */}
        {activeRangeSpecies && (
          <div className="active-range-pill">
            <div className="range-pill-info">
              <Globe size={15} className="range-globe-icon" />
              <span className="range-pill-label">Global Range:</span>
              <span className="range-pill-species">
                {activeRangeSpecies.common_name || activeRangeSpecies.name}
                {activeRangeSpecies.total_occurrences > 0
                  ? ` (${activeRangeSpecies.total_occurrences.toLocaleString()} records)`
                  : ''}
              </span>
            </div>
            <div className="range-pill-actions">
              <button 
                className={`range-pill-btn toggle ${rangeMapVisible ? 'visible' : 'hidden'}`}
                onClick={handleToggleRangeVisibility}
                title={rangeMapVisible ? "Temporarily hide range heatmap" : "Show range heatmap on map"}
              >
                {rangeMapVisible ? <Eye size={13} /> : <EyeOff size={13} />}
                <span>{rangeMapVisible ? 'Hide' : 'Show'}</span>
              </button>
              <button 
                className="range-pill-btn remove"
                onClick={handleClearRangeMap}
                title="Remove global range overlay"
              >
                <X size={14} />
              </button>
            </div>
          </div>
        )}

        {/* Improved Autocomplete / Autocorrect Dropdown */}
        {isSearchOpen && filteredSpeciesList.length > 0 && (
          <div className="species-autocomplete-dropdown">
            {filteredSpeciesList.some(s => s.matchType === 'autocorrect') && (
              <div className="autocomplete-autocorrect-hint">
                <Sparkles size={13} className="sparkle-icon" />
                <span>Showing closest matching species</span>
              </div>
            )}
            {filteredSpeciesList.map(sp => (
              <div 
                key={sp.code || sp.name} 
                className="species-option"
                onClick={() => handleSelectSpecies(sp)}
              >
                <div className="species-option-info">
                  <span className="species-option-name">{sp.name}</span>
                  {sp.sci_name && <span className="species-option-sci">{sp.sci_name}</span>}
                  {sp.suggestedCorrection && (
                    <span className="species-correction-tag">Did you mean: {sp.suggestedCorrection}</span>
                  )}
                </div>
                
                <div className="species-option-actions">
                  <button 
                    className="option-range-btn" 
                    onClick={(e) => handleViewSpeciesRange(sp, e)}
                    title="View global species range map"
                  >
                    <Globe size={13} />
                    <span>Range</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Collapsible Filter Dropdown */}
        {isFilterDropdownOpen && (
          <div className="minimal-filter-dropdown" ref={filterDropdownRef}>
            <div className="filter-dropdown-header">
              <span className="filter-dropdown-title">Map Feed & Filters</span>
              {activeFilterCount > 0 && (
                <button className="filter-reset-link" onClick={handleResetFilters}>
                  <RotateCcw size={12} />
                  <span>Reset</span>
                </button>
              )}
            </div>

            {/* Radius */}
            <div className="filter-dropdown-section">
              <div className="section-label">
                <Radio size={13} />
                <span>SEARCH RADIUS</span>
              </div>
              <div className="filter-chips-row">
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
            </div>

            {/* Period */}
            <div className="filter-dropdown-section">
              <div className="section-label">
                <Calendar size={13} />
                <span>OBSERVATION PERIOD</span>
              </div>
              <div className="filter-chips-row">
                {[
                  { label: 'Today (24h)', days: 1 },
                  { label: '7 Days', days: 7 },
                  { label: '14 Days', days: 14 },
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
            </div>

            {/* Layer Visibility Toggles */}
            <div className="filter-dropdown-section">
              <div className="section-label">
                <Layers size={13} />
                <span>VISIBLE MAP LAYERS</span>
              </div>
              <div className="layer-toggles-grid">
                <button 
                  className={`layer-toggle-card ${showHotspots ? 'active-hotspot' : ''}`}
                  onClick={() => setShowHotspots(!showHotspots)}
                >
                  <Flame size={15} className="layer-icon flame" />
                  <div className="layer-toggle-text">
                    <span className="layer-name">eBird Hotspots</span>
                    <span className="layer-sub">{hotspots.length} nearby sanctuaries</span>
                  </div>
                  <div className="layer-checkbox">{showHotspots ? '✓' : ''}</div>
                </button>

                <button 
                  className={`layer-toggle-card ${showSightings ? 'active-sightings' : ''}`}
                  onClick={() => setShowSightings(!showSightings)}
                >
                  <Eye size={15} className="layer-icon eye" />
                  <div className="layer-toggle-text">
                    <span className="layer-name">Field Sightings</span>
                    <span className="layer-sub">{sightings.length} observations</span>
                  </div>
                  <div className="layer-checkbox">{showSightings ? '✓' : ''}</div>
                </button>

                <button 
                  className={`layer-toggle-card ${showUserDetections ? 'active-user' : ''}`}
                  onClick={() => setShowUserDetections(!showUserDetections)}
                >
                  <Layers size={15} className="layer-icon user" />
                  <div className="layer-toggle-text">
                    <span className="layer-name">My Audio Recordings</span>
                    <span className="layer-sub">{userDetections.length} acoustic records</span>
                  </div>
                  <div className="layer-checkbox">{showUserDetections ? '✓' : ''}</div>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 2D Map Viewport */}
      <div ref={mapContainer} className="maptiler-map-viewport" />

      {/* Floating Info & Status Footer (Clean Legend, No Overlap) */}
      <div className="map-legend-overlay">
        {activeRangeSpecies && rangeMapVisible && (
          <div className="legend-item">
            <span className="legend-dot" style={{ background: '#ea580c' }}></span>
            <span>Range Map</span>
          </div>
        )}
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
        {isLoading && (
          <div className="map-loading-indicator">
            <RotateCw size={13} className="spinning" />
            <span>Scanning observations...</span>
          </div>
        )}
      </div>

      {/* Hotspot Multi-Sighting Checklist Side Panel */}
      {activeHotspot && (
        <HotspotModal 
          hotspot={activeHotspot}
          onClose={() => setActiveHotspot(null)}
          onToggleRangeMap={handleToggleRangeMap}
          activeRangeSpecies={activeRangeSpecies}
          isRangeVisible={rangeMapVisible}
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
