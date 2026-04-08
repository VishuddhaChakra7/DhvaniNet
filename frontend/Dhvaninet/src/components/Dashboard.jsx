import React from 'react';
import { 
  BarChart, 
  Users, 
  Activity, 
  ShieldCheck, 
  TrendingUp,
  Bird,
  Calendar,
  MapPin,
  Clock
} from 'lucide-react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Filler,
  Legend,
} from 'chart.js';
import { Line } from 'react-chartjs-2';
import { DASHBOARD_STATS } from '../services/mockData';
import './Dashboard.css';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Filler,
  Legend
);

const StatCard = ({ title, value, icon, trend, color }) => (
  <div className="stat-card">
    <div className="stat-card-header">
      <div className={`stat-icon-wrapper ${color}`}>
        {icon}
      </div>
      {trend && (
        <span className={`stat-trend ${trend > 0 ? 'up' : 'down'}`}>
          {trend > 0 ? '+' : ''}{trend}%
        </span>
      )}
    </div>
    <div className="stat-card-content">
      <h3 className="stat-value">{value}</h3>
      <p className="stat-title">{title}</p>
    </div>
  </div>
);

const Dashboard = ({ fullPage }) => {
  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        mode: 'index',
        intersect: false,
        backgroundColor: '#202123',
        titleFont: { family: 'Inter', size: 12 },
        bodyFont: { family: 'Inter', size: 12 },
        padding: 10,
        cornerRadius: 8,
      },
    },
    scales: {
      x: {
        grid: { display: false },
        ticks: { font: { family: 'Inter', size: 11 }, color: '#6e6e80' }
      },
      y: {
        grid: { color: 'rgba(0,0,0,0.05)', drawBorder: false },
        ticks: { font: { family: 'Inter', size: 11 }, color: '#6e6e80' }
      }
    }
  };

  return (
    <div className={`dashboard ${fullPage ? 'full-page' : ''}`}>
      <header className="view-header">
        <h1 className="view-title">Ecological Insights</h1>
        <p className="view-subtitle">Real-time biodiversity metrics and detection trends across regions.</p>
      </header>

      <div className="stats-grid">
        <StatCard 
          title="Total Detections" 
          value={DASHBOARD_STATS.totalDetections.toLocaleString()} 
          icon={<Activity size={20} />} 
          trend={12}
          color="teal"
        />
        <StatCard 
          title="Unique Species" 
          value={DASHBOARD_STATS.uniqueSpecies} 
          icon={<Bird size={20} />} 
          trend={5}
          color="blue"
        />
        <StatCard 
          title="Avg Confidence" 
          value={`${DASHBOARD_STATS.avgConfidence}%`} 
          icon={<ShieldCheck size={20} />} 
          trend={2}
          color="amber"
        />
        <StatCard 
          title="Biodiversity Score" 
          value={DASHBOARD_STATS.biodiversityScore} 
          icon={<TrendingUp size={20} />} 
          trend={8}
          color="purple"
        />
      </div>

      <div className="dashboard-grid">
        <div className="chart-panel card">
          <div className="panel-header">
            <h2 className="panel-title"><Calendar size={18} /> Monthly Activity</h2>
            <div className="panel-actions">
              <button className="panel-btn active">6 Months</button>
              <button className="panel-btn">1 Year</button>
            </div>
          </div>
          <div className="chart-container">
            <Line data={DASHBOARD_STATS.monthlyActivity} options={chartOptions} />
          </div>
        </div>

        <div className="circular-panel card">
          <div className="panel-header">
            <h2 className="panel-title"><TrendingUp size={18} /> Ecosystem Health</h2>
          </div>
          <div className="circular-score-container">
            <div className="circular-progress">
              <svg viewBox="0 0 36 36" className="circular-chart">
                <path className="circle-bg"
                  d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                />
                <path className="circle"
                  strokeDasharray="72, 100"
                  d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                />
                <text x="18" y="20.35" className="percentage">7.2</text>
              </svg>
            </div>
            <p className="circular-label">Biodiversity Index</p>
            <p className="circular-sub">Status: <span className="status-good">Very Good</span></p>
          </div>
        </div>
      </div>

      <div className="recent-detections card">
        <div className="panel-header">
          <h2 className="panel-title"><Clock size={18} /> Recent Detections</h2>
          <button className="text-btn">View All</button>
        </div>
        <div className="detections-list">
          {DASHBOARD_STATS.recentDetections.map((det) => (
            <div key={det.id} className="det-row">
              <div className="det-avatar">
                <Bird size={16} />
              </div>
              <div className="det-info">
                <div className="det-species">{det.species}</div>
                <div className="det-meta">
                  <span><MapPin size={12} /> {det.location}</span>
                  <span><Clock size={12} /> {det.time}</span>
                </div>
              </div>
              <div className="det-score">
                <div className="score-bar-bg">
                  <div className="score-bar-fill" style={{ width: `${det.conf}%` }}></div>
                </div>
                <span className="score-text">{det.conf}%</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default Dashboard;