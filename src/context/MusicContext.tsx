import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { useTimer } from './TimerContext';
import { useAuth } from './AuthContext';
import { apiUrl } from '../lib/apiBase';
import { pullCloudState, pushCloudState, subscribeCloudState } from '../lib/cloudSync';

export const YT_PLAYLIST_STORAGE_KEY = 'avdhut_yt_playlist_url_v1';
export const YT_PLAYLISTS_STORAGE_KEY = 'avdhut_yt_playlists_v1';

export interface SavedPlaylist {
  id: string;
  name: string;
  url: string;
}

export interface YtTrack {
  videoId: string;
  title: string;
  author: string;
  thumbnail: string;
  url: string;
}

export type MediaMode = 'mp3' | 'mp4';

function loadSavedPlaylists(): SavedPlaylist[] {
  try {
    const raw = localStorage.getItem(YT_PLAYLISTS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
    const legacy = localStorage.getItem(YT_PLAYLIST_STORAGE_KEY);
    if (legacy && legacy.trim()) {
      return [{ id: 'pl-default', name: 'My Playlist', url: legacy.trim() }];
    }
  } catch {
    // ignore
  }
  return [];
}

interface MusicContextType {
  playlists: SavedPlaylist[];
  activePlaylistId: string | null;
  addPlaylist: (name: string, url: string) => Promise<void>;
  removePlaylist: (id: string) => void;
  selectPlaylist: (id: string) => Promise<void>;
  playlistInput: string;
  setPlaylistInput: (val: string) => void;
  playlistTitle: string;
  tracks: YtTrack[];
  currentIdx: number;
  setCurrentIdx: (idx: number) => void;
  activeTrack: YtTrack | null;
  isPlaying: boolean;
  isPaused: boolean;
  setIsPlaying: (playing: boolean) => void;
  mediaMode: MediaMode;
  setMediaMode: (mode: MediaMode) => void;
  shuffleOn: boolean;
  setShuffleOn: (val: boolean) => void;
  loopOn: boolean;
  setLoopOn: (val: boolean) => void;
  autoPlayNext: boolean;
  setAutoPlayNext: (val: boolean) => void;
  pomodoroSync: boolean;
  setPomodoroSync: (val: boolean) => void;
  currentTime: number;
  duration: number;
  resumeStartSeconds: number;
  volume: number;
  isMuted: boolean;
  playbackRate: number;
  setProgress: (cur: number, dur: number) => void;
  setPlayerPausedState: (paused: boolean) => void;
  registerIframe: (el: HTMLIFrameElement | null) => void;
  togglePlayPause: () => void;
  seekTo: (seconds: number) => void;
  skipBy: (deltaSeconds: number) => void;
  setVolumeLevel: (vol: number) => void;
  toggleMute: () => void;
  setSpeed: (rate: number) => void;
  loadingPlaylist: boolean;
  playlistError: string;
  fetchPlaylist: (urlOrId: string) => Promise<string | null>;
  playTrackAt: (idx: number) => void;
  playNext: () => void;
  playPrev: () => void;
  stopPlayback: () => void;
}

const MusicContext = createContext<MusicContextType | undefined>(undefined);

const PLAYBACK_CACHE_KEY = 'avdhut_music_playback_cache_v1';

interface PlaybackCache {
  activePlaylistId?: string | null;
  playlistTitle?: string;
  tracks?: YtTrack[];
  currentIdx?: number;
  currentTime?: number;
  duration?: number;
  isPlaying?: boolean;
  isPaused?: boolean;
  mediaMode?: MediaMode;
  volume?: number;
  isMuted?: boolean;
  playbackRate?: number;
  shuffleOn?: boolean;
  loopOn?: boolean;
}

function loadPlaybackCache(): PlaybackCache {
  try {
    const raw = localStorage.getItem(PLAYBACK_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {
    // ignore
  }
  return {};
}

export const MusicProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const initialCache = useRef<PlaybackCache>(loadPlaybackCache()).current;
  const [playlists, setPlaylists] = useState<SavedPlaylist[]>(loadSavedPlaylists);
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(() => {
    const initial = loadSavedPlaylists();
    if (initialCache.activePlaylistId && initial.some((p) => p.id === initialCache.activePlaylistId)) {
      return initialCache.activePlaylistId;
    }
    return initial[0]?.id || null;
  });
  const [playlistInput, setPlaylistInputState] = useState<string>(() => {
    const initial = loadSavedPlaylists();
    const matched = initialCache.activePlaylistId
      ? initial.find((p) => p.id === initialCache.activePlaylistId)
      : undefined;
    return matched?.url || initial[0]?.url || '';
  });
  const [playlistTitle, setPlaylistTitle] = useState<string>(
    initialCache.playlistTitle || 'Your YouTube Playlist'
  );
  const [tracks, setTracks] = useState<YtTrack[]>(
    Array.isArray(initialCache.tracks) ? initialCache.tracks : []
  );
  const [currentIdx, setCurrentIdx] = useState<number>(() => {
    const len = Array.isArray(initialCache.tracks) ? initialCache.tracks.length : 0;
    const idx = typeof initialCache.currentIdx === 'number' ? initialCache.currentIdx : 0;
    return len > 0 ? Math.max(0, Math.min(idx, len - 1)) : 0;
  });
  const [isPlaying, setIsPlaying] = useState<boolean>(Boolean(initialCache.isPlaying));
  const [isPaused, setIsPaused] = useState<boolean>(Boolean(initialCache.isPaused));
  const [mediaMode, setMediaMode] = useState<MediaMode>(initialCache.mediaMode === 'mp4' ? 'mp4' : 'mp3');
  const [shuffleOn, setShuffleOn] = useState<boolean>(Boolean(initialCache.shuffleOn));
  const [loopOn, setLoopOn] = useState<boolean>(Boolean(initialCache.loopOn));
  const [autoPlayNext, setAutoPlayNextState] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('avdhut_music_auto_next_v1');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const setAutoPlayNext = useCallback((val: boolean) => {
    setAutoPlayNextState(val);
    try {
      localStorage.setItem('avdhut_music_auto_next_v1', String(val));
    } catch {
      // ignore
    }
  }, []);
  const [pomodoroSync, setPomodoroSyncState] = useState<boolean>(() => {
    try {
      return localStorage.getItem('avdhut_music_pomodoro_sync_v1') === 'true';
    } catch {
      return false;
    }
  });
  const setPomodoroSync = useCallback((val: boolean) => {
    setPomodoroSyncState(val);
    try {
      localStorage.setItem('avdhut_music_pomodoro_sync_v1', String(val));
    } catch {
      // ignore
    }
  }, []);
  const [currentTime, setCurrentTime] = useState<number>(
    typeof initialCache.currentTime === 'number' ? initialCache.currentTime : 0
  );
  const [duration, setDuration] = useState<number>(
    typeof initialCache.duration === 'number' ? initialCache.duration : 0
  );
  const [resumeStartSeconds, setResumeStartSeconds] = useState<number>(
    typeof initialCache.currentTime === 'number' ? Math.floor(initialCache.currentTime) : 0
  );
  const [volume, setVolume] = useState<number>(
    typeof initialCache.volume === 'number' ? initialCache.volume : 85
  );
  const [isMuted, setIsMuted] = useState<boolean>(Boolean(initialCache.isMuted));
  const [playbackRate, setPlaybackRate] = useState<number>(
    typeof initialCache.playbackRate === 'number' ? initialCache.playbackRate : 1
  );
  const [loadingPlaylist, setLoadingPlaylist] = useState<boolean>(false);
  const [playlistError, setPlaylistError] = useState<string>('');

  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const registerIframe = useCallback((el: HTMLIFrameElement | null) => {
    iframeRef.current = el;
  }, []);

  const sendCommand = useCallback((func: string, args: unknown[] = []) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
    } catch {
      // ignore
    }
  }, []);

  const persistPlaylists = (next: SavedPlaylist[]) => {
    setPlaylists(next);
    try {
      localStorage.setItem(YT_PLAYLISTS_STORAGE_KEY, JSON.stringify(next));
      if (next[0]?.url) {
        localStorage.setItem(YT_PLAYLIST_STORAGE_KEY, next[0].url);
      }
    } catch {
      // ignore
    }
    pushCloudState(user?.id, 'music_playlists', next);
  };

  // Sync playlists & playback state from Supabase when signed in
  useEffect(() => {
    if (!user?.id) return;
    pullCloudState<SavedPlaylist[]>(user.id, 'music_playlists').then((remotePl) => {
      if (Array.isArray(remotePl) && remotePl.length > 0) {
        setPlaylists(remotePl);
        try {
          localStorage.setItem(YT_PLAYLISTS_STORAGE_KEY, JSON.stringify(remotePl));
        } catch {
          // ignore
        }
      }
    });
    pullCloudState<PlaybackCache>(user.id, 'music_playback').then((remotePb) => {
      if (remotePb && Array.isArray(remotePb.tracks) && remotePb.tracks.length > 0 && tracks.length === 0) {
        setTracks(remotePb.tracks);
        if (typeof remotePb.currentIdx === 'number') setCurrentIdx(remotePb.currentIdx);
        if (typeof remotePb.currentTime === 'number') {
          setCurrentTime(remotePb.currentTime);
          setResumeStartSeconds(Math.floor(remotePb.currentTime));
        }
        if (remotePb.mediaMode) setMediaMode(remotePb.mediaMode);
      }
    });

    const unsubPl = subscribeCloudState<SavedPlaylist[]>(user.id, 'music_playlists', (remotePl) => {
      if (Array.isArray(remotePl)) {
        setPlaylists(remotePl);
        try {
          localStorage.setItem(YT_PLAYLISTS_STORAGE_KEY, JSON.stringify(remotePl));
        } catch {
          // ignore
        }
      }
    });
    return () => {
      unsubPl();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const setPlaylistInput = (val: string) => {
    setPlaylistInputState(val);
    try {
      localStorage.setItem(YT_PLAYLIST_STORAGE_KEY, val);
    } catch {
      // ignore
    }
  };

  const fetchPlaylist = async (urlOrId: string): Promise<string | null> => {
    const trimmed = urlOrId.trim();
    if (!trimmed) {
      setTracks([]);
      setPlaylistError('');
      return null;
    }
    setLoadingPlaylist(true);
    setPlaylistError('');
    try {
      const resp = await fetch(apiUrl(`/api/yt-playlist?playlistId=${encodeURIComponent(trimmed)}`));
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.ok) {
        throw new Error(data?.error || `Could not load playlist (HTTP ${resp.status}).`);
      }
      const resolvedTitle = data.title || 'YouTube Playlist';
      setPlaylistTitle(resolvedTitle);
      setTracks(data.tracks || []);
      setCurrentIdx(0);
      setCurrentTime(0);
      setDuration(0);
      setResumeStartSeconds(0);
      if ((data.tracks || []).length > 0) {
        setIsPlaying(true);
        setIsPaused(false);
      }
      return resolvedTitle;
    } catch (err: unknown) {
      setPlaylistError((err as Error).message || 'Failed to fetch YouTube playlist.');
      return null;
    } finally {
      setLoadingPlaylist(false);
    }
  };

  const addPlaylist = async (name: string, url: string) => {
    const cleanUrl = url.trim();
    if (!cleanUrl) return;
    const id = `pl-${Date.now()}`;
    const resolvedTitle = await fetchPlaylist(cleanUrl);
    const label = name.trim() || resolvedTitle || `Playlist ${playlists.length + 1}`;
    const newItem: SavedPlaylist = { id, name: label, url: cleanUrl };
    const next = [...playlists, newItem];
    persistPlaylists(next);
    setActivePlaylistId(id);
    setPlaylistInputState(cleanUrl);
  };

  const removePlaylist = (id: string) => {
    const next = playlists.filter((p) => p.id !== id);
    persistPlaylists(next);
    if (activePlaylistId === id) {
      const fallback = next[0] || null;
      setActivePlaylistId(fallback?.id || null);
      setPlaylistInputState(fallback?.url || '');
      if (fallback) {
        fetchPlaylist(fallback.url);
      } else {
        setTracks([]);
        setIsPlaying(false);
        setIsPaused(false);
      }
    }
  };

  const selectPlaylist = async (id: string) => {
    const target = playlists.find((p) => p.id === id);
    if (!target) return;
    setActivePlaylistId(target.id);
    setPlaylistInputState(target.url);
    await fetchPlaylist(target.url);
  };

  useEffect(() => {
    if (playlistInput.trim() && tracks.length === 0) {
      fetchPlaylist(playlistInput);
    }
  }, []);

  const activeTrack = isPlaying && tracks[currentIdx] ? tracks[currentIdx] : null;

  const playTrackAt = (idx: number) => {
    setCurrentIdx(idx);
    setCurrentTime(0);
    setDuration(0);
    setResumeStartSeconds(0);
    setIsPlaying(true);
    setIsPaused(false);
  };

  const playPrev = () => {
    if (tracks.length === 0) return;
    setCurrentIdx((i) => (i - 1 + tracks.length) % tracks.length);
    setCurrentTime(0);
    setDuration(0);
    setResumeStartSeconds(0);
    setIsPlaying(true);
    setIsPaused(false);
  };

  const playNext = () => {
    if (tracks.length === 0) return;
    if (shuffleOn && tracks.length > 1) {
      let next = Math.floor(Math.random() * tracks.length);
      if (next === currentIdx) next = (currentIdx + 1) % tracks.length;
      setCurrentIdx(next);
    } else {
      setCurrentIdx((i) => (i + 1) % tracks.length);
    }
    setCurrentTime(0);
    setDuration(0);
    setResumeStartSeconds(0);
    setIsPlaying(true);
    setIsPaused(false);
  };

  const togglePlayPause = () => {
    if (!isPlaying) {
      if (tracks.length > 0) {
        setIsPlaying(true);
        setIsPaused(false);
      }
      return;
    }
    if (isPaused) {
      sendCommand('playVideo');
      setIsPaused(false);
    } else {
      sendCommand('pauseVideo');
      setIsPaused(true);
    }
  };

  const seekTo = (seconds: number) => {
    const clamped = Math.max(0, duration > 0 ? Math.min(duration, seconds) : seconds);
    setCurrentTime(clamped);
    sendCommand('seekTo', [clamped, true]);
  };

  const skipBy = (deltaSeconds: number) => {
    seekTo(currentTime + deltaSeconds);
  };

  const setVolumeLevel = (vol: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(vol)));
    setVolume(clamped);
    if (clamped > 0 && isMuted) {
      sendCommand('unMute');
      setIsMuted(false);
    }
    sendCommand('setVolume', [clamped]);
  };

  const toggleMute = () => {
    if (isMuted) {
      sendCommand('unMute');
      setIsMuted(false);
    } else {
      sendCommand('mute');
      setIsMuted(true);
    }
  };

  const setSpeed = (rate: number) => {
    setPlaybackRate(rate);
    sendCommand('setPlaybackRate', [rate]);
  };

  const stopPlayback = () => {
    setIsPlaying(false);
    setIsPaused(false);
    setCurrentTime(0);
    setResumeStartSeconds(0);
  };

  // Lock-screen & Bluetooth earbud controls via Media Session API
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    if (!activeTrack) {
      ms.playbackState = 'none';
      return;
    }
    try {
      ms.metadata = new MediaMetadata({
        title: activeTrack.title,
        artist: activeTrack.author || 'Tracker Focus Music',
        album: playlistTitle || 'YouTube Playlist',
        artwork: activeTrack.thumbnail
          ? [{ src: activeTrack.thumbnail, sizes: '480x360', type: 'image/jpeg' }]
          : [],
      });
      ms.playbackState = isPaused ? 'paused' : 'playing';
      ms.setActionHandler('play', () => {
        sendCommand('playVideo');
        setIsPaused(false);
      });
      ms.setActionHandler('pause', () => {
        sendCommand('pauseVideo');
        setIsPaused(true);
      });
      ms.setActionHandler('previoustrack', () => playPrev());
      ms.setActionHandler('nexttrack', () => playNext());
      ms.setActionHandler('seekbackward', () => skipBy(-10));
      ms.setActionHandler('seekforward', () => skipBy(10));
    } catch {
      // ignore unsupported handlers
    }
  }, [activeTrack, isPaused, playlistTitle, sendCommand]);

  // Pomodoro-synced music: auto-play on focus start, pause on break/stop
  const { isRunning: timerRunning, phase: timerPhase } = useTimer();
  const prevTimerRunningRef = useRef(timerRunning);
  useEffect(() => {
    if (!pomodoroSync) {
      prevTimerRunningRef.current = timerRunning;
      return;
    }
    const wasRunning = prevTimerRunningRef.current;
    prevTimerRunningRef.current = timerRunning;
    if (timerRunning && timerPhase === 'focus' && !wasRunning) {
      if (!isPlaying && tracks.length > 0) {
        setIsPlaying(true);
        setIsPaused(false);
      } else if (isPaused) {
        sendCommand('playVideo');
        setIsPaused(false);
      }
    } else if ((!timerRunning || timerPhase !== 'focus') && isPlaying && !isPaused) {
      sendCommand('pauseVideo');
      setIsPaused(true);
    }
  }, [pomodoroSync, timerRunning, timerPhase, isPlaying, isPaused, tracks.length, sendCommand]);

  // Persist playback cache (tracks, currentIdx, currentTime, volume, speed, etc.)
  useEffect(() => {
    const saveCache = () => {
      try {
        const payload: PlaybackCache = {
          activePlaylistId,
          playlistTitle,
          tracks,
          currentIdx,
          currentTime,
          duration,
          isPlaying,
          isPaused,
          mediaMode,
          volume,
          isMuted,
          playbackRate,
          shuffleOn,
          loopOn,
        };
        localStorage.setItem(PLAYBACK_CACHE_KEY, JSON.stringify(payload));
        pushCloudState(user?.id, 'music_playback', payload, 2500);
      } catch {
        // ignore
      }
    };
    saveCache();
  }, [
    activePlaylistId,
    playlistTitle,
    tracks,
    currentIdx,
    currentTime,
    duration,
    isPlaying,
    isPaused,
    mediaMode,
    volume,
    isMuted,
    playbackRate,
    shuffleOn,
    loopOn,
  ]);

  const setProgress = useCallback((cur: number, dur: number) => {
    if (!Number.isNaN(cur)) setCurrentTime(cur);
    if (!Number.isNaN(dur) && dur > 0) setDuration(dur);
  }, []);

  const setPlayerPausedState = useCallback((paused: boolean) => {
    setIsPaused(paused);
  }, []);

  return (
    <MusicContext.Provider
      value={{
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
        setCurrentIdx,
        activeTrack,
        isPlaying,
        isPaused,
        setIsPlaying,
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
        currentTime,
        duration,
        resumeStartSeconds,
        volume,
        isMuted,
        playbackRate,
        setProgress,
        setPlayerPausedState,
        registerIframe,
        togglePlayPause,
        seekTo,
        skipBy,
        setVolumeLevel,
        toggleMute,
        setSpeed,
        loadingPlaylist,
        playlistError,
        fetchPlaylist,
        playTrackAt,
        playNext,
        playPrev,
        stopPlayback,
      }}
    >
      {children}
    </MusicContext.Provider>
  );
};

export const useMusic = (): MusicContextType => {
  const ctx = useContext(MusicContext);
  if (!ctx) throw new Error('useMusic must be used within MusicProvider');
  return ctx;
};
