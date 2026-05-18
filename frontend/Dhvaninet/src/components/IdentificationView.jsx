import React from 'react';
import FileUpload from './FileUpload';
import AudioPlayer from './AudioPlayer';
import PredictionCard from './PredictionCard';
import TopPredictions from './TopPredictions';
import SpectrogramView from './SpectrogramView';
import MapView from './MapView';

const IdentificationView = ({ 
  isLoading, 
  predictions, 
  audioUrl, 
  uploadedFile, 
  fileInfo, 
  onFileUpload 
}) => {
  return (
    <div className="identify-page">
      <header className="page-header centered">
        <h1 className="page-title">Identify Birdsongs</h1>
        <p className="page-desc">Upload bird audio to analyze vocalizations using DhvaniNet AI.</p>
      </header>

      <div className="centered-analysis-flow">
        <div className="upload-section-wrapper">
          <FileUpload 
            onFileUpload={onFileUpload} 
            isLoading={isLoading} 
            fileInfo={fileInfo} 
          />
        </div>

        {audioUrl && (
          <div className="audio-section-wrapper">
             <AudioPlayer audioUrl={audioUrl} fileName={uploadedFile?.name} />
          </div>
        )}

        <div className="results-container">
          {isLoading ? (
            <div className="loading-state card centered">
              <div className="spinner"></div>
              <h3>Analyzing Audio Patterns</h3>
              <p>Comparing features against 5,000+ learned prototypes...</p>
              <div className="progress-steps centered">
                <div className="step active">Extracting Mel-Spectrogram</div>
                <div className="step">Feature Embedding</div>
                <div className="step">Prototype Alignment</div>
              </div>
            </div>
          ) : predictions ? (
            <div className="analysis-results-grid">
              <div className="results-left-col">
                <PredictionCard 
                  prediction={predictions.top_prediction} 
                  prototypeAudio={predictions.prototype_audio} 
                />
                <TopPredictions predictions={predictions.alternatives} />
              </div>
              <div className="results-right-col">
                <div className="viz-section">
                  <h2 className="section-title">Acoustic Visualization</h2>
                  <SpectrogramView predictions={predictions} />
                </div>
                <div className="map-integration">
                  <h2 className="section-title">Regional Distribution</h2>
                  <MapView species={predictions.top_prediction} />
                </div>
              </div>
            </div>
          ) : (
            <div className="empty-state card centered">
              <div className="empty-icon">🎵</div>
              <h3>Ready for Analysis</h3>
              <p>Upload a bird recording to see AI predictions and ecological insights.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default IdentificationView;
