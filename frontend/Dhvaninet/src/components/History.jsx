import React from 'react';
import { 
  History as HistoryIcon, 
  Search, 
  FileAudio, 
  Calendar,
  ChevronRight,
  MoreVertical,
  Filter
} from 'lucide-react';
import './History.css';

const History = ({ history, onSelect }) => {
  return (
    <div className="history-view">
      <header className="view-header">
        <div className="header-top">
          <h1 className="view-title">Analysis History</h1>
          <div className="header-actions">
            <div className="search-bar">
              <Search size={18} />
              <input type="text" placeholder="Search past recordings..." />
            </div>
            <button className="icon-btn"><Filter size={20} /></button>
          </div>
        </div>
        <p className="view-subtitle">Access and reload your previous bird sound classifications.</p>
      </header>

      <div className="history-table-container card">
        <table className="history-table">
          <thead>
            <tr>
              <th>Recording</th>
              <th>Species Detected</th>
              <th>Confidence</th>
              <th>Date Analyzed</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {history.map((item) => (
              <tr key={item.id} className="history-row" onClick={() => onSelect(item)}>
                <td>
                  <div className="file-info">
                    <div className="file-icon"><FileAudio size={18} /></div>
                    <span className="file-name">{item.name}</span>
                  </div>
                </td>
                <td>
                  <span className="species-tag">{item.bird}</span>
                </td>
                <td>
                  <div className="conf-pill" style={{ '--conf': `${item.conf}%` }}>
                    {item.conf}%
                  </div>
                </td>
                <td>
                  <div className="date-info">
                    <Calendar size={14} />
                    <span>{item.time}</span>
                  </div>
                </td>
                <td className="actions-cell">
                  <button className="row-action"><MoreVertical size={16} /></button>
                  <ChevronRight size={18} className="arrow-icon" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default History;
