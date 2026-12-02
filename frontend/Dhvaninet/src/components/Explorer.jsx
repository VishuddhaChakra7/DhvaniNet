import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import {
  ArrowUp,
  RotateCcw,
  MapPin,
  ImagePlus,
  X,
  Sparkles,
  Camera,
  Volume2,
  Compass,
  Bird,
  Globe,
  Copy,
  Check,
  Trees,
  Utensils
} from 'lucide-react';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import { chatExplorer, getSpeciesImage } from '../services/api';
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
  "Upload or paste a photo of a bird to identify it...",
  "How do Arctic Terns navigate thousands of miles?",
  "What is the difference between a Crow and a Raven?",
  "How can I recognize a Barn Swallow call in flight?"
];

const QUICK_PROMPTS = [
  {
    id: 'photo-id',
    icon: Camera,
    label: 'Identify from photo',
    action: 'upload'
  },
  {
    id: 'compare',
    icon: Bird,
    label: 'Crow vs. Raven',
    prompt: 'What are the key field marks and vocal differences between a Crow and a Raven?'
  },
  {
    id: 'calls',
    icon: Volume2,
    label: 'Dawn chorus calls',
    prompt: 'Why do songbirds sing most intensely during the dawn chorus, and how do alarm calls differ?'
  },
  {
    id: 'migration',
    icon: Compass,
    label: 'Arctic Tern flyways',
    prompt: 'How do Arctic Terns navigate over 40,000 miles during annual migration?'
  }
];

const Explorer = ({ history = [] }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingHasImage, setLoadingHasImage] = useState(false);
  const [imagePreview, setImagePreview] = useState(null);
  const [imageB64, setImageB64] = useState(null);
  const [copiedIdx, setCopiedIdx] = useState(null);
  const [speciesThumbMap, setSpeciesThumbMap] = useState({});
  const [isDragging, setIsDragging] = useState(false);

  const messagesEndRef = useRef(null);
  const fileInputRef = useRef(null);
  const inputRef = useRef(null);
  const dragCounterRef = useRef(0);

  // Recent unique detected species from user's history for 1-click quick exploration
  const recentBirds = useMemo(() => {
    const seen = new Set();
    const list = [];
    for (const item of history) {
      const name = item?.bird;
      if (!name || name === 'Unknown' || name === 'Unknown Species' || seen.has(name)) continue;
      seen.add(name);
      list.push({ name, sci_name: item.sci_name || '' });
      if (list.length >= 4) break;
    }
    return list;
  }, [history]);

  // Pre-populate chat input when navigated via "Ask AvianAI"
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

  // Typewriter cycling placeholder effect
  const [placeholderText, setPlaceholderText] = useState('');
  const [placeholderIdx, setPlaceholderIdx] = useState(0);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (input) return;
    const currentFullText = PLACEHOLDERS[placeholderIdx];
    let timer;

    if (!isDeleting) {
      if (placeholderText.length < currentFullText.length) {
        timer = setTimeout(() => {
          setPlaceholderText(currentFullText.slice(0, placeholderText.length + 1));
        }, 35);
      } else {
        timer = setTimeout(() => setIsDeleting(true), 2200);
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
  }, [placeholderText, isDeleting, placeholderIdx, input]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  // Fetch Wikipedia thumbnails asynchronously for species_meta cards in AI replies
  useEffect(() => {
    const missing = messages
      .map((m) => m.species_meta)
      .filter((meta) => meta?.common_name && !(meta.common_name in speciesThumbMap));

    if (missing.length === 0) return;

    let cancelled = false;
    missing.forEach(async (meta) => {
      const data = await getSpeciesImage(meta.common_name, meta.scientific_name || '');
      if (cancelled) return;
      setSpeciesThumbMap((prev) => ({
        ...prev,
        [meta.common_name]: data?.thumbnail || null
      }));
    });

    return () => {
      cancelled = true;
    };
  }, [messages, speciesThumbMap]);

  const processImageFile = (file) => {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setImagePreview(ev.target.result);
      setImageB64(ev.target.result);
    };
    reader.readAsDataURL(file);
  };

  const handleImageSelect = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    processImageFile(file);
    e.target.value = '';
  };

  const handlePasteEvent = (e) => {
    const clipboardData = e.clipboardData || window.clipboardData;
    if (!clipboardData) return;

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

  useEffect(() => {
    window.addEventListener('paste', handlePasteEvent);
    return () => window.removeEventListener('paste', handlePasteEvent);
  }, []);

  const handleDragEnter = (e) => {
    e.preventDefault();
    dragCounterRef.current += 1;
    if (e.dataTransfer?.types?.includes('Files')) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    dragCounterRef.current -= 1;
    if (dragCounterRef.current <= 0) {
      dragCounterRef.current = 0;
      setIsDragging(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    dragCounterRef.current = 0;
    setIsDragging(false);
    if (e.dataTransfer?.files?.length > 0) {
      for (let i = 0; i < e.dataTransfer.files.length; i++) {
        const file = e.dataTransfer.files[i];
        if (file.type && file.type.startsWith('image/')) {
          processImageFile(file);
          break;
        }
      }
    }
  };

  const clearImage = () => {
    setImagePreview(null);
    setImageB64(null);
  };

  const handleSendMessage = async (textToSend) => {
    const query = (textToSend || input).trim();
    if ((!query && !imageB64) || loading) return;

    const userMsg = {
      role: 'user',
      content: query || 'Identify this bird for me.',
      imagePreview: imagePreview || null
    };

    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    setInput('');

    const capturedImage = imageB64;
    setLoadingHasImage(Boolean(capturedImage));
    clearImage();
    setLoading(true);

    try {
      const savedLat = localStorage.getItem('dhvaninet_default_lat') || '12.9716';
      const savedLng = localStorage.getItem('dhvaninet_default_lng') || '77.5946';

      const historyContext = newMessages.map((m) => ({ role: m.role, content: m.content }));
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
        suggested_prompts: response.suggested_prompts || []
      };

      setMessages((prev) => [...prev, aiMsg]);
    } catch (err) {
      console.error('Chat error:', err);
      setMessages((prev) => [
        ...prev,
        {
          role: 'model',
          content: err.message || 'Could not complete ornithology lookup. Please check your network or API keys.',
          error: true
        }
      ]);
    } finally {
      setLoading(false);
      setLoadingHasImage(false);
    }
  };

  const handleClearChat = () => {
    setMessages([]);
    setInput('');
    clearImage();
  };

  const handleCopyReply = (text, idx) => {
    if (!navigator.clipboard) return;
    navigator.clipboard.writeText(text).then(() => {
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1800);
    });
  };

  const handleViewSpeciesRange = (meta) => {
    navigate('/map', {
      state: {
        species: {
          name: meta.common_name,
          sci_name: meta.scientific_name || '',
          code: meta.ebird_code || '',
          showRange: true
        },
        showRange: true
      }
    });
  };

  const isThreadActive = messages.length > 0;

  return (
    <div
      className={`explorer-page ${isThreadActive ? 'thread-active' : 'centered-home'} ${isDragging ? 'is-dragging' : ''}`}
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onDragOver={(e) => e.preventDefault()}
    >
      {/* Subtle architectural & acoustic backdrop */}
      <div className="explorer-backdrop" aria-hidden="true">
        <div className="backdrop-glow backdrop-glow-top" />
        <div className="backdrop-glow backdrop-glow-side" />
        <div className="backdrop-dot-grid" />
        <svg className="backdrop-contours" viewBox="0 0 1200 720" fill="none" preserveAspectRatio="xMidYMid slice">
          <circle cx="600" cy="340" r="190" stroke="url(#contourGrad)" strokeWidth="1" strokeDasharray="3 7" />
          <circle cx="600" cy="340" r="295" stroke="url(#contourGrad)" strokeWidth="0.9" />
          <circle cx="600" cy="340" r="415" stroke="url(#contourGrad)" strokeWidth="0.75" strokeDasharray="2 9" />
          <path d="M-40 530 C 210 475, 410 585, 620 520 C 830 455, 1020 555, 1240 495" stroke="url(#waveGrad)" strokeWidth="1" />
          <path d="M-40 568 C 240 518, 430 618, 650 558 C 860 500, 1040 588, 1240 535" stroke="url(#waveGrad)" strokeWidth="0.8" />
          <defs>
            <linearGradient id="contourGrad" x1="200" y1="60" x2="1000" y2="620" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#10a37f" stopOpacity="0.22" />
              <stop offset="50%" stopColor="#0f766e" stopOpacity="0.09" />
              <stop offset="100%" stopColor="#0f172a" stopOpacity="0.14" />
            </linearGradient>
            <linearGradient id="waveGrad" x1="0" y1="520" x2="1200" y2="520" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#10a37f" stopOpacity="0" />
              <stop offset="35%" stopColor="#10a37f" stopOpacity="0.18" />
              <stop offset="65%" stopColor="#0f766e" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#0f172a" stopOpacity="0" />
            </linearGradient>
          </defs>
        </svg>
      </div>

      {/* Hidden shared file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handleImageSelect}
        id="explorer-image-upload"
      />

      {/* Sticky Header in Active Conversation */}
      {isThreadActive && (
        <header className="explorer-header">
          <div className="explorer-brand-group">
            <span className="explorer-brand-icon">
              <Sparkles size={14} />
            </span>
            <div className="explorer-brand-text">
              <span className="explorer-brand-title">AvianAI Explorer</span>
              <span className="explorer-brand-divider" />
              <span className="explorer-brand-sub">Field Naturalist</span>
            </div>
          </div>
          <button className="explorer-reset-btn" onClick={handleClearChat} title="Start a fresh conversation">
            <RotateCcw size={13} />
            <span>New Chat</span>
          </button>
        </header>
      )}

      {!isThreadActive ? (
        /* ============================ */
        /* HOME SCREEN                  */
        /* ============================ */
        <div className="explorer-hero">
          <h1 className="explorer-heading">
            What would you like to discover <span className="heading-accent">about birds?</span>
          </h1>
          <p className="explorer-subheading">
            Species ecology, vocalizations, and flyways — or drop a photo to identify any bird.
          </p>

          {imagePreview && (
            <div className="hero-image-preview">
              <img src={imagePreview} alt="Selected bird" className="preview-thumb" />
              <button className="remove-image-btn" onClick={clearImage} title="Remove image">
                <X size={14} />
              </button>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="hero-search-bar"
          >
            <button
              type="button"
              className={`image-upload-btn ${imagePreview ? 'has-image' : ''}`}
              onClick={() => fileInputRef.current?.click()}
              title="Upload or paste a bird photo (Ctrl+V)"
            >
              <ImagePlus size={17} />
            </button>

            <input
              ref={inputRef}
              type="text"
              className="hero-input"
              placeholder={
                isDragging
                  ? 'Drop bird photo here to identify...'
                  : imagePreview
                  ? 'Ask a question about this bird...'
                  : placeholderText || 'Ask anything about birds...'
              }
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onPaste={handlePasteEvent}
              autoFocus
            />

            {!input && !imagePreview && (
              <span className="search-shortcut-cue" aria-hidden="true">
                <kbd>Ctrl</kbd>
                <span>+</span>
                <kbd>V</kbd>
                <span className="cue-text">photo</span>
              </span>
            )}

            <button
              type="submit"
              className={`hero-send-btn ${(input.trim() || imagePreview) ? 'active' : ''}`}
              disabled={!input.trim() && !imagePreview}
              title="Send message"
            >
              <ArrowUp size={17} />
            </button>
          </form>

          {/* Minimal Quick Prompt Pills */}
          <div className="explorer-quick-pills">
            {QUICK_PROMPTS.map((item) => {
              const IconComp = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  className="quick-prompt-pill"
                  onClick={() => {
                    if (item.action === 'upload') {
                      fileInputRef.current?.click();
                    } else {
                      handleSendMessage(item.prompt);
                    }
                  }}
                >
                  <IconComp size={14} className="quick-pill-icon" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* Quick-Ask Recent Audio Detections */}
          {recentBirds.length > 0 && (
            <div className="explorer-recent-strip">
              <span className="recent-strip-label">
                <span className="recent-live-dot" />
                From your logs
              </span>
              <div className="recent-strip-chips">
                {recentBirds.map((b) => (
                  <button
                    key={b.name}
                    type="button"
                    className="recent-bird-chip"
                    onClick={() =>
                      handleSendMessage(
                        `Tell me about the ${b.name}${b.sci_name ? ` (${b.sci_name})` : ''} I detected—what are its calls, habitat, and field marks?`
                      )
                    }
                  >
                    <span>{b.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* ============================ */
        /* ACTIVE THREAD VIEW           */
        /* ============================ */
        <div className="active-thread-container">
          <div className="thread-scroll-area">
            {messages.map((msg, index) => (
              <div key={index} className={`msg-row ${msg.role === 'user' ? 'user-msg' : 'ai-msg'}`}>
                {msg.role === 'user' ? (
                  <div className="user-bubble">
                    {msg.imagePreview && (
                      <div className="user-bubble-image">
                        <img src={msg.imagePreview} alt="Uploaded bird" className="bubble-thumb" />
                      </div>
                    )}
                    <span>{msg.content}</span>
                  </div>
                ) : (
                  <div className={`ai-content-box ${msg.error ? 'error-box' : ''}`}>
                    <div className="ai-bubble-top">
                      <span className="ai-sender-tag">
                        <Sparkles size={12} />
                        AvianAI
                      </span>
                      <button
                        type="button"
                        className="ai-copy-btn"
                        onClick={() => handleCopyReply(msg.content, index)}
                        title="Copy answer"
                      >
                        {copiedIdx === index ? <Check size={12} /> : <Copy size={12} />}
                        <span>{copiedIdx === index ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>

                    <div className="ai-text-stream markdown-content">
                      <ReactMarkdown>{msg.content}</ReactMarkdown>
                    </div>

                    {/* Enriched Species Spotlight Card */}
                    {msg.species_meta && (
                      <div className="explorer-species-card">
                        <div className="species-card-top">
                          {speciesThumbMap[msg.species_meta.common_name] && (
                            <img
                              src={speciesThumbMap[msg.species_meta.common_name]}
                              alt={msg.species_meta.common_name}
                              className="species-card-thumb"
                            />
                          )}
                          <div className="species-card-titles">
                            <div className="species-title-row">
                              <span className="common-title">{msg.species_meta.common_name}</span>
                              {msg.species_meta.conservation_status && (
                                <span className="status-pill">{msg.species_meta.conservation_status}</span>
                              )}
                            </div>
                            {msg.species_meta.scientific_name && (
                              <span className="sci-title">{msg.species_meta.scientific_name}</span>
                            )}
                            <div className="species-card-actions">
                              <button
                                type="button"
                                className="species-range-cta"
                                onClick={() => handleViewSpeciesRange(msg.species_meta)}
                              >
                                <Globe size={13} />
                                <span>Show Global Range</span>
                              </button>
                            </div>
                          </div>
                        </div>

                        <div className="species-facts-grid">
                          {msg.species_meta.habitat && (
                            <div className="species-fact-item">
                              <span className="fact-label"><Trees size={12} /> Habitat</span>
                              <span className="fact-val">{msg.species_meta.habitat}</span>
                            </div>
                          )}
                          {msg.species_meta.diet && (
                            <div className="species-fact-item">
                              <span className="fact-label"><Utensils size={12} /> Diet</span>
                              <span className="fact-val">{msg.species_meta.diet}</span>
                            </div>
                          )}
                        </div>

                        {msg.species_meta.fun_fact && (
                          <div className="species-fun-fact">
                            <strong>Field Note:</strong> {msg.species_meta.fun_fact}
                          </div>
                        )}

                        {msg.species_meta.sightings && msg.species_meta.sightings.length > 0 && (
                          <div className="minimal-map-wrap">
                            <div className="map-caption-small">
                              <MapPin size={12} />
                              <span>Recent eBird Sightings ({msg.species_meta.sightings.length})</span>
                            </div>
                            <div className="leaflet-shell">
                              <MapContainer
                                center={[msg.species_meta.sightings[0].lat, msg.species_meta.sightings[0].lng]}
                                zoom={3}
                                scrollWheelZoom={false}
                                style={{ height: '165px', width: '100%' }}
                              >
                                <TileLayer
                                  attribution="&copy; OpenStreetMap"
                                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                                />
                                {msg.species_meta.sightings.map((s, sIdx) => (
                                  <Marker key={sIdx} position={[s.lat, s.lng]}>
                                    <Popup>
                                      <strong>{msg.species_meta.common_name}</strong>
                                      <br />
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
                            type="button"
                            className="minimal-chip-btn"
                            onClick={() => handleSendMessage(prompt)}
                            disabled={loading}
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

            {loading && (
              <div className="msg-row ai-msg">
                <div className="ai-thinking-pill">
                  <span className="pulse-dots-loader">
                    <span className="dot"></span>
                    <span className="dot"></span>
                    <span className="dot"></span>
                  </span>
                  <span>{loadingHasImage ? 'Identifying bird photo...' : 'Consulting AvianAI...'}</span>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <footer className="thread-footer">
            {imagePreview && (
              <div className="thread-image-preview-wrap">
                <div className="thread-image-preview">
                  <img src={imagePreview} alt="Selected bird" className="preview-thumb" />
                  <button className="remove-image-btn" onClick={clearImage} title="Remove image">
                    <X size={12} />
                  </button>
                </div>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendMessage();
              }}
              className="thread-input-bar"
            >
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
                placeholder={imagePreview ? 'Ask about this bird...' : (placeholderText || 'Ask a follow-up or paste an image...')}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onPaste={handlePasteEvent}
                disabled={loading}
              />

              <button
                type="submit"
                className={`thread-send-btn ${(input.trim() || imagePreview) ? 'active' : ''}`}
                disabled={(!input.trim() && !imagePreview) || loading}
                title="Send message"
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
