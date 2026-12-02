import React, { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { 
  Plus, 
  Search, 
  LayoutDashboard, 
  Map as MapIcon, 
  History as HistoryIcon, 
  Compass,
  PanelLeft,
  Bird,
  MessageSquare,
  LogOut
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import './Sidebar.css';

const Sidebar = ({ 
  open, 
  onToggle, 
  history, 
  onSelectHistory,
  onOpenSettings
}) => {
  const { user, logout } = useAuth();
  const [logoState, setLogoState] = useState('green'); // 'green' or 'blue'
  
  const menuItems = [
    { id: 'identify', path: '/identify', label: 'Identify', icon: <Search size={20} /> },
    { id: 'dashboard', path: '/dashboard', label: 'Dashboard', icon: <LayoutDashboard size={20} /> },
    { id: 'explorer', path: '/explorer', label: 'Explorer', icon: <Compass size={20} /> },
    { id: 'map', path: '/map', label: 'Map', icon: <MapIcon size={20} /> },
    { id: 'history', path: '/history', label: 'History', icon: <HistoryIcon size={20} /> },
  ];

  const userInitial = user?.email ? user.email.charAt(0).toUpperCase() : 'U';
  const displayName = user?.email ? user.email.split('@')[0] : 'User';

  return (
    <aside className={`sidebar ${open ? 'expanded' : 'collapsed'}`}>
      <div className="sidebar-header">
        <div className="brand">
          <div 
            className="brand-logo logo-clickable" 
            onClick={() => setLogoState(prev => prev === 'green' ? 'blue' : 'green')}
            title="Click to toggle between Hummingbird and Blue bird!"
          >
            <img 
              key={logoState}
              src={logoState === 'green' ? "/logo_green.png" : "/logo_blue.png"} 
              alt="DhvaniNet" 
            />
          </div>
          <span className="brand-text" style={{ color: '#ffffff' }}>DhvaniNet</span>
        </div>
        <button onClick={onToggle} className="toggle-btn" aria-label="Toggle Sidebar">
          <PanelLeft size={20} strokeWidth={2.5} />
        </button>
      </div>

      {/* Sidebar actions removed for cleaner layout */}

      <nav className="sidebar-nav">
        {menuItems.map((item) => (
          <NavLink
            key={item.id}
            to={item.path}
            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            title={!open ? item.label : ''}
          >
            <span className="nav-icon">{item.icon}</span>
            <span className="nav-label">{item.label}</span>
          </NavLink>
        ))}
      </nav>

      {history.length > 0 && (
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
        <div className="user-profile-wrapper">
          <div
            className="user-profile"
            onClick={onOpenSettings}
            style={{ cursor: 'pointer' }}
            title={!open ? `${displayName} • Settings` : 'Settings'}
          >
            <div className="avatar">{userInitial}</div>
            <div className="user-info">
              <div className="username" title={user?.email}>{displayName}</div>
              <div className="status">Free Account</div>
            </div>
          </div>
          <button onClick={logout} className="logout-btn" title="Sign Out">
            <LogOut size={14} />
          </button>
        </div>
      </div>
    </aside>
  );
};

export default Sidebar;
