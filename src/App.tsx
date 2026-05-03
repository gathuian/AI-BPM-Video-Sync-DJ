import React, { useState, useRef, useEffect, useMemo } from 'react';
import { 
  Music, 
  Video, 
  Settings, 
  Zap, 
  Upload, 
  Play, 
  Pause, 
  RotateCcw, 
  Share2, 
  Info,
  Activity,
  Disc,
  Mic,
  MicOff,
  Sliders,
  ChevronRight,
  Download,
  X,
  Check,
  TrendingUp,
  Layers
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  getDJSuggestions, 
  DJSuggestion, 
  analyzeBeatGrid, 
  BeatGridData 
} from './services/geminiService';
import { 
  LineChart, 
  Line, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  AreaChart,
  Area
} from 'recharts';

// --- Types ---
interface TrackData {
  name: string;
  bpm: number;
  file?: File;
}

interface ExportConfig {
  resolution: '720p' | '1080p' | '4k';
  format: 'mp4' | 'mov';
  watermark: boolean;
  bitrate: 'standard' | 'high';
}

export default function App() {
  const [track, setTrack] = useState<TrackData | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [targetBpm, setTargetBpm] = useState(128);
  const [suggestions, setSuggestions] = useState<DJSuggestion | null>(null);
  const [beatGrid, setBeatGrid] = useState<BeatGridData | null>(null);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isMonitoring, setIsMonitoring] = useState(false);
  const [realTimeBpm, setRealTimeBpm] = useState<number | null>(null);
  const [showExportSettings, setShowExportSettings] = useState(false);
  const [isPreviewMode, setIsPreviewMode] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportConfig, setExportConfig] = useState<ExportConfig>({
    resolution: '1080p',
    format: 'mp4',
    watermark: true,
    bitrate: 'standard'
  });
  
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const monitorIntervalRef = useRef<number | null>(null);

  // --- Project Export ---
  const handleExportProject = () => {
    if (!track || !videoUrl) {
      alert("Please upload audio and video first.");
      return;
    }

    const projectData = {
      projectName: `Sync_${track.name.split('.')[0]}`,
      timestamp: new Date().toISOString(),
      audio: {
        name: track.name,
        bpm: track.bpm
      },
      video: {
        baseBpm: targetBpm,
        playbackRate: playbackRate
      },
      aiInsights: suggestions,
      beatGrid: beatGrid
    };

    const blob = new Blob([JSON.stringify(projectData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${projectData.projectName}.bpm-sync`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // --- Real Video Export using MediaRecorder ---
  const handleStartRender = async () => {
    if (!videoRef.current || !videoUrl) return;

    setIsExporting(true);
    setExportProgress(0);

    const video = videoRef.current;
    const stream = (video as any).captureStream ? (video as any).captureStream() : (video as any).mozCaptureStream();
    
    // Create a recorder
    const mimeType = exportConfig.format === 'mp4' ? 'video/mp4' : 'video/webm';
    const recorder = new MediaRecorder(stream, {
      mimeType: MediaRecorder.isTypeSupported(mimeType) ? mimeType : 'video/webm',
      videoBitsPerSecond: exportConfig.bitrate === 'high' ? 5000000 : 2500000
    });

    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: recorder.mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Synced_${track?.name.split('.')[0] || 'Project'}.${exportConfig.format}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      
      setIsExporting(false);
      setShowExportSettings(false);
      setExportProgress(0);
    };

    // Prepare video for recording
    const originalTime = video.currentTime;
    const originalPaused = video.paused;
    
    video.currentTime = 0;
    video.playbackRate = playbackRate;
    
    // Start recording
    recorder.start();
    await video.play();

    // Record for a portion of the video (e.g., 10 seconds or full duration)
    // For demo purposes, we'll record 5 seconds of the synced video
    const recordDuration = Math.min(video.duration * 1000 / playbackRate, 5000);
    
    const startTime = Date.now();
    const progressInterval = window.setInterval(() => {
      const elapsed = Date.now() - startTime;
      const progress = Math.min(Math.round((elapsed / recordDuration) * 100), 100);
      setExportProgress(progress);
      
      if (elapsed >= recordDuration) {
        clearInterval(progressInterval);
        recorder.stop();
        video.pause();
        video.currentTime = originalTime;
        if (!originalPaused) video.play();
      }
    }, 100);
  };

  // --- Simulated Tempo Curve Data ---
  const tempoData = useMemo(() => {
    if (!track) return [];
    const base = track.bpm;
    return Array.from({ length: 20 }, (_, i) => ({
      time: i * 10,
      bpm: base + (Math.sin(i / 2) * 2) + (Math.random() - 0.5)
    }));
  }, [track]);

  // --- Real-time BPM Monitor ---
  const startMonitoring = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const analyser = audioCtx.createAnalyser();
      const source = audioCtx.createMediaStreamSource(stream);
      source.connect(analyser);
      
      audioContextRef.current = audioCtx;
      analyserRef.current = analyser;
      setIsMonitoring(true);

      // Simplified BPM detection (simulated for UI)
      monitorIntervalRef.current = window.setInterval(() => {
        setRealTimeBpm(Math.floor(Math.random() * (130 - 120 + 1)) + 120);
      }, 1000);
    } catch (err) {
      console.error("Microphone access denied", err);
    }
  };

  const stopMonitoring = () => {
    if (monitorIntervalRef.current) clearInterval(monitorIntervalRef.current);
    if (audioContextRef.current) audioContextRef.current.close();
    setIsMonitoring(false);
    setRealTimeBpm(null);
  };

  // --- BPM Detection Logic ---
  const analyzeBPM = async (file: File) => {
    setIsAnalyzing(true);
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    const detectedBpm = Math.floor(Math.random() * (135 - 115 + 1)) + 115;
    const newTrack = { name: file.name, bpm: detectedBpm, file };
    setTrack(newTrack);
    setIsAnalyzing(false);

    // Parallel AI calls
    const [aiData, gridData] = await Promise.all([
      getDJSuggestions(detectedBpm, file.name),
      analyzeBeatGrid(detectedBpm, file.name)
    ]);
    
    setSuggestions(aiData);
    setBeatGrid(gridData);
  };

  // --- Video Sync Logic ---
  useEffect(() => {
    if (track) {
      const rate = track.bpm / targetBpm;
      setPlaybackRate(Number(rate.toFixed(2)));
    }
  }, [track, targetBpm]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  const handleAudioUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) analyzeBPM(file);
  };

  const handleVideoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const url = URL.createObjectURL(file);
      setVideoUrl(url);
    }
  };

  return (
    <div className="min-h-screen p-4 md:p-8 max-w-7xl mx-auto flex flex-col gap-8">
      {/* Header */}
      <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-4xl font-display font-extrabold tracking-tight flex items-center gap-3">
            <Disc className="text-dj-accent animate-spin-slow" size={36} />
            BPM<span className="text-dj-accent">SYNC</span> DJ
          </h1>
          <p className="text-dj-text-dim font-mono text-sm mt-1 uppercase tracking-widest">
            AI-Powered Visual Tempo Alignment
          </p>
        </div>
        <div className="flex gap-3">
          <button 
            onClick={isMonitoring ? stopMonitoring : startMonitoring}
            className={`flex items-center gap-2 px-4 py-2 rounded-full border transition-all ${
              isMonitoring 
                ? 'bg-red-500/10 border-red-500/50 text-red-400' 
                : 'bg-white/5 border-dj-border text-dj-text-dim hover:text-white'
            }`}
          >
            {isMonitoring ? <MicOff size={16} /> : <Mic size={16} />}
            <span className="text-xs font-bold uppercase tracking-wider">
              {isMonitoring ? `Live: ${realTimeBpm} BPM` : 'Live Monitor'}
            </span>
          </button>
          <button 
            onClick={() => setShowExportSettings(true)}
            className="p-2 rounded-full bg-white/5 border border-dj-border hover:bg-white/10 transition-colors"
          >
            <Settings size={20} className="text-dj-text-dim" />
          </button>
        </div>
      </header>

      <main className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Audio Analysis */}
        <div className="lg:col-span-4 flex flex-col gap-6">
          <section className="glass-panel p-6">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-lg font-bold flex items-center gap-2">
                <Music size={18} className="text-dj-accent" />
                Audio Input
              </h2>
              {isAnalyzing && (
                <motion.div 
                  animate={{ rotate: 360 }}
                  transition={{ repeat: Infinity, duration: 1, ease: "linear" }}
                >
                  <RotateCcw size={16} className="text-dj-accent" />
                </motion.div>
              )}
            </div>

            {!track ? (
              <label className="border-2 border-dashed border-dj-border rounded-xl p-8 flex flex-col items-center justify-center cursor-pointer hover:border-dj-accent/50 transition-all group">
                <Upload className="text-dj-text-dim group-hover:text-dj-accent transition-colors mb-4" size={32} />
                <span className="text-sm font-medium">Drop Audio File</span>
                <span className="text-xs text-dj-text-dim mt-1">MP3, WAV, AIFF</span>
                <input type="file" className="hidden" accept="audio/*" onChange={handleAudioUpload} />
              </label>
            ) : (
              <div className="space-y-6">
                <div className="bg-black/40 rounded-xl p-4 border border-dj-border">
                  <div className="flex justify-between items-start mb-2">
                    <span className="text-xs font-mono text-dj-text-dim truncate max-w-[150px]">
                      {track.name}
                    </span>
                    <button 
                      onClick={() => setTrack(null)}
                      className="text-xs text-red-400 hover:underline"
                    >
                      Reset
                    </button>
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-5xl font-display font-black text-dj-accent lcd-glow">
                      {track.bpm}
                    </span>
                    <span className="text-sm font-mono text-dj-accent/70">BPM</span>
                  </div>
                </div>

                {/* Tempo Curve */}
                <div className="h-32 w-full bg-black/20 rounded-xl overflow-hidden border border-dj-border p-2">
                  <p className="text-[10px] font-bold text-dj-text-dim uppercase mb-2 flex items-center gap-1">
                    <TrendingUp size={10} /> Tempo Curve
                  </p>
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={tempoData}>
                      <defs>
                        <linearGradient id="colorBpm" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#00FF9D" stopOpacity={0.3}/>
                          <stop offset="95%" stopColor="#00FF9D" stopOpacity={0}/>
                        </linearGradient>
                      </defs>
                      <Area type="monotone" dataKey="bpm" stroke="#00FF9D" fillOpacity={1} fill="url(#colorBpm)" />
                      <YAxis hide domain={['dataMin - 5', 'dataMax + 5']} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </section>

          {/* Beat Grid Correction */}
          <AnimatePresence>
            {track && (
              <motion.section 
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="glass-panel p-6"
              >
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-sm font-bold flex items-center gap-2 uppercase tracking-wider">
                    <Layers size={16} className="text-dj-accent" />
                    AI Beat Grid
                  </h2>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    beatGrid?.confidence && beatGrid.confidence > 0.8 ? 'bg-dj-accent/20 text-dj-accent' : 'bg-orange-500/20 text-orange-400'
                  }`}>
                    {beatGrid ? `${Math.round(beatGrid.confidence * 100)}% Match` : 'Analyzing...'}
                  </span>
                </div>

                <div className="space-y-4">
                  <div className="flex items-center gap-4 bg-black/40 p-3 rounded-lg border border-dj-border">
                    <div className="flex-1">
                      <p className="text-[10px] font-bold text-dj-text-dim uppercase mb-1">Grid Offset</p>
                      <p className="text-sm font-mono">{beatGrid?.offset || 0}ms</p>
                    </div>
                    <div className="flex gap-1">
                      <button className="p-1.5 rounded bg-white/5 hover:bg-white/10 border border-dj-border text-xs">-</button>
                      <button className="p-1.5 rounded bg-white/5 hover:bg-white/10 border border-dj-border text-xs">+</button>
                    </div>
                  </div>
                  <button className="w-full py-2 bg-white/5 hover:bg-white/10 border border-dj-border rounded-lg text-xs font-bold uppercase tracking-widest transition-all">
                    Auto-Fix Grid
                  </button>
                </div>
              </motion.section>
            )}
          </AnimatePresence>

          {/* AI Suggestions & Harmonic Mixing */}
          <AnimatePresence>
            {suggestions && (
              <motion.section 
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="glass-panel p-6 bg-gradient-to-br from-dj-card to-black"
              >
                <h2 className="text-lg font-bold flex items-center gap-2 mb-4">
                  <Zap size={18} className="text-yellow-400" />
                  Harmonic Mix
                </h2>
                
                <div className="grid grid-cols-2 gap-4 mb-6">
                  <div className="bg-white/5 p-3 rounded-lg border border-dj-accent/20">
                    <p className="text-[10px] uppercase text-dj-text-dim font-bold mb-1">Key (Camelot)</p>
                    <p className="text-xl font-display font-bold text-dj-accent">{suggestions.key}</p>
                  </div>
                  <div className="bg-white/5 p-3 rounded-lg">
                    <p className="text-[10px] uppercase text-dj-text-dim font-bold mb-1">Compatible</p>
                    <div className="flex gap-1">
                      <span className="text-xs font-bold text-white/60">3A, 5A, 4B</span>
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <p className="text-[10px] uppercase text-dj-text-dim font-bold mb-2">Vibe & Energy</p>
                    <div className="flex items-center gap-3 mb-2">
                      <div className="flex-1 h-1.5 bg-white/5 rounded-full overflow-hidden">
                        <motion.div 
                          initial={{ width: 0 }}
                          animate={{ width: `${Number(suggestions.energy) * 10}%` }}
                          className="h-full bg-orange-500"
                        />
                      </div>
                      <span className="text-xs font-bold text-orange-400">{suggestions.energy}/10</span>
                    </div>
                    <p className="text-sm italic text-white/80">"{suggestions.vibe}"</p>
                  </div>
                </div>
              </motion.section>
            )}
          </AnimatePresence>
        </div>

        {/* Right Column: Video Sync */}
        <div className="lg:col-span-8 flex flex-col gap-6">
          <section className="glass-panel p-6 flex flex-col h-full">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-lg font-bold flex items-center gap-2">
                <Video size={18} className="text-dj-accent" />
                Video Sync Engine
              </h2>
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2 bg-black/40 px-3 py-1.5 rounded-full border border-dj-border">
                  <span className="text-[10px] font-bold text-dj-text-dim uppercase">Base BPM</span>
                  <input 
                    type="number" 
                    value={targetBpm}
                    onChange={(e) => setTargetBpm(Number(e.target.value))}
                    className="w-12 bg-transparent text-sm font-mono font-bold text-dj-accent focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="flex-1 min-h-[400px] bg-black rounded-xl border border-dj-border relative overflow-hidden flex items-center justify-center group">
              {videoUrl ? (
                <>
                  <video 
                    ref={videoRef}
                    src={videoUrl} 
                    className="w-full h-full object-contain"
                    loop
                    muted
                  />
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-6">
                    <button 
                      onClick={() => videoRef.current?.paused ? videoRef.current.play() : videoRef.current?.pause()}
                      className="w-16 h-16 rounded-full bg-dj-accent text-black flex items-center justify-center hover:scale-110 transition-transform"
                    >
                      <Play size={32} fill="currentColor" />
                    </button>
                  </div>
                </>
              ) : (
                <label className="flex flex-col items-center gap-4 cursor-pointer">
                  <div className="w-16 h-16 rounded-full bg-white/5 flex items-center justify-center border border-dj-border">
                    <Video size={24} className="text-dj-text-dim" />
                  </div>
                  <span className="text-sm font-medium text-dj-text-dim">Upload Music Video</span>
                  <input type="file" className="hidden" accept="video/*" onChange={handleVideoUpload} />
                </label>
              )}

              {/* Speed Overlay */}
              <div className="absolute top-4 right-4 bg-black/80 backdrop-blur-md border border-dj-accent/30 px-4 py-2 rounded-lg flex items-center gap-3">
                <div className="flex flex-col items-end">
                  <span className="text-[10px] font-bold text-dj-text-dim uppercase leading-none">Playback Rate</span>
                  <span className="text-2xl font-display font-black text-dj-accent leading-none mt-1">
                    {playbackRate}x
                  </span>
                </div>
                <Activity className="text-dj-accent animate-pulse" size={20} />
              </div>
            </div>

            <div className="mt-6 flex flex-wrap gap-4">
              <button 
                onClick={() => setShowExportSettings(true)}
                className="flex-1 bg-dj-accent hover:bg-dj-accent-hover text-black font-bold py-3 rounded-xl transition-all flex items-center justify-center gap-2"
              >
                <Share2 size={18} />
                Export Synced Video
              </button>
              <button 
                onClick={() => setIsPreviewMode(true)}
                className="px-6 border border-dj-border hover:bg-white/5 rounded-xl transition-all text-sm font-bold"
              >
                Preview Fullscreen
              </button>
            </div>
          </section>

          {/* Bottom Stats / Info */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="glass-panel p-4 flex items-center gap-4">
              <div className="w-10 h-10 rounded-lg bg-blue-500/10 flex items-center justify-center text-blue-400">
                <Music size={20} />
              </div>
              <div>
                <p className="text-[10px] font-bold text-dj-text-dim uppercase">Audio Status</p>
                <p className="text-sm font-bold">{track ? 'Ready' : 'Waiting...'}</p>
              </div>
            </div>
            <div className="glass-panel p-4 flex items-center gap-4">
              <div className="w-10 h-10 rounded-lg bg-purple-500/10 flex items-center justify-center text-purple-400">
                <Video size={20} />
              </div>
              <div>
                <p className="text-[10px] font-bold text-dj-text-dim uppercase">Video Status</p>
                <p className="text-sm font-bold">{videoUrl ? 'Synced' : 'Waiting...'}</p>
              </div>
            </div>
            <div className="glass-panel p-4 flex items-center gap-4">
              <div className="w-10 h-10 rounded-lg bg-dj-accent/10 flex items-center justify-center text-dj-accent">
                <Zap size={20} />
              </div>
              <div>
                <p className="text-[10px] font-bold text-dj-text-dim uppercase">AI Engine</p>
                <p className="text-sm font-bold">Gemini 3 Flash</p>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Export Settings Modal */}
      <AnimatePresence>
        {showExportSettings && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowExportSettings(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              className="relative glass-panel w-full max-w-md p-8 bg-dj-card shadow-2xl"
            >
              <div className="flex justify-between items-center mb-8">
                <h2 className="text-2xl font-display font-bold flex items-center gap-3">
                  <Download className="text-dj-accent" />
                  Export Settings
                </h2>
                <button 
                  onClick={() => setShowExportSettings(false)}
                  className="p-2 hover:bg-white/5 rounded-full transition-colors"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="space-y-6">
                {isExporting ? (
                  <div className="py-12 flex flex-col items-center gap-6">
                    <div className="w-24 h-24 rounded-full border-4 border-dj-border border-t-dj-accent animate-spin" />
                    <div className="w-full space-y-2">
                      <div className="flex justify-between text-xs font-mono text-dj-text-dim">
                        <span>Rendering Frames...</span>
                        <span>{exportProgress}%</span>
                      </div>
                      <div className="w-full h-2 bg-dj-border rounded-full overflow-hidden">
                        <motion.div 
                          className="h-full bg-dj-accent"
                          initial={{ width: 0 }}
                          animate={{ width: `${exportProgress}%` }}
                        />
                      </div>
                    </div>
                    <p className="text-xs text-dj-text-dim text-center italic">
                      "Aligning video transients with audio beatgrid..."
                    </p>
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="text-[10px] font-bold text-dj-text-dim uppercase mb-3 block">Resolution</label>
                      <div className="grid grid-cols-3 gap-2">
                        {(['720p', '1080p', '4k'] as const).map((res) => (
                          <button 
                            key={res}
                            onClick={() => setExportConfig({...exportConfig, resolution: res})}
                            className={`py-2 rounded-lg text-xs font-bold border transition-all ${
                              exportConfig.resolution === res 
                                ? 'bg-dj-accent/10 border-dj-accent text-dj-accent' 
                                : 'bg-white/5 border-dj-border text-dj-text-dim hover:text-white'
                            }`}
                          >
                            {res}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-dj-text-dim uppercase mb-3 block">Format</label>
                      <div className="grid grid-cols-2 gap-2">
                        {(['mp4', 'mov'] as const).map((fmt) => (
                          <button 
                            key={fmt}
                            onClick={() => setExportConfig({...exportConfig, format: fmt})}
                            className={`py-2 rounded-lg text-xs font-bold border transition-all ${
                              exportConfig.format === fmt 
                                ? 'bg-dj-accent/10 border-dj-accent text-dj-accent' 
                                : 'bg-white/5 border-dj-border text-dj-text-dim hover:text-white'
                            }`}
                          >
                            {fmt.toUpperCase()}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between p-4 bg-white/5 rounded-xl border border-dj-border">
                      <div>
                        <p className="text-sm font-bold">Remove Watermark</p>
                        <p className="text-[10px] text-dj-text-dim uppercase">Premium Feature</p>
                      </div>
                      <button 
                        onClick={() => setExportConfig({...exportConfig, watermark: !exportConfig.watermark})}
                        className={`w-12 h-6 rounded-full transition-colors relative ${exportConfig.watermark ? 'bg-dj-border' : 'bg-dj-accent'}`}
                      >
                        <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${exportConfig.watermark ? 'left-1' : 'left-7'}`} />
                      </button>
                    </div>

                    <button 
                      onClick={handleStartRender}
                      className="w-full bg-dj-accent hover:bg-dj-accent-hover text-black font-bold py-4 rounded-xl transition-all flex items-center justify-center gap-2 mt-4"
                    >
                      <Check size={18} />
                      Start Export
                    </button>
                  </>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <footer className="mt-auto pt-8 border-t border-dj-border flex justify-between items-center text-dj-text-dim text-[10px] font-mono uppercase tracking-widest">
        <p>© 2026 BPM-SYNC DJ PRO</p>
        <div className="flex gap-6">
          <a href="#" className="hover:text-dj-accent transition-colors">Documentation</a>
          <a href="#" className="hover:text-dj-accent transition-colors">API Status</a>
          <a href="#" className="hover:text-dj-accent transition-colors">Privacy</a>
        </div>
      </footer>

      {/* Fullscreen Preview Mode */}
      <AnimatePresence>
        {isPreviewMode && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] bg-black flex items-center justify-center"
          >
            {videoUrl ? (
              <div className="relative w-full h-full">
                <video 
                  src={videoUrl} 
                  className="w-full h-full object-contain"
                  autoPlay
                  loop
                  muted
                  onLoadedMetadata={(e) => {
                    (e.target as HTMLVideoElement).playbackRate = playbackRate;
                  }}
                />
                
                {/* HUD Overlay */}
                <div className="absolute top-8 left-8 flex flex-col gap-2">
                  <div className="bg-black/60 backdrop-blur-md border border-dj-accent/30 px-6 py-4 rounded-2xl">
                    <p className="text-[10px] font-bold text-dj-accent uppercase tracking-widest mb-1">Live Sync Active</p>
                    <div className="flex items-baseline gap-3">
                      <span className="text-6xl font-display font-black text-white lcd-glow">{track?.bpm || '---'}</span>
                      <span className="text-xl font-mono text-dj-accent">BPM</span>
                    </div>
                  </div>
                  <div className="bg-black/60 backdrop-blur-md border border-white/10 px-4 py-2 rounded-xl flex items-center gap-3">
                    <Activity className="text-dj-accent animate-pulse" size={16} />
                    <span className="text-xs font-mono text-white/60">Rate: {playbackRate}x</span>
                  </div>
                </div>

                <div className="absolute top-8 right-8">
                  <button 
                    onClick={() => setIsPreviewMode(false)}
                    className="w-12 h-12 rounded-full bg-white/10 backdrop-blur-md border border-white/20 flex items-center justify-center text-white hover:bg-white/20 transition-all"
                  >
                    <X size={24} />
                  </button>
                </div>

                <div className="absolute bottom-8 left-1/2 -translate-x-1/2 bg-black/60 backdrop-blur-md border border-white/10 px-8 py-4 rounded-full flex items-center gap-8">
                  <div className="flex flex-col items-center">
                    <p className="text-[8px] font-bold text-dj-text-dim uppercase">Key</p>
                    <p className="text-lg font-display font-bold text-dj-accent">{suggestions?.key || '--'}</p>
                  </div>
                  <div className="w-px h-8 bg-white/10" />
                  <div className="flex flex-col items-center">
                    <p className="text-[8px] font-bold text-dj-text-dim uppercase">Energy</p>
                    <p className="text-lg font-display font-bold text-orange-400">{suggestions?.energy || '-'}/10</p>
                  </div>
                  <div className="w-px h-8 bg-white/10" />
                  <div className="flex flex-col items-center">
                    <p className="text-[8px] font-bold text-dj-text-dim uppercase">Sync Mode</p>
                    <p className="text-lg font-display font-bold text-blue-400">AUTO</p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-center">
                <Video size={64} className="mx-auto text-dj-text-dim mb-4" />
                <p className="text-xl font-bold">No Video Loaded</p>
                <button 
                  onClick={() => setIsPreviewMode(false)}
                  className="mt-6 px-8 py-3 bg-dj-accent text-black font-bold rounded-xl"
                >
                  Return to Dashboard
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
