import React, { useState } from 'react';
import { 
  Activity, 
  Bird, 
  ShieldCheck, 
  TrendingUp,
  Calendar,
  MapPin,
  Clock,
  Inbox,
  PieChart as PieIcon,
  Sun,
  Sunrise,
  Sunset,
  Moon
} from 'lucide-react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  ArcElement,
  BarElement,
  Title,
  Tooltip,
  Filler,
  Legend,
} from 'chart.js';
import { Line, Doughnut, Bar } from 'react-chartjs-2';
import './Dashboard.css';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  ArcElement,
  BarElement,
  Title,
  Tooltip,
  Filler,
  Legend
);

const StatCard = ({ title, value, icon, color, active, onClick }) => (
  <div className={`stat-card ${active ? 'active' : ''}`} onClick={onClick} style={{ cursor: 'pointer' }}>
    <div className="stat-card-header">
      <div className={`stat-icon-wrapper ${color}`}>
        {icon}
      </div>
    </div>
    <div className="stat-card-content">
      <h3 className="stat-value">{value}</h3>
      <p className="stat-title">{title}</p>
    </div>
  </div>
);

const Dashboard = ({ fullPage, history = [] }) => {
  const [activeMetricTab, setActiveMetricTab] = useState('detections'); // detections, species, confidence

  // 1. Calculate Real Stats from History
  const totalDetections = history.length;
  
  const speciesList = history
    .map(item => item.bird)
    .filter(b => b && b !== 'Unknown' && b !== 'Unknown Species');
    
  const uniqueSpecies = new Set(speciesList).size;

  const avgConfidence = totalDetections > 0
    ? Math.round(history.reduce((sum, item) => sum + (item.conf || 0), 0) / totalDetections)
    : 0;

  const biodiversityScore = totalDetections > 0
    ? parseFloat(Math.min(uniqueSpecies * 0.8, 10.0).toFixed(1))
    : 0.0;

  // Ecosystem Health status mapping
  let healthStatus = "Low Data";
  let healthClass = "status-critical";
  
  if (biodiversityScore > 0 && biodiversityScore <= 3.0) {
    healthStatus = "Critical";
    healthClass = "status-critical";
  } else if (biodiversityScore > 3.0 && biodiversityScore <= 6.0) {
    healthStatus = "Moderate";
    healthClass = "status-warning";
  } else if (biodiversityScore > 6.0 && biodiversityScore <= 8.5) {
    healthStatus = "Good";
    healthClass = "status-good";
  } else if (biodiversityScore > 8.5) {
    healthStatus = "Excellent";
    healthClass = "status-good";
  }

  // 2. Dynamic Monthly Activity Chart Data based on selected tab
  const getMonthlyChartData = () => {
    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const labels = [];
    const counts = Array(6).fill(0);
    
    // Past 6 months labels
    for (let i = 5; i >= 0; i--) {
      const d = new Date();
      d.setMonth(d.getMonth() - i);
      labels.push(monthNames[d.getMonth()]);
    }
    
    // Group records by month
    history.forEach(item => {
      if (!item.time) return;
      const d = new Date(item.time);
      let monthIndex = -1;
      
      if (item.time === "just now" || isNaN(d.getTime())) {
        monthIndex = 5; // count in active current month
      } else {
        const itemMonthName = monthNames[d.getMonth()];
        monthIndex = labels.indexOf(itemMonthName);
      }
      
      if (monthIndex !== -1) {
        if (activeMetricTab === 'detections') {
          counts[monthIndex]++;
        } else if (activeMetricTab === 'confidence') {
          // Average confidence for that month
          counts[monthIndex] = counts[monthIndex] === 0 
            ? item.conf 
            : Math.round((counts[monthIndex] + item.conf) / 2);
        } else if (activeMetricTab === 'species') {
          // Count unique species up to that month
          counts[monthIndex]++;
        }
      }
    });

    let chartColor = '#10a37f';
    let chartBg = 'rgba(16, 163, 127, 0.05)';
    if (activeMetricTab === 'confidence') {
      chartColor = '#f59e0b';
      chartBg = 'rgba(245, 158, 11, 0.05)';
    } else if (activeMetricTab === 'species') {
      chartColor = '#3b82f6';
      chartBg = 'rgba(59, 130, 246, 0.05)';
    }

    return {
      labels,
      datasets: [
        {
          label: activeMetricTab.toUpperCase(),
          data: counts,
          fill: true,
          backgroundColor: chartBg,
          borderColor: chartColor,
          borderWidth: 2,
          pointBackgroundColor: chartColor,
          tension: 0.4,
        }
      ]
    };
  };

  // 3. Species Share Breakdown (Doughnut Chart)
  const getSpeciesBreakdownData = () => {
    const speciesCounts = {};
    speciesList.forEach(name => {
      speciesCounts[name] = (speciesCounts[name] || 0) + 1;
    });

    // Sort species by frequency
    const sortedSpecies = Object.keys(speciesCounts)
      .sort((a, b) => speciesCounts[b] - speciesCounts[a])
      .slice(0, 5); // top 5

    const dataValues = sortedSpecies.map(name => speciesCounts[name]);
    const labels = sortedSpecies;

    // Remaining species grouped as "Others"
    const otherCount = Object.keys(speciesCounts)
      .filter(name => !sortedSpecies.includes(name))
      .reduce((sum, name) => sum + speciesCounts[name], 0);

    if (otherCount > 0) {
      labels.push("Others");
      dataValues.push(otherCount);
    }

    // Default empty state check
    if (labels.length === 0) {
      return {
        labels: ["No Detections"],
        datasets: [{
          data: [1],
          backgroundColor: ['rgba(255,255,255,0.05)'],
          borderWidth: 0
        }]
      };
    }

    return {
      labels,
      datasets: [{
        data: dataValues,
        backgroundColor: [
          '#10a37f', // primary green
          '#3b82f6', // blue
          '#f59e0b', // amber
          '#8b5cf6', // purple
          '#ec4899', // rose
          '#6e6e80'  // grey for others
        ],
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.1)'
      }]
    };
  };

  // 4. Time of Day Activity Histogram (Bar Chart)
  const getTimeOfDayData = () => {
    const times = { morning: 0, afternoon: 0, evening: 0, night: 0 };
    
    history.forEach(item => {
      if (!item.time || item.time === 'just now') {
        times.morning++; // default fallback
        return;
      }
      
      const date = new Date(item.time);
      if (isNaN(date.getTime())) {
        times.morning++;
        return;
      }
      
      const hour = date.getHours();
      if (hour >= 5 && hour < 12) {
        times.morning++;
      } else if (hour >= 12 && hour < 17) {
        times.afternoon++;
      } else if (hour >= 17 && hour < 21) {
        times.evening++;
      } else {
        times.night++;
      }
    });

    return {
      labels: ['Dawn (5am-12pm)', 'Midday (12pm-5pm)', 'Dusk (5pm-9pm)', 'Night (9pm-5am)'],
      datasets: [{
        label: 'Detections',
        data: [times.morning, times.afternoon, times.evening, times.night],
        backgroundColor: [
          'rgba(250, 204, 21, 0.2)', // Yellow for dawn
          'rgba(249, 115, 22, 0.2)', // Orange for midday
          'rgba(168, 85, 247, 0.2)', // Purple for dusk
          'rgba(59, 130, 246, 0.2)'  // Blue for night
        ],
        borderColor: [
          '#eab308',
          '#f97316',
          '#a855f7',
          '#3b82f6'
        ],
        borderWidth: 1.5,
        borderRadius: 4
      }]
    };
  };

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
        grid: { color: 'rgba(255,255,255,0.03)', drawBorder: false },
        ticks: { 
          font: { family: 'Inter', size: 11 }, 
          color: '#6e6e80',
          stepSize: 1,
          precision: 0
        }
      }
    }
  };

  const barChartOptions = {
    ...chartOptions,
    scales: {
      x: {
        grid: { display: false },
        ticks: { font: { family: 'Inter', size: 11 }, color: '#6e6e80' }
      },
      y: {
        grid: { color: 'rgba(255,255,255,0.03)', drawBorder: false },
        ticks: { 
          font: { family: 'Inter', size: 11 }, 
          color: '#6e6e80',
          stepSize: 1,
          precision: 0
        }
      }
    }
  };

  const doughnutOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        position: 'right',
        labels: {
          font: { family: 'Inter', size: 11 },
          color: '#6e6e80',
          boxWidth: 12
        }
      },
      tooltip: {
        backgroundColor: '#202123',
        padding: 10,
        cornerRadius: 8
      }
    },
    cutout: '65%'
  };

  const recentDetections = history.slice(0, 5);

  return (
    <div className={`dashboard ${fullPage ? 'full-page' : ''}`}>
      <header className="view-header">
        <h1 className="view-title">Ecological Insights</h1>
        <p className="view-subtitle">Real-time biodiversity metrics and detection trends across regions.</p>
      </header>

      {/* Interactive Metric Cards */}
      <div className="stats-grid">
        <StatCard 
          title="Total Detections" 
          value={totalDetections} 
          icon={<Activity size={20} />} 
          color="teal"
          active={activeMetricTab === 'detections'}
          onClick={() => setActiveMetricTab('detections')}
        />
        <StatCard 
          title="Unique Species" 
          value={uniqueSpecies} 
          icon={<Bird size={20} />} 
          color="blue"
          active={activeMetricTab === 'species'}
          onClick={() => setActiveMetricTab('species')}
        />
        <StatCard 
          title="Avg Confidence" 
          value={`${avgConfidence}%`} 
          icon={<ShieldCheck size={20} />} 
          color="amber"
          active={activeMetricTab === 'confidence'}
          onClick={() => setActiveMetricTab('confidence')}
        />
        <StatCard 
          title="Biodiversity Score" 
          value={biodiversityScore} 
          icon={<TrendingUp size={20} />} 
          color="purple"
        />
      </div>

      <div className="dashboard-grid">
        {/* Main Monthly Timeline Graph */}
        <div className="chart-panel card">
          <div className="panel-header">
            <h2 className="panel-title">
              <Calendar size={18} /> 
              {activeMetricTab === 'detections' && ' Monthly Activity Timeline'}
              {activeMetricTab === 'species' && ' Species Growth Timeline'}
              {activeMetricTab === 'confidence' && ' Average Confidence Log'}
            </h2>
          </div>
          <div className="chart-container">
            <Line data={getMonthlyChartData()} options={chartOptions} />
          </div>
        </div>

        {/* Species Breakdown Doughnut Panel */}
        <div className="circular-panel card">
          <div className="panel-header">
            <h2 className="panel-title"><PieIcon size={18} /> Species Share</h2>
          </div>
          <div className="doughnut-chart-container">
            <Doughnut data={getSpeciesBreakdownData()} options={doughnutOptions} />
          </div>
        </div>
      </div>

      <div className="dashboard-grid">
        {/* Time of Day Activity Bar Chart */}
        <div className="chart-panel card">
          <div className="panel-header">
            <h2 className="panel-title">
              <Sunrise size={18} style={{ marginRight: '6px' }} /> 
              Bird Activity by Time of Day
            </h2>
          </div>
          <div className="chart-container">
            <Bar data={getTimeOfDayData()} options={barChartOptions} />
          </div>
          <div className="activity-summary-text">
            <p>
              * Dawn chorus observations and morning hours typically capture higher vocalization patterns.
            </p>
          </div>
        </div>

        {/* Ecosystem Health Progress circle */}
        <div className="circular-panel card">
          <div className="panel-header">
            <h2 className="panel-title"><TrendingUp size={18} /> Ecosystem Index</h2>
          </div>
          <div className="circular-score-container">
            <div className="circular-progress">
              <svg viewBox="0 0 36 36" className="circular-chart">
                <path className="circle-bg"
                  d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                />
                <path className="circle"
                  strokeDasharray={`${(biodiversityScore / 10.0) * 100}, 100`}
                  d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                />
                <text x="18" y="20.35" className="percentage">{biodiversityScore}</text>
              </svg>
            </div>
            <p className="circular-label">Biodiversity Index</p>
            <p className="circular-sub">Status: <span className={healthClass}>{healthStatus}</span></p>
          </div>
        </div>
      </div>

      {/* Recent Detections List */}
      <div className="recent-detections card">
        <div className="panel-header">
          <h2 className="panel-title"><Clock size={18} /> Recent Detections</h2>
        </div>
        <div className="detections-list">
          {recentDetections.map((det) => (
            <div key={det.id} className="det-row">
              <div className="det-avatar">
                <Bird size={16} />
              </div>
              <div className="det-info">
                <div className="det-species">{det.bird}</div>
                <div className="det-meta">
                  {det.lat && det.lng ? (
                    <span><MapPin size={12} /> {det.lat.toFixed(4)}, {det.lng.toFixed(4)}</span>
                  ) : (
                    <span><MapPin size={12} /> Unknown Location</span>
                  )}
                  <span><Clock size={12} /> {det.time === 'just now' ? 'Just Now' : new Date(det.time).toLocaleDateString()}</span>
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

          {recentDetections.length === 0 && (
            <div className="empty-state centered" style={{ padding: '32px', color: 'var(--text-secondary)' }}>
              <Inbox size={32} style={{ marginBottom: '12px', opacity: 0.4 }} />
              <p style={{ fontSize: '0.875rem' }}>No detections recorded yet.</p>
              <p style={{ fontSize: '0.75rem', marginTop: '4px' }}>Analyze an audio clip in the Identify tab to populate your stats!</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Dashboard;