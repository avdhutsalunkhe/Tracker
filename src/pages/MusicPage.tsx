import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { soundscape, SoundscapeType } from '../lib/soundscape';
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
  Headphones,
  Upload,
  Trash2,
  Loader2,
  ExternalLink,
  AlertCircle,
} from 'lucide-react';

export const YT_PLAYLIST_STORAGE_KEY = 'avdhut_yt_playlist_url_v1';

interface YtTrack {
  videoId: string;
  title: string;
  author: string;
  thumbnail: string;
  url: string;
}

interface LocalAudioTrack {
  id: string;
  title: string;
  src: string;
}

export const MusicPage: React.FC = () => {
  const [playlistInput, setPlaylistInput] = useState<string>(() => {
    try {
      return localStorage.getItem(YT_PLAYLIST_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [playlistTitle, setPlaylistTitle] = useState<string>('Your YouTube Playlist');
  const [tracks, setTracks] = useState<YtTrack[]>([]);
  const [currentIdx, setCurrentIdx] = useState<number>(0);
  const [loadingPlaylist, setLoadingPlaylist] = useState(false);
  const [playlistError, setPlaylistError] = useState('');
  const [shuffleOn, setShuffleOn] = useState(false);
  const [loopOn, setLoopOn] = useState(false);

  // Offline Focus Soundscapes
  const [soundType, setSoundType] = useState<SoundscapeType>(() => soundscape.getType());

  // Local MP3 / Audio files (100% ad-free)
  const [localTracks, setLocalTracks] = useState<LocalAudioTrack[]>([]);
  const [activeLocalId, setActiveLocalId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const fetchPlaylist = async (urlOrId: string) => {
    const trimmed = urlOrId.trim();
    if (!trimmed) {
      setTracks([]);
      setPlaylistError('');
      return;
    }
    setLoadingPlaylist(true);
    setPlaylistError('');
    try {
      const resp = await fetch(`/api/yt-playlist?playlistId=${encodeURIComponent(trimmed)}`);
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.ok) {
        throw new Error(data?.error || `Could not load playlist (HTTP ${resp.status}).`);
      }
      setPlaylistTitle(data.title || 'YouTube Playlist');
      setTracks(data.tracks || []);
      setCurrentIdx(0);
    } catch (err: unknown) {
      setPlaylistError((err as Error).message || 'Failed to fetch YouTube playlist.');
    } finally {
      setLoadingPlaylist(false);
    }
  };

  useEffect(() => {
    if (playlistInput.trim()) {
      fetchPlaylist(playlistInput);
    }
  }, []);

  const activeTrack = tracks[currentIdx] || null;

  const handlePrev = () => {
    if (tracks.length === 0) return;
    setCurrentIdx((i) => (i - 1 + tracks.length) % tracks.length);
  };

  const handleNext = () => {
    if (tracks.length === 0) return;
    if (shuffleOn && tracks.length > 1) {
      let next = Math.floor(Math.random() * tracks.length);
      if (next === currentIdx) next = (currentIdx + 1) % tracks.length;
      setCurrentIdx(next);
    } else {
      setCurrentIdx((i) => (i + 1) % tracks.length);
    }
  };

  const handleToggleSoundscape = (type: SoundscapeType) => {
    if (soundType === type) {
      soundscape.stop();
      setSoundType('off');
    } else {
      soundscape.start(type, 0.25);
      setSoundType(type);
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
            Auto-syncs your YouTube playlist from Settings, plus offline Focus Soundscapes &amp; local MP3 playback.
          </p>
        </div>

        <Link
          to="/settings"
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 self-start sm:self-auto"
        >
          <Settings className="w-3.5 h-3.5" />
          Playlist in Settings
        </Link>
      </div>

      {/* Offline Focus Soundscapes + Local MP3 Player */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-4 sm:p-5 space-y-3 shadow-2xs">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Headphones className="w-4 h-4 text-indigo-500" />
              Zero-Ad Offline Focus Soundscapes
            </h2>
            {soundType !== 'off' && (
              <button
                type="button"
                onClick={() => handleToggleSoundscape(soundType)}
                className="text-[11px] font-semibold text-rose-500 hover:underline"
              >
                Stop Audio
              </button>
            )}
          </div>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'brown', label: 'Brown Noise' },
                { id: 'rain', label: 'Soft Rain' },
                { id: 'white', label: 'White Noise' },
              ] as const
            ).map((item) => {
              const active = soundType === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleToggleSoundscape(item.id)}
                  className={`px-3 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                    active
                      ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                      : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                  }`}
                >
                  {active ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Local MP3 Player */}
        <div className="rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-4 sm:p-5 space-y-3 shadow-2xs">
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
            >
              <Upload className="w-3.5 h-3.5" /> Add MP3
            </button>
          </div>

          {activeLocal ? (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                {activeLocal.title}
              </div>
              <audio src={activeLocal.src} controls autoPlay className="w-full h-9" />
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
              Load your own `.mp3` files from your device for 100% offline, zero-ad playback.
            </p>
          )}
        </div>
      </div>

      {/* YouTube Playlist Section */}
      <div className="rounded-2xl bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder p-4 sm:p-5 space-y-4 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {playlistTitle}
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Uses privacy-enhanced YouTube embed (`youtube-nocookie.com`). Set your default playlist link in Settings.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={playlistInput}
              onChange={(e) => {
                setPlaylistInput(e.target.value);
                try {
                  localStorage.setItem(YT_PLAYLIST_STORAGE_KEY, e.target.value);
                } catch {
                  // ignore
                }
              }}
              placeholder="Paste YouTube Playlist URL or ID..."
              className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs w-56 sm:w-64 focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
          </div>
        </div>

        {playlistError && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-600 dark:text-rose-400 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{playlistError}</span>
          </div>
        )}

        {activeTrack ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Player */}
            <div className="lg:col-span-7 space-y-3">
              <div className="aspect-video rounded-2xl overflow-hidden bg-slate-950 border border-slate-800">
                <iframe
                  key={activeTrack.videoId}
                  src={`https://www.youtube-nocookie.com/embed/${activeTrack.videoId}?rel=0&modestbranding=1&autoplay=1${loopOn ? `&loop=1&playlist=${activeTrack.videoId}` : ''}`}
                  title={activeTrack.title}
                  allow="autoplay; encrypted-media; picture-in-picture"
                  allowFullScreen
                  className="w-full h-full"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                    {activeTrack.title}
                  </div>
                  <div className="text-xs text-slate-500 truncate">{activeTrack.author}</div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShuffleOn((v) => !v)}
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
                    onClick={handlePrev}
                    title="Previous"
                    className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <SkipBack className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleNext}
                    title="Next"
                    className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <SkipForward className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setLoopOn((v) => !v)}
                    title="Loop track"
                    className={`p-2 rounded-xl border text-xs ${
                      loopOn
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-500'
                    }`}
                  >
                    <Repeat className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Track List */}
            <div className="lg:col-span-5 max-h-[380px] overflow-y-auto space-y-1.5 pr-1">
              {tracks.map((tr, idx) => {
                const isPlaying = idx === currentIdx;
                return (
                  <button
                    key={tr.videoId}
                    type="button"
                    onClick={() => setCurrentIdx(idx)}
                    className={`w-full flex items-center gap-3 p-2 rounded-xl border text-left transition-colors ${
                      isPlaying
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
            Paste your YouTube Playlist link above (or save it in Settings) and click <strong>Sync</strong> to load your tracks automatically.
          </div>
        )}
      </div>
    </div>
  );
};
