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
          <div className="spec-canvas">
            {predictions?.spectrogram ? (
              <div style={{ position: 'relative', width: '100%', height: '100%' }}>
                <img 
                  src={`data:image/png;base64,${predictions.spectrogram}`} 
                  alt="Audio Spectrogram" 
                  style={{ width: '100%', height: '100%', objectFit: 'fill', borderRadius: '4px' }}
                />
                {predictions.highlight && (
                  <div style={{
                    position: 'absolute',
                    top: 0,
                    bottom: 0,
                    left: `${(predictions.highlight.start / 5.0) * 100}%`,
                    width: `${((predictions.highlight.end - predictions.highlight.start) / 5.0) * 100}%`,
                    backgroundColor: 'rgba(0, 255, 128, 0.2)',
                    borderLeft: '2px solid #00ff80',
                    borderRight: '2px solid #00ff80',
                    pointerEvents: 'none'
                  }}></div>
                )}
              </div>
            ) : (
              [...Array(40)].map((_, i) => (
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
              ))
            )}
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
        {predictions?.highlight ? (
          <p>The highlighted region ({predictions.highlight.start}s - {predictions.highlight.end}s) shows high alignment with the target species' signature features.</p>
        ) : (
          <p>The highlighted region shows high alignment with the target species' signature features.</p>
        )}
      </div>
    </div>
  );
};

export default SpectrogramView;