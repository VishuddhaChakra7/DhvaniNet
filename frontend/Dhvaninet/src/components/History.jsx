import React, { useState, useMemo } from 'react';
import { 
  History as HistoryIcon, 
  Search, 
  FileAudio, 
  Calendar,
  ChevronRight,
  Globe,
  MessageSquare,
  Compass,
  ArrowUpDown
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import './History.css';

const History = ({ history = [], onSelect }) => {
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState('recent'); // recent, conf, alpha

  const formatDate = (time) => {
    if (!time || time === 'just now') return 'Just now';
    const d = new Date(time);
    if (isNaN(d.getTime())) return String(time);
    return d.toLocaleDateString(undefined, { 
      month: 'short', 
      day: 'numeric', 
      year: 'numeric'
    });
  };

  const filteredHistory = useMemo(() => {
    let list = history.filter(item => {
      const q = searchQuery.toLowerCase();
      return (
        (item.name || '').toLowerCase().includes(q) ||
        (item.bird || '').toLowerCase().includes(q) ||
        (item.sci_name || '').toLowerCase().includes(q)
      );
    });

    if (sortOrder === 'recent') {
      list.sort((a, b) => {
        const timeA = a.time === 'just now' ? Date.now() : new Date(a.time || 0).getTime();
        const timeB = b.time === 'just now' ? Date.now() : new Date(b.time || 0).getTime();
        return (isNaN(timeB) ? 0 : timeB) - (isNaN(timeA) ? 0 : timeA);
      });
    } else if (sortOrder === 'conf') {
      list.sort((a, b) => (b.conf || 0) - (a.conf || 0));
    } else if (sortOrder === 'alpha') {
      list.sort((a, b) => (a.bird || '').localeCompare(b.bird || ''));
    }

    return list;
  }, [history, searchQuery, sortOrder]);

  const handleViewOnMap = (e, item) => {
    e.stopPropagation();
    navigate('/map', {
      state: {
        species: {
          name: item.bird,
          sci_name: item.sci_name && item.sci_name !== 'Aves sp.' ? item.sci_name : '',
          code: item.code || '',
          showRange: true
        },
        showRange: true
      }
    });
  };

  const handleAskAvianAI = (e, item) => {
    e.stopPropagation();
    navigate('/explorer', {
      state: {
        prefilledQuery: `Tell me about the ${item.bird} (${item.sci_name || 'wild bird'}). What are its vocalizations, habitat, and identification marks?`
      }
    });
  };

  return (
    <div className="history-view">
      <header className="view-header">
        <div className="header-top">
          <h1 className="view-title">Analysis History</h1>
          {history.length > 0 && (
            <div className="header-actions">
              <div className="search-bar">
                <Search size={16} />
                <input 
                  type="text" 
                  placeholder="Search past recordings..." 
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                />
                {searchQuery && (
                  <button className="clear-search-btn" onClick={() => setSearchQuery('')}>✕</button>
                )}
              </div>

              <div className="history-sort-select-wrap">
                <ArrowUpDown size={14} className="sort-icon-inline" />
                <select 
                  value={sortOrder} 
                  onChange={e => setSortOrder(e.target.value)}
                  className="history-sort-dropdown"
                >
                  <option value="recent">Most Recent</option>
                  <option value="conf">Highest Confidence</option>
                  <option value="alpha">Species (A–Z)</option>
                </select>
              </div>
            </div>
          )}
        </div>
        <p className="view-subtitle">Access and review all your previous bird sound classifications.</p>
      </header>

      {history.length === 0 ? (
        <div className="empty-history-wrapper">
          <div className="empty-history-card card">
            <div className="empty-history-avatar">
              <HistoryIcon size={32} />
            </div>
            <h3 className="empty-history-title">No Analysis History Yet</h3>
            <p className="empty-history-sub">
              Classify wild bird songs and calls in the Audio Identification studio to build your personal acoustic log archive.
            </p>
            <button className="empty-history-btn" onClick={() => navigate('/identify')}>
              <Compass size={16} />
              <span>Start New Identification</span>
            </button>
          </div>
        </div>
      ) : filteredHistory.length === 0 ? (
        <div className="empty-history-wrapper">
          <div className="empty-history-card card">
            <div className="empty-history-avatar search">
              <Search size={28} />
            </div>
            <h3 className="empty-history-title">No Recordings Found</h3>
            <p className="empty-history-sub">No history matches "{searchQuery}". Try another keyword or clear search.</p>
            <button className="empty-history-btn reset" onClick={() => setSearchQuery('')}>
              Clear Search
            </button>
          </div>
        </div>
      ) : (
        <div className="history-table-container card">
          <table className="history-table">
            <thead>
              <tr>
                <th>Recording</th>
                <th>Species Detected</th>
                <th>Confidence</th>
                <th>Date Analyzed</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredHistory.map((item) => (
                <tr 
                  key={item.id} 
                  className="history-row" 
                  onClick={() => {
                    if (onSelect) onSelect(item);
                    navigate('/identify');
                  }}
                  title="Click to view details in Identify"
                >
                  <td>
                    <div className="file-info">
                      <div className="file-icon"><FileAudio size={18} /></div>
                      <span className="file-name">{item.name}</span>
                    </div>
                  </td>
                  <td>
                    <div className="species-cell-group">
                      <span className="species-tag">{item.bird}</span>
                      {item.sci_name && <span className="species-sci-sub">{item.sci_name}</span>}
                    </div>
                  </td>
                  <td>
                    <div className="conf-pill" style={{ '--conf': `${item.conf || 0}%` }}>
                      <span className="conf-value-txt">{item.conf || 0}%</span>
                    </div>
                  </td>
                  <td>
                    <div className="date-info">
                      <Calendar size={13} />
                      <span>{formatDate(item.time)}</span>
                    </div>
                  </td>
                  <td className="actions-cell">
                    <button 
                      className="history-action-btn map" 
                      onClick={(e) => handleViewOnMap(e, item)}
                      title="View species global range map"
                    >
                      <Globe size={13} />
                      <span>Range</span>
                    </button>
                    <button 
                      className="history-action-btn ai" 
                      onClick={(e) => handleAskAvianAI(e, item)}
                      title="Ask AvianAI about this bird"
                    >
                      <MessageSquare size={13} />
                      <span>AvianAI</span>
                    </button>
                    <ChevronRight size={16} className="arrow-icon" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default History;
