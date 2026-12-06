import React, { createContext, useContext, useState, useEffect } from 'react';

export const YT_PLAYLIST_STORAGE_KEY = 'avdhut_yt_playlist_url_v1';

export interface YtTrack {
  videoId: string;
  title: string;
  author: string;
  thumbnail: string;
  url: string;
}

export type MediaMode = 'mp3' | 'mp4';

interface MusicContextType {
  playlistInput: string;
  setPlaylistInput: (val: string) => void;
  playlistTitle: string;
  tracks: YtTrack[];
  currentIdx: number;
  setCurrentIdx: (idx: number) => void;
  activeTrack: YtTrack | null;
  isPlaying: boolean;
  setIsPlaying: (playing: boolean) => void;
  mediaMode: MediaMode;
  setMediaMode: (mode: MediaMode) => void;
  shuffleOn: boolean;
  setShuffleOn: (val: boolean) => void;
  loopOn: boolean;
  setLoopOn: (val: boolean) => void;
  loadingPlaylist: boolean;
  playlistError: string;
  fetchPlaylist: (urlOrId: string) => Promise<void>;
  playTrackAt: (idx: number) => void;
  playNext: () => void;
  playPrev: () => void;
  stopPlayback: () => void;
}

const MusicContext = createContext<MusicContextType | undefined>(undefined);

export const MusicProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [playlistInput, setPlaylistInputState] = useState<string>(() => {
    try {
      return localStorage.getItem(YT_PLAYLIST_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [playlistTitle, setPlaylistTitle] = useState<string>('Your YouTube Playlist');
  const [tracks, setTracks] = useState<YtTrack[]>([]);
  const [currentIdx, setCurrentIdx] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [mediaMode, setMediaMode] = useState<MediaMode>('mp3');
  const [shuffleOn, setShuffleOn] = useState<boolean>(false);
  const [loopOn, setLoopOn] = useState<boolean>(false);
  const [loadingPlaylist, setLoadingPlaylist] = useState<boolean>(false);
  const [playlistError, setPlaylistError] = useState<string>('');

  const setPlaylistInput = (val: string) => {
    setPlaylistInputState(val);
    try {
      localStorage.setItem(YT_PLAYLIST_STORAGE_KEY, val);
    } catch {
      // ignore
    }
  };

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
      if ((data.tracks || []).length > 0) {
        setIsPlaying(true);
      }
    } catch (err: unknown) {
      setPlaylistError((err as Error).message || 'Failed to fetch YouTube playlist.');
    } finally {
      setLoadingPlaylist(false);
    }
  };

  useEffect(() => {
    if (playlistInput.trim() && tracks.length === 0) {
      fetchPlaylist(playlistInput);
    }
  }, []);

  const activeTrack = isPlaying && tracks[currentIdx] ? tracks[currentIdx] : null;

  const playTrackAt = (idx: number) => {
    setCurrentIdx(idx);
    setIsPlaying(true);
  };

  const playPrev = () => {
    if (tracks.length === 0) return;
    setCurrentIdx((i) => (i - 1 + tracks.length) % tracks.length);
    setIsPlaying(true);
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
    setIsPlaying(true);
  };

  const stopPlayback = () => {
    setIsPlaying(false);
  };

  return (
    <MusicContext.Provider
      value={{
        playlistInput,
        setPlaylistInput,
        playlistTitle,
        tracks,
        currentIdx,
        setCurrentIdx,
        activeTrack,
        isPlaying,
        setIsPlaying,
        mediaMode,
        setMediaMode,
        shuffleOn,
        setShuffleOn,
        loopOn,
        setLoopOn,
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
