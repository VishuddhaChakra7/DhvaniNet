import React, { useState, useRef, useEffect } from 'react';
import { 
  ArrowUp, 
  RotateCcw, 
  MapPin, 
  Compass, 
  ShieldAlert, 
  Utensils, 
  Lightbulb, 
  Feather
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
  "Identify a bird: small, yellow chest, curved beak...",
  "How do Arctic Terns navigate 44,000 miles across oceans?...",
  "What is the difference between a Crow and a Raven?...",
  "Which birds have the most colorful rainbow plumage?",
  "Describe the courtship dance of the Greater Bird of Paradise..."
];

const Explorer = () => {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef(null);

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

  const handleSendMessage = async (textToSend) => {
    const query = (textToSend || input).trim();
    if (!query || loading) return;

    const userMsg = { role: 'user', content: query };
    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    setInput('');
    setLoading(true);

    try {
      const savedLat = localStorage.getItem('dhvaninet_default_lat') || '-1.2921';
      const savedLng = localStorage.getItem('dhvaninet_default_lng') || '36.8219';

      const historyContext = newMessages.map(m => ({ role: m.role, content: m.content }));
      const response = await chatExplorer(query, historyContext, savedLat, savedLng);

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
          content: "Could not complete ornithology lookup. Please check your network or API keys.",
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
  };

  const isThreadActive = messages.length > 0;

  return (
    <div className={`minimal-explorer-page ${isThreadActive ? 'thread-active' : 'centered-home'}`}>
      {/* Subtle Top Reset when in conversation */}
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
        /* Pure Minimalist Home: Heading + Search Bar */
        <div className="hero-centered-container">
          <h1 className="pure-heading">What would you like to know about birds?</h1>
          
          <form 
            onSubmit={(e) => { e.preventDefault(); handleSendMessage(); }} 
            className="hero-search-bar"
          >
            <input
              type="text"
              className="hero-input"
              placeholder={placeholderText || "Ask anything about any bird..."}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              autoFocus
            />
            <button 
              type="submit" 
              className={`hero-send-btn ${input.trim() ? 'active' : ''}`}
              disabled={!input.trim()}
            >
              <ArrowUp size={18} />
            </button>
          </form>
        </div>
      ) : (
        /* Active Conversation View */
        <div className="active-thread-container">
          <div className="thread-scroll-area">
            {messages.map((msg, index) => (
              <div key={index} className={`msg-row ${msg.role === 'user' ? 'user-msg' : 'ai-msg'}`}>
                {msg.role === 'user' ? (
                  <div className="user-bubble">
                    {msg.content}
                  </div>
                ) : (
                  <div className="ai-content-box">
                    <div className="ai-text-stream">
                      {msg.content.split('\n').map((para, pIdx) => (
                        <p key={pIdx}>{para}</p>
                      ))}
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
            <form 
              onSubmit={(e) => { e.preventDefault(); handleSendMessage(); }} 
              className="thread-input-bar"
            >
              <input
                type="text"
                className="thread-input"
                placeholder={placeholderText || "Ask a follow-up question..."}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={loading}
              />
              <button 
                type="submit" 
                className={`thread-send-btn ${input.trim() ? 'active' : ''}`}
                disabled={!input.trim() || loading}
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
