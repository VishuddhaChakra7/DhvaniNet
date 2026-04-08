import React from 'react';
import { ShieldCheck, Info, Play, Volume2 } from 'lucide-react';
import './PredictionCard.css';

const PredictionCard = ({ prediction }) => {
  if (!prediction) return null;

  const confidencePerc = Math.round(prediction.confidence * 100);

  return (
    <div className="prediction-card card">
      <div className="card-badge">Top Match</div>
      
      <div className="match-header">
        <div className="species-info">
          <h2 className="species-name">{prediction.name}</h2>
          <div className="call-type">
            <span className="type-tag">{prediction.call_type}</span>
          </div>
        </div>
        
        <div className="confidence-display">
          <div className="conf-value-group">
            <span className="conf-value">{confidencePerc}%</span>
            <span className="conf-label">Confidence</span>
          </div>
          <div className="conf-ring">
            <svg viewBox="0 0 36 36" className="circular-chart-mini">
              <path className="circle-bg"
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
              />
              <path className="circle"
                strokeDasharray={`${confidencePerc}, 100`}
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
              />
            </svg>
            <ShieldCheck size={14} className="ring-icon" />
          </div>
        </div>
      </div>

      <div className="reasoning-box">
        <div className="reasoning-header">
          <Info size={16} />
          <span>AI Reasoning (AudioProtoPNet)</span>
        </div>
        <p className="reasoning-text">
          {prediction.reasoning || "The model identified this species based on similarity to learned acoustic prototypes in our training database."}
        </p>
      </div>

      <div className="prototype-match">
        <div className="proto-label">Matched Prototype #{prediction.prototype}</div>
        <div className="proto-player">
          <div className="proto-viz">
            {[1,2,3,4,5,6,7,8,9,10,11,12].map(i => (
              <div key={i} className="v-bar" style={{ height: `${20 + Math.random() * 60}%` }}></div>
            ))}
          </div>
          <button className="proto-play-btn">
            <Play size={14} fill="currentColor" />
            <span>Listen to Prototype</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default PredictionCard;