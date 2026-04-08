import React, { useState } from 'react';
import { Upload, FileAudio, CheckCircle, X } from 'lucide-react';
import './FileUpload.css';

const FileUpload = ({ onFileUpload, isLoading, fileInfo }) => {
  const [isDragging, setIsDragging] = useState(false);

  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file && (file.type.startsWith('audio/') || file.name.endsWith('.wav') || file.name.endsWith('.mp3'))) {
      onFileUpload(file);
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (file) onFileUpload(file);
  };

  return (
    <div className={`file-upload card ${isDragging ? 'dragging' : ''}`}>
      {!fileInfo ? (
        <label className="upload-label">
          <input type="file" accept="audio/*" onChange={handleFileChange} disabled={isLoading} />
          <div className="upload-icon-wrapper">
            <Upload size={32} />
          </div>
          <div className="upload-text">
            <h3>Upload Bird Audio</h3>
            <p>Drag and drop or click to browse</p>
            <span className="file-types">Supports .wav, .mp3, .flac</span>
          </div>
        </label>
      ) : (
        <div className="file-info-view">
          <div className="file-status">
            <div className="status-icon success">
              <CheckCircle size={20} />
            </div>
            <div className="file-details">
              <div className="file-name-row">
                <FileAudio size={16} />
                <span className="name">{fileInfo.name}</span>
              </div>
              <div className="meta">{fileInfo.size} • {fileInfo.format}</div>
            </div>
            <button className="remove-btn" onClick={() => onFileUpload(null)}>
              <X size={18} />
            </button>
          </div>
        </div>
      )}
      
      <div 
        className="drop-overlay"
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      />
    </div>
  );
};

export default FileUpload;