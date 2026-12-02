import React, { useState, useRef, useEffect } from 'react';
import { Play, Pause, SkipBack, SkipForward, Volume2, VolumeX } from 'lucide-react';
import './AudioPlayer.css';

const AudioPlayer = ({ audioUrl, fileName, compact = false }) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.8);
  const [isMuted, setIsMuted] = useState(false);
  
  const audioRef = useRef(null);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = isMuted ? 0 : volume;
    }
  }, [volume, isMuted]);

  const togglePlay = () => {
    if (isPlaying) {
      audioRef.current.pause();
    } else {
      audioRef.current.play();
    }
    setIsPlaying(!isPlaying);
  };

  const handleTimeUpdate = () => {
    setCurrentTime(audioRef.current.currentTime);
  };

  const handleLoadedMetadata = () => {
    setDuration(audioRef.current.duration);
  };

  const formatTime = (time) => {
    const mins = Math.floor(time / 60);
    const secs = Math.floor(time % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const handleSeek = (e) => {
    const time = parseFloat(e.target.value);
    audioRef.current.currentTime = time;
    setCurrentTime(time);
  };

  if (compact) {
    return (
      <div className="audio-player compact card">
        <audio
          ref={audioRef}
          src={audioUrl}
          onTimeUpdate={handleTimeUpdate}
          onLoadedMetadata={handleLoadedMetadata}
          onEnded={() => setIsPlaying(false)}
        />
        <button className="play-btn compact-play" onClick={togglePlay} title={isPlaying ? 'Pause' : 'Play'}>
          {isPlaying ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
        </button>

        <div className="compact-track-meta">
          <span className="track-name">{fileName || 'Bird Recording'}</span>
          <span className="now-playing">Clip</span>
        </div>

        <div className="compact-seek-wrap">
          <span className="time">{formatTime(currentTime)}</span>
          <input
            type="range"
            min="0"
            max={duration || 0}
            value={currentTime}
            onChange={handleSeek}
            className="seek-slider"
          />
          <span className="time">{formatTime(duration)}</span>
        </div>

        <div className="compact-wave-mini">
          <WaveformVisualizer audioRef={audioRef} isPlaying={isPlaying} />
        </div>

        <div className="volume-control compact-vol">
          <button onClick={() => setIsMuted(!isMuted)} title={isMuted ? 'Unmute' : 'Mute'}>
            {isMuted || volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
          <input
            type="range"
            min="0"
            max="1"
            step="0.1"
            value={isMuted ? 0 : volume}
            onChange={(e) => setVolume(parseFloat(e.target.value))}
            className="volume-slider"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="audio-player card">
      <audio 
        ref={audioRef}
        src={audioUrl}
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={handleLoadedMetadata}
        onEnded={() => setIsPlaying(false)}
      />
      
      <div className="player-top">
        <div className="track-info">
          <span className="track-name">{fileName || "Bird Recording"}</span>
          <span className="now-playing">Previewing Extraction</span>
        </div>
        <div className="player-controls">
          <button className="control-btn"><SkipBack size={18} /></button>
          <button className="play-btn" onClick={togglePlay}>
            {isPlaying ? <Pause size={24} fill="currentColor" /> : <Play size={24} fill="currentColor" />}
          </button>
          <button className="control-btn"><SkipForward size={18} /></button>
        </div>
        <div className="volume-control">
          <button onClick={() => setIsMuted(!isMuted)}>
            {isMuted || volume === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
          <input 
            type="range" 
            min="0" 
            max="1" 
            step="0.1" 
            value={isMuted ? 0 : volume} 
            onChange={(e) => setVolume(parseFloat(e.target.value))}
            className="volume-slider"
          />
        </div>
      </div>

      {/* Live Waveform Visualizer */}
      <WaveformVisualizer audioRef={audioRef} isPlaying={isPlaying} />

      <div className="player-bottom">
        <span className="time">{formatTime(currentTime)}</span>
        <input 
          type="range" 
          min="0" 
          max={duration || 0} 
          value={currentTime} 
          onChange={handleSeek}
          className="seek-slider"
        />
        <span className="time">{formatTime(duration)}</span>
      </div>
    </div>
  );
};

// ── Live Waveform Canvas ──────────────────────────────────────────────────────
const audioSourceMap = new WeakMap();

function getAudioAnalyser(audioElement) {
  if (!audioElement) return null;
  if (audioSourceMap.has(audioElement)) {
    return audioSourceMap.get(audioElement);
  }

  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    const ctx = new AudioContextClass();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 128;
    analyser.smoothingTimeConstant = 0.82;

    const source = ctx.createMediaElementSource(audioElement);
    source.connect(analyser);
    analyser.connect(ctx.destination);

    const record = { ctx, analyser, source };
    audioSourceMap.set(audioElement, record);
    return record;
  } catch (err) {
    console.warn("Could not attach Web Audio visualizer:", err);
    return null;
  }
}

function WaveformVisualizer({ audioRef, isPlaying }) {
  const canvasRef = useRef(null);
  const animFrameRef = useRef(null);
  const audioRecordRef = useRef(null);
  const idlePhaseRef = useRef(0);

  // Wire up Web Audio API once
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const record = getAudioAnalyser(audio);
    audioRecordRef.current = record;

    return () => {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
      }
    };
  }, [audioRef]);

  // Draw loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    const PRIMARY = '#10a37f';
    const PRIMARY_DIM = 'rgba(16,163,127,0.15)';

    const draw = () => {
      animFrameRef.current = requestAnimationFrame(draw);
      const W = canvas.width;
      const H = canvas.height;
      ctx.clearRect(0, 0, W, H);

      const barCount = 48;
      const gap = 3;
      const barW = (W - gap * (barCount - 1)) / barCount;
      const analyser = audioRecordRef.current?.analyser;

      if (analyser && isPlaying) {
        // Live frequency data
        const dataArr = new Uint8Array(analyser.frequencyBinCount);
        analyser.getByteFrequencyData(dataArr);
        const step = Math.floor(dataArr.length / barCount);

        for (let i = 0; i < barCount; i++) {
          const value = dataArr[i * step] / 255;
          const barH = Math.max(3, value * H * 0.9);
          const x = i * (barW + gap);
          const y = (H - barH) / 2;

          // Gradient per bar
          const grad = ctx.createLinearGradient(0, y, 0, y + barH);
          grad.addColorStop(0, PRIMARY);
          grad.addColorStop(1, 'rgba(16,163,127,0.4)');

          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.roundRect(x, y, barW, barH, 3);
          ctx.fill();
        }
      } else {
        // Idle: calm sine wave ripple
        idlePhaseRef.current += 0.04;
        const phase = idlePhaseRef.current;

        for (let i = 0; i < barCount; i++) {
          const wave = Math.sin(i * 0.4 + phase) * 0.5 + 0.5;
          const barH = Math.max(3, wave * H * 0.3 + 4);
          const x = i * (barW + gap);
          const y = (H - barH) / 2;

          ctx.fillStyle = PRIMARY_DIM;
          ctx.beginPath();
          ctx.roundRect(x, y, barW, barH, 3);
          ctx.fill();
        }
      }
    };

    // Resume AudioContext if suspended (browser autoplay policy)
    if (audioRecordRef.current?.ctx?.state === 'suspended') {
      audioRecordRef.current.ctx.resume();
    }

    draw();
    return () => {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
      }
    };
  }, [isPlaying]);

  return (
    <canvas
      ref={canvasRef}
      className="waveform-canvas"
      width={800}
      height={64}
    />
  );
}

export default AudioPlayer;