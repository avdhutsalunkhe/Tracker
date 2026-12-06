import React, { useEffect, useRef } from 'react';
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
  const playNextRef = useRef(playNext);
  playNextRef.current = playNext;
  const loopOnRef = useRef(loopOn);
  loopOnRef.current = loopOn;
  const autoPlayNextRef = useRef(autoPlayNext);
  autoPlayNextRef.current = autoPlayNext;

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
    } catch {
      // ignore
    }
  };

  return (
    <div
      className={`fixed z-40 transition-all shadow-2xl border border-slate-700/80 bg-slate-900/95 text-slate-100 backdrop-blur-md rounded-2xl overflow-hidden ${
        isOnMusicPage && showVideoBox
          ? 'bottom-20 md:bottom-5 right-4 w-72 sm:w-96'
          : 'bottom-20 md:bottom-5 right-4 w-72 sm:w-80'
      }`}
    >
      {/* Persistent iframe */}
      <div
        className={
          showVideoBox
            ? 'aspect-video w-full bg-black'
            : 'w-px h-px opacity-0 pointer-events-none overflow-hidden absolute'
        }
      >
        <iframe
          ref={(el) => {
            iframeRef.current = el;
            registerIframe(el);
          }}
          key={activeTrack.videoId}
          onLoad={registerYouTubeEvents}
          src={`https://www.youtube-nocookie.com/embed/${activeTrack.videoId}?rel=0&modestbranding=1&autoplay=1&enablejsapi=1${loopOn ? `&loop=1&playlist=${activeTrack.videoId}` : ''}`}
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
