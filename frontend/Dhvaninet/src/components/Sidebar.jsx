import React from 'react';
import { NavLink } from 'react-router-dom';
import { 
  Plus, 
  Search, 
  LayoutDashboard, 
  Map as MapIcon, 
  History as HistoryIcon, 
  Compass,
  ChevronLeft,
  ChevronRight,
  Bird,
  MessageSquare
} from 'lucide-react';
import './Sidebar.css';

const Sidebar = ({ 
  open, 
  onToggle, 
  onNewAnalysis, 
  history, 
  onSelectHistory 
}) => {
  const menuItems = [
    { id: 'identify', path: '/identify', label: 'Identify', icon: <Search size={20} /> },
    { id: 'dashboard', path: '/dashboard', label: 'Dashboard', icon: <LayoutDashboard size={20} /> },
    { id: 'explorer', path: '/explorer', label: 'Explorer', icon: <Compass size={20} /> },
    { id: 'map', path: '/map', label: 'Map', icon: <MapIcon size={20} /> },
    { id: 'history', path: '/history', label: 'History', icon: <HistoryIcon size={20} /> },
  ];

  return (
    <aside className={`sidebar ${open ? 'expanded' : 'collapsed'}`}>
      <div className="sidebar-header">
        <div className="brand">
          <div className="brand-logo">
            <Bird size={24} color="#10a37f" />
          </div>
          {open && <span className="brand-text">DhvaniNet <span className="badge">AI</span></span>}
        </div>
        <button onClick={onToggle} className="toggle-btn" aria-label="Toggle Sidebar">
          {open ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
        </button>
      </div>

      <div className="sidebar-actions">
        <button className="new-chat-btn" onClick={onNewAnalysis}>
          <Plus size={18} />
          {open && <span>New Analysis</span>}
        </button>
      </div>

      <nav className="sidebar-nav">
        {menuItems.map((item) => (
          <NavLink
            key={item.id}
            to={item.path}
            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            title={!open ? item.label : ''}
          >
            <span className="nav-icon">{item.icon}</span>
            {open && <span className="nav-label">{item.label}</span>}
          </NavLink>
        ))}
      </nav>

      {open && (
        <div className="sidebar-history-container">
          <div className="history-label">Recent Detections</div>
          <div className="history-list dark-scrollbar">
            {history.map((item) => (
              <NavLink 
                key={item.id} 
                to="/identify"
                className="history-item"
                onClick={() => onSelectHistory(item)}
              >
                <MessageSquare size={14} className="history-icon" />
                <div className="history-content">
                  <div className="history-title">{item.name}</div>
                  <div className="history-subtitle">{item.bird} • {item.conf}%</div>
                </div>
              </NavLink>
            ))}
          </div>
        </div>
      )}

      <div className="sidebar-footer">
        <div className="user-profile">
          <div className="avatar">D</div>
          {open && (
            <div className="user-info">
              <div className="username">Dhvani User</div>
              <div className="status">Free Account</div>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};

export default Sidebar;
