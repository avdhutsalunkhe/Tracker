import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useMusic } from '../../context/MusicContext';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  X,
  Video,
  Music,
  Volume2,
  VolumeX,
} from 'lucide-react';

function fmtTime(sec: number): string {
  if (!sec || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const GlobalMusicPlayer: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    activeTrack,
    isPaused,
    mediaMode,
    setMediaMode,
    loopOn,
    autoPlayNext,
    setAutoPlayNext,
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
    toggleMute,
    setSpeed,
    playNext,
    playPrev,
    stopPlayback,
  } = useMusic();

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const playerBoxRef = useRef<HTMLDivElement | null>(null);
  const playNextRef = useRef(playNext);
  playNextRef.current = playNext;
  const loopOnRef = useRef(loopOn);
  loopOnRef.current = loopOn;
  const autoPlayNextRef = useRef(autoPlayNext);
  autoPlayNextRef.current = autoPlayNext;

  // Capture initial start time & paused state per track load so iframe src never reloads on tick
  const loadedTrackStartRef = useRef<{ videoId: string; start: number; autoplay: number }>({
    videoId: '',
    start: 0,
    autoplay: 1,
  });
  if (activeTrack && loadedTrackStartRef.current.videoId !== activeTrack.videoId) {
    loadedTrackStartRef.current = {
      videoId: activeTrack.videoId,
      start: Math.max(0, Math.floor(resumeStartSeconds || 0)),
      autoplay: isPaused ? 0 : 1,
    };
  }

  // Draggable floating player position (persisted in localStorage)
  const [pos, setPos] = useState<{ x: number; y: number } | null>(() => {
    try {
      const raw = localStorage.getItem('avdhut_music_player_pos_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed?.x === 'number' && typeof parsed?.y === 'number') {
          return { x: parsed.x, y: parsed.y };
        }
      }
    } catch {
      // ignore
    }
    return null;
  });
  const dragRef = useRef<{
    dragging: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ dragging: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!dragRef.current.dragging) return;
      const box = playerBoxRef.current;
      const width = box?.offsetWidth || 320;
      const height = box?.offsetHeight || 110;
      const nextX = Math.max(
        8,
        Math.min(window.innerWidth - width - 8, dragRef.current.origX + (e.clientX - dragRef.current.startX))
      );
      const nextY = Math.max(
        8,
        Math.min(window.innerHeight - height - 8, dragRef.current.origY + (e.clientY - dragRef.current.startY))
      );
      setPos({ x: nextX, y: nextY });
    };
    const onUp = () => {
      if (!dragRef.current.dragging) return;
      dragRef.current.dragging = false;
      setPos((latest) => {
        if (latest) {
          try {
            localStorage.setItem('avdhut_music_player_pos_v1', JSON.stringify(latest));
          } catch {
            // ignore
          }
        }
        return latest;
      });
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('button, input, select, a')) return;
    const rect = playerBoxRef.current?.getBoundingClientRect();
    if (!rect) return;
    dragRef.current = {
      dragging: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: rect.left,
      origY: rect.top,
    };
  };

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (
        !event.origin.includes('youtube-nocookie.com') &&
        !event.origin.includes('youtube.com')
      ) {
        return;
      }
      try {
        const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (!data) return;

        if (data.event === 'infoDelivery' && data.info) {
          if (typeof data.info.currentTime === 'number' || typeof data.info.duration === 'number') {
            setProgress(data.info.currentTime ?? 0, data.info.duration ?? 0);
          }
          if (typeof data.info.playerState === 'number') {
            if (data.info.playerState === 2) setPlayerPausedState(true);
            if (data.info.playerState === 1) setPlayerPausedState(false);
            if (data.info.playerState === 0 && !loopOnRef.current && autoPlayNextRef.current) {
              playNextRef.current();
            }
          }
        } else if (data.event === 'onStateChange') {
          if (data.info === 2) setPlayerPausedState(true);
          if (data.info === 1) setPlayerPausedState(false);
          if (data.info === 0 && !loopOnRef.current && autoPlayNextRef.current) {
            playNextRef.current();
          }
        }
      } catch {
        // ignore
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [setProgress, setPlayerPausedState]);

  if (!activeTrack) return null;

  const isOnMusicPage = location.pathname === '/music';
  const showVideoBox = mediaMode === 'mp4';

  const registerYouTubeEvents = () => {
    registerIframe(iframeRef.current);
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(
        JSON.stringify({ event: 'listening', id: activeTrack.videoId }),
        '*'
      );
      win.postMessage(
        JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onStateChange'] }),
        '*'
      );
      win.postMessage(
        JSON.stringify({ event: 'command', func: 'setVolume', args: [volume] }),
        '*'
      );
      if (isMuted) {
        win.postMessage(JSON.stringify({ event: 'command', func: 'mute', args: [] }), '*');
      }
      if (playbackRate !== 1) {
        win.postMessage(
          JSON.stringify({ event: 'command', func: 'setPlaybackRate', args: [playbackRate] }),
          '*'
        );
      }
    } catch {
      // ignore
    }
  };

  return (
    <div
      ref={playerBoxRef}
      onPointerDown={handlePointerDown}
      style={pos ? { left: `${pos.x}px`, top: `${pos.y}px` } : undefined}
      className={`fixed z-40 shadow-2xl border border-slate-700/80 bg-slate-900/95 text-slate-100 backdrop-blur-md rounded-2xl overflow-hidden cursor-grab active:cursor-grabbing select-none touch-none ${
        pos ? '' : 'bottom-20 md:bottom-5 right-4'
      } ${
        isOnMusicPage && showVideoBox
          ? 'w-72 sm:w-96'
          : 'w-72 sm:w-80'
      }`}
    >
      {/* Persistent iframe — kept visible as a compact strip in MP3 mode so Android/iOS WebView never suspends audio */}
      <div
        className={
          showVideoBox
            ? 'aspect-video w-full bg-black'
            : 'h-12 w-full bg-black/95 border-b border-slate-800'
        }
      >
        <iframe
          ref={(el) => {
            iframeRef.current = el;
            registerIframe(el);
          }}
          key={activeTrack.videoId}
          onLoad={registerYouTubeEvents}
          src={`https://www.youtube-nocookie.com/embed/${activeTrack.videoId}?rel=0&modestbranding=1&playsinline=1&autoplay=${loadedTrackStartRef.current.autoplay}&start=${loadedTrackStartRef.current.start}&enablejsapi=1${loopOn ? `&loop=1&playlist=${activeTrack.videoId}` : ''}`}
          title={activeTrack.title}
          allow="autoplay; encrypted-media; picture-in-picture"
          allowFullScreen
          className="w-full h-full"
        />
      </div>

      {/* Seek Progress Bar */}
      <div className="px-3 pt-2">
        <input
          type="range"
          min={0}
          max={duration > 0 ? Math.floor(duration) : 100}
          value={Math.min(Math.floor(currentTime), duration > 0 ? Math.floor(duration) : 100)}
          onChange={(e) => seekTo(Number(e.target.value))}
          className="w-full h-1 accent-indigo-500 cursor-pointer"
        />
        <div className="flex justify-between text-[9px] text-slate-400 tabular-nums -mt-0.5">
          <span>{fmtTime(currentTime)}</span>
          <span>{duration > 0 ? fmtTime(duration) : '--:--'}</span>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="px-3 pb-2.5 pt-1 flex items-center gap-2">
        <button
          type="button"
          onClick={() => navigate('/music')}
          className="shrink-0"
          title="Open Music Page"
        >
          <img
            src={activeTrack.thumbnail}
            alt={activeTrack.title}
            className="w-8 h-8 rounded-lg object-cover bg-slate-800"
          />
        </button>

        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-bold truncate">{activeTrack.title}</div>
          <div className="text-[9px] text-slate-400 truncate">
            {isPaused ? 'Paused' : mediaMode === 'mp3' ? 'Playing MP3' : 'Playing MP4'} • {volume}%
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={togglePlayPause}
            className="p-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white"
            title={isPaused ? 'Continue / Play' : 'Pause'}
          >
            {isPaused ? <Play className="w-3.5 h-3.5 fill-current" /> : <Pause className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={playPrev}
            className="p-1 rounded-lg text-slate-300 hover:bg-slate-800"
            title="Previous"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={playNext}
            className="p-1 rounded-lg text-slate-300 hover:bg-slate-800"
            title="Next"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={toggleMute}
            className="p-1 rounded-lg text-slate-300 hover:bg-slate-800"
            title={isMuted ? 'Unmute' : 'Mute'}
          >
            {isMuted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => {
              const speeds = [1, 1.25, 1.5, 2, 0.75];
              const next = speeds[(speeds.indexOf(playbackRate) + 1) % speeds.length];
              setSpeed(next);
            }}
            className="px-1.5 py-0.5 rounded bg-slate-800 text-[9px] font-bold text-slate-300"
            title="Playback Speed"
          >
            {playbackRate}x
          </button>

          <button
            type="button"
            onClick={() => setAutoPlayNext(!autoPlayNext)}
            className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
              autoPlayNext ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400'
            }`}
            title={autoPlayNext ? 'Auto-Next: ON' : 'Auto-Next: OFF'}
          >
            Auto
          </button>

          <button
            type="button"
            onClick={() => setMediaMode(mediaMode === 'mp3' ? 'mp4' : 'mp3')}
            title={mediaMode === 'mp3' ? 'Switch to MP4 Video' : 'Switch to MP3 Audio'}
            className={`p-1 rounded-lg text-[10px] font-bold ${
              mediaMode === 'mp3' ? 'bg-emerald-600 text-white' : 'bg-indigo-600 text-white'
            }`}
          >
            {mediaMode === 'mp3' ? <Music className="w-3 h-3" /> : <Video className="w-3 h-3" />}
          </button>

          <button
            type="button"
            onClick={stopPlayback}
            className="p-1 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800"
            title="Close"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
