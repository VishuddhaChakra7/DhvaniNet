import React, { useState, useMemo, useEffect } from 'react';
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
  CheckCircle2,
  Lock,
  Filter,
  BookOpen,
  Compass,
  ChevronRight,
  ChevronDown,
  Trash2,
  LayoutGrid,
  List,
  Check,
  X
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
import { SPECIES_INFO_MAP } from '../services/mockData';
import { getSpeciesImage } from '../services/api';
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

// Categorize observation timestamp into ecological chorus periods
const getTimeOfDayCategory = (timeStr) => {
  let d;
  if (!timeStr || timeStr === 'just now') {
    d = new Date();
  } else {
    d = new Date(timeStr);
    if (isNaN(d.getTime())) d = new Date();
  }
  const h = d.getHours();
  if (h >= 5 && h < 11) return 'Dawn Chorus';
  if (h >= 11 && h < 17) return 'Midday';
  if (h >= 17 && h < 20) return 'Dusk Activity';
  return 'Night Vocalization';
};

const SPECIES_CACHE_KEY = 'dhvaninet_species_meta_cache_v3';

// Derive a concise ecological summary when a dedicated habitat string isn't defined
const formatSpeciesSummary = (description) => {
  if (!description || typeof description !== 'string') {
    return 'Natural avian habitat & field observations';
  }
  const firstSentence = description.split(/(?<=[.!?])\s+/)[0] || description;
  if (firstSentence.length <= 115) return firstSentence;
  return `${firstSentence.slice(0, 112).trimEnd()}...`;
};

const Dashboard = ({ fullPage, history = [], onDeleteSpecies, onClearHistory }) => {
  const navigate = useNavigate();

  // Primary view tabs: 'journal' (Birder's Journal & Life List), 'milestones' (Avian Achievements), or 'insights' (Telemetry & Charts)
  const [activeViewTab, setActiveViewTab] = useState('journal');

  // Metric toggle for line chart in insights tab
  const [activeMetricTab, setActiveMetricTab] = useState('detections');

  // Journal search, chorus filter & sort state
  const [journalQuery, setJournalQuery] = useState('');
  const [chorusFilter, setChorusFilter] = useState('all'); // all, Dawn Chorus, Midday, Dusk Activity, Night Vocalization
  const [journalSortBy, setJournalSortBy] = useState('recent'); // recent, confidence, times, alpha

  // Milestones filter: 'all', 'unlocked', 'locked'
  const [milestoneFilter, setMilestoneFilter] = useState('all');

  // Inline delete confirmation states (prevents accidental one-click removal)
  const [confirmDeleteBird, setConfirmDeleteBird] = useState(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  // Per-card expandable details (hidden by default, revealed when clicked)
  const [expandedBirds, setExpandedBirds] = useState({});
  const toggleBirdCard = (birdName) => {
    setExpandedBirds((prev) => ({
      ...prev,
      [birdName]: !prev[birdName]
    }));
  };

  // Grid vs. compact Table view toggle for Birder's Journal
  const [journalViewMode, setJournalViewMode] = useState(() => {
    try {
      return localStorage.getItem('dhvaninet_dashboard_journal_view') || 'grid';
    } catch {
      return 'grid';
    }
  });
  const handleSetJournalViewMode = (mode) => {
    setJournalViewMode(mode);
    try {
      localStorage.setItem('dhvaninet_dashboard_journal_view', mode);
    } catch {
      // ignore storage errors
    }
  };

  const renderDeleteControls = (birdName, variant = 'inline') => {
    if (!onDeleteSpecies) return null;
    const isMedia = variant === 'media';
    if (confirmDeleteBird === birdName) {
      return (
        <div className={`card-delete-confirm ${isMedia ? 'on-media' : ''}`}>
          <button
            type="button"
            className="card-delete-yes"
            onClick={() => {
              onDeleteSpecies(birdName);
              setConfirmDeleteBird(null);
            }}
            title={`Confirm remove ${birdName}`}
          >
            <Check size={12} />
            <span>Remove</span>
          </button>
          <button
            type="button"
            className="card-delete-no"
            onClick={() => setConfirmDeleteBird(null)}
            title="Cancel"
            aria-label="Cancel removal"
          >
            <X size={12} />
          </button>
        </div>
      );
    }
    return (
      <button
        type="button"
        className={`card-delete-btn ${isMedia ? 'on-media' : ''}`}
        onClick={() => setConfirmDeleteBird(birdName)}
        title={`Remove ${birdName} from journal`}
        aria-label={`Remove ${birdName}`}
      >
        <Trash2 size={14} />
      </button>
    );
  };

  // Toggle visibility of top 5 summary stat cards (persisted in localStorage)
  const [showStats, setShowStats] = useState(() => {
    try {
      const saved = localStorage.getItem('dhvaninet_dashboard_show_stats');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  const handleToggleStats = () => {
    setShowStats((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('dhvaninet_dashboard_show_stats', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  // Cached per-species metadata (real Wikipedia thumbnails, scientific names, habitats)
  const [speciesMetaCache, setSpeciesMetaCache] = useState(() => {
    try {
      const saved = localStorage.getItem(SPECIES_CACHE_KEY);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const [failedImages, setFailedImages] = useState({});

  // Fetch real thumbnails & taxonomy metadata for any detected species not yet cached
  useEffect(() => {
    const uniqueEntries = new Map();
    history.forEach((item) => {
      const name = item?.bird;
      if (!name || name === 'Unknown' || name === 'Unknown Species') return;
      if (!uniqueEntries.has(name)) {
        uniqueEntries.set(name, item.sci_name || '');
      }
    });

    const missing = Array.from(uniqueEntries.entries()).filter(([name]) => {
      const cached = speciesMetaCache[name];
      return !cached || !cached.fetched;
    });

    if (missing.length === 0) return;

    let cancelled = false;
    (async () => {
      const results = await Promise.allSettled(
        missing.map(async ([name, sci]) => {
          const data = await getSpeciesImage(name, sci);
          return [name, data];
        })
      );

      if (cancelled) return;

      setSpeciesMetaCache((prev) => {
        const next = { ...prev };
        let changed = false;
        results.forEach((res) => {
          if (res.status === 'fulfilled') {
            const [name, data] = res.value;
            if (data && !data.error) {
              next[name] = {
                fetched: true,
                thumbnail: data.thumbnail || null,
                sci_name: data.sci_name || prev[name]?.sci_name || '',
                habitat: data.habitat || prev[name]?.habitat || '',
                status: data.status || prev[name]?.status || '',
                description: data.description || prev[name]?.description || '',
              };
              changed = true;
            }
          }
        });
        if (changed) {
          try {
            localStorage.setItem(SPECIES_CACHE_KEY, JSON.stringify(next));
          } catch {
            // Ignore localStorage quota errors
          }
          return next;
        }
        return prev;
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [history, speciesMetaCache]);

  // 1. Calculate Real Stats from User History (NO FAKE / DUMMY DATA)
  const totalDetections = history.length;

  const rawSpeciesList = history
    .map(item => item.bird)
    .filter(b => b && b !== 'Unknown' && b !== 'Unknown Species');

  const uniqueSpecies = new Set(rawSpeciesList).size;

  const avgConfidence = totalDetections > 0
    ? Math.round(history.reduce((sum, item) => sum + (item.conf || 0), 0) / totalDetections)
    : 0;

  const biodiversityScore = totalDetections > 0
    ? parseFloat(Math.min(uniqueSpecies * 1.1, 10.0).toFixed(1))
    : 0.0;

  // Ecosystem Health status mapping
  let healthStatus = "No Data Yet";
  let healthClass = "status-neutral";

  if (totalDetections > 0) {
    if (biodiversityScore <= 3.0) {
      healthStatus = "Critical";
      healthClass = "status-critical";
    } else if (biodiversityScore <= 6.0) {
      healthStatus = "Moderate";
      healthClass = "status-warning";
    } else if (biodiversityScore <= 8.5) {
      healthStatus = "Good";
      healthClass = "status-good";
    } else {
      healthStatus = "Excellent";
      healthClass = "status-good";
    }
  }

  // 2. Aggregate Birder's Journal (Life List of Birds Discovered) from real history
  const journalList = useMemo(() => {
    const speciesMap = new Map();

    history.forEach(item => {
      const name = item.bird;
      if (!name || name === 'Unknown' || name === 'Unknown Species') return;

      const metadata = SPECIES_INFO_MAP[name] || {};
      const cached = speciesMetaCache[name] || {};

      if (!speciesMap.has(name)) {
        speciesMap.set(name, {
          name,
          code: item.code || '',
          sci_name: item.sci_name || cached.sci_name || metadata.sci_name || 'Aves sp.',
          thumbnail: cached.thumbnail || item.thumbnail || null,
          isLoadingMedia: !cached.fetched && !item.thumbnail,
          habitat: item.habitat || cached.habitat || metadata.habitat || formatSpeciesSummary(cached.description),
          status: item.status || cached.status || metadata.status || 'Least Concern (LC)',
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
  }, [history, speciesMetaCache]);

  // 3. Filter & Sort Journal
  const filteredJournal = useMemo(() => {
    let list = journalList.filter(b => {
      const matchesQuery =
        b.name.toLowerCase().includes(journalQuery.toLowerCase()) ||
        b.sci_name.toLowerCase().includes(journalQuery.toLowerCase()) ||
        b.habitat.toLowerCase().includes(journalQuery.toLowerCase());
      const matchesChorus = chorusFilter === 'all' || b.chorus_period === chorusFilter;
      return matchesQuery && matchesChorus;
    });

    if (journalSortBy === 'recent') {
      list.sort((a, b) => {
        const timeA = a.last_found === 'just now' ? Date.now() : new Date(a.last_found || 0).getTime();
        const timeB = b.last_found === 'just now' ? Date.now() : new Date(b.last_found || 0).getTime();
        return (isNaN(timeB) ? 0 : timeB) - (isNaN(timeA) ? 0 : timeA);
      });
    } else if (journalSortBy === 'confidence') {
      list.sort((a, b) => b.best_conf - a.best_conf);
    } else if (journalSortBy === 'times') {
      list.sort((a, b) => b.times_detected - a.times_detected);
    } else if (journalSortBy === 'alpha') {
      list.sort((a, b) => a.name.localeCompare(b.name));
    }

    return list;
  }, [journalList, journalQuery, chorusFilter, journalSortBy]);

  // 4. Calculate Meaningful Avian Milestones
  const badges = useMemo(() => {
    const totalCount = history.length;
    const uniqueCount = journalList.length;

    const parseItemDate = (item) => {
      if (!item?.time || item.time === 'just now') return new Date();
      const d = new Date(item.time);
      return isNaN(d.getTime()) ? new Date() : d;
    };

    // Dawn chorus (5am - 10:59am)
    const dawnCount = history.filter(item => {
      const h = parseItemDate(item).getHours();
      return h >= 5 && h < 11;
    }).length;

    // Midday (11am - 4:59pm)
    const middayCount = history.filter(item => {
      const h = parseItemDate(item).getHours();
      return h >= 11 && h < 17;
    }).length;

    // Dusk (5pm - 7:59pm)
    const duskCount = history.filter(item => {
      const h = parseItemDate(item).getHours();
      return h >= 17 && h < 20;
    }).length;

    // Nocturnal (8pm - 4:59am or owl/nightjar species)
    const hasNight = history.some(item => {
      const h = parseItemDate(item).getHours();
      const isNightHour = h >= 20 || h < 5;
      const isNightBird = ['owl', 'owlet', 'nightjar', 'frogmouth'].some(n => (item.bird || '').toLowerCase().includes(n));
      return isNightHour || isNightBird;
    });

    // High confidence matches
    const has90Conf = history.some(item => (item.conf || 0) >= 90);
    const has95Conf = history.some(item => (item.conf || 0) >= 95);

    // Raptor species (Kites, Hawks, Falcons, Harriers, Eagles, Shikra)
    const hasRaptor = journalList.some(b =>
      ['kite', 'hawk', 'falcon', 'harrier', 'eagle', 'shikra', 'kestrel', 'buzzard'].some(r => b.name.toLowerCase().includes(r))
    );

    // Wetland / Waterbirds (Herons, Egrets, Bitterns, Cormorants, Kingfishers, Swallows, Ducks)
    const hasWaterbird = journalList.some(b =>
      ['heron', 'egret', 'bittern', 'cormorant', 'darter', 'kingfisher', 'swallow', 'duck', 'moorhen', 'teal', 'grebe'].some(w => b.name.toLowerCase().includes(w))
    );

    return [
      {
        id: 'first_find',
        title: 'First Note',
        desc: 'Recorded and identified your very first wild bird sound',
        icon: '🎵',
        category: 'precision',
        unlocked: totalCount >= 1,
        progress: totalCount >= 1 ? 'Unlocked' : `${totalCount} / 1`
      },
      {
        id: 'dawn_chorus',
        title: 'Dawn Chorus Sentinel',
        desc: 'Logged 2 or more birds singing during the early morning chorus (5am - 11am)',
        icon: '🌅',
        category: 'diurnal',
        unlocked: dawnCount >= 2,
        progress: dawnCount >= 2 ? 'Unlocked' : `${dawnCount} / 2 Calls`
      },
      {
        id: 'midday_forager',
        title: 'Midday Forager',
        desc: 'Captured avian vocalizations during peak daylight hours (11am - 5pm)',
        icon: '☀️',
        category: 'diurnal',
        unlocked: middayCount >= 1,
        progress: middayCount >= 1 ? 'Unlocked' : `${middayCount} / 1 Call`
      },
      {
        id: 'twilight_roost',
        title: 'Twilight Roost',
        desc: 'Recorded evening bird calls and roosting vocalizations (5pm - 8pm)',
        icon: '🌇',
        category: 'diurnal',
        unlocked: duskCount >= 1,
        progress: duskCount >= 1 ? 'Unlocked' : `${duskCount} / 1 Call`
      },
      {
        id: 'night_owl',
        title: 'Nocturnal Observer',
        desc: 'Detected an owl or nocturnal bird vocalization after dark (8pm - 5am)',
        icon: '🦉',
        category: 'diurnal',
        unlocked: hasNight,
        progress: hasNight ? 'Unlocked' : 'Record past 8pm'
      },
      {
        id: 'precision_90',
        title: 'Acoustic Precision',
        desc: 'Achieved an AI classification certainty of 90% or higher',
        icon: '🎯',
        category: 'precision',
        unlocked: has90Conf,
        progress: has90Conf ? 'Unlocked' : 'Target: 90%+'
      },
      {
        id: 'precision_95',
        title: 'Master Ear',
        desc: 'Achieved an exceptional acoustic certainty of 95% or higher',
        icon: '💎',
        category: 'precision',
        unlocked: has95Conf,
        progress: has95Conf ? 'Unlocked' : 'Target: 95%+'
      },
      {
        id: 'biodiversity_5',
        title: 'Biodiversity Explorer',
        desc: 'Identified and cataloged 5 unique bird species in your life list',
        icon: '🌿',
        category: 'biodiversity',
        unlocked: uniqueCount >= 5,
        progress: `${Math.min(uniqueCount, 5)} / 5 Species`
      },
      {
        id: 'life_list_10',
        title: 'Avian Naturalist',
        desc: 'Identified and cataloged 10 unique bird species in your life list',
        icon: '🏆',
        category: 'biodiversity',
        unlocked: uniqueCount >= 10,
        progress: `${Math.min(uniqueCount, 10)} / 10 Species`
      },
      {
        id: 'sky_sentinel',
        title: 'Sky Sentinel (Raptor)',
        desc: 'Identified a raptor or bird of prey (Kite, Falcon, Hawk, Eagle)',
        icon: '🦅',
        category: 'biodiversity',
        unlocked: hasRaptor,
        progress: hasRaptor ? 'Unlocked' : 'Find a Kite or Falcon'
      },
      {
        id: 'wetland_observer',
        title: 'Wetland Sentinel',
        desc: 'Identified a waterbird or wetland species (Heron, Egret, Kingfisher)',
        icon: '💧',
        category: 'biodiversity',
        unlocked: hasWaterbird,
        progress: hasWaterbird ? 'Unlocked' : 'Find a Heron or Egret'
      },
      {
        id: 'century_club',
        title: 'Bioacoustic Tracker',
        desc: 'Accumulated 10 or more total audio sound classifications',
        icon: '💯',
        category: 'precision',
        unlocked: totalCount >= 10,
        progress: `${Math.min(totalCount, 10)} / 10 Logs`
      }
    ];
  }, [history, journalList]);

  const unlockedBadgesCount = badges.filter(b => b.unlocked).length;

  // Themed groupings for the dedicated Avian Milestones Showcase
  const categorizedMilestones = useMemo(() => {
    const rawCategories = [
      {
        id: 'diurnal',
        icon: '🌅',
        title: 'Chorus & Diurnal Activity',
        subtitle: 'Vocalizations recorded across early morning dawn chorus, daytime, dusk, and nighttime',
        badges: badges.filter(b => b.category === 'diurnal')
      },
      {
        id: 'precision',
        icon: '🎯',
        title: 'Acoustic Precision & Mastery',
        subtitle: 'Machine learning classification certainty scores and total bioacoustic audio logs',
        badges: badges.filter(b => b.category === 'precision')
      },
      {
        id: 'biodiversity',
        icon: '🌿',
        title: 'Biodiversity & Ecological Guilds',
        subtitle: 'Unique species discoveries, raptors, wetland species, and life list milestones',
        badges: badges.filter(b => b.category === 'biodiversity')
      }
    ];

    if (milestoneFilter === 'unlocked') {
      return rawCategories
        .map(cat => ({ ...cat, badges: cat.badges.filter(b => b.unlocked) }))
        .filter(cat => cat.badges.length > 0);
    }
    if (milestoneFilter === 'locked') {
      return rawCategories
        .map(cat => ({ ...cat, badges: cat.badges.filter(b => !b.unlocked) }))
        .filter(cat => cat.badges.length > 0);
    }
    return rawCategories;
  }, [badges, milestoneFilter]);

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

    history.forEach(item => {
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
        labels: ["No Classifications"],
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
          '#f59e0b',
          '#10b981',
          '#3b82f6',
          '#8b5cf6',
          '#ec4899',
          '#94a3b8'
        ],
        borderWidth: 2,
        borderColor: '#ffffff'
      }]
    };
  };

  // 7. Time of Day Activity Histogram
  const getTimeOfDayData = () => {
    const times = { morning: 0, afternoon: 0, evening: 0, night: 0 };

    history.forEach(item => {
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
      if (hour >= 5 && hour < 11) {
        times.morning++;
      } else if (hour >= 11 && hour < 17) {
        times.afternoon++;
      } else if (hour >= 17 && hour < 20) {
        times.evening++;
      } else {
        times.night++;
      }
    });

    return {
      labels: ['Dawn Chorus (5am-11am)', 'Midday (11am-5pm)', 'Dusk (5pm-8pm)', 'Night (8pm-5am)'],
      datasets: [{
        label: 'Acoustic Detections',
        data: [times.morning, times.afternoon, times.evening, times.night],
        backgroundColor: [
          'rgba(245, 158, 11, 0.8)',
          'rgba(249, 115, 22, 0.8)',
          'rgba(139, 92, 246, 0.8)',
          'rgba(59, 130, 246, 0.8)'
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

  // Navigate to MapView with species focused AND automatically activate Global Range Map
  const handleViewSpeciesOnMap = (bird) => {
    navigate('/map', {
      state: {
        species: {
          name: bird.name,
          sci_name: bird.sci_name && bird.sci_name !== 'Aves sp.' ? bird.sci_name : '',
          code: bird.code || '',
          showRange: true
        },
        showRange: true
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
      {/* Sleek, Minimalist Header with Well-Spaced Typography (No Yellow Badge) */}
      <header className="dashboard-header-bar">
        <div className="header-left">
          <h1 className="dashboard-title">Avian Insights & Detection Journal</h1>
          <p className="dashboard-subtitle">
            Acoustic biodiversity telemetry, personal field discoveries, and your wild bird life list.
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
              className={`mode-tab-btn ${activeViewTab === 'milestones' ? 'active' : ''}`}
              onClick={() => setActiveViewTab('milestones')}
            >
              <Award size={16} />
              <span>Field Milestones ({unlockedBadgesCount}/{badges.length})</span>
            </button>
            <button
              className={`mode-tab-btn ${activeViewTab === 'insights' ? 'active' : ''}`}
              onClick={() => setActiveViewTab('insights')}
            >
              <Activity size={16} />
              <span>Telemetry & Charts</span>
            </button>
          </div>
        </div>
      </header>

      {/* Collapsible Acoustic Overview Accordion (All 5 Stat Cards) */}
      <section className={`stats-accordion-section ${showStats ? 'open' : 'collapsed'}`}>
        <button
          type="button"
          className="stats-accordion-bar"
          onClick={handleToggleStats}
          aria-expanded={showStats}
        >
          <div className="stats-accordion-left">
            <span className="stats-accordion-title">Acoustic Overview</span>
            {!showStats && (
              <div className="stats-inline-summary">
                <span className="summary-chip">{totalDetections} Detection{totalDetections === 1 ? '' : 's'}</span>
                <span className="summary-chip emerald">{uniqueSpecies} Species</span>
                <span className="summary-chip">{avgConfidence}% Confidence</span>
                <span className="summary-chip">{biodiversityScore} Score</span>
                <span className="summary-chip">{unlockedBadgesCount}/{badges.length} Milestones</span>
              </div>
            )}
          </div>
          <div className="stats-accordion-right">
            <span className="stats-toggle-hint">{showStats ? 'Collapse' : 'Expand'}</span>
            <ChevronDown size={16} className={`stats-chevron-icon ${showStats ? 'rotated' : ''}`} />
          </div>
        </button>

        <div className="stats-accordion-collapse">
          <div className="stats-accordion-inner">
            <div className="dashboard-stats-grid">
              <StatCard
                title="Total Detections"
                value={totalDetections}
                icon={<Activity size={20} />}
                color="amber"
                subtitle="Audio Logs"
                active={activeViewTab === 'insights' && activeMetricTab === 'detections'}
                onClick={() => { setActiveViewTab('insights'); setActiveMetricTab('detections'); }}
              />
              <StatCard
                title="Life List"
                value={uniqueSpecies}
                icon={<Bird size={20} />}
                color="emerald"
                subtitle="Species Found"
                active={activeViewTab === 'journal'}
                onClick={() => setActiveViewTab('journal')}
              />
              <StatCard
                title="Average AI Confidence"
                value={`${avgConfidence}%`}
                icon={<ShieldCheck size={20} />}
                color="blue"
                subtitle="Certainty Score"
                active={activeViewTab === 'insights' && activeMetricTab === 'confidence'}
                onClick={() => { setActiveViewTab('insights'); setActiveMetricTab('confidence'); }}
              />
              <StatCard
                title="Biodiversity Score"
                value={biodiversityScore}
                icon={<TrendingUp size={20} />}
                color="purple"
                subtitle={`Status: ${healthStatus}`}
                active={activeViewTab === 'insights' && activeMetricTab === 'species'}
                onClick={() => { setActiveViewTab('insights'); setActiveMetricTab('species'); }}
              />
              <StatCard
                title="Avian Milestones"
                value={`${unlockedBadgesCount} / ${badges.length}`}
                icon={<Award size={20} />}
                color="amber"
                subtitle="Trophies Earned"
                active={activeViewTab === 'milestones'}
                onClick={() => setActiveViewTab('milestones')}
              />
            </div>
          </div>
        </div>
      </section>

      {/* ======================================================== */}
      {/* TAB 1: BIRDER'S JOURNAL ("BIRDS THAT I FOUND")           */}
      {/* ======================================================== */}
      {activeViewTab === 'journal' && (
        <div className="journal-view-section">
          {journalList.length > 0 ? (
            <>
              {/* Improvised Minimalist Search Bar & Filter Toolbar */}
              <div className="journal-toolbar-row">
                <div className="minimal-journal-search-pill">
                  <Search size={16} className="journal-search-icon" />
                  <input
                    type="text"
                    placeholder="Search your life list (e.g. Parakeet, Swallow, Myna, Bulbul)..."
                    value={journalQuery}
                    onChange={e => setJournalQuery(e.target.value)}
                    className="minimal-journal-search-input"
                  />
                  {journalQuery && (
                    <button className="minimal-journal-clear-btn" onClick={() => setJournalQuery('')}>✕</button>
                  )}
                </div>

                <div className="journal-toolbar-right">
                  <div className="minimal-journal-sort-pill">
                    <Filter size={14} className="sort-icon" />
                    <span className="sort-label">Sort:</span>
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

                  <div className="journal-view-switcher" role="group" aria-label="Life list layout view">
                    <button
                      type="button"
                      className={`view-switch-btn ${journalViewMode === 'grid' ? 'active' : ''}`}
                      onClick={() => handleSetJournalViewMode('grid')}
                      title="Photo card grid"
                    >
                      <LayoutGrid size={14} />
                      <span>Grid</span>
                    </button>
                    <button
                      type="button"
                      className={`view-switch-btn ${journalViewMode === 'table' ? 'active' : ''}`}
                      onClick={() => handleSetJournalViewMode('table')}
                      title="Compact life-list table"
                    >
                      <List size={14} />
                      <span>Table</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Chorus Filter Pills & Quick Log Bar */}
              <div className="journal-chorus-strip">
                <div className="chorus-pills-group">
                  {[
                    { key: 'all', label: `All Species (${journalList.length})` },
                    { key: 'Dawn Chorus', label: 'Dawn Chorus', icon: <Sunrise size={12} /> },
                    { key: 'Midday', label: 'Midday', icon: <Sun size={12} /> },
                    { key: 'Dusk Activity', label: 'Dusk', icon: <Sunset size={12} /> },
                    { key: 'Night Vocalization', label: 'Night', icon: <Moon size={12} /> }
                  ].map((tab) => (
                    <button
                      key={tab.key}
                      className={`chorus-filter-pill ${chorusFilter === tab.key ? 'active' : ''}`}
                      onClick={() => setChorusFilter(tab.key)}
                    >
                      {tab.icon}
                      <span>{tab.label}</span>
                    </button>
                  ))}
                </div>
                <div className="journal-strip-actions">
                  <button className="journal-log-new-btn" onClick={() => navigate('/identify')}>
                    <Compass size={14} />
                    <span>Log Bird Sound</span>
                  </button>

                  {onClearHistory && (
                    confirmClearAll ? (
                      <div className="journal-confirm-pill">
                        <button
                          type="button"
                          className="confirm-delete-yes"
                          onClick={() => {
                            onClearHistory();
                            setConfirmClearAll(false);
                          }}
                        >
                          <Check size={12} />
                          <span>Clear all</span>
                        </button>
                        <button
                          type="button"
                          className="confirm-delete-no"
                          onClick={() => setConfirmClearAll(false)}
                          title="Cancel"
                          aria-label="Cancel clear all"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="journal-clear-all-btn"
                        onClick={() => setConfirmClearAll(true)}
                        title="Clear all detections from journal"
                      >
                        <Trash2 size={13} />
                        <span>Clear All</span>
                      </button>
                    )
                  )}
                </div>
              </div>

              {/* Species Life List Discovery Grid / Table */}
              {filteredJournal.length > 0 ? (
                journalViewMode === 'table' ? (
                  <div className="journal-table-wrapper">
                    <table className="journal-life-table">
                      <thead>
                        <tr>
                          <th>Species</th>
                          <th>Best Match</th>
                          <th>Logs</th>
                          <th>Chorus &amp; Last Seen</th>
                          <th className="table-actions-col">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredJournal.map((bird, idx) => (
                          <tr key={`${bird.name}-${idx}`}>
                            <td>
                              <div className="table-species-cell">
                                {bird.thumbnail && !failedImages[bird.name] ? (
                                  <img
                                    src={bird.thumbnail}
                                    alt={bird.name}
                                    className="table-bird-thumb"
                                    loading="lazy"
                                    onError={() =>
                                      setFailedImages((prev) => ({ ...prev, [bird.name]: true }))
                                    }
                                  />
                                ) : (
                                  <div className="table-bird-thumb placeholder">
                                    <Bird size={16} />
                                  </div>
                                )}
                                <div className="table-species-names">
                                  <div className="table-name-row">
                                    <span className="table-common-name">{bird.name}</span>
                                    <span className="table-status-tag">{bird.status}</span>
                                  </div>
                                  <span className="table-sci-name">{bird.sci_name}</span>
                                </div>
                              </div>
                            </td>
                            <td>
                              <span className={`quick-stat-pill conf ${bird.best_conf >= 70 ? 'high' : 'mid'}`}>
                                {bird.best_conf}% match
                              </span>
                            </td>
                            <td>
                              <span className="table-logs-text">
                                {bird.times_detected} audio log{bird.times_detected > 1 ? 's' : ''}
                              </span>
                            </td>
                            <td>
                              <div className="table-chorus-cell">
                                <span className="meta-v chorus">
                                  {bird.chorus_period === 'Dawn Chorus' && <Sunrise size={12} />}
                                  {bird.chorus_period === 'Midday' && <Sun size={12} />}
                                  {bird.chorus_period === 'Dusk Activity' && <Sunset size={12} />}
                                  {bird.chorus_period === 'Night Vocalization' && <Moon size={12} />}
                                  {bird.chorus_period}
                                </span>
                                <span className="table-date-sub">
                                  {bird.last_found === 'just now' ? 'Just Now' : new Date(bird.last_found).toLocaleDateString()}
                                </span>
                              </div>
                            </td>
                            <td>
                              <div className="table-actions-cell">
                                <button
                                  type="button"
                                  className="table-action-pill range"
                                  onClick={() => handleViewSpeciesOnMap(bird)}
                                  title="Show global range heatmap overlay on Map"
                                >
                                  <Globe size={13} />
                                  <span>Range</span>
                                </button>
                                <button
                                  type="button"
                                  className="table-action-pill ai"
                                  onClick={() => handleDiscussWithAvianAI(bird)}
                                  title="Discuss this species with AvianAI"
                                >
                                  <MessageSquare size={13} />
                                  <span>AvianAI</span>
                                </button>
                                {renderDeleteControls(bird.name)}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="journal-species-grid">
                    {filteredJournal.map((bird, idx) => {
                      const isCardExpanded = Boolean(expandedBirds[bird.name]);
                      return (
                        <div
                          key={`${bird.name}-${idx}`}
                          className={`species-journal-card photo-first ${isCardExpanded ? 'is-expanded' : ''}`}
                          onClick={() => toggleBirdCard(bird.name)}
                        >
                          {/* Full-bleed Photo with Editorial Title Overlay */}
                          <div className="journal-card-media">
                            {bird.thumbnail && !failedImages[bird.name] ? (
                              <img
                                src={bird.thumbnail}
                                alt={bird.name}
                                className="journal-bird-image"
                                loading="lazy"
                                onError={() =>
                                  setFailedImages((prev) => ({ ...prev, [bird.name]: true }))
                                }
                              />
                            ) : (
                              <div className={`journal-bird-placeholder ${bird.isLoadingMedia ? 'loading' : ''}`}>
                                <Bird size={32} />
                                <span>{bird.isLoadingMedia ? 'Loading photo...' : bird.name}</span>
                              </div>
                            )}
                            <div className="journal-media-scrim" />
                            <div className="journal-top-badges">
                              <span className="journal-rank-tag">#{idx + 1} Found</span>
                              <span className="journal-status-tag">{bird.status}</span>
                            </div>
                            <div className="journal-media-delete-slot" onClick={(e) => e.stopPropagation()}>
                              {renderDeleteControls(bird.name, 'media')}
                            </div>
                            <div className="journal-media-title-overlay">
                              <h3 className="journal-common-name">{bird.name}</h3>
                              <p className="journal-sci-name">{bird.sci_name}</p>
                            </div>
                          </div>

                          {/* Compact Footer Strip + Expandable Details */}
                          <div className="journal-card-body">
                            <div className="journal-card-quick-row">
                              <div className="quick-stat-pills">
                                <span className={`quick-stat-pill conf ${bird.best_conf >= 70 ? 'high' : 'mid'}`}>
                                  {bird.best_conf}% match
                                </span>
                                <span className="quick-stat-pill">
                                  {bird.times_detected} log{bird.times_detected > 1 ? 's' : ''}
                                </span>
                                <span className="quick-stat-pill muted">
                                  {bird.chorus_period}
                                </span>
                              </div>

                              <button
                                type="button"
                                className="card-expand-chevron"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleBirdCard(bird.name);
                                }}
                                title={isCardExpanded ? 'Hide details' : 'Show details'}
                                aria-expanded={isCardExpanded}
                              >
                                <ChevronDown size={16} />
                              </button>
                            </div>

                            <div className="journal-card-details-wrap">
                              <div className="journal-card-details-inner">
                                <p className="journal-habitat-text">{bird.habitat}</p>

                                {/* Telemetry Stats Grid with Tabular Numbers */}
                                <div className="journal-telemetry-meta">
                                  <div className="journal-meta-box">
                                    <span className="meta-k">Times Heard</span>
                                    <span className="meta-v highlight">{bird.times_detected} audio log{bird.times_detected > 1 ? 's' : ''}</span>
                                  </div>

                                  <div className="journal-meta-box">
                                    <span className="meta-k">Best Match</span>
                                    <span className={`meta-v confidence ${bird.best_conf >= 70 ? 'high' : 'mid'}`}>{bird.best_conf}%</span>
                                  </div>

                                  <div className="journal-meta-box">
                                    <span className="meta-k">Singing Chorus</span>
                                    <span className="meta-v chorus">
                                      {bird.chorus_period === 'Dawn Chorus' && <Sunrise size={12} />}
                                      {bird.chorus_period === 'Midday' && <Sun size={12} />}
                                      {bird.chorus_period === 'Dusk Activity' && <Sunset size={12} />}
                                      {bird.chorus_period === 'Night Vocalization' && <Moon size={12} />}
                                      {bird.chorus_period}
                                    </span>
                                  </div>

                                  <div className="journal-meta-box">
                                    <span className="meta-k">Last Recorded</span>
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
                                <div className="journal-card-actions" onClick={(e) => e.stopPropagation()}>
                                  <button
                                    className="journal-action-btn range-btn"
                                    onClick={() => handleViewSpeciesOnMap(bird)}
                                    title="Show global range heatmap overlay on Map"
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
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              ) : (
                <div className="empty-search-container card">
                  <div className="empty-journal-avatar">
                    <Search size={28} />
                  </div>
                  <h3 className="empty-journal-title">
                    {journalQuery ? `No species matching "${journalQuery}"` : `No birds in ${chorusFilter}`}
                  </h3>
                  <p className="empty-journal-sub">Try clearing your search or switching the singing chorus filter.</p>
                  <button
                    className="empty-journal-reset-btn"
                    onClick={() => { setJournalQuery(''); setChorusFilter('all'); }}
                  >
                    Reset Filters
                  </button>
                </div>
              )}

              {/* Sleek Milestone Progress Teaser at the bottom of the Journal */}
              <div className="journal-milestones-teaser card" onClick={() => setActiveViewTab('milestones')}>
                <div className="teaser-left">
                  <div className="teaser-icon-bubble">
                    <Award size={18} />
                  </div>
                  <div className="teaser-text-group">
                    <span className="teaser-title">Avian Field Milestones</span>
                    <span className="teaser-subtitle">
                      {unlockedBadgesCount} of {badges.length} trophies unlocked • Dawn chorus, acoustic precision & biodiversity milestones
                    </span>
                  </div>
                </div>
                <div className="teaser-right">
                  <div className="teaser-progress-track">
                    <div
                      className="teaser-progress-fill"
                      style={{ width: `${Math.round((unlockedBadgesCount / badges.length) * 100)}%` }}
                    />
                  </div>
                  <span className="teaser-progress-label">
                    {Math.round((unlockedBadgesCount / badges.length) * 100)}% Complete
                  </span>
                  <div className="teaser-cta-pill">
                    <span>View All Trophies</span>
                    <ChevronRight size={14} />
                  </div>
                </div>
              </div>
            </>
          ) : (
            /* Well-Placed, Centered Empty State for New Birders */
            <div className="empty-journal-card-wrapper">
              <div className="empty-journal-hero-card">
                <div className="empty-journal-avatar">
                  <Bird size={32} />
                </div>
                <h3 className="empty-journal-title">Your Birder's Life List is Empty</h3>
                <p className="empty-journal-sub">
                  You haven't recorded any bird audio yet. Head to the <strong>Identify</strong> tab, upload or record bird vocalizations, and your personal life list and milestones will populate right here!
                </p>
                <button className="empty-journal-identify-btn" onClick={() => navigate('/identify')}>
                  <Compass size={16} />
                  <span>Go to Audio Identification</span>
                </button>

                <div className="empty-journal-steps-pill">
                  <span className="empty-step">1. Upload bird song</span>
                  <span className="empty-step-sep">•</span>
                  <span className="empty-step">2. AI acoustic match</span>
                  <span className="empty-step-sep">•</span>
                  <span className="empty-step">3. Life list catalogs here</span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ======================================================== */}
      {/* TAB 2: DEDICATED AVIAN FIELD MILESTONES & TROPHIES       */}
      {/* ======================================================== */}
      {activeViewTab === 'milestones' && (
        <div className="milestones-view-section">
          {/* Hero Trophy Banner */}
          <div className="milestones-hero-card">
            <div className="milestones-hero-left">
              <div className="milestones-hero-avatar">
                <Award size={34} />
              </div>
              <div className="milestones-hero-titles">
                <div className="milestones-hero-badge-pill">
                  <Sparkles size={13} />
                  <span>Avian Achievement Showcase</span>
                </div>
                <h2 className="milestones-hero-title">Avian Field Milestones & Trophies</h2>
                <p className="milestones-hero-subtitle">
                  Biologically grounded accomplishments earned by capturing wild bird vocalizations across ecological biomes, times of day, and taxonomic guilds.
                </p>
              </div>
            </div>

            <div className="milestones-hero-right">
              <div className="milestones-progress-stat">
                <span className="stat-big-number">{unlockedBadgesCount}</span>
                <span className="stat-total-label">of {badges.length} Unlocked</span>
              </div>
              <div className="milestones-hero-track">
                <div
                  className="milestones-hero-fill"
                  style={{ width: `${Math.max(6, Math.round((unlockedBadgesCount / badges.length) * 100))}%` }}
                />
              </div>
              <span className="milestones-hero-perc">
                {Math.round((unlockedBadgesCount / badges.length) * 100)}% Completed
              </span>
            </div>
          </div>

          {/* Filter Pills: All / Unlocked / In Progress */}
          <div className="milestones-filter-toolbar">
            <span className="filter-toolbar-label">Filter Milestones:</span>
            <div className="filter-pill-group">
              {[
                { id: 'all', label: `All Milestones (${badges.length})` },
                { id: 'unlocked', label: `Unlocked (${unlockedBadgesCount})` },
                { id: 'locked', label: `In Progress (${badges.length - unlockedBadgesCount})` }
              ].map(f => (
                <button
                  key={f.id}
                  className={`milestone-filter-pill ${milestoneFilter === f.id ? 'active' : ''}`}
                  onClick={() => setMilestoneFilter(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Themed Milestone Categories */}
          <div className="milestone-categories-list">
            {categorizedMilestones.map(cat => (
              <div key={cat.id} className="milestone-category-panel card">
                <div className="category-panel-header">
                  <div className="category-title-wrap">
                    <span className="category-emoji-badge">{cat.icon}</span>
                    <div>
                      <h3 className="category-heading">{cat.title}</h3>
                      <p className="category-subheading">{cat.subtitle}</p>
                    </div>
                  </div>
                  <span className="category-score-tag">
                    {cat.badges.filter(b => b.unlocked).length} / {cat.badges.length} Unlocked
                  </span>
                </div>

                <div className="milestone-cards-showcase-grid">
                  {cat.badges.map(b => (
                    <div
                      key={b.id}
                      className={`milestone-display-card ${b.unlocked ? 'unlocked' : 'locked'}`}
                    >
                      <div className="milestone-card-topbar">
                        <div className="milestone-badge-icon-box">{b.icon}</div>
                        <div className={`milestone-lock-tag ${b.unlocked ? 'unlocked' : 'locked'}`}>
                          {b.unlocked ? (
                            <>
                              <CheckCircle2 size={13} />
                              <span>Unlocked</span>
                            </>
                          ) : (
                            <>
                              <Lock size={12} />
                              <span>Locked</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="milestone-card-content">
                        <h4 className="milestone-item-name">{b.title}</h4>
                        <p className="milestone-item-desc">{b.desc}</p>
                      </div>

                      <div className="milestone-card-footer">
                        <span className="milestone-status-title">Requirement / Progress</span>
                        <span className="milestone-status-tag">{b.progress}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* TAB 3: TELEMETRY & INSIGHTS CHARTS                       */}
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
                  * Vocalization patterns categorized across Dawn Chorus (5am–11am), Midday (11am–5pm), Dusk (5pm–8pm), and Night (8pm–5am).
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
              {history.slice(0, 6).map((det) => (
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
                        <span><MapPin size={12} /> {det.name || 'Field Recording'}</span>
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

              {history.length === 0 && (
                <div className="empty-state centered" style={{ padding: '36px 20px', color: '#64748b', textAlign: 'center' }}>
                  <Inbox size={36} style={{ marginBottom: '12px', opacity: 0.4 }} />
                  <p style={{ fontSize: '0.925rem', fontWeight: 600, color: '#334155' }}>No acoustic detections logged yet</p>
                  <p style={{ fontSize: '0.8125rem', marginTop: '4px', maxWidth: '420px', margin: '4px auto 16px auto' }}>
                    Upload or record bird audio in the Identify tab to begin tracking real telemetry and population trends.
                  </p>
                  <button className="empty-journal-identify-btn" onClick={() => navigate('/identify')}>
                    <span>Start Identification</span>
                  </button>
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
