import React, { useState, useEffect } from 'react';
import { 
  Flame, 
  Search, 
  MapPin, 
  ExternalLink, 
  Volume2, 
  Globe, 
  MessageSquare, 
  ChevronRight, 
  Calendar,
  Layers,
  Sparkles,
  X
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { getHotspotSightings, getSpeciesRangeInfo } from '../services/api';
import './HotspotModal.css';

const HotspotModal = ({ 
  hotspot, 
  onClose, 
  onToggleRangeMap, 
  activeRangeSpecies,
  isRangeVisible = true 
}) => {
  const navigate = useNavigate();
  const [sightings, setSightings] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filterQuery, setFilterQuery] = useState('');
  const [selectedBird, setSelectedBird] = useState(null);
  const [birdDetailLoading, setBirdDetailLoading] = useState(false);
  const [birdDetail, setBirdDetail] = useState(null);

  // Fetch recent checklist observations for this hotspot
  useEffect(() => {
    if (!hotspot?.locId) return;
    setIsLoading(true);
    getHotspotSightings(hotspot.locId, 14)
      .then(res => {
        if (res?.success) {
          setSightings(res.species || []);
        }
      })
      .catch(err => console.error("Failed to load hotspot sightings:", err))
      .finally(() => setIsLoading(false));
  }, [hotspot?.locId]);

  // When a bird in the checklist is clicked, fetch its high-res photo, bio & range tile URL
  const handleSelectBird = async (bird) => {
    setSelectedBird(bird);
    setBirdDetailLoading(true);
    try {
      const data = await getSpeciesRangeInfo(bird.species_name, bird.sci_name);
      if (data?.success) {
        setBirdDetail(data);
      }
    } catch (err) {
      console.error("Failed to load species range detail:", err);
    } finally {
      setBirdDetailLoading(false);
    }
  };

  const handleDiscussAvianAI = (birdName) => {
    navigate('/explorer', { 
      state: { 
        prefilledQuery: `Tell me about the ${birdName} recently observed at ${hotspot.locName}. What are its habitat, diet, and field identification marks?` 
      } 
    });
  };

  const filteredSightings = sightings.filter(s => 
    (s.common_name || s.species_name)?.toLowerCase().includes(filterQuery.toLowerCase()) ||
    s.sci_name?.toLowerCase().includes(filterQuery.toLowerCase())
  );

  const isCurrentRangeActive = Boolean(
    (birdDetail?.taxon_key && activeRangeSpecies?.taxon_key === birdDetail?.taxon_key) || 
    (activeRangeSpecies?.name && (activeRangeSpecies.common_name || activeRangeSpecies.name)?.toLowerCase() === (selectedBird?.common_name || selectedBird?.species_name)?.toLowerCase()) ||
    (selectedBird?.sci_name && activeRangeSpecies?.scientific_name?.toLowerCase() === selectedBird.sci_name.toLowerCase())
  ) && isRangeVisible;

  return (
    <div className="hotspot-side-panel-wrapper">
      <div className={`hotspot-drawer-card ${selectedBird ? 'expanded' : ''}`}>
        {/* Drawer Header */}
        <div className="hotspot-drawer-header">
          <div className="hotspot-badge-tag">
            <Flame size={14} className="flame-icon" />
            <span>eBird Public Hotspot</span>
          </div>
          <button className="close-drawer-btn" onClick={onClose} title="Close drawer">
            <X size={18} />
          </button>
          
          <h2 className="hotspot-title">{hotspot.locName}</h2>
          <div className="hotspot-subhead">
            <span className="hotspot-meta-item">
              <MapPin size={13} />
              {hotspot.lat.toFixed(4)}, {hotspot.lng.toFixed(4)}
            </span>
            <span className="hotspot-meta-item highlight">
              {hotspot.numSpeciesAllTime} Species on Record
            </span>
          </div>

          <a 
            href={`https://ebird.org/hotspot/${hotspot.locId}`} 
            target="_blank" 
            rel="noopener noreferrer"
            className="hotspot-external-link"
          >
            <span>View on eBird.org</span>
            <ExternalLink size={12} />
          </a>
        </div>

        {/* Content Body: Split view if a bird is selected */}
        <div className="hotspot-drawer-content">
          {/* Left Column: Checklist */}
          <div className={`hotspot-checklist-pane ${selectedBird ? 'shrink' : ''}`}>
            <div className="checklist-search-box">
              <Search size={14} className="search-icon" />
              <input 
                type="text" 
                placeholder="Filter birds observed here..." 
                value={filterQuery}
                onChange={e => setFilterQuery(e.target.value)}
              />
              {filterQuery && (
                <button className="clear-filter-btn" onClick={() => setFilterQuery('')}>✕</button>
              )}
            </div>

            <div className="checklist-count-label">
              <span>{filteredSightings.length} species spotted in the last 14 days</span>
            </div>

            {isLoading ? (
              <div className="drawer-loading-state">
                <div className="drawer-spinner"></div>
                <p>Loading hotspot checklists...</p>
              </div>
            ) : filteredSightings.length === 0 ? (
              <div className="drawer-empty-state">
                <p>No recent observations matching your filter.</p>
              </div>
            ) : (
              <div className="hotspot-species-list">
                {filteredSightings.map((sp, idx) => {
                  const isSelected = selectedBird?.species_name === sp.species_name;
                  return (
                    <div 
                      key={`${sp.species_name}-${idx}`} 
                      className={`hotspot-bird-row ${isSelected ? 'active-row' : ''}`}
                      onClick={() => handleSelectBird(sp)}
                    >
                      <div className="bird-row-info">
                        <span className="bird-common-name">{sp.common_name || sp.species_name}</span>
                        {sp.sci_name && <span className="bird-sci-name">{sp.sci_name}</span>}
                      </div>

                      <div className="bird-row-right">
                        <span className="bird-count-badge">
                          {sp.howMany} seen
                        </span>
                        <ChevronRight size={14} className="row-arrow" />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Column: Species Detail Card & Global Range Map trigger */}
          {selectedBird && (
            <div className="species-detail-pane">
              <div className="species-detail-card-inner">
                <button 
                  className="close-detail-btn" 
                  onClick={() => setSelectedBird(null)}
                  title="Back to checklist"
                >
                  ✕
                </button>

                {birdDetailLoading ? (
                  <div className="drawer-loading-state">
                    <div className="drawer-spinner"></div>
                    <p>Fetching bird details & global range...</p>
                  </div>
                ) : (
                  <>
                    {/* Bird Photo */}
                    <div className="species-photo-container">
                      {(birdDetail?.thumbnail || selectedBird.thumbnail) ? (
                        <img 
                          src={birdDetail?.thumbnail || selectedBird.thumbnail} 
                          alt={selectedBird.species_name} 
                          className="species-detail-photo"
                        />
                      ) : (
                        <div className="species-detail-photo" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0f172a', color: '#94a3b8', fontSize: '0.85rem' }}>
                          {selectedBird.common_name || selectedBird.species_name}
                        </div>
                      )}
                      <div className="species-photo-caption">
                        <span>{selectedBird.common_name || selectedBird.species_name}</span>
                      </div>
                    </div>

                    <div className="species-card-text">
                      <h3 className="card-bird-name">{selectedBird.common_name || selectedBird.species_name}</h3>
                      <p className="card-bird-sci">{selectedBird.sci_name || birdDetail?.scientific_name}</p>

                      <div className="species-meta-badges">
                        <span className="meta-badge">
                          <Calendar size={12} />
                          {selectedBird.obsDt || 'Recent'}
                        </span>
                        <span className="meta-badge count-badge">
                          {selectedBird.howMany} Observed
                        </span>
                      </div>

                      {/* Bio / Description */}
                      <p className="species-bio-text">
                        {birdDetail?.bio || "A wild bird species frequently observed in parks, wetlands, and nature reserves."}
                      </p>

                      {/* Action Buttons */}
                      <div className="species-card-actions">
                        {/* Global Range Heatmap Button */}
                        {birdDetail?.range_tile_url && (
                          <button 
                            className={`action-btn-primary range-btn ${isCurrentRangeActive ? 'active-range' : ''}`}
                            onClick={() => onToggleRangeMap(birdDetail)}
                          >
                            <Globe size={15} />
                            <span>
                              {isCurrentRangeActive 
                                ? 'Hide Range Map' 
                                : 'Show Global Range Map'}
                            </span>
                          </button>
                        )}

                        {/* Prototype Audio Button (if available) */}
                        {birdDetail?.prototype_audio && (
                          <audio 
                            controls 
                            src={birdDetail.prototype_audio} 
                            className="species-audio-player" 
                          />
                        )}

                        {/* AvianAI Chat Button */}
                        <button 
                          className="action-btn-secondary"
                          onClick={() => handleDiscussAvianAI(selectedBird.species_name)}
                        >
                          <MessageSquare size={14} />
                          <span>Discuss with AvianAI</span>
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default HotspotModal;
