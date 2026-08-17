import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { X, Sliders, Palette, Shield, User, Download, Trash2, Key } from 'lucide-react';
import './SettingsModal.css';

const SettingsModal = ({ isOpen, onClose }) => {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('ml');

  // Setting States
  const [cnnWeight, setCnnWeight] = useState(0.7);
  const [protoWeight, setProtoWeight] = useState(0.3);
  const [colormap, setColormap] = useState('VIRIDIS');
  const [theme, setTheme] = useState('dark');
  const [defaultLat, setDefaultLat] = useState('20.5937');
  const [defaultLng, setDefaultLng] = useState('78.9629');

  // Load settings on mount
  useEffect(() => {
    const savedCnn = localStorage.getItem('dhvaninet_cnn_weight');
    const savedProto = localStorage.getItem('dhvaninet_proto_weight');
    const savedColormap = localStorage.getItem('dhvaninet_colormap');
    const savedTheme = localStorage.getItem('dhvaninet_theme');
    const savedLat = localStorage.getItem('dhvaninet_default_lat');
    const savedLng = localStorage.getItem('dhvaninet_default_lng');

    if (savedCnn) setCnnWeight(parseFloat(savedCnn));
    if (savedProto) setProtoWeight(parseFloat(savedProto));
    if (savedColormap) setColormap(savedColormap);
    if (savedTheme) setTheme(savedTheme);
    if (savedLat) setDefaultLat(savedLat);
    if (savedLng) setDefaultLng(savedLng);
  }, []);

  const handleCnnChange = (val) => {
    setCnnWeight(val);
    setProtoWeight(parseFloat((1 - val).toFixed(1)));
  };

  const handleSave = () => {
    localStorage.setItem('dhvaninet_cnn_weight', cnnWeight);
    localStorage.setItem('dhvaninet_proto_weight', protoWeight);
    localStorage.setItem('dhvaninet_colormap', colormap);
    localStorage.setItem('dhvaninet_theme', theme);
    localStorage.setItem('dhvaninet_default_lat', defaultLat);
    localStorage.setItem('dhvaninet_default_lng', defaultLng);
    onClose();
  };

  const handleExportData = () => {
    const history = localStorage.getItem('dhvaninet_history');
    if (!history) return alert('No history data to export.');
    
    const blob = new Blob([history], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'dhvaninet_history.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleClearHistory = () => {
    if (window.confirm('Are you sure you want to clear your local history? This action cannot be undone.')) {
      localStorage.removeItem('dhvaninet_history');
      window.location.reload();
    }
  };

  if (!isOpen) return null;

  return (
    <div className="settings-backdrop">
      <div className="settings-container card">
        <header className="settings-header">
          <div className="header-title-group">
            <h2 className="settings-title">App Settings</h2>
            <p className="settings-subtitle">Customize machine learning and UI parameters</p>
          </div>
          <button className="settings-close-btn" onClick={onClose}>
            <X size={20} />
          </button>
        </header>

        <div className="settings-body">
          {/* Navigation Tabs */}
          <aside className="settings-tabs">
            <button 
              className={`tab-btn ${activeTab === 'ml' ? 'active' : ''}`} 
              onClick={() => setActiveTab('ml')}
            >
              <Sliders size={16} />
              <span>Acoustics & ML</span>
            </button>
            <button 
              className={`tab-btn ${activeTab === 'appearance' ? 'active' : ''}`} 
              onClick={() => setActiveTab('appearance')}
            >
              <Palette size={16} />
              <span>Visualizer & UI</span>
            </button>
            <button 
              className={`tab-btn ${activeTab === 'account' ? 'active' : ''}`} 
              onClick={() => setActiveTab('account')}
            >
              <User size={16} />
              <span>Account Info</span>
            </button>
            <button 
              className={`tab-btn ${activeTab === 'privacy' ? 'active' : ''}`} 
              onClick={() => setActiveTab('privacy')}
            >
              <Shield size={16} />
              <span>Data & Privacy</span>
            </button>
          </aside>

          {/* Tab Content Panel */}
          <main className="settings-panel">
            {activeTab === 'ml' && (
              <div className="panel-section">
                <h3>Acoustic Prediction Fusion</h3>
                <p className="section-description">
                  Adjust the confidence weight blend between the raw ConvNeXt CNN predictions and prototype similarity.
                </p>
                <div className="setting-control-group">
                  <div className="slider-label-row">
                    <span>CNN Classifier Weight:</span>
                    <span className="slider-value">{Math.round(cnnWeight * 100)}%</span>
                  </div>
                  <input 
                    type="range" 
                    min="0.1" 
                    max="0.9" 
                    step="0.1" 
                    value={cnnWeight} 
                    onChange={(e) => handleCnnChange(parseFloat(e.target.value))}
                    className="settings-slider"
                  />
                </div>
                <div className="setting-control-group">
                  <div className="slider-label-row">
                    <span>Prototype XAI Weight:</span>
                    <span className="slider-value">{Math.round(protoWeight * 100)}%</span>
                  </div>
                  <input 
                    type="range" 
                    disabled 
                    value={protoWeight} 
                    className="settings-slider disabled"
                  />
                </div>
              </div>
            )}

            {activeTab === 'appearance' && (
              <div className="panel-section">
                <h3>Spectrogram Theme</h3>
                <p className="section-description">Select the colormap style for generated spectrograms.</p>
                <div className="color-presets-grid">
                  {['VIRIDIS', 'MAGMA', 'INFERNO', 'GRAY'].map((preset) => (
                    <button 
                      key={preset}
                      className={`color-preset-card ${colormap === preset ? 'active' : ''}`}
                      onClick={() => setColormap(preset)}
                    >
                      <div className={`preset-preview ${preset.toLowerCase()}`}></div>
                      <span className="preset-name">{preset}</span>
                    </button>
                  ))}
                </div>

                <h3>Default Map Location</h3>
                <div className="coordinate-inputs">
                  <div className="form-group">
                    <label>Latitude</label>
                    <input 
                      type="number" 
                      value={defaultLat} 
                      onChange={(e) => setDefaultLat(e.target.value)} 
                    />
                  </div>
                  <div className="form-group">
                    <label>Longitude</label>
                    <input 
                      type="number" 
                      value={defaultLng} 
                      onChange={(e) => setDefaultLng(e.target.value)} 
                    />
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'account' && (
              <div className="panel-section">
                <h3>User Account</h3>
                <div className="user-details-box">
                  <div className="user-avatar-large">
                    {user?.email?.charAt(0).toUpperCase()}
                  </div>
                  <div className="user-meta-info">
                    <span className="user-email">{user?.email || 'N/A'}</span>
                    <span className="user-role-badge">Free Tier</span>
                  </div>
                </div>

                <h3>Researcher Credentials</h3>
                <div className="api-key-box">
                  <div className="key-header">
                    <Key size={14} />
                    <span>Project ID</span>
                  </div>
                  <span className="key-value">axlfhwmwxskwqwkwpkue</span>
                </div>
              </div>
            )}

            {activeTab === 'privacy' && (
              <div className="panel-section">
                <h3>Export My Records</h3>
                <p className="section-description">Export all your birdsong analysis history records to a backup file.</p>
                <button className="data-action-btn primary-action" onClick={handleExportData}>
                  <Download size={14} />
                  <span>Download Backup</span>
                </button>

                <h3>Clear Local History</h3>
                <p className="section-description">Permanently delete your local analyses cache.</p>
                <button className="data-action-btn danger-action" onClick={handleClearHistory}>
                  <Trash2 size={14} />
                  <span>Clear History</span>
                </button>
              </div>
            )}
          </main>
        </div>

        <footer className="settings-footer">
          <button className="btn-cancel" onClick={onClose}>Cancel</button>
          <button className="btn-save" onClick={handleSave}>Save Settings</button>
        </footer>
      </div>
    </div>
  );
};

export default SettingsModal;
