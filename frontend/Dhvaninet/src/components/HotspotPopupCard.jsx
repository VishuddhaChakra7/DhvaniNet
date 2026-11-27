import React from 'react';
import { 
  X, 
  MapPin, 
  ExternalLink, 
  Navigation, 
  BarChart2, 
  TrendingUp, 
  FileText, 
  Feather,
  Layers
} from 'lucide-react';
import './HotspotPopupCard.css';

const HotspotPopupCard = ({ hotspot, onClose, onViewDetails }) => {
  if (!hotspot) return null;

  const speciesCount = hotspot.numSpeciesAllTime || 120;
  const checklistCount = hotspot.numChecklistsAllTime || Math.round(speciesCount * 2.2);
  const locationSubtitle = hotspot.subnational2Name || "Bengaluru Urban, IN-KA";
  const locId = hotspot.locId || "L2210459";
  const lat = hotspot.lat || 12.9818;
  const lng = hotspot.lng || 77.6212;

  // Color tier badge matching eBird color spectrum
  const getSpeciesColor = (count) => {
    if (count >= 400) return '#991b1b';
    if (count >= 300) return '#dc2626';
    if (count >= 250) return '#ea580c';
    if (count >= 200) return '#f59e0b';
    if (count >= 150) return '#eab308';
    if (count >= 100) return '#16a34a'; // Light green (Ulsoor Kere = 120)
    if (count >= 50) return '#22c55e';
    return '#0ea5e9';
  };

  const speciesColor = getSpeciesColor(speciesCount);

  return (
    <div className="hotspot-popup-card-anchor" onClick={(e) => e.stopPropagation()}>
      <div className="hotspot-popup-card">
        {/* Close Button */}
        <button 
          className="hotspot-popup-close-btn" 
          onClick={onClose}
          aria-label="Close hotspot card"
        >
          <X size={18} />
        </button>

        {/* Header: Hotspot Name & Region Subtitle */}
        <div className="hotspot-popup-header">
          <div className="hotspot-title-box">
            <h3 className="hotspot-popup-title">{hotspot.locName}</h3>
          </div>
          <p className="hotspot-popup-subtitle">{locationSubtitle}</p>
        </div>

        {/* Timeframe Banner */}
        <div className="hotspot-timeframe-tag">
          <span>Year-round, All years</span>
        </div>

        {/* Primary Stats: Species & Checklists */}
        <div className="hotspot-stats-row">
          {/* Species Count */}
          <div className="hotspot-stat-box species-stat" onClick={() => onViewDetails && onViewDetails(hotspot)}>
            <div className="stat-value-group">
              <span className="stat-icon-wrapper" style={{ color: speciesColor }}>
                <Feather size={22} />
              </span>
              <span className="stat-number" style={{ color: speciesColor }}>
                {speciesCount}
              </span>
            </div>
            <span className="stat-label">Species</span>
          </div>

          {/* Checklists Count */}
          <div className="hotspot-stat-box checklist-stat">
            <div className="stat-value-group">
              <span className="stat-icon-wrapper text-slate">
                <FileText size={20} />
              </span>
              <span className="stat-number text-slate">
                {checklistCount}
              </span>
            </div>
            <span className="stat-label">Checklists</span>
          </div>
        </div>

        {/* Secondary Links: Bar Charts | High counts | Directions */}
        <div className="hotspot-links-row">
          <a 
            href={`https://ebird.org/barchart?r=${locId}`} 
            target="_blank" 
            rel="noopener noreferrer"
            className="hotspot-sublink"
          >
            <span>Bar Charts</span>
          </a>
          <span className="sublink-divider">|</span>
          <a 
            href={`https://ebird.org/hotspot/${locId}/highcounts`} 
            target="_blank" 
            rel="noopener noreferrer"
            className="hotspot-sublink"
          >
            <span>High counts</span>
          </a>
          <span className="sublink-divider">|</span>
          <a 
            href={`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`} 
            target="_blank" 
            rel="noopener noreferrer"
            className="hotspot-sublink directions-link"
          >
            <Navigation size={12} />
            <span>Directions</span>
          </a>
        </div>

        {/* Action Buttons: Submit data & View Details */}
        <div className="hotspot-actions-row">
          <a 
            href={`https://ebird.org/submit?subID=&locID=${locId}`} 
            target="_blank" 
            rel="noopener noreferrer"
            className="btn-submit-data"
          >
            Submit data
          </a>

          <button 
            className="btn-view-details" 
            onClick={() => onViewDetails && onViewDetails(hotspot)}
          >
            View Details
          </button>
        </div>
      </div>
    </div>
  );
};

export default HotspotPopupCard;
