import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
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
  Moon,
  Award,
  Sparkles,
  Search,
  ExternalLink,
  Globe,
  MessageSquare,
  ChevronRight,
  CheckCircle2,
  Lock,
  Filter,
  RotateCcw,
  BookOpen,
  Compass,
  Layers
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
import { DEMO_FIELD_RECORDINGS, SPECIES_INFO_MAP } from '../services/mockData';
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

const StatCard = ({ title, value, icon, color, active, onClick, subtitle }) => (
  <div className={`stat-card ${active ? 'active' : ''}`} onClick={onClick} style={{ cursor: onClick ? 'pointer' : 'default' }}>
    <div className="stat-card-header">
      <div className={`stat-icon-wrapper ${color}`}>
        {icon}
      </div>
      {subtitle && <span className="stat-sub-badge">{subtitle}</span>}
    </div>
    <div className="stat-card-content">
      <h3 className="stat-value">{value}</h3>
      <p className="stat-title">{title}</p>
    </div>
  </div>
);

// Helper to categorize time into ecological chorus periods
const getTimeOfDayCategory = (timeStr) => {
  if (!timeStr || timeStr === 'just now') return 'Dawn Chorus';
  const d = new Date(timeStr);
  if (isNaN(d.getTime())) return 'Dawn Chorus';
  const h = d.getHours();
  if (h >= 5 && h < 12) return 'Dawn Chorus';
  if (h >= 12 && h < 17) return 'Midday';
  if (h >= 17 && h < 21) return 'Dusk Activity';
  return 'Night Vocalization';
};

const Dashboard = ({ fullPage, history = [] }) => {
  const navigate = useNavigate();

  // Primary view tabs: 'journal' (Bird Detection Journal) or 'insights' (Telemetry & Charts)
  const [activeViewTab, setActiveViewTab] = useState('journal');
  
  // Metric toggle for line chart in insights tab
  const [activeMetricTab, setActiveMetricTab] = useState('detections');
  
  // Allow user to toggle rich demo data if their own account history is empty
  const [useDemoData, setUseDemoData] = useState(history.length === 0);

  // Journal search & sort state
  const [journalQuery, setJournalQuery] = useState('');
  const [journalSortBy, setJournalSortBy] = useState('recent'); // recent, confidence, times, alpha

  // Active dataset: either live user history or demo telemetry
  const activeHistory = useMemo(() => {
    if (useDemoData) {
      return history.length > 0 ? [...history, ...DEMO_FIELD_RECORDINGS] : DEMO_FIELD_RECORDINGS;
    }
    return history;
  }, [useDemoData, history]);

  // 1. Calculate Real Stats from Active Dataset
  const totalDetections = activeHistory.length;
  
  const rawSpeciesList = activeHistory
    .map(item => item.bird)
    .filter(b => b && b !== 'Unknown' && b !== 'Unknown Species');
    
  const uniqueSpecies = new Set(rawSpeciesList).size;

  const avgConfidence = totalDetections > 0
    ? Math.round(activeHistory.reduce((sum, item) => sum + (item.conf || 0), 0) / totalDetections)
    : 0;

  const biodiversityScore = totalDetections > 0
    ? parseFloat(Math.min(uniqueSpecies * 1.1, 10.0).toFixed(1))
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

  // 2. Aggregate Birder's Journal (Life List of Birds Discovered)
  const journalList = useMemo(() => {
    const speciesMap = new Map();

    activeHistory.forEach(item => {
      const name = item.bird;
      if (!name || name === 'Unknown' || name === 'Unknown Species') return;

      const metadata = SPECIES_INFO_MAP[name] || {};

      if (!speciesMap.has(name)) {
        speciesMap.set(name, {
          name,
          sci_name: item.sci_name || metadata.sci_name || 'Aves sp.',
          thumbnail: item.thumbnail || metadata.thumbnail || 'https://images.unsplash.com/photo-1444464666168-49d633b86797?w=600&auto=format&fit=crop&q=80',
          habitat: metadata.habitat || 'Forests, woodlands, and urban nature reserves',
          status: metadata.status || 'Least Concern (LC)',
          first_found: item.time,
          last_found: item.time,
          times_detected: 1,
          best_conf: item.conf || 0,
          chorus_period: getTimeOfDayCategory(item.time),
          location_name: item.locName || (item.lat && item.lng ? `${item.lat.toFixed(4)}, ${item.lng.toFixed(4)}` : 'Field Acoustic Log'),
          lat: item.lat || null,
          lng: item.lng || null
        });
      } else {
        const existing = speciesMap.get(name);
        existing.times_detected += 1;
        if ((item.conf || 0) > existing.best_conf) {
          existing.best_conf = item.conf;
        }
        if (item.time && (!existing.first_found || new Date(item.time) < new Date(existing.first_found))) {
          existing.first_found = item.time;
        }
        if (item.time && (!existing.last_found || new Date(item.time) > new Date(existing.last_found))) {
          existing.last_found = item.time;
        }
      }
    });

    return Array.from(speciesMap.values());
  }, [activeHistory]);

  // 3. Filter & Sort Journal
  const filteredJournal = useMemo(() => {
    let list = journalList.filter(b => 
      b.name.toLowerCase().includes(journalQuery.toLowerCase()) ||
      b.sci_name.toLowerCase().includes(journalQuery.toLowerCase()) ||
      b.habitat.toLowerCase().includes(journalQuery.toLowerCase())
    );

    if (journalSortBy === 'recent') {
      list.sort((a, b) => new Date(b.last_found || 0) - new Date(a.last_found || 0));
    } else if (journalSortBy === 'confidence') {
      list.sort((a, b) => b.best_conf - a.best_conf);
    } else if (journalSortBy === 'times') {
      list.sort((a, b) => b.times_detected - a.times_detected);
    } else if (journalSortBy === 'alpha') {
      list.sort((a, b) => a.name.localeCompare(b.name));
    }

    return list;
  }, [journalList, journalQuery, journalSortBy]);

  // 4. Calculate Badges & Achievements
  const badges = useMemo(() => {
    const totalCount = activeHistory.length;
    const uniqueCount = journalList.length;

    const hasDawn = activeHistory.some(item => {
      const d = new Date(item.time);
      const h = d.getHours();
      return !isNaN(h) && h >= 5 && h < 11;
    });

    const hasNight = activeHistory.some(item => {
      const d = new Date(item.time);
      const h = d.getHours();
      return !isNaN(h) && (h >= 19 || h < 5);
    });

    const hasPinpoint = activeHistory.some(item => (item.conf || 0) >= 90);

    const hasRaptor = journalList.some(b => 
      ['black kite', 'brahminy kite', 'shikra', 'eagle', 'hawk', 'falcon', 'harrier', 'kite'].some(r => b.name.toLowerCase().includes(r))
    );

    return [
      {
        id: 'first_find',
        title: 'First Encounter',
        desc: 'Recorded and identified your very first wild bird sound',
        icon: '🎵',
        unlocked: totalCount >= 1,
        progress: totalCount >= 1 ? 'Unlocked' : '0 / 1'
      },
      {
        id: 'dawn_chorus',
        title: 'Dawn Chorus Master',
        desc: 'Captured avian vocalizations during the morning chorus (5am - 11am)',
        icon: '🌅',
        unlocked: hasDawn,
        progress: hasDawn ? 'Unlocked' : 'Listen 5am-11am'
      },
      {
        id: 'pinpoint_ear',
        title: 'Pinpoint Ear',
        desc: 'Achieved an acoustic classification certainty of 90% or higher',
        icon: '🎯',
        unlocked: hasPinpoint,
        progress: hasPinpoint ? 'Unlocked' : 'Target: 90%+'
      },
      {
        id: 'biodiversity_champ',
        title: 'Biodiversity Explorer',
        desc: 'Discovered and logged 5 or more unique bird species in your journal',
        icon: '🌿',
        unlocked: uniqueCount >= 5,
        progress: `${Math.min(uniqueCount, 5)} / 5 Species`
      },
      {
        id: 'sky_sentinel',
        title: 'Sky Sentinel',
        desc: 'Identified a raptor or bird of prey in your acoustic logs',
        icon: '🦅',
        unlocked: hasRaptor,
        progress: hasRaptor ? 'Unlocked' : 'Find a Kite/Falcon'
      },
      {
        id: 'night_owl',
        title: 'Night Owl',
        desc: 'Detected nocturnal bird vocalizations after dusk (7pm - 5am)',
        icon: '🦉',
        unlocked: hasNight,
        progress: hasNight ? 'Unlocked' : 'Record past 7pm'
      }
    ];
  }, [activeHistory, journalList]);

  const unlockedBadgesCount = badges.filter(b => b.unlocked).length;

  // 5. Dynamic Monthly Activity Chart Data
  const getMonthlyChartData = () => {
    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const labels = [];
    const counts = Array(6).fill(0);
    
    for (let i = 5; i >= 0; i--) {
      const d = new Date();
      d.setMonth(d.getMonth() - i);
      labels.push(monthNames[d.getMonth()]);
    }
    
    activeHistory.forEach(item => {
      if (!item.time) return;
      const d = new Date(item.time);
      let monthIndex = -1;
      
      if (item.time === "just now" || isNaN(d.getTime())) {
        monthIndex = 5;
      } else {
        const itemMonthName = monthNames[d.getMonth()];
        monthIndex = labels.indexOf(itemMonthName);
      }
      
      if (monthIndex !== -1) {
        if (activeMetricTab === 'detections') {
          counts[monthIndex]++;
        } else if (activeMetricTab === 'confidence') {
          counts[monthIndex] = counts[monthIndex] === 0 
            ? item.conf 
            : Math.round((counts[monthIndex] + item.conf) / 2);
        } else if (activeMetricTab === 'species') {
          counts[monthIndex]++;
        }
      }
    });

    let chartColor = '#f59e0b';
    let chartBg = 'rgba(245, 158, 11, 0.08)';
    if (activeMetricTab === 'confidence') {
      chartColor = '#10b981';
      chartBg = 'rgba(16, 185, 129, 0.08)';
    } else if (activeMetricTab === 'species') {
      chartColor = '#3b82f6';
      chartBg = 'rgba(59, 130, 246, 0.08)';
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
          borderWidth: 2.5,
          pointBackgroundColor: chartColor,
          pointBorderColor: '#ffffff',
          pointBorderWidth: 1.5,
          tension: 0.35,
        }
      ]
    };
  };

  // 6. Species Share Breakdown (Doughnut Chart)
  const getSpeciesBreakdownData = () => {
    const speciesCounts = {};
    rawSpeciesList.forEach(name => {
      speciesCounts[name] = (speciesCounts[name] || 0) + 1;
    });

    const sortedSpecies = Object.keys(speciesCounts)
      .sort((a, b) => speciesCounts[b] - speciesCounts[a])
      .slice(0, 5);

    const dataValues = sortedSpecies.map(name => speciesCounts[name]);
    const labels = sortedSpecies;

    const otherCount = Object.keys(speciesCounts)
      .filter(name => !sortedSpecies.includes(name))
      .reduce((sum, name) => sum + speciesCounts[name], 0);

    if (otherCount > 0) {
      labels.push("Others");
      dataValues.push(otherCount);
    }

    if (labels.length === 0) {
      return {
        labels: ["No Detections"],
        datasets: [{
          data: [1],
          backgroundColor: ['rgba(226, 232, 240, 0.6)'],
          borderWidth: 0
        }]
      };
    }

    return {
      labels,
      datasets: [{
        data: dataValues,
        backgroundColor: [
          '#f59e0b', // amber
          '#10b981', // emerald
          '#3b82f6', // blue
          '#8b5cf6', // purple
          '#ec4899', // rose
          '#94a3b8'  // slate
        ],
        borderWidth: 2,
        borderColor: '#ffffff'
      }]
    };
  };

  // 7. Time of Day Activity Histogram
  const getTimeOfDayData = () => {
    const times = { morning: 0, afternoon: 0, evening: 0, night: 0 };
    
    activeHistory.forEach(item => {
      if (!item.time || item.time === 'just now') {
        times.morning++;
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
      labels: ['Dawn Chorus (5am-12pm)', 'Midday (12pm-5pm)', 'Dusk (5pm-9pm)', 'Night (9pm-5am)'],
      datasets: [{
        label: 'Acoustic Detections',
        data: [times.morning, times.afternoon, times.evening, times.night],
        backgroundColor: [
          'rgba(245, 158, 11, 0.75)', // amber dawn
          'rgba(249, 115, 22, 0.75)', // orange midday
          'rgba(139, 92, 246, 0.75)', // purple dusk
          'rgba(59, 130, 246, 0.75)'  // blue night
        ],
        borderRadius: 8,
        borderWidth: 0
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
        backgroundColor: '#0f172a',
        titleFont: { family: 'Inter', size: 12, weight: 'bold' },
        bodyFont: { family: 'Inter', size: 12 },
        padding: 10,
        cornerRadius: 8,
      },
    },
    scales: {
      x: {
        grid: { display: false },
        ticks: { font: { family: 'Inter', size: 11 }, color: '#64748b' }
      },
      y: {
        grid: { color: 'rgba(226, 232, 240, 0.6)', drawBorder: false },
        ticks: { 
          font: { family: 'Inter', size: 11 }, 
          color: '#64748b',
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
        ticks: { font: { family: 'Inter', size: 11, weight: '500' }, color: '#475569' }
      },
      y: {
        grid: { color: 'rgba(226, 232, 240, 0.6)', drawBorder: false },
        ticks: { 
          font: { family: 'Inter', size: 11 }, 
          color: '#64748b',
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
          font: { family: 'Inter', size: 11, weight: '500' },
          color: '#334155',
          boxWidth: 12,
          padding: 12
        }
      },
      tooltip: {
        backgroundColor: '#0f172a',
        padding: 10,
        cornerRadius: 8
      }
    },
    cutout: '68%'
  };

  // Navigate to MapView with species focused
  const handleViewSpeciesOnMap = (bird) => {
    navigate('/map', {
      state: {
        species: {
          name: bird.name,
          code: bird.name.toLowerCase().replace(/\s+/g, '_')
        }
      }
    });
  };

  // Navigate to Explorer AI chat with prefilled context
  const handleDiscussWithAvianAI = (bird) => {
    navigate('/explorer', {
      state: {
        prefilledQuery: `Tell me about the ${bird.name} (${bird.sci_name}) that I detected in my acoustic sound recordings. What are its distinctive call notes, field marks, and seasonal behavior?`
      }
    });
  };

  return (
    <div className={`dashboard-container ${fullPage ? 'full-page' : ''}`}>
      {/* Header with Title and Mode Switchers */}
      <header className="dashboard-header-bar">
        <div className="header-left">
          <div className="header-badge">
            <Compass size={14} className="header-badge-icon" />
            <span>Ecological Telemetry & Life List</span>
          </div>
          <h1 className="dashboard-title">Avian Insights & Detection Journal</h1>
          <p className="dashboard-subtitle">
            Track acoustic biodiversity, review your bird discoveries, and explore your life list.
          </p>
        </div>

        <div className="header-actions">
          {/* View Mode Tab Switcher */}
          <div className="view-mode-tabs">
            <button 
              className={`mode-tab-btn ${activeViewTab === 'journal' ? 'active' : ''}`}
              onClick={() => setActiveViewTab('journal')}
            >
              <BookOpen size={16} />
              <span>Birder's Journal ({journalList.length})</span>
            </button>
            <button 
              className={`mode-tab-btn ${activeViewTab === 'insights' ? 'active' : ''}`}
              onClick={() => setActiveViewTab('insights')}
            >
              <Activity size={16} />
              <span>Telemetry & Charts</span>
            </button>
          </div>

          {/* Demo Data Toggle */}
          <button 
            className={`demo-toggle-btn ${useDemoData ? 'active' : ''}`}
            onClick={() => setUseDemoData(!useDemoData)}
            title={useDemoData ? "Click to switch to your personal recordings only" : "Click to preview realistic birding expedition data"}
          >
            <Sparkles size={14} />
            <span>{useDemoData ? 'Demo Expedition (Active)' : 'Preview Demo Data'}</span>
          </button>
        </div>
      </header>

      {/* Top Telemetry Stat Cards */}
      <div className="dashboard-stats-grid">
        <StatCard 
          title="Total Detections" 
          value={totalDetections} 
          icon={<Activity size={20} />} 
          color="amber"
          subtitle={useDemoData ? "Expedition Log" : "Personal Audio"}
          active={activeViewTab === 'insights' && activeMetricTab === 'detections'}
          onClick={() => { setActiveViewTab('insights'); setActiveMetricTab('detections'); }}
        />
        <StatCard 
          title="Life List (Species Discovered)" 
          value={uniqueSpecies} 
          icon={<Bird size={20} />} 
          color="emerald"
          subtitle={`${uniqueSpecies} Birds Identified`}
          active={activeViewTab === 'journal'}
          onClick={() => setActiveViewTab('journal')}
        />
        <StatCard 
          title="Average AI Confidence" 
          value={`${avgConfidence}%`} 
          icon={<ShieldCheck size={20} />} 
          color="blue"
          subtitle="Model Certainty"
          active={activeViewTab === 'insights' && activeMetricTab === 'confidence'}
          onClick={() => { setActiveViewTab('insights'); setActiveMetricTab('confidence'); }}
        />
        <StatCard 
          title="Biodiversity Health Index" 
          value={biodiversityScore} 
          icon={<TrendingUp size={20} />} 
          color="purple"
          subtitle={`Status: ${healthStatus}`}
        />
        <StatCard 
          title="Field Badges Unlocked" 
          value={`${unlockedBadgesCount} / ${badges.length}`} 
          icon={<Award size={20} />} 
          color="amber"
          subtitle="Avian Milestones"
          onClick={() => setActiveViewTab('journal')}
        />
      </div>

      {/* ======================================================== */}
      {/* TAB 1: BIRDER'S JOURNAL ("BIRDS THAT I FOUND")           */}
      {/* ======================================================== */}
      {activeViewTab === 'journal' && (
        <div className="journal-view-section">
          {/* Achievement Badges Showcase */}
          <div className="journal-badges-panel card">
            <div className="panel-header-clean">
              <div className="panel-title-group">
                <Award size={18} className="panel-title-icon" />
                <h2 className="panel-title-text">Birder's Field Milestones</h2>
              </div>
              <span className="badges-progress-label">
                {unlockedBadgesCount} of {badges.length} Unlocked
              </span>
            </div>

            <div className="badges-carousel-grid">
              {badges.map(b => (
                <div key={b.id} className={`badge-pill-card ${b.unlocked ? 'unlocked' : 'locked'}`}>
                  <div className="badge-icon-bubble">{b.icon}</div>
                  <div className="badge-text-area">
                    <div className="badge-title-row">
                      <span className="badge-name">{b.title}</span>
                      {b.unlocked ? (
                        <CheckCircle2 size={13} className="badge-check-icon" />
                      ) : (
                        <Lock size={12} className="badge-lock-icon" />
                      )}
                    </div>
                    <p className="badge-desc">{b.desc}</p>
                    <span className="badge-progress-tag">{b.progress}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Journal Search & Filter Toolbar */}
          <div className="journal-toolbar-row">
            <div className="journal-search-wrapper">
              <Search size={16} className="journal-search-icon" />
              <input 
                type="text" 
                placeholder="Search your life list (e.g. Parakeet, Swallow, Bulbul)..." 
                value={journalQuery}
                onChange={e => setJournalQuery(e.target.value)}
                className="journal-search-input"
              />
              {journalQuery && (
                <button className="journal-clear-btn" onClick={() => setJournalQuery('')}>✕</button>
              )}
            </div>

            <div className="journal-sort-wrapper">
              <Filter size={15} className="sort-icon" />
              <span className="sort-label">Sort By:</span>
              <select 
                value={journalSortBy} 
                onChange={e => setJournalSortBy(e.target.value)}
                className="journal-sort-select"
              >
                <option value="recent">Most Recent Observation</option>
                <option value="confidence">Highest AI Confidence</option>
                <option value="times">Most Frequently Heard</option>
                <option value="alpha">Species Name (A-Z)</option>
              </select>
            </div>
          </div>

          {/* Species Life List Discovery Grid */}
          <div className="journal-species-grid">
            {filteredJournal.map((bird, idx) => (
              <div key={`${bird.name}-${idx}`} className="species-journal-card card">
                {/* Photo & Status Badge */}
                <div className="journal-card-media">
                  <img src={bird.thumbnail} alt={bird.name} className="journal-bird-image" />
                  <div className="journal-rank-tag">#{idx + 1} Discovered</div>
                  <div className="journal-status-tag">{bird.status}</div>
                </div>

                {/* Card Content */}
                <div className="journal-card-body">
                  <div className="journal-card-header-titles">
                    <h3 className="journal-common-name">{bird.name}</h3>
                    <p className="journal-sci-name">{bird.sci_name}</p>
                  </div>

                  <p className="journal-habitat-text">{bird.habitat}</p>

                  {/* Telemetry Stats Grid */}
                  <div className="journal-telemetry-meta">
                    <div className="journal-meta-box">
                      <span className="meta-k">Times Heard</span>
                      <span className="meta-v highlight">{bird.times_detected} audio logs</span>
                    </div>

                    <div className="journal-meta-box">
                      <span className="meta-k">Peak Confidence</span>
                      <span className="meta-v confidence">{bird.best_conf}% match</span>
                    </div>

                    <div className="journal-meta-box">
                      <span className="meta-k">Singing Period</span>
                      <span className="meta-v chorus">
                        {bird.chorus_period === 'Dawn Chorus' && <Sunrise size={12} />}
                        {bird.chorus_period === 'Midday' && <Sun size={12} />}
                        {bird.chorus_period === 'Dusk Activity' && <Sunset size={12} />}
                        {bird.chorus_period === 'Night Vocalization' && <Moon size={12} />}
                        {bird.chorus_period}
                      </span>
                    </div>

                    <div className="journal-meta-box">
                      <span className="meta-k">Last Detected</span>
                      <span className="meta-v">
                        {bird.last_found === 'just now' ? 'Just Now' : new Date(bird.last_found).toLocaleDateString()}
                      </span>
                    </div>
                  </div>

                  {bird.location_name && (
                    <div className="journal-loc-item">
                      <MapPin size={12} className="loc-pin" />
                      <span>{bird.location_name}</span>
                    </div>
                  )}

                  {/* Quick Card Action Buttons */}
                  <div className="journal-card-actions">
                    <button 
                      className="journal-action-btn range-btn"
                      onClick={() => handleViewSpeciesOnMap(bird)}
                      title="View global species range map"
                    >
                      <Globe size={14} />
                      <span>Global Range</span>
                    </button>

                    <button 
                      className="journal-action-btn avian-ai-btn"
                      onClick={() => handleDiscussWithAvianAI(bird)}
                      title="Discuss this species with AvianAI"
                    >
                      <MessageSquare size={14} />
                      <span>Ask AvianAI</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}

            {filteredJournal.length === 0 && (
              <div className="empty-journal-box card">
                <Inbox size={40} className="empty-journal-icon" />
                <h3 className="empty-journal-title">No species matching your search</h3>
                <p className="empty-journal-sub">Try searching by another common name or clearing filters.</p>
                <button className="empty-journal-reset-btn" onClick={() => setJournalQuery('')}>
                  Reset Filter
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* TAB 2: TELEMETRY & INSIGHTS CHARTS                       */}
      {/* ======================================================== */}
      {activeViewTab === 'insights' && (
        <div className="insights-view-section">
          <div className="dashboard-grid">
            {/* Main Monthly Timeline Graph */}
            <div className="chart-panel card">
              <div className="panel-header">
                <h2 className="panel-title">
                  <Calendar size={18} className="panel-title-icon" /> 
                  {activeMetricTab === 'detections' && ' Monthly Detection Timeline'}
                  {activeMetricTab === 'species' && ' Cumulative Species Growth'}
                  {activeMetricTab === 'confidence' && ' Average Model Confidence Velocity'}
                </h2>
                <div className="panel-metric-toggle">
                  <button 
                    className={`metric-toggle-pill ${activeMetricTab === 'detections' ? 'active' : ''}`}
                    onClick={() => setActiveMetricTab('detections')}
                  >
                    Detections
                  </button>
                  <button 
                    className={`metric-toggle-pill ${activeMetricTab === 'species' ? 'active' : ''}`}
                    onClick={() => setActiveMetricTab('species')}
                  >
                    Species
                  </button>
                  <button 
                    className={`metric-toggle-pill ${activeMetricTab === 'confidence' ? 'active' : ''}`}
                    onClick={() => setActiveMetricTab('confidence')}
                  >
                    Confidence
                  </button>
                </div>
              </div>
              <div className="chart-container">
                <Line data={getMonthlyChartData()} options={chartOptions} />
              </div>
            </div>

            {/* Species Breakdown Doughnut Panel */}
            <div className="circular-panel card">
              <div className="panel-header">
                <h2 className="panel-title">
                  <PieIcon size={18} className="panel-title-icon" /> 
                  Species Share
                </h2>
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
                  <Sunrise size={18} className="panel-title-icon" /> 
                  Acoustic Vocalizations by Time of Day
                </h2>
              </div>
              <div className="chart-container">
                <Bar data={getTimeOfDayData()} options={barChartOptions} />
              </div>
              <div className="activity-summary-text">
                <p>
                  * Peak vocalization density occurs during morning dawn chorus (5am - 12pm) and twilight dusk roosting.
                </p>
              </div>
            </div>

            {/* Ecosystem Health Progress circle */}
            <div className="circular-panel card">
              <div className="panel-header">
                <h2 className="panel-title">
                  <TrendingUp size={18} className="panel-title-icon" /> 
                  Ecosystem Index
                </h2>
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
                <p className="circular-label">Biodiversity Score</p>
                <p className="circular-sub">Status: <span className={healthClass}>{healthStatus}</span></p>
              </div>
            </div>
          </div>

          {/* Recent Detections List */}
          <div className="recent-detections card">
            <div className="panel-header">
              <h2 className="panel-title">
                <Clock size={18} className="panel-title-icon" /> 
                Recent Acoustic Classifications
              </h2>
            </div>
            <div className="detections-list">
              {activeHistory.slice(0, 6).map((det) => (
                <div key={det.id} className="det-row">
                  <div className="det-avatar">
                    <Bird size={16} />
                  </div>
                  <div className="det-info">
                    <div className="det-species">{det.bird}</div>
                    <div className="det-meta">
                      {det.locName ? (
                        <span><MapPin size={12} /> {det.locName}</span>
                      ) : det.lat && det.lng ? (
                        <span><MapPin size={12} /> {det.lat.toFixed(4)}, {det.lng.toFixed(4)}</span>
                      ) : (
                        <span><MapPin size={12} /> Field Recording</span>
                      )}
                      <span>
                        <Clock size={12} /> 
                        {det.time === 'just now' ? 'Just Now' : new Date(det.time).toLocaleDateString()}
                      </span>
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

              {activeHistory.length === 0 && (
                <div className="empty-state centered" style={{ padding: '32px', color: '#64748b' }}>
                  <Inbox size={32} style={{ marginBottom: '12px', opacity: 0.4 }} />
                  <p style={{ fontSize: '0.875rem' }}>No detections recorded yet.</p>
                  <p style={{ fontSize: '0.75rem', marginTop: '4px' }}>Analyze an audio clip in the Identify tab to populate your stats!</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Dashboard;
