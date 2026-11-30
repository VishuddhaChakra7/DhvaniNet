import React, { useRef } from 'react';
import { ShieldCheck, Info, Play, Pause, Volume2, MapPin, MessageSquare } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import './PredictionCard.css';

const PredictionCard = ({ prediction, prototypeAudio }) => {
  const navigate = useNavigate();
  const audioRef = useRef(null);
  const [isPlaying, setIsPlaying] = React.useState(false);

  if (!prediction) return null;

  const confidencePerc = Math.round(prediction.confidence * 100);
  const fullAudioUrl = prototypeAudio ? `${api.defaults.baseURL}${prototypeAudio}` : null;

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

  const handleOpenMap = () => {
    navigate('/map', { 
      state: { 
        species: {
          name: prediction.name || prediction.species_name,
          sci_name: prediction.scientific_name || prediction.sci_name,
          code: prediction.code || prediction.species_code,
          showRange: true
        },
        showRange: true 
      } 
    });
  };

  const handleOpenExplorer = () => {
    navigate('/explorer', { state: { prefilledSpecies: prediction } });
  };

  return (
    <div className="prediction-card card">
      <div className="card-badge">Top Match</div>
      
      <div className="match-header">
        <div className="species-info">
          <h2 className="species-name">{prediction.name}</h2>
          <div className="call-type">
            <span className="type-tag">{prediction.call_type || "Vocalization"}</span>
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
          {prediction.reasoning || `Identified acoustic features mapping to ${prediction.name} with ${confidencePerc}% confidence.`}
        </p>
      </div>

      <div className="prototype-match">
        <div className="proto-label">Matched Prototype Features</div>
        <div className="proto-player">
          <div className="proto-viz">
            {[1,2,3,4,5,6,7,8,9,10,11,12].map(i => (
              <div key={i} className="v-bar" style={{ height: `${20 + Math.random() * 60}%` }}></div>
            ))}
          </div>
          {fullAudioUrl && (
            <>
              <audio 
                ref={audioRef} 
                src={fullAudioUrl} 
                onEnded={() => setIsPlaying(false)} 
                onError={() => console.error("Audio failed to load")}
              />
              <button className="proto-play-btn" onClick={togglePlay}>
                {isPlaying ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" />}
                <span>{isPlaying ? 'Pause Prototype' : 'Listen to Prototype'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      <div className="card-quick-actions" style={{ display: 'flex', gap: '10px', marginTop: '16px' }}>
        <button 
          className="action-pill-btn" 
          onClick={handleOpenMap}
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            padding: '10px 14px',
            background: 'rgba(16, 163, 127, 0.1)',
            color: '#10a37f',
            border: '1px solid rgba(16, 163, 127, 0.25)',
            borderRadius: '10px',
            fontWeight: '600',
            fontSize: '0.8125rem',
            cursor: 'pointer'
          }}
        >
          <MapPin size={15} />
          <span>View on Global Map</span>
        </button>

        <button 
          className="action-pill-btn" 
          onClick={handleOpenExplorer}
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            padding: '10px 14px',
            background: 'rgba(15, 23, 42, 0.05)',
            color: '#0f172a',
            border: '1px solid rgba(226, 232, 240, 0.9)',
            borderRadius: '10px',
            fontWeight: '600',
            fontSize: '0.8125rem',
            cursor: 'pointer'
          }}
        >
          <MessageSquare size={15} />
          <span>Ask AvianAI</span>
        </button>
      </div>
    </div>
  );
};

export default PredictionCard;