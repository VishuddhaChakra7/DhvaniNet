import { useState, useEffect } from "react";
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import Sidebar from "./components/Sidebar";
import Dashboard from "./components/Dashboard";
import History from "./components/History";
import IdentificationView from "./components/IdentificationView";
import MapView from "./components/MapView";
import { INITIAL_HISTORY } from "./services/mockData";
import { predictBirdSound } from "./services/api";
import "./App.css";

function AppContent() {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [history, setHistory] = useState(() => {
    const saved = localStorage.getItem("dhvaninet_history");
    return saved ? JSON.parse(saved) : [];
  });

  useEffect(() => {
    localStorage.setItem("dhvaninet_history", JSON.stringify(history));
  }, [history]);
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
        conf: Math.round(response.top_prediction.confidence * 100),
        time: "just now",
      };
      setHistory((prev) => [newEntry, ...prev.slice(0, 9)]);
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

  const pageVariants = {
    initial: { opacity: 0, x: 10 },
    enter: { opacity: 1, x: 0 },
    exit: { opacity: 0, x: -10 }
  };

  return (
    <div className={`app-container ${sidebarOpen ? "sb-open" : "sb-closed"}`}>
      <Sidebar
        open={sidebarOpen}
        onToggle={() => setSidebarOpen(!sidebarOpen)}
        onNewAnalysis={handleNewAnalysis}
        history={history}
        onSelectHistory={(item) => {
          // You might want to actually load the specific history item's prediction
          // For now, keeping what was here or passing null to reset
        }}
      />

      <main className="main-content">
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
                <IdentificationView 
                  isLoading={isLoading}
                  predictions={predictions}
                  audioUrl={audioUrl}
                  uploadedFile={uploadedFile}
                  fileInfo={fileInfo}
                  onFileUpload={handleFileUpload}
                />
              } />
              <Route path="/dashboard" element={<Dashboard fullPage />} />
              <Route path="/history" element={
                <History history={history} onSelect={() => {}} />
              } />
              <Route path="/map" element={
                <div className="map-view-page">
                   <header className="page-header">
                    <h1 className="page-title">Global Avian Map</h1>
                    <p className="page-desc">Explore bird sightings and migration patterns worldwide.</p>
                  </header>
                  <div className="fullscreen-map card">
                    <MapView species={predictions?.top_prediction} />
                  </div>
                </div>
              } />
              <Route path="/explorer" element={
                <div className="centered-view">
                  <div className="coming-soon">
                    <h1>Species Explorer</h1>
                    <p>Our comprehensive bird encyclopedia is currently under maintenance.</p>
                  </div>
                </div>
              } />
            </Routes>
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <Router>
      <AppContent />
    </Router>
  );
}