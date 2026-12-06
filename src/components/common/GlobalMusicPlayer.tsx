import React, { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useMusic } from '../../context/MusicContext';
import { SkipBack, SkipForward, X, Video, Music } from 'lucide-react';

export const GlobalMusicPlayer: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    activeTrack,
    mediaMode,
    setMediaMode,
    loopOn,
    playNext,
    playPrev,
    stopPlayback,
  } = useMusic();

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const playNextRef = useRef(playNext);
  playNextRef.current = playNext;
  const loopOnRef = useRef(loopOn);
  loopOnRef.current = loopOn;

  // Listen for YouTube iframe playerState === 0 (ENDED) via postMessage to auto-play next track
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
        const playerState =
          data.event === 'onStateChange'
            ? data.info
            : data.event === 'infoDelivery'
            ? data.info?.playerState
            : undefined;

        if (playerState === 0 && !loopOnRef.current) {
          playNextRef.current();
        }
      } catch {
        // ignore non-JSON messages
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  if (!activeTrack) return null;

  const isOnMusicPage = location.pathname === '/music';
  const showVideoBox = mediaMode === 'mp4';

  const registerYouTubeEvents = () => {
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
      {/* Persistent iframe — stays mounted across all pages & MP3/MP4 switches */}
      <div
        className={
          showVideoBox
            ? 'aspect-video w-full bg-black'
            : 'w-px h-px opacity-0 pointer-events-none overflow-hidden absolute'
        }
      >
        <iframe
          ref={iframeRef}
          key={activeTrack.videoId}
          onLoad={registerYouTubeEvents}
          src={`https://www.youtube-nocookie.com/embed/${activeTrack.videoId}?rel=0&modestbranding=1&autoplay=1&enablejsapi=1${loopOn ? `&loop=1&playlist=${activeTrack.videoId}` : ''}`}
          title={activeTrack.title}
          allow="autoplay; encrypted-media; picture-in-picture"
          allowFullScreen
          className="w-full h-full"
        />
      </div>

      {/* Compact Controls Bar */}
      <div className="px-3 py-2.5 flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => navigate('/music')}
          className="shrink-0"
          title="Open Music Page"
        >
          <img
            src={activeTrack.thumbnail}
            alt={activeTrack.title}
            className="w-9 h-9 rounded-lg object-cover bg-slate-800"
          />
        </button>

        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-bold truncate">{activeTrack.title}</div>
          <div className="text-[10px] text-slate-400 truncate">
            {mediaMode === 'mp3' ? 'Background MP3 Audio' : 'Video (MP4)'}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setMediaMode(mediaMode === 'mp3' ? 'mp4' : 'mp3')}
            title={mediaMode === 'mp3' ? 'Switch to Video (MP4)' : 'Switch to Audio-Only (MP3)'}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold transition-colors ${
              mediaMode === 'mp3'
                ? 'bg-emerald-600 text-white'
                : 'bg-indigo-600 text-white'
            }`}
          >
            {mediaMode === 'mp3' ? <Music className="w-3 h-3" /> : <Video className="w-3 h-3" />}
            {mediaMode.toUpperCase()}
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
            onClick={stopPlayback}
            className="p-1 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800"
            title="Stop"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
