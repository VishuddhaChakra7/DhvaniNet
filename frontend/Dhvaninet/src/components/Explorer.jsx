import React, { useState, useRef, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import { 
  ArrowUp, 
  RotateCcw, 
  MapPin,
  ImagePlus,
  X
} from 'lucide-react';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import { chatExplorer } from '../services/api';
import 'leaflet/dist/leaflet.css';
import './Explorer.css';

// Leaflet marker configuration
import L from 'leaflet';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

let DefaultIcon = L.icon({
    iconUrl: markerIcon,
    shadowUrl: markerShadow,
    iconSize: [18, 30],
    iconAnchor: [9, 30]
});
L.Marker.prototype.options.icon = DefaultIcon;

const PLACEHOLDERS = [
  "Ask about the Harpy Eagle and its hunting tactics...",
  "Upload a photo of a bird to identify it instantly...",
  "How do Arctic Terns navigate 44,000 miles across oceans?...",
  "What is the difference between a Crow and a Raven?...",
  "Which birds have the most colorful rainbow plumage?",
  "Describe the courtship dance of the Greater Bird of Paradise..."
];

const Explorer = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [imagePreview, setImagePreview] = useState(null); // data URL for preview
  const [imageB64, setImageB64] = useState(null);         // base64 to send
  const messagesEndRef = useRef(null);
  const fileInputRef = useRef(null);
  const inputRef = useRef(null);

  // Pre-populate chat input when navigated from Dashboard, History, Map, or PredictionCard ("Ask AvianAI")
  useEffect(() => {
    const state = location.state;
    if (!state) return;

    let prefill = '';
    if (typeof state.prefilledQuery === 'string' && state.prefilledQuery.trim()) {
      prefill = state.prefilledQuery.trim();
    } else if (state.prefilledSpecies) {
      const sp = state.prefilledSpecies;
      const spName = sp.name || sp.common_name || sp.species_name || '';
      const spSci = sp.scientific_name || sp.sci_name || '';
      if (spName) {
        prefill = `Tell me about the ${spName}${spSci ? ` (${spSci})` : ''} that I identified. What are its distinctive vocalizations, field marks, and habitat?`;
      }
    }

    if (prefill) {
      setInput(prefill);
      setTimeout(() => inputRef.current?.focus(), 60);
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [location.state, location.pathname, navigate]);

  // Typewriter Cycling Placeholder Effect
  const [placeholderText, setPlaceholderText] = useState('');
  const [placeholderIdx, setPlaceholderIdx] = useState(0);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    const currentFullText = PLACEHOLDERS[placeholderIdx];
    let timer;

    if (!isDeleting) {
      if (placeholderText.length < currentFullText.length) {
        timer = setTimeout(() => {
          setPlaceholderText(currentFullText.slice(0, placeholderText.length + 1));
        }, 35);
      } else {
        timer = setTimeout(() => {
          setIsDeleting(true);
        }, 2200);
      }
    } else {
      if (placeholderText.length > 0) {
        timer = setTimeout(() => {
          setPlaceholderText(currentFullText.slice(0, placeholderText.length - 1));
        }, 18);
      } else {
        setIsDeleting(false);
        setPlaceholderIdx((prev) => (prev + 1) % PLACEHOLDERS.length);
      }
    }

    return () => clearTimeout(timer);
  }, [placeholderText, isDeleting, placeholderIdx]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading]);

  // Helper to process an image file
  const processImageFile = (file) => {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setImagePreview(ev.target.result);
      setImageB64(ev.target.result); // full data URL — backend strips prefix
    };
    reader.readAsDataURL(file);
  };

  // Handle image file selection from file input
  const handleImageSelect = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    processImageFile(file);
    // Reset file input so same file can be re-selected
    e.target.value = '';
  };

  // Common clipboard paste handler for inputs & window
  const handlePasteEvent = (e) => {
    const clipboardData = e.clipboardData || window.clipboardData;
    if (!clipboardData) return;

    // 1. Check for files (e.g. copied image file from file explorer or screenshot)
    if (clipboardData.files && clipboardData.files.length > 0) {
      for (let i = 0; i < clipboardData.files.length; i++) {
        const file = clipboardData.files[i];
        if (file.type && file.type.startsWith('image/')) {
          e.preventDefault();
          processImageFile(file);
          return;
        }
      }
    }

    // 2. Check for clipboard items (e.g. image copied from browser or snipping tool)
    if (clipboardData.items && clipboardData.items.length > 0) {
      for (let i = 0; i < clipboardData.items.length; i++) {
        const item = clipboardData.items[i];
        if (item.type && item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            processImageFile(file);
            return;
          }
        }
      }
    }
  };

  // Handle clipboard paste (Ctrl+V) anywhere on the page
  useEffect(() => {
    window.addEventListener('paste', handlePasteEvent);
    return () => window.removeEventListener('paste', handlePasteEvent);
  }, []);

  // Handle drag and drop image files
  const handleDrop = (e) => {
    e.preventDefault();
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      for (let i = 0; i < e.dataTransfer.files.length; i++) {
        const file = e.dataTransfer.files[i];
        if (file.type && file.type.startsWith('image/')) {
          processImageFile(file);
          break;
        }
      }
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
  };

  const clearImage = () => {
    setImagePreview(null);
    setImageB64(null);
  };

  const handleSendMessage = async (textToSend) => {
    const query = (textToSend || input).trim();
    if ((!query && !imageB64) || loading) return;

    // Build display message — include image preview URL if any
    const userMsg = { 
      role: 'user', 
      content: query || 'Identify this bird for me.',
      imagePreview: imagePreview || null
    };

    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    setInput('');

    const capturedImage = imageB64;
    clearImage();
    setLoading(true);

    try {
      const savedLat = localStorage.getItem('dhvaninet_default_lat') || '-1.2921';
      const savedLng = localStorage.getItem('dhvaninet_default_lng') || '36.8219';

      const historyContext = newMessages.map(m => ({ role: m.role, content: m.content }));
      const response = await chatExplorer(
        userMsg.content,
        historyContext,
        savedLat,
        savedLng,
        capturedImage
      );

      const aiMsg = {
        role: 'model',
        content: response.reply,
        species_meta: response.species_meta,
        suggested_prompts: response.suggested_prompts || [],
      };

      setMessages(prev => [...prev, aiMsg]);
    } catch (err) {
      console.error("Chat error:", err);
      setMessages(prev => [
        ...prev, 
        { 
          role: 'model', 
          content: err.message || "Could not complete ornithology lookup. Please check your network or API keys.",
          error: true
        }
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleClearChat = () => {
    setMessages([]);
    setInput('');
    clearImage();
  };

  const isThreadActive = messages.length > 0;

  return (
    <div 
      className={`minimal-explorer-page ${isThreadActive ? 'thread-active' : 'centered-home'}`}
      onDrop={handleDrop}
      onDragOver={handleDragOver}
    >
      {/* Top Header when in conversation */}
      {isThreadActive && (
        <header className="minimal-header">
          <div className="header-brand">
            <span className="brand-dot"></span>
            <span className="brand-text">Avian AI</span>
          </div>
          <button className="minimal-reset-btn" onClick={handleClearChat} title="Reset Conversation">
            <RotateCcw size={13} />
            <span>New Search</span>
          </button>
        </header>
      )}

      {/* Main Content Area */}
      {!isThreadActive ? (
        /* Pure Minimalist Home */
        <div className="hero-centered-container">
          <h1 className="pure-heading">What would you like to know about birds?</h1>
          
          {/* Image preview on home screen */}
          {imagePreview && (
            <div className="hero-image-preview">
              <img src={imagePreview} alt="Selected bird" className="preview-thumb" />
              <button className="remove-image-btn" onClick={clearImage} title="Remove image">
                <X size={14} />
              </button>
            </div>
          )}

          <form 
            onSubmit={(e) => { e.preventDefault(); handleSendMessage(); }} 
            className="hero-search-bar"
          >
            {/* Hidden file input */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={handleImageSelect}
              id="hero-image-upload"
            />
            {/* Image upload button */}
            <button
              type="button"
              className={`image-upload-btn ${imagePreview ? 'has-image' : ''}`}
              onClick={() => fileInputRef.current?.click()}
              title="Upload or paste image (Ctrl+V)"
            >
              <ImagePlus size={18} />
            </button>

            <input
              ref={inputRef}
              type="text"
              className="hero-input"
              placeholder={placeholderText || "Ask anything about any bird..."}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onPaste={handlePasteEvent}
              autoFocus
            />
            <button 
              type="submit" 
              className={`hero-send-btn ${(input.trim() || imagePreview) ? 'active' : ''}`}
              disabled={!input.trim() && !imagePreview}
            >
              <ArrowUp size={18} />
            </button>
          </form>
          <p className="hero-image-hint">📷 Upload or paste (Ctrl+V) a bird photo to identify it</p>
        </div>
      ) : (
        /* Active Conversation View */
        <div className="active-thread-container">
          <div className="thread-scroll-area">
            {messages.map((msg, index) => (
              <div key={index} className={`msg-row ${msg.role === 'user' ? 'user-msg' : 'ai-msg'}`}>
                {msg.role === 'user' ? (
                  <div className="user-bubble">
                    {/* Show image thumbnail if the user sent one */}
                    {msg.imagePreview && (
                      <div className="user-bubble-image">
                        <img src={msg.imagePreview} alt="Uploaded bird" className="bubble-thumb" />
                      </div>
                    )}
                    {msg.content}
                  </div>
                ) : (
                  <div className="ai-content-box">
                    <div className="ai-text-stream markdown-content">
                      <ReactMarkdown>{msg.content}</ReactMarkdown>
                    </div>

                    {/* Species Metadata Card */}
                    {msg.species_meta && (
                      <div className="minimal-species-box">
                        <div className="box-header">
                          <span className="common-title">{msg.species_meta.common_name}</span>
                          <span className="sci-title">({msg.species_meta.scientific_name})</span>
                          {msg.species_meta.conservation_status && (
                            <span className="status-pill">{msg.species_meta.conservation_status}</span>
                          )}
                        </div>

                        {msg.species_meta.habitat && (
                          <div className="box-meta-row">
                            <span className="label">Habitat:</span>
                            <span className="val">{msg.species_meta.habitat}</span>
                          </div>
                        )}

                        {msg.species_meta.fun_fact && (
                          <div className="box-meta-row trivia">
                            <span className="label">Note:</span>
                            <span className="val">{msg.species_meta.fun_fact}</span>
                          </div>
                        )}

                        {/* Live Sightings Map */}
                        {msg.species_meta.sightings && msg.species_meta.sightings.length > 0 && (
                          <div className="minimal-map-wrap">
                            <div className="map-caption-small">
                              <MapPin size={11} />
                              <span>Recent Sightings (eBird)</span>
                            </div>
                            <div className="leaflet-shell">
                              <MapContainer 
                                center={[msg.species_meta.sightings[0].lat, msg.species_meta.sightings[0].lng]} 
                                zoom={2} 
                                scrollWheelZoom={false} 
                                style={{ height: '160px', width: '100%', borderRadius: '6px' }}
                              >
                                <TileLayer
                                  attribution='&copy; OpenStreetMap'
                                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                                />
                                {msg.species_meta.sightings.map((s, sIdx) => (
                                  <Marker key={sIdx} position={[s.lat, s.lng]}>
                                    <Popup>
                                      <strong>{msg.species_meta.common_name}</strong> <br />
                                      {s.author} ({s.date})
                                    </Popup>
                                  </Marker>
                                ))}
                              </MapContainer>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Follow-up Prompts */}
                    {msg.suggested_prompts && msg.suggested_prompts.length > 0 && (
                      <div className="minimal-chips-row">
                        {msg.suggested_prompts.map((prompt, prIdx) => (
                          <button 
                            key={prIdx} 
                            className="minimal-chip-btn"
                            onClick={() => handleSendMessage(prompt)}
                          >
                            {prompt}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}

            {/* Loading Indicator */}
            {loading && (
              <div className="msg-row ai-msg">
                <div className="pulse-dots-loader">
                  <span className="dot"></span>
                  <span className="dot"></span>
                  <span className="dot"></span>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Fixed Bottom Input in Conversation */}
          <footer className="thread-footer">
            {/* Image preview strip above input */}
            {imagePreview && (
              <div className="thread-image-preview">
                <img src={imagePreview} alt="Selected bird" className="preview-thumb" />
                <button className="remove-image-btn" onClick={clearImage} title="Remove image">
                  <X size={12} />
                </button>
              </div>
            )}
            <form 
              onSubmit={(e) => { e.preventDefault(); handleSendMessage(); }} 
              className="thread-input-bar"
            >
              {/* Hidden file input */}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={handleImageSelect}
                id="thread-image-upload"
              />
              {/* Image upload button */}
              <button
                type="button"
                className={`image-upload-btn ${imagePreview ? 'has-image' : ''}`}
                onClick={() => fileInputRef.current?.click()}
                title="Upload or paste image (Ctrl+V)"
                disabled={loading}
              >
                <ImagePlus size={16} />
              </button>

              <input
                ref={inputRef}
                type="text"
                className="thread-input"
                placeholder={imagePreview ? "Ask about this bird..." : (placeholderText || "Ask a follow-up or paste an image...")}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onPaste={handlePasteEvent}
                disabled={loading}
              />
              <button 
                type="submit" 
                className={`thread-send-btn ${(input.trim() || imagePreview) ? 'active' : ''}`}
                disabled={(!input.trim() && !imagePreview) || loading}
              >
                <ArrowUp size={16} />
              </button>
            </form>
          </footer>
        </div>
      )}
    </div>
  );
};

export default Explorer;
