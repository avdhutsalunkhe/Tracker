import React, { useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useMusic } from '../context/MusicContext';
import { DropZone } from '../components/common/DropZone';
import { connectLyriaMusic, LyriaController } from '../lib/geminiLive';
import { Sparkles } from 'lucide-react';
import {
  Music,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  RefreshCw,
  Settings,
  Upload,
  Trash2,
  Loader2,
  ExternalLink,
  AlertCircle,
  Video,
  Plus,
  X,
  Volume2,
  VolumeX,
  RotateCcw,
  RotateCw,
  Square,
} from 'lucide-react';

export { YT_PLAYLIST_STORAGE_KEY } from '../context/MusicContext';

const formatSec = (sec: number) => {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
};

interface LocalAudioTrack {
  id: string;
  title: string;
  src: string;
}

export const MusicPage: React.FC = () => {
  const {
    playlists,
    activePlaylistId,
    addPlaylist,
    removePlaylist,
    selectPlaylist,
    playlistInput,
    setPlaylistInput,
    playlistTitle,
    tracks,
    currentIdx,
    activeTrack,
    mediaMode,
    setMediaMode,
    shuffleOn,
    setShuffleOn,
    loopOn,
    setLoopOn,
    autoPlayNext,
    setAutoPlayNext,
    pomodoroSync,
    setPomodoroSync,
    loadingPlaylist,
    playlistError,
    fetchPlaylist,
    playTrackAt,
    playNext,
    playPrev,
    stopPlayback,
    isPaused,
    currentTime,
    duration,
    volume,
    isMuted,
    playbackRate,
    togglePlayPause,
    seekTo,
    skipBy,
    setVolumeLevel,
    toggleMute,
    setSpeed,
  } = useMusic();

  // Local MP3 / Audio files (100% ad-free)
  const [localTracks, setLocalTracks] = useState<LocalAudioTrack[]>([]);
  const [activeLocalId, setActiveLocalId] = useState<string | null>(null);
  const [newPlName, setNewPlName] = useState('');
  const [newPlUrl, setNewPlUrl] = useState('');
  const [showAddPl, setShowAddPl] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Lyria Realtime AI Focus Music (15 RPM, 1.5K RPD)
  const [lyriaMood, setLyriaMood] = useState('Lo-fi chill study beats with soft piano');
  const [lyriaBpm, setLyriaBpm] = useState(85);
  const [lyriaStatus, setLyriaStatus] = useState<'idle' | 'connecting' | 'playing' | 'stopped' | 'error'>('idle');
  const [lyriaError, setLyriaError] = useState('');
  const lyriaCtrlRef = useRef<LyriaController | null>(null);

  const toggleLyria = async () => {
    if (lyriaStatus === 'playing' || lyriaStatus === 'connecting') {
      lyriaCtrlRef.current?.stop();
      lyriaCtrlRef.current = null;
      setLyriaStatus('stopped');
      return;
    }
    setLyriaError('');
    try {
      const ctrl = await connectLyriaMusic({
        promptText: lyriaMood,
        bpm: lyriaBpm,
        onStatus: (s, detail) => {
          setLyriaStatus(s);
          if (s === 'error' && detail) setLyriaError(detail);
        },
      });
      lyriaCtrlRef.current = ctrl;
    } catch (err) {
      setLyriaStatus('error');
      setLyriaError((err as Error).message || 'Could not start Lyria Realtime.');
    }
  };

  const handleUploadLocalAudio = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    const added = files.map((f) => ({
      id: `mp3-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: f.name.replace(/\.[^/.]+$/, ''),
      src: URL.createObjectURL(f),
    }));
    setLocalTracks((prev) => [...added, ...prev]);
    if (!activeLocalId && added[0]) {
      setActiveLocalId(added[0].id);
    }
    e.target.value = '';
  };

  const activeLocal = localTracks.find((t) => t.id === activeLocalId) || null;
  const selectedTrack = tracks[currentIdx] || null;

  return (
    <div className="space-y-6 pb-20 md:pb-6 animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Music className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            Focus Music &amp; YouTube Playlist
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Switch between MP3 (background audio-only) and MP4 (video) — keeps playing as you study across all pages.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* MP3 / MP4 Mode Toggle */}
          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => setMediaMode('mp3')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg transition-colors ${
                mediaMode === 'mp3'
                  ? 'bg-emerald-600 text-white shadow-2xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Music className="w-3.5 h-3.5" /> MP3 (Audio)
            </button>
            <button
              type="button"
              onClick={() => setMediaMode('mp4')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg transition-colors ${
                mediaMode === 'mp4'
                  ? 'bg-indigo-600 text-white shadow-2xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Video className="w-3.5 h-3.5" /> MP4 (Video)
            </button>
          </div>

          <Link
            to="/settings"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Settings className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Settings</span>
          </Link>
        </div>
      </div>

      {/* Lyria Realtime AI Focus Music */}
      <div className="rounded-2xl bg-gradient-to-br from-indigo-600/10 via-violet-500/5 to-emerald-500/10 border border-indigo-500/20 dark:border-indigo-500/30 p-4 sm:p-5 space-y-3 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-500" />
              Lyria Realtime AI Focus Music (1.5K RPD)
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Generate infinite copyright-free instrumental study audio in real time.
            </p>
          </div>
          <button
            type="button"
            onClick={toggleLyria}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white transition-colors ${
              lyriaStatus === 'playing' || lyriaStatus === 'connecting'
                ? 'bg-rose-600 hover:bg-rose-500'
                : 'bg-indigo-600 hover:bg-indigo-500'
            }`}
          >
            {lyriaStatus === 'connecting' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : lyriaStatus === 'playing' ? (
              <Square className="w-3.5 h-3.5" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            {lyriaStatus === 'connecting'
              ? 'Connecting...'
              : lyriaStatus === 'playing'
              ? 'Stop AI Music'
              : 'Play AI Focus Music'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[
            { label: 'Lo-Fi Study', prompt: 'Lo-fi chill study beats with soft piano', bpm: 85 },
            { label: 'Deep Focus Ambient', prompt: 'Ambient warm synthesizer pads for deep concentration', bpm: 70 },
            { label: 'Rain & Acoustic', prompt: 'Gentle rain ambience with calm acoustic guitar', bpm: 75 },
            { label: 'Break Uplift', prompt: 'Upbeat electronic chillwave instrumental', bpm: 112 },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setLyriaMood(preset.prompt);
                setLyriaBpm(preset.bpm);
                lyriaCtrlRef.current?.updateMood(preset.prompt, preset.bpm);
              }}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                lyriaMood === preset.prompt
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white/70 dark:bg-slate-900/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              {preset.label}
            </button>
          ))}

          <label className="ml-auto flex items-center gap-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            BPM: <span className="font-mono font-bold">{lyriaBpm}</span>
            <input
              type="range"
              min={60}
              max={150}
              value={lyriaBpm}
              onChange={(e) => {
                const v = Number(e.target.value);
                setLyriaBpm(v);
                lyriaCtrlRef.current?.updateMood(lyriaMood, v);
              }}
              className="w-24 accent-indigo-600"
            />
          </label>
        </div>

        {lyriaError && (
          <div className="text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            {lyriaError}
          </div>
        )}
      </div>

      {/* Local MP3 Player */}
      <DropZone
        accept="audio/*,.mp3,.wav,.ogg,.m4a"
        multiple
        onFiles={(files) => handleUploadLocalAudio({ target: { files } } as unknown as React.ChangeEvent<HTMLInputElement>)}
        className="rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-4 sm:p-5 space-y-3 shadow-2xs transition-all"
      >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Music className="w-4 h-4 text-emerald-500" />
              Local MP3 / Audio Player
            </h2>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="audio/*,.mp3,.wav,.ogg,.m4a"
              onChange={handleUploadLocalAudio}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              title="Click or drag & drop audio files here"
            >
              <Upload className="w-3.5 h-3.5" /> Add / Drop MP3
            </button>
          </div>

          {activeLocal ? (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                {activeLocal.title}
              </div>
              <audio
                src={activeLocal.src}
                controls
                autoPlay
                onEnded={() => {
                  if (localTracks.length <= 1) return;
                  const idx = localTracks.findIndex((t) => t.id === activeLocal.id);
                  const next = localTracks[(idx + 1) % localTracks.length];
                  if (next) setActiveLocalId(next.id);
                }}
                className="w-full h-9"
              />
              {localTracks.length > 1 && (
                <div className="max-h-28 overflow-y-auto space-y-1 pt-1">
                  {localTracks.map((lt) => (
                    <div key={lt.id} className="flex items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => setActiveLocalId(lt.id)}
                        className={`truncate text-left flex-1 py-1 px-2 rounded-lg ${
                          lt.id === activeLocal.id
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-semibold'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        {lt.title}
                      </button>
                      <button
                        type="button"
                        onClick={() => setLocalTracks((prev) => prev.filter((x) => x.id !== lt.id))}
                        className="p-1 text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-400">
              Load or drag &amp; drop your own `.mp3` files from your device for 100% offline, zero-ad playback.
            </p>
          )}
      </DropZone>

      {/* YouTube Playlist Section */}
      <div className="rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-4 sm:p-5 space-y-4 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {playlistTitle}
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Plays continuously in background across all pages. Toggle MP3 (audio-only) or MP4 (video) anytime.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <input
              type="text"
              value={playlistInput}
              onChange={(e) => setPlaylistInput(e.target.value)}
              placeholder="Paste YouTube Playlist or Video URL..."
              className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs w-52 sm:w-64 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="button"
              disabled={loadingPlaylist || !playlistInput.trim()}
              onClick={() => fetchPlaylist(playlistInput)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold"
            >
              {loadingPlaylist ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              Sync
            </button>
            <button
              type="button"
              onClick={() => setShowAddPl((v) => !v)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Plus className="w-3.5 h-3.5" /> Save Playlist
            </button>
          </div>
        </div>

        {/* Add Playlist Form */}
        {showAddPl && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newPlUrl.trim()) return;
              await addPlaylist(newPlName, newPlUrl);
              setNewPlName('');
              setNewPlUrl('');
              setShowAddPl(false);
            }}
            className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row gap-2"
          >
            <input
              type="text"
              value={newPlName}
              onChange={(e) => setNewPlName(e.target.value)}
              placeholder="Playlist Name (e.g. Lo-Fi Focus)"
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:w-48"
            />
            <input
              type="text"
              required
              value={newPlUrl}
              onChange={(e) => setNewPlUrl(e.target.value)}
              placeholder="YouTube Playlist or Video URL..."
              className="flex-1 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
            />
            <button
              type="submit"
              disabled={loadingPlaylist || !newPlUrl.trim()}
              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
            >
              Add &amp; Play
            </button>
          </form>
        )}

        {/* Quick Playlist Switcher Chips */}
        {playlists.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {playlists.map((pl) => {
              const isCurrent = pl.id === activePlaylistId;
              return (
                <div
                  key={pl.id}
                  className={`inline-flex items-center gap-1 rounded-xl border text-xs font-semibold transition-colors shrink-0 ${
                    isCurrent
                      ? 'bg-indigo-600 border-indigo-600 text-white'
                      : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => selectPlaylist(pl.id)}
                    className="pl-3 pr-1.5 py-1.5"
                  >
                    {pl.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => removePlaylist(pl.id)}
                    title="Remove playlist"
                    className="pr-2 py-1.5 opacity-70 hover:opacity-100"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {playlistError && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-600 dark:text-rose-400 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{playlistError}</span>
          </div>
        )}

        {selectedTrack ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Now Playing Card (Audio continues via GlobalMusicPlayer in App.tsx) */}
            <div className="lg:col-span-6 p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex items-center gap-4">
                <img
                  src={selectedTrack.thumbnail}
                  alt={selectedTrack.title}
                  className="w-20 h-14 rounded-xl object-cover shrink-0 bg-slate-800"
                />
                <div className="min-w-0 flex-1">
                  <span
                    className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase mb-1 ${
                      activeTrack && !isPaused
                        ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300'
                        : activeTrack && isPaused
                          ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {activeTrack
                      ? isPaused
                        ? 'Paused (Continue anytime)'
                        : mediaMode === 'mp3'
                          ? 'Playing Background MP3'
                          : 'Playing Video (MP4)'
                      : 'Ready'}
                  </span>
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                    {selectedTrack.title}
                  </div>
                  <div className="text-xs text-slate-500 truncate">{selectedTrack.author}</div>
                </div>
              </div>

              {/* YouTube-style Seek Bar */}
              <div className="space-y-1">
                <input
                  type="range"
                  min={0}
                  max={Math.max(duration || 1, 1)}
                  step={1}
                  value={Math.min(currentTime, duration || currentTime || 0)}
                  onChange={(e) => seekTo(Number(e.target.value))}
                  disabled={!activeTrack || !duration}
                  aria-label="Seek track position"
                  className="w-full h-1.5 accent-indigo-600 cursor-pointer disabled:opacity-40"
                />
                <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
                  <span>{formatSec(currentTime)}</span>
                  <span>{duration > 0 ? formatSec(duration) : '--:--'}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => (activeTrack ? togglePlayPause() : playTrackAt(currentIdx))}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                  >
                    {activeTrack && !isPaused ? (
                      <Pause className="w-3.5 h-3.5" />
                    ) : (
                      <Play className="w-3.5 h-3.5" />
                    )}
                    {activeTrack ? (isPaused ? 'Continue' : 'Pause') : 'Play'}
                  </button>
                  {activeTrack && (
                    <button
                      type="button"
                      onClick={stopPlayback}
                      title="Stop & Close Player"
                      className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800"
                    >
                      <Square className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => skipBy(-10)}
                    disabled={!activeTrack}
                    title="Rewind 10s"
                    className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-40"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={playPrev}
                    title="Previous"
                    className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800"
                  >
                    <SkipBack className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={playNext}
                    title="Next"
                    className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800"
                  >
                    <SkipForward className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => skipBy(10)}
                    disabled={!activeTrack}
                    title="Forward 10s"
                    className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-40"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShuffleOn(!shuffleOn)}
                    title="Shuffle"
                    className={`p-2 rounded-xl border text-xs ${
                      shuffleOn
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-500'
                    }`}
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setLoopOn(!loopOn)}
                    title="Loop track"
                    className={`p-2 rounded-xl border text-xs ${
                      loopOn
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-500'
                    }`}
                  >
                    <Repeat className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setAutoPlayNext(!autoPlayNext)}
                    title="Auto-play next song"
                    className={`px-2.5 py-2 rounded-xl border text-[11px] font-bold ${
                      autoPlayNext
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-500'
                    }`}
                  >
                    Auto-Next
                  </button>
                  <button
                    type="button"
                    onClick={() => setPomodoroSync(!pomodoroSync)}
                    title="Auto-play during Focus Timer, pause on Break"
                    className={`px-2.5 py-2 rounded-xl border text-[11px] font-bold ${
                      pomodoroSync
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-500'
                    }`}
                  >
                    Timer Sync
                  </button>
                </div>
              </div>

              {/* Volume & Playback Speed */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                <div className="flex items-center gap-2 min-w-[140px]">
                  <button
                    type="button"
                    onClick={toggleMute}
                    title={isMuted ? 'Unmute' : 'Mute'}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800"
                  >
                    {isMuted || volume === 0 ? (
                      <VolumeX className="w-3.5 h-3.5" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={isMuted ? 0 : volume}
                    onChange={(e) => setVolumeLevel(Number(e.target.value))}
                    aria-label="Volume"
                    className="w-24 h-1.5 accent-indigo-600 cursor-pointer"
                  />
                  <span className="text-[10px] font-mono text-slate-500 w-7 text-right">
                    {isMuted ? 0 : volume}%
                  </span>
                </div>

                <div className="flex items-center gap-1">
                  <span className="text-[10px] font-semibold text-slate-500 mr-1">Speed</span>
                  {[0.75, 1, 1.25, 1.5, 2].map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setSpeed(r)}
                      className={`px-2 py-1 rounded-lg text-[10px] font-bold transition-colors ${
                        playbackRate === r
                          ? 'bg-indigo-600 text-white'
                          : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-400'
                      }`}
                    >
                      {r}x
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Track List */}
            <div className="lg:col-span-6 max-h-[380px] overflow-y-auto space-y-1.5 pr-1">
              {tracks.map((tr, idx) => {
                const isSelected = idx === currentIdx;
                return (
                  <button
                    key={tr.videoId}
                    type="button"
                    onClick={() => playTrackAt(idx)}
                    className={`w-full flex items-center gap-3 p-2 rounded-xl border text-left transition-colors ${
                      isSelected
                        ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-300 dark:border-indigo-700'
                        : 'bg-slate-50/50 dark:bg-slate-900/50 border-slate-200/70 dark:border-slate-800 hover:border-indigo-300'
                    }`}
                  >
                    <img
                      src={tr.thumbnail}
                      alt={tr.title}
                      className="w-16 h-10 rounded-lg object-cover shrink-0 bg-slate-800"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                        {idx + 1}. {tr.title}
                      </div>
                      <div className="text-[10px] text-slate-500 truncate">{tr.author}</div>
                    </div>
                    <a
                      href={tr.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="p-1 text-slate-400 hover:text-indigo-500 shrink-0"
                      title="Open on YouTube"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="py-12 text-center text-xs text-slate-400">
            Paste your YouTube Playlist or Video link above (or save it in Settings) and click <strong>Sync</strong> to start playing.
          </div>
        )}
      </div>
    </div>
  );
};
