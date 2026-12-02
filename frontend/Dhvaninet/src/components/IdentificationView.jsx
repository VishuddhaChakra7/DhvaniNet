import React, { useState, useRef, useEffect } from 'react';
import { Upload, Mic, Square, Volume2, ShieldCheck, Cpu } from 'lucide-react';
import FileUpload from './FileUpload';
import AudioPlayer from './AudioPlayer';
import PredictionCard from './PredictionCard';
import TopPredictions from './TopPredictions';
import SpectrogramView from './SpectrogramView';
import MapView from './MapView';
import './IdentificationView.css';

const IdentificationView = ({ 
  isLoading, 
  predictions, 
  audioUrl, 
  uploadedFile, 
  fileInfo, 
  onFileUpload 
}) => {
  const [activeTab, setActiveTab] = useState('upload');
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [mediaRecorder, setMediaRecorder] = useState(null);
  const timerRef = useRef(null);

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: 'audio/wav' });
        const file = new File([blob], `live_record_${Date.now()}.wav`, { type: 'audio/wav' });
        onFileUpload(file);
        stream.getTracks().forEach(track => track.stop());
      };

      setMediaRecorder(recorder);
      recorder.start();
      setIsRecording(true);
      setRecordingTime(0);

      timerRef.current = setInterval(() => {
        setRecordingTime((prev) => {
          if (prev >= 4.9) {
            clearInterval(timerRef.current);
            recorder.stop();
            setIsRecording(false);
            return 5.0;
          }
          return parseFloat((prev + 0.1).toFixed(1));
        });
      }, 100);
    } catch (err) {
      console.error("Microphone access failed:", err);
      alert("Microphone access failed. Please ensure permission is granted.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorder && isRecording) {
      clearInterval(timerRef.current);
      mediaRecorder.stop();
      setIsRecording(false);
    }
  };

  const hasWorkspaceActive = Boolean(predictions || isLoading || audioUrl);

  return (
    <div className={`identify-page ${hasWorkspaceActive ? 'has-results' : ''}`}>
      {hasWorkspaceActive ? (
        <header className="identify-compact-header">
          <div className="identify-compact-titles">
            <h1 className="page-title">Identify Birdsongs</h1>
            <p className="page-desc">Upload bird audio to analyze vocalizations using DhvaniNet AI.</p>
          </div>
          <button className="clear-analysis-btn" onClick={() => onFileUpload(null)}>
            Analyze New Clip
          </button>
        </header>
      ) : (
        <header className="page-header centered">
          <h1 className="page-title">Identify Birdsongs</h1>
          <p className="page-desc">Upload bird audio to analyze vocalizations using DhvaniNet AI.</p>
        </header>
      )}

      <div className="centered-analysis-flow">
        {/* Show Upload/Record console only before analysis results take focus */}
        {!predictions && !isLoading && (
          <div className="input-console-card">
            <div className="console-tabs-header">
              <button 
                className={`console-tab-btn ${activeTab === 'upload' ? 'active' : ''}`}
                onClick={() => {
                  if (!isRecording) setActiveTab('upload');
                }}
              >
                <Upload size={16} />
                <span>Upload Audio</span>
              </button>
              <button 
                className={`console-tab-btn ${activeTab === 'record' ? 'active' : ''}`}
                onClick={() => {
                  if (!isRecording) setActiveTab('record');
                }}
              >
                <Mic size={16} />
                <span>Record Live</span>
              </button>
            </div>

            <div className={`console-tab-content ${fileInfo && activeTab === 'upload' ? 'compact' : ''}`}>
              {activeTab === 'upload' ? (
                <FileUpload 
                  onFileUpload={onFileUpload} 
                  isLoading={isLoading} 
                  fileInfo={fileInfo} 
                />
              ) : (
                <div className="mic-record-panel">
                  <button 
                    className={`mic-icon-btn ${isRecording ? 'recording' : ''}`}
                    onClick={isRecording ? stopRecording : startRecording}
                    disabled={isLoading}
                  >
                    {isRecording ? <Square size={24} fill="currentColor" /> : <Mic size={24} />}
                  </button>
                  <div className="record-status-text">
                    {isRecording ? 'Recording active...' : 'Press button to capture 5 seconds of audio'}
                  </div>
                  <div className={`record-timer ${isRecording ? 'active' : ''}`}>
                    {recordingTime.toFixed(1)}s / 5.0s
                  </div>
                  <span className="record-tip">Minimize background noise for optimal alignment</span>
                </div>
              )}
            </div>
          </div>
        )}

        {audioUrl && (
          <div className={`audio-section-wrapper ${predictions || isLoading ? 'full-row' : ''}`}>
             <AudioPlayer
               audioUrl={audioUrl}
               fileName={uploadedFile?.name}
               compact={Boolean(predictions || isLoading)}
             />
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
                  <h2 className="section-title">Regional Distribution &amp; Range Map</h2>
                  <MapView species={predictions.top_prediction} autoShowRange={true} />
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};

export default IdentificationView;
