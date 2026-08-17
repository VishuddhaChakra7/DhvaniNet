import React, { useState, useEffect, useRef } from 'react';
import { Search, Volume2, Play, Pause, ChevronRight, BookOpen, MapPin, Activity, HelpCircle } from 'lucide-react';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import { getSpeciesList, getSpeciesInfo } from '../services/api';
import api from '../services/api';
import 'leaflet/dist/leaflet.css';
import './Explorer.css';

// Leaflet marker fix
import L from 'leaflet';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

let DefaultIcon = L.icon({
    iconUrl: markerIcon,
    shadowUrl: markerShadow,
    iconSize: [20, 32],
    iconAnchor: [10, 32]
});
L.Marker.prototype.options.icon = DefaultIcon;

const Explorer = () => {
  const [speciesDict, setSpeciesDict] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSpecies, setSelectedSpecies] = useState(null);
  
  // Audio Player State inside details
  const [isPlaying, setIsPlaying] = useState(false);
  const audioRef = useRef(null);

  useEffect(() => {
    const fetchSpecies = async () => {
      try {
        const data = await getSpeciesList();
        setSpeciesDict(data);
        // Load detailed info for first species by default
        const keys = Object.keys(data);
        if (keys.length > 0) {
          handleSelectSpecies(keys[0]);
        }
      } catch (err) {
        setError(err.message || 'Failed to load encyclopedia data.');
      } finally {
        setLoading(false);
      }
    };
    fetchSpecies();
  }, []);

  const handleSelectSpecies = async (code) => {
    if (audioRef.current && isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    }
    
    setLoadingDetails(true);
    try {
      const details = await getSpeciesInfo(code);
      setSelectedSpecies({ code, ...details });
    } catch (err) {
      console.error("Failed to load species details:", err);
      // Fallback to local dictionary copy if detail call fails
      setSelectedSpecies({ code, ...speciesDict[code] });
    } finally {
      setLoadingDetails(false);
    }
  };

  const togglePlay = () => {
    if (audioRef.current) {
      if (isPlaying) {
        audioRef.current.pause();
      } else {
        audioRef.current.play();
      }
      setIsPlaying(!isPlaying);
    }
  };

  const filteredKeys = Object.keys(speciesDict).filter((key) => {
    const s = speciesDict[key];
    const query = searchQuery.toLowerCase();
    return (
      s.common_name.toLowerCase().includes(query) ||
      s.scientific_name.toLowerCase().includes(query) ||
      s.habitat.toLowerCase().includes(query)
    );
  });

  if (loading) {
    return (
      <div className="explorer-view loading centered">
        <div className="spinner"></div>
        <h3>Loading Avian Encyclopedia...</h3>
      </div>
    );
  }

  if (error) {
    return (
      <div className="explorer-view error centered card">
        <h3>Error Loading Encyclopedia</h3>
        <p>{error}</p>
      </div>
    );
  }

  return (
    <div className="explorer-view">
      <header className="view-header">
        <div className="header-top">
          <h1 className="view-title">Avian Encyclopedia</h1>
          <div className="header-actions">
            <div className="search-bar">
              <Search size={18} />
              <input 
                type="text" 
                placeholder="Search species, habitat, range..." 
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>
        </div>
        <p className="view-subtitle">Browse taxonomy, habitats, and listen to vocalization recordings of the 30 supported species.</p>
      </header>

      <div className="explorer-layout-grid">
        {/* Left Side: Scrollable Species List */}
        <aside className="species-list-panel card">
          <div className="panel-header-mini">
            <span>Supported Species ({filteredKeys.length})</span>
          </div>
          <div className="species-items-container dark-scrollbar">
            {filteredKeys.map((code) => {
              const details = speciesDict[code];
              const isSelected = selectedSpecies?.code === code;
              return (
                <button 
                  key={code}
                  className={`species-item-row ${isSelected ? 'active' : ''}`}
                  onClick={() => handleSelectSpecies(code)}
                >
                  <div className="avatar-icon">🕊️</div>
                  <div className="row-meta">
                    <span className="row-common">{details.common_name}</span>
                    <span className="row-scientific">{details.scientific_name}</span>
                  </div>
                  <ChevronRight size={16} className="arrow" />
                </button>
              );
            })}
            {filteredKeys.length === 0 && (
              <div className="empty-search">
                <HelpCircle size={24} />
                <span>No species match your search</span>
              </div>
            )}
          </div>
        </aside>

        {/* Right Side: Detailed Encyclopedia Card */}
        <main className="species-details-panel">
          {loadingDetails ? (
            <div className="details-card card centered">
              <div className="spinner"></div>
              <h3>Loading species profile...</h3>
            </div>
          ) : selectedSpecies ? (
            <div className="details-card card">
              <div className="details-header">
                <div className="avatar-large">
                  <img src="/logo_blue.png" alt="Bird Profile" style={{ width: '48px', height: '48px', objectFit: 'contain' }} />
                </div>
                <div className="header-title-meta">
                  <h2 className="species-title">{selectedSpecies.common_name}</h2>
                  <span className="species-scientific-italic">{selectedSpecies.scientific_name}</span>
                  <div className="tags-row">
                    <span className="status-pill">{selectedSpecies.conservation_status}</span>
                    <span className="diet-pill">{selectedSpecies.diet}</span>
                  </div>
                </div>
              </div>

              <div className="details-body">
                {/* Description */}
                <div className="details-section">
                  <h3 className="section-label"><BookOpen size={16} /> Description</h3>
                  <p className="section-text">{selectedSpecies.description}</p>
                </div>

                {/* Where they are found / Range */}
                <div className="details-section">
                  <h3 className="section-label"><MapPin size={16} /> Habitat & Range</h3>
                  <p className="section-text">
                    <strong>Preferred Habitat:</strong> {selectedSpecies.habitat}
                  </p>
                  <p className="section-text">
                    <strong>Geographic Distribution:</strong> {selectedSpecies.region}
                  </p>
                </div>

                {/* Audio reference player with CSS visualizer */}
                <div className="details-section audio-reference">
                  <h3 className="section-label"><Activity size={16} /> Reference Vocalization</h3>
                  <div className="ref-audio-box">
                    <div className="audio-details-row">
                      <Volume2 size={16} color="var(--primary)" />
                      <span>{selectedSpecies.common_name} call pattern</span>
                      {isPlaying && (
                        <div className="pulsing-bars">
                          <div className="bar"></div>
                          <div className="bar"></div>
                          <div className="bar"></div>
                          <div className="bar"></div>
                          <div className="bar"></div>
                        </div>
                      )}
                    </div>
                    <audio 
                      ref={audioRef}
                      src={`${api.defaults.baseURL}/static/prototypes/${selectedSpecies.code}.wav`}
                      onEnded={() => setIsPlaying(false)}
                      onError={() => console.error("Reference audio failed to load")}
                    />
                    <button className="play-ref-btn" onClick={togglePlay}>
                      {isPlaying ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" />}
                      <span>{isPlaying ? 'Pause' : 'Listen to Call'}</span>
                    </button>
                  </div>
                </div>

                {/* Sighting Map inside details card */}
                {selectedSpecies.sightings && selectedSpecies.sightings.length > 0 && (
                  <div className="details-section map-section">
                    <h3 className="section-label"><MapPin size={16} /> Global Sightings (Metadata)</h3>
                    <div className="mini-map-container">
                      <MapContainer 
                        center={[selectedSpecies.sightings[0].lat, selectedSpecies.sightings[0].lng]} 
                        zoom={2} 
                        scrollWheelZoom={false} 
                        style={{ height: '240px', width: '100%', borderRadius: '12px' }}
                      >
                        <TileLayer
                          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                        />
                        {selectedSpecies.sightings.map((sighting, idx) => (
                          <Marker key={idx} position={[sighting.lat, sighting.lng]}>
                            <Popup>
                              <strong>{selectedSpecies.common_name}</strong> <br />
                              Spotted by: {sighting.author} <br />
                              Type: {sighting.type}
                            </Popup>
                          </Marker>
                        ))}
                      </MapContainer>
                    </div>
                  </div>
                )}

              </div>
            </div>
          ) : (
            <div className="empty-details card centered">
              <BookOpen size={48} className="empty-icon" />
              <h3>Select a species</h3>
              <p>Choose a bird from the left list to view detailed descriptions, call samples, and distribution range.</p>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};

export default Explorer;
