import React from 'react';
import './SpectrogramView.css';

const SpectrogramView = ({ predictions }) => {
  return (
    <div className="spectrogram-view card">
      <div className="spec-header">
        <h3 className="panel-title">Spectrogram Analysis</h3>
        <div className="spec-legend">
          <div className="legend-item"><span className="dot p1"></span> Prototype Match</div>
          <div className="legend-item"><span className="dot p2"></span> Background</div>
        </div>
      </div>
      
      <div className="spectrogram-container">
        <div className="frequency-axis">
          <span>8kHz</span>
          <span>4kHz</span>
          <span>2kHz</span>
          <span>0kHz</span>
        </div>
        
        <div className="spectrogram-visual">
          {/* Simulated spectrogram with animated pulses */}
          <div className="spec-canvas">
            {[...Array(40)].map((_, i) => (
              <div 
                key={i} 
                className={`spec-column ${i > 10 && i < 25 ? 'highlight' : ''}`}
                style={{ 
                  height: '100%',
                  opacity: 0.1 + Math.random() * 0.9,
                  transitionDelay: `${i * 0.05}s`
                }}
              >
                <div className="spec-bit" style={{ height: `${20 + Math.random() * 30}%`, top: '10%' }}></div>
                <div className="spec-bit" style={{ height: `${10 + Math.random() * 40}%`, top: '50%' }}></div>
                {i > 12 && i < 22 && (
                   <div className="spec-highlight-marker" style={{ top: '30%', height: '40%' }}></div>
                )}
              </div>
            ))}
          </div>
          <div className="time-axis">
            <span>0s</span>
            <span>1s</span>
            <span>2s</span>
            <span>3s</span>
            <span>4s</span>
            <span>5s</span>
          </div>
        </div>
      </div>
      
      <div className="explanation-footer">
        <p>The highlighted region (1.2s - 2.8s) shows high alignment with the target species' signature frequency modulation.</p>
      </div>
    </div>
  );
};

export default SpectrogramView;