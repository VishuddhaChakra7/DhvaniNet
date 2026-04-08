import React from 'react';
import './TopPredictions.css';

const TopPredictions = ({ predictions }) => {
  if (!predictions || predictions.length <= 1) return null;

  // Skip the top one since it's in the primary card
  const alternatives = predictions.slice(1);

  return (
    <div className="top-predictions card">
      <h3 className="panel-title">Alternative Matches</h3>
      <div className="predictions-list">
        {alternatives.map((pred, i) => (
          <div key={i} className="prediction-item">
            <div className="pred-info">
              <span className="pred-name">{pred.name}</span>
              <span className="pred-conf">{Math.round(pred.confidence * 100)}%</span>
            </div>
            <div className="conf-bar-container">
              <div 
                className="conf-bar-fill" 
                style={{ 
                  width: `${pred.confidence * 100}%`,
                  opacity: 1 - (i * 0.2) 
                }}
              ></div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default TopPredictions;