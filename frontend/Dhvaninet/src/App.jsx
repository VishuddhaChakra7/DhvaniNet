import { useState, useEffect } from "react";
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import Sidebar from "./components/Sidebar";
import Dashboard from "./components/Dashboard";
import History from "./components/History";
import IdentificationView from "./components/IdentificationView";
import MapView from "./components/MapView";
import Login from "./components/Login";
import Register from "./components/Register";
import SettingsModal from "./components/SettingsModal";
import Explorer from "./components/Explorer";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { predictBirdSound, getHistory } from "./services/api";
import "./App.css";

const MapViewWrapper = ({ topPrediction }) => {
  const location = useLocation();
  const passedSpecies = location.state?.species || topPrediction;
  const autoShowRange = Boolean(location.state?.showRange || passedSpecies?.showRange);

  return (
    <div className="map-view-page">
      <div className="fullscreen-map">
        <MapView 
          species={passedSpecies} 
          autoShowRange={autoShowRange}
          standalone={true} 
        />
      </div>
    </div>
  );
};

const ProtectedRoute = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="loading-state card centered" style={{ minHeight: '100vh' }}>
        <div className="spinner"></div>
        <h3>Loading session...</h3>
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return children;
};

function AppContent() {
  const { user } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  
  // Initialize history from localStorage if available
  const [history, setHistory] = useState(() => {
    try {
      const cached = localStorage.getItem('dhvaninet_history');
      return cached ? JSON.parse(cached) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (user) {
      const fetchHistory = async () => {
        try {
          const data = await getHistory();
          if (Array.isArray(data) && data.length > 0) {
            setHistory(prev => {
              const combined = [...data];
              const remoteIds = new Set(data.map(d => String(d.id)));
              prev.forEach(p => {
                if (!remoteIds.has(String(p.id))) combined.push(p);
              });
              try { localStorage.setItem('dhvaninet_history', JSON.stringify(combined.slice(0, 100))); } catch (e) {}
              return combined;
            });
          }
        } catch (err) {
          console.warn("Remote history unavailable, using local cache:", err.message);
        }
      };
      fetchHistory();
    }
  }, [user]);

  const location = useLocation();
  
  // Analysis State (Shared state or could be moved to a context/provider)
  const [uploadedFile, setUploadedFile] = useState(null);
  const [audioUrl, setAudioUrl] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [predictions, setPredictions] = useState(null);
  const [fileInfo, setFileInfo] = useState(null);

  const handleFileUpload = (file) => {
    if (!file) {
      setUploadedFile(null);
      setAudioUrl(null);
      setFileInfo(null);
      setPredictions(null);
      return;
    }
    setUploadedFile(file);
    setAudioUrl(URL.createObjectURL(file));
    setFileInfo({
      name: file.name,
      size: (file.size / 1024).toFixed(1) + " KB",
      format: file.type || file.name.split(".").pop().toUpperCase(),
    });
    setPredictions(null);
    runAnalysis(file);
  };

  const runAnalysis = async (file) => {
    setIsLoading(true);
    
    try {
      const response = await predictBirdSound(file);
      setPredictions(response);
      
      const newEntry = {
        id: Date.now(),
        name: file?.name || "recording.wav",
        bird: response.top_prediction.name,
        code: response.top_prediction.code || "",
        sci_name: response.top_prediction.scientific_name || response.top_prediction.sci_name || "",
        habitat: response.top_prediction.habitat || "",
        status: response.top_prediction.conservation_status || "",
        conf: Math.round(response.top_prediction.confidence * 100),
        time: "just now",
      };
      setHistory((prev) => {
        const updated = [newEntry, ...prev.filter(p => p.id !== newEntry.id).slice(0, 99)];
        try { localStorage.setItem('dhvaninet_history', JSON.stringify(updated)); } catch (e) {}
        return updated;
      });
    } catch (error) {
      console.error("Prediction failed:", error);
      alert("Prediction failed. Please ensure the backend is running. Details: " + error.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleNewAnalysis = () => {
    setUploadedFile(null);
    setAudioUrl(null);
    setPredictions(null);
    setFileInfo(null);
  };

  const handleDeleteSpecies = (speciesName) => {
    if (!speciesName) return;
    setHistory((prev) => {
      const updated = prev.filter(
        (item) => (item.bird || '').toLowerCase() !== speciesName.toLowerCase()
      );
      try {
        localStorage.setItem('dhvaninet_history', JSON.stringify(updated));
      } catch (e) {}
      return updated;
    });
  };

  const handleClearHistory = () => {
    setHistory([]);
    try {
      localStorage.setItem('dhvaninet_history', JSON.stringify([]));
    } catch (e) {}
  };

  const pageVariants = {
    initial: { opacity: 0, x: 10 },
    enter: { opacity: 1, x: 0 },
    exit: { opacity: 0, x: -10 }
  };

  // If loading authentication pages, render them outside the main layout shell
  const isAuthPage = location.pathname === '/login' || location.pathname === '/register';

  if (isAuthPage) {
    return (
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  return (
    <div className={`app-container ${sidebarOpen ? "sb-open" : "sb-closed"}`}>
      <Sidebar
        open={sidebarOpen}
        onToggle={() => setSidebarOpen(!sidebarOpen)}
        history={history}
        onSelectHistory={(item) => {
          // Select history handler
        }}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <main
        className="main-content"
        onMouseDown={() => {
          if (sidebarOpen) setSidebarOpen(false);
        }}
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={location.pathname}
            initial="initial"
            animate="enter"
            exit="exit"
            variants={pageVariants}
            transition={{ duration: 0.2 }}
            className="view-wrapper"
          >
            <Routes location={location}>
              <Route path="/" element={<Navigate to="/identify" replace />} />
              <Route path="/identify" element={
                <ProtectedRoute>
                  <IdentificationView 
                    isLoading={isLoading}
                    predictions={predictions}
                    audioUrl={audioUrl}
                    uploadedFile={uploadedFile}
                    fileInfo={fileInfo}
                    onFileUpload={handleFileUpload}
                  />
                </ProtectedRoute>
              } />
              <Route path="/dashboard" element={
                <ProtectedRoute>
                  <Dashboard
                    fullPage
                    history={history}
                    onDeleteSpecies={handleDeleteSpecies}
                    onClearHistory={handleClearHistory}
                  />
                </ProtectedRoute>
              } />
              <Route path="/history" element={
                <ProtectedRoute>
                  <History history={history} onSelect={() => {}} />
                </ProtectedRoute>
              } />
              <Route path="/map" element={
                <ProtectedRoute>
                  <MapViewWrapper topPrediction={predictions?.top_prediction} />
                </ProtectedRoute>
              } />
              <Route path="/explorer" element={
                <ProtectedRoute>
                  <Explorer history={history} />
                </ProtectedRoute>
              } />
              <Route path="*" element={<Navigate to="/identify" replace />} />
            </Routes>
          </motion.div>
        </AnimatePresence>
      </main>
      <SettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}

export default function App() {
  return (
    <Router>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </Router>
  );
}