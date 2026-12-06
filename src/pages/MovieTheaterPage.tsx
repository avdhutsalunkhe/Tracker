import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Film,
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  Sparkles,
  Subtitles,
  Upload,
  Moon,
  Sun,
  RotateCcw,
  RotateCw,
  PictureInPicture2,
  Sliders,
  Trash2,
  Clock,
} from 'lucide-react';

type SoundPreset = 'standard' | 'dolby' | 'dialogue' | 'imax' | 'night';
type AspectMode = 'fit' | 'cinema' | 'fill';
type PicturePreset = 'default' | 'vivid' | 'hdr' | 'night-eye';

interface MovieHistoryItem {
  id: string;
  title: string;
  url: string;
  lastTime: number;
  updatedAt: string;
}

const MOVIE_HISTORY_KEY = 'avdhut_movie_history_v1';

function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function parseEmbedUrl(raw: string): { type: 'video' | 'iframe'; src: string; label: string } {
  const url = raw.trim();
  if (!url) return { type: 'video', src: '', label: '' };

  // YouTube
  const ytMatch = url.match(
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{6,})/
  );
  if (ytMatch) {
    return {
      type: 'iframe',
      src: `https://www.youtube-nocookie.com/embed/${ytMatch[1]}?autoplay=1&rel=0&modestbranding=1`,
      label: 'YouTube Theater Embed',
    };
  }

  // Google Drive
  const gdMatch = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (gdMatch) {
    return {
      type: 'iframe',
      src: `https://drive.google.com/file/d/${gdMatch[1]}/preview`,
      label: 'Google Drive Theater Embed',
    };
  }

  // Vimeo
  const vimeoMatch = url.match(/vimeo\.com\/(\d+)/);
  if (vimeoMatch) {
    return {
      type: 'iframe',
      src: `https://player.vimeo.com/video/${vimeoMatch[1]}?autoplay=1`,
      label: 'Vimeo Theater Embed',
    };
  }

  return { type: 'video', src: url, label: 'Direct Cinema Stream' };
}

function srtToVtt(srt: string): string {
  const vttBody = srt
    .replace(/\r\n/g, '\n')
    .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
  return `WEBVTT\n\n${vttBody}`;
}

/** Generate a stereo room impulse response for subtle Atmos-like spatial width */
function createSpatialImpulse(ctx: AudioContext, seconds = 0.45, decay = 3.2): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * seconds);
  const impulse = ctx.createBuffer(2, length, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const env = Math.pow(1 - i / length, decay);
      data[i] = (Math.random() * 2 - 1) * env * 0.35;
    }
  }
  return impulse;
}

export const MovieTheaterPage: React.FC = () => {
  const [urlInput, setUrlInput] = useState('');
  const [activeUrl, setActiveUrl] = useState('');
  const [videoTitle, setVideoTitle] = useState('Cinema Theater');
  const [subtitleUrl, setSubtitleUrl] = useState<string | null>(null);

  const [history, setHistory] = useState<MovieHistoryItem[]>(() => {
    try {
      const raw = localStorage.getItem(MOVIE_HISTORY_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  // Theater & Video UI state
  const [lightsOff, setLightsOff] = useState(true);
  const [aspectMode, setAspectMode] = useState<AspectMode>('fit');
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(100);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Picture Enhancer
  const [picturePreset, setPicturePreset] = useState<PicturePreset>('default');
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(104);
  const [saturation, setSaturation] = useState(108);

  // Dolby Atmos-style Web Audio DSP State
  const [soundPreset, setSoundPreset] = useState<SoundPreset>('dolby');
  const [spatialWidth, setSpatialWidth] = useState(55); // 0 - 100%
  const [subBassDb, setSubBassDb] = useState(6); // -4 to +12 dB
  const [dialogueDb, setDialogueDb] = useState(3); // -4 to +12 dB
  const [trebleDb, setTrebleDb] = useState(4); // -4 to +12 dB
  const [gainBoost, setGainBoost] = useState(125); // 50 - 200%
  const [compressorOn, setCompressorOn] = useState(true);
  const [dspStatus, setDspStatus] = useState<'ready' | 'active' | 'cors-bypass'>('ready');
  const [showControlsPanel, setShowControlsPanel] = useState(true);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const subInputRef = useRef<HTMLInputElement | null>(null);

  // Web Audio API nodes
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<MediaElementAudioSourceNode | null>(null);
  const bassFilterRef = useRef<BiquadFilterNode | null>(null);
  const dialogueFilterRef = useRef<BiquadFilterNode | null>(null);
  const trebleFilterRef = useRef<BiquadFilterNode | null>(null);
  const compressorNodeRef = useRef<DynamicsCompressorNode | null>(null);
  const dryGainRef = useRef<GainNode | null>(null);
  const wetGainRef = useRef<GainNode | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);

  const parsed = useMemo(() => parseEmbedUrl(activeUrl), [activeUrl]);

  const initAudioDsp = () => {
    const videoEl = videoRef.current;
    if (!videoEl || parsed.type !== 'video') return;
    if (audioCtxRef.current) {
      if (audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
      return;
    }

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(videoEl);

      const bass = ctx.createBiquadFilter();
      bass.type = 'lowshelf';
      bass.frequency.value = 75;

      const dialogue = ctx.createBiquadFilter();
      dialogue.type = 'peaking';
      dialogue.frequency.value = 2400;
      dialogue.Q.value = 1.1;

      const treble = ctx.createBiquadFilter();
      treble.type = 'highshelf';
      treble.frequency.value = 8500;

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -22;
      comp.knee.value = 20;
      comp.ratio.value = 6;
      comp.attack.value = 0.005;
      comp.release.value = 0.22;

      const convolver = ctx.createConvolver();
      convolver.buffer = createSpatialImpulse(ctx);

      const dryGain = ctx.createGain();
      const wetGain = ctx.createGain();
      const masterGain = ctx.createGain();

      // Graph: source -> bass -> dialogue -> treble -> comp -> (dry + convolver->wet) -> masterGain -> destination
      source.connect(bass);
      bass.connect(dialogue);
      dialogue.connect(treble);
      treble.connect(comp);

      comp.connect(dryGain);
      comp.connect(convolver);
      convolver.connect(wetGain);

      dryGain.connect(masterGain);
      wetGain.connect(masterGain);
      masterGain.connect(ctx.destination);

      audioCtxRef.current = ctx;
      sourceNodeRef.current = source;
      bassFilterRef.current = bass;
      dialogueFilterRef.current = dialogue;
      trebleFilterRef.current = treble;
      compressorNodeRef.current = comp;
      dryGainRef.current = dryGain;
      wetGainRef.current = wetGain;
      masterGainRef.current = masterGain;

      setDspStatus('active');
    } catch {
      setDspStatus('cors-bypass');
    }
  };

  // Sync DSP parameters live
  useEffect(() => {
    const ctx = audioCtxRef.current;
    if (!ctx || dspStatus !== 'active') return;
    const now = ctx.currentTime;
    if (bassFilterRef.current) bassFilterRef.current.gain.setTargetAtTime(subBassDb, now, 0.04);
    if (dialogueFilterRef.current) dialogueFilterRef.current.gain.setTargetAtTime(dialogueDb, now, 0.04);
    if (trebleFilterRef.current) trebleFilterRef.current.gain.setTargetAtTime(trebleDb, now, 0.04);
    if (compressorNodeRef.current) {
      compressorNodeRef.current.ratio.setTargetAtTime(compressorOn ? 6 : 1, now, 0.05);
    }
    if (dryGainRef.current && wetGainRef.current) {
      const wet = (spatialWidth / 100) * 0.48;
      dryGainRef.current.gain.setTargetAtTime(1 - wet * 0.35, now, 0.05);
      wetGainRef.current.gain.setTargetAtTime(wet, now, 0.05);
    }
    if (masterGainRef.current) {
      masterGainRef.current.gain.setTargetAtTime(gainBoost / 100, now, 0.04);
    }
  }, [subBassDb, dialogueDb, trebleDb, spatialWidth, gainBoost, compressorOn, dspStatus]);

  const applySoundPreset = (preset: SoundPreset) => {
    setSoundPreset(preset);
    if (preset === 'standard') {
      setSpatialWidth(0);
      setSubBassDb(0);
      setDialogueDb(0);
      setTrebleDb(0);
      setGainBoost(100);
      setCompressorOn(false);
    } else if (preset === 'dolby') {
      setSpatialWidth(60);
      setSubBassDb(6);
      setDialogueDb(3);
      setTrebleDb(4);
      setGainBoost(125);
      setCompressorOn(true);
    } else if (preset === 'dialogue') {
      setSpatialWidth(20);
      setSubBassDb(1);
      setDialogueDb(8);
      setTrebleDb(3);
      setGainBoost(130);
      setCompressorOn(true);
    } else if (preset === 'imax') {
      setSpatialWidth(55);
      setSubBassDb(10);
      setDialogueDb(2);
      setTrebleDb(5);
      setGainBoost(140);
      setCompressorOn(true);
    } else if (preset === 'night') {
      setSpatialWidth(25);
      setSubBassDb(-2);
      setDialogueDb(6);
      setTrebleDb(2);
      setGainBoost(135);
      setCompressorOn(true);
    }
  };

  const applyPicturePreset = (preset: PicturePreset) => {
    setPicturePreset(preset);
    if (preset === 'default') {
      setBrightness(100);
      setContrast(100);
      setSaturation(100);
    } else if (preset === 'vivid') {
      setBrightness(104);
      setContrast(112);
      setSaturation(122);
    } else if (preset === 'hdr') {
      setBrightness(108);
      setContrast(120);
      setSaturation(118);
    } else if (preset === 'night-eye') {
      setBrightness(92);
      setContrast(102);
      setSaturation(92);
    }
  };

  const saveToHistory = (url: string, title: string, lastTime = 0) => {
    if (!url || url.startsWith('blob:')) return;
    setHistory((prev) => {
      const next: MovieHistoryItem[] = [
        {
          id: url,
          title: title || url,
          url,
          lastTime,
          updatedAt: new Date().toISOString(),
        },
        ...prev.filter((h) => h.url !== url),
      ].slice(0, 10);
      try {
        localStorage.setItem(MOVIE_HISTORY_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleLoadUrl = (rawUrl = urlInput) => {
    const clean = rawUrl.trim();
    if (!clean) return;
    setActiveUrl(clean);
    const name = clean.split('/').pop()?.split('?')[0] || 'Cinema Stream';
    setVideoTitle(name);
    const existing = history.find((h) => h.url === clean);
    saveToHistory(clean, name, existing?.lastTime || 0);
  };

  const handleLocalVideoPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const blobUrl = URL.createObjectURL(file);
    setActiveUrl(blobUrl);
    setUrlInput(file.name);
    setVideoTitle(file.name);
  };

  const handleSubtitlePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const vttText = file.name.toLowerCase().endsWith('.srt') ? srtToVtt(text) : text;
    const blob = new Blob([vttText], { type: 'text/vtt' });
    setSubtitleUrl(URL.createObjectURL(blob));
  };

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    initAudioDsp();
    if (v.paused) {
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  };

  const seekBy = (delta: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = Math.max(0, Math.min(v.duration || v.currentTime + delta, v.currentTime + delta));
  };

  const toggleFullscreen = async () => {
    const el = stageRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      await el.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      await document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const togglePiP = async () => {
    const v = videoRef.current;
    if (!v || !document.pictureInPictureEnabled) return;
    if (document.pictureInPictureElement) {
      await document.exitPictureInPicture().catch(() => {});
    } else {
      await v.requestPictureInPicture().catch(() => {});
    }
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'f' || e.key === 'F') {
        toggleFullscreen();
      } else if (e.key === 't' || e.key === 'T') {
        setLightsOff((v) => !v);
      } else if (e.key === 'm' || e.key === 'M') {
        setIsMuted((v) => !v);
      } else if (e.key === 'ArrowRight') {
        seekBy(10);
      } else if (e.key === 'ArrowLeft') {
        seekBy(-10);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.volume = Math.min(1, volume / 100);
    v.muted = isMuted;
    v.playbackRate = playbackRate;
  }, [volume, isMuted, playbackRate]);

  return (
    <div
      className={`space-y-5 pb-12 transition-colors duration-300 rounded-3xl ${
        lightsOff
          ? 'bg-[#03050a] text-slate-100 p-3 sm:p-5 -mx-1 sm:mx-0 shadow-2xl border border-slate-800/80'
          : ''
      }`}
    >
      {/* Theater Header & URL Input */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-400 text-[11px] font-bold mb-1">
            <Film className="w-3.5 h-3.5" />
            Cinema Theater • Dolby-Style Spatial Audio
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
            {activeUrl ? videoTitle : 'Movie & Video Theater'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setLightsOff((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
              lightsOff
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                : 'border-slate-300 dark:border-slate-700'
            }`}
          >
            {lightsOff ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            {lightsOff ? 'Lights On' : 'Theater Lights Off'}
          </button>

          <button
            type="button"
            onClick={() => setShowControlsPanel((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-700/60 bg-slate-800/60 text-slate-200 text-xs font-bold"
          >
            <Sliders className="w-3.5 h-3.5" />
            {showControlsPanel ? 'Hide Sound & Picture' : 'Sound & Picture'}
          </button>
        </div>
      </div>

      {/* Paste Video Link / Local File / Subtitles */}
      <div className="p-3.5 rounded-2xl bg-slate-900/70 border border-slate-800 flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={urlInput}
          onChange={(e) => setUrlInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleLoadUrl()}
          placeholder="Paste direct .mp4/.webm/.mkv URL, YouTube, Google Drive, or Vimeo link..."
          className="flex-1 min-w-[220px] px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-slate-100 text-xs focus:outline-none focus:border-indigo-500"
        />
        <button
          type="button"
          onClick={() => handleLoadUrl()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
        >
          <Play className="w-3.5 h-3.5" />
          Watch in Theater
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept="video/*"
          onChange={handleLocalVideoPick}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
        >
          <Upload className="w-3.5 h-3.5" />
          Local Video
        </button>

        <input
          ref={subInputRef}
          type="file"
          accept=".vtt,.srt"
          onChange={handleSubtitlePick}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => subInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
        >
          <Subtitles className="w-3.5 h-3.5" />
          Subtitles (.srt/.vtt)
        </button>
      </div>

      {/* Cinema Screen Stage */}
      <div
        ref={stageRef}
        className="relative rounded-2xl overflow-hidden bg-black border border-slate-800 shadow-[0_0_80px_rgba(99,102,241,0.18)]"
      >
        {!activeUrl ? (
          <div className="aspect-video flex flex-col items-center justify-center p-6 text-center space-y-3 text-slate-400">
            <Film className="w-12 h-12 text-indigo-500/70" />
            <div className="text-sm font-bold text-slate-200">
              Paste a Video Link or Open a Local Movie
            </div>
            <p className="text-xs max-w-md text-slate-400">
              Supports direct MP4/WebM/MKV links and local video files with full Dolby-style Spatial Audio, Sub-Bass, Dialogue Clarity, and Cinema Picture Enhancement.
            </p>
          </div>
        ) : parsed.type === 'iframe' ? (
          <div className="aspect-video w-full bg-black">
            <iframe
              src={parsed.src}
              title={videoTitle}
              allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
              allowFullScreen
              className="w-full h-full"
            />
          </div>
        ) : (
          <div className="relative bg-black flex items-center justify-center">
            <video
              ref={videoRef}
              src={parsed.src}
              crossOrigin="anonymous"
              playsInline
              onClick={togglePlay}
              onPlay={() => {
                setIsPlaying(true);
                initAudioDsp();
              }}
              onPause={() => setIsPlaying(false)}
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                setDuration(v.duration || 0);
                const saved = history.find((h) => h.url === activeUrl);
                if (saved && saved.lastTime > 3 && saved.lastTime < (v.duration || 0) - 5) {
                  v.currentTime = saved.lastTime;
                }
              }}
              onTimeUpdate={(e) => {
                const t = e.currentTarget.currentTime;
                setCurrentTime(t);
                if (Math.floor(t) % 5 === 0) {
                  saveToHistory(activeUrl, videoTitle, t);
                }
              }}
              style={{
                filter: `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%)`,
              }}
              className={`w-full max-h-[75vh] transition-all cursor-pointer ${
                aspectMode === 'cinema'
                  ? 'aspect-[21/9] object-cover'
                  : aspectMode === 'fill'
                  ? 'aspect-video object-cover'
                  : 'aspect-video object-contain'
              }`}
            >
              {subtitleUrl && (
                <track kind="subtitles" src={subtitleUrl} srcLang="en" label="Custom" default />
              )}
            </video>
          </div>
        )}

        {/* Custom Transport Bar for Direct / Local Video */}
        {activeUrl && parsed.type === 'video' && (
          <div className="bg-slate-950/95 border-t border-slate-800 px-3 sm:px-4 py-2.5 space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono text-slate-400 w-12">{fmtTime(currentTime)}</span>
              <input
                type="range"
                min={0}
                max={duration || 1}
                step={0.5}
                value={Math.min(currentTime, duration || 1)}
                onChange={(e) => {
                  const t = Number(e.target.value);
                  if (videoRef.current) videoRef.current.currentTime = t;
                  setCurrentTime(t);
                }}
                className="flex-1 h-1.5 accent-indigo-500 cursor-pointer"
              />
              <span className="text-[10px] font-mono text-slate-400 w-12 text-right">
                {fmtTime(duration)}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={togglePlay}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
                >
                  {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {isPlaying ? 'Pause' : 'Play'}
                </button>
                <button
                  type="button"
                  onClick={() => seekBy(-10)}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
                  title="Back 10s"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => seekBy(10)}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
                  title="Forward 10s"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsMuted((m) => !m)}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
                >
                  {isMuted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5" />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => {
                    setVolume(Number(e.target.value));
                    if (isMuted) setIsMuted(false);
                  }}
                  className="w-20 h-1.5 accent-indigo-500"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {/* Aspect Ratio */}
                {(['fit', 'cinema', 'fill'] as AspectMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setAspectMode(mode)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold uppercase ${
                      aspectMode === mode
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {mode === 'cinema' ? '21:9' : mode}
                  </button>
                ))}

                {/* Speed */}
                <select
                  value={playbackRate}
                  onChange={(e) => setPlaybackRate(Number(e.target.value))}
                  className="px-2 py-1 rounded-lg bg-slate-800 text-slate-200 text-[10px] font-bold"
                >
                  {[0.5, 0.75, 1, 1.25, 1.5, 2].map((r) => (
                    <option key={r} value={r}>
                      {r}x
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={togglePiP}
                  title="Picture in Picture"
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
                >
                  <PictureInPicture2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  title="Fullscreen (F)"
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
                >
                  {isFullscreen ? <Minimize className="w-3.5 h-3.5" /> : <Maximize className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Dolby Atmos-Style Sound DSP & Picture Enhancer Panel */}
      {showControlsPanel && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Audio DSP Card */}
          <div className="lg:col-span-7 p-4 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3.5 text-slate-100">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-indigo-400" />
                <h2 className="text-sm font-extrabold">Dolby Atmos-Style Sound Engine</h2>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  dspStatus === 'active'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : dspStatus === 'cors-bypass'
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {dspStatus === 'active'
                  ? 'Spatial DSP Active'
                  : dspStatus === 'cors-bypass'
                  ? 'Standard Audio (Remote CORS)'
                  : 'Starts on Play'}
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'dolby' as SoundPreset, label: 'Dolby Theater' },
                { id: 'dialogue' as SoundPreset, label: 'Dialogue Boost' },
                { id: 'imax' as SoundPreset, label: 'IMAX Sub-Bass' },
                { id: 'night' as SoundPreset, label: 'Late Night' },
                { id: 'standard' as SoundPreset, label: 'Standard Flat' },
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applySoundPreset(p.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                    soundPreset === p.id
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span>Spatial Surround Width</span>
                  <span className="font-mono text-indigo-300">{spatialWidth}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={spatialWidth}
                  onChange={(e) => setSpatialWidth(Number(e.target.value))}
                  className="w-full h-1.5 accent-indigo-500"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span>Loudness / Volume Boost</span>
                  <span className="font-mono text-emerald-300">{gainBoost}%</span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={200}
                  value={gainBoost}
                  onChange={(e) => setGainBoost(Number(e.target.value))}
                  className="w-full h-1.5 accent-emerald-500"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span>Sub-Bass (75 Hz)</span>
                  <span className="font-mono">{subBassDb > 0 ? `+${subBassDb}` : subBassDb} dB</span>
                </div>
                <input
                  type="range"
                  min={-4}
                  max={12}
                  value={subBassDb}
                  onChange={(e) => setSubBassDb(Number(e.target.value))}
                  className="w-full h-1.5 accent-indigo-500"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span>Dialogue Clarity (2.4 kHz)</span>
                  <span className="font-mono">{dialogueDb > 0 ? `+${dialogueDb}` : dialogueDb} dB</span>
                </div>
                <input
                  type="range"
                  min={-4}
                  max={12}
                  value={dialogueDb}
                  onChange={(e) => setDialogueDb(Number(e.target.value))}
                  className="w-full h-1.5 accent-indigo-500"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span>Treble / Air (8.5 kHz)</span>
                  <span className="font-mono">{trebleDb > 0 ? `+${trebleDb}` : trebleDb} dB</span>
                </div>
                <input
                  type="range"
                  min={-4}
                  max={12}
                  value={trebleDb}
                  onChange={(e) => setTrebleDb(Number(e.target.value))}
                  className="w-full h-1.5 accent-indigo-500"
                />
              </div>
              <div className="flex items-center justify-between p-2 rounded-xl bg-slate-950 border border-slate-800">
                <span className="text-[11px] font-semibold">Night Dynamics Normalizer</span>
                <button
                  type="button"
                  onClick={() => setCompressorOn((v) => !v)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold ${
                    compressorOn ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {compressorOn ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>
          </div>

          {/* Picture Enhancer & Watch History */}
          <div className="lg:col-span-5 space-y-4">
            <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3 text-slate-100">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold">Cinema Picture Enhancer</h2>
                <div className="flex gap-1">
                  {(['default', 'vivid', 'hdr', 'night-eye'] as PicturePreset[]).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => applyPicturePreset(p)}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold capitalize ${
                        picturePreset === p ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 text-[11px]">
                <div className="flex items-center gap-3">
                  <span className="w-20">Brightness</span>
                  <input
                    type="range"
                    min={70}
                    max={140}
                    value={brightness}
                    onChange={(e) => setBrightness(Number(e.target.value))}
                    className="flex-1 h-1.5 accent-indigo-500"
                  />
                  <span className="w-9 text-right font-mono">{brightness}%</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="w-20">Contrast</span>
                  <input
                    type="range"
                    min={70}
                    max={150}
                    value={contrast}
                    onChange={(e) => setContrast(Number(e.target.value))}
                    className="flex-1 h-1.5 accent-indigo-500"
                  />
                  <span className="w-9 text-right font-mono">{contrast}%</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="w-20">Saturation</span>
                  <input
                    type="range"
                    min={70}
                    max={160}
                    value={saturation}
                    onChange={(e) => setSaturation(Number(e.target.value))}
                    className="flex-1 h-1.5 accent-indigo-500"
                  />
                  <span className="w-9 text-right font-mono">{saturation}%</span>
                </div>
              </div>
            </div>

            {history.length > 0 && (
              <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-2 text-slate-100">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-indigo-400" />
                    Recent Theater Links
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setHistory([]);
                      localStorage.removeItem(MOVIE_HISTORY_KEY);
                    }}
                    className="text-[10px] text-rose-400 hover:underline inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" />
                    Clear
                  </button>
                </div>
                <div className="space-y-1 max-h-32 overflow-y-auto">
                  {history.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setUrlInput(item.url);
                        handleLoadUrl(item.url);
                      }}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 text-left text-[11px]"
                    >
                      <span className="truncate font-semibold">{item.title}</span>
                      <span className="text-[10px] text-indigo-400 shrink-0 font-mono">
                        {item.lastTime > 0 ? fmtTime(item.lastTime) : 'Start'}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
