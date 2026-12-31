import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  Cast,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Smartphone,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  formatCastClock,
  formatCastCodeDisplay,
  resolveCastApiUrl,
  type CastMediaPayload,
} from '../utils/castHelpers';
import type { CastRemoteCommandEvent, TvPlaybackReport } from '../hooks/useXalamCast';
import { isNativeApp } from '../utils/xtreamImport';
import { getNativeCapabilities, launchNativeExoPlayer } from '../utils/nativeAndroidBridge';

interface TvCastPlayerOverlayProps {
  media: CastMediaPayload;
  roomCode: string;
  phoneCount: number;
  incomingRemoteStream: MediaStream | null;
  webrtcStatus: 'idle' | 'connecting' | 'connected' | 'failed';
  lastCommand: CastRemoteCommandEvent | null;
  onReportState: (state: TvPlaybackReport) => void;
  onClose: () => void;
}

export const TvCastPlayerOverlay: React.FC<TvCastPlayerOverlayProps> = ({
  media,
  roomCode,
  phoneCount,
  incomingRemoteStream,
  webrtcStatus,
  lastCommand,
  onReportState,
  onClose,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);

  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(0.9);
  const [currentTime, setCurrentTime] = useState(media.currentTime || 0);
  const [duration, setDuration] = useState(media.duration || 0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [playbackError, setPlaybackError] = useState<string>('');
  const [needsUserUnmute, setNeedsUserUnmute] = useState(false);
  const lastReportAtRef = useRef<number>(0);
  const [buffering, setBuffering] = useState(true);
  /** The picture takes the whole screen: the bars come back with any key or touch */
  const [barsVisible, setBarsVisible] = useState(true);
  const [activityAt, setActivityAt] = useState(0);

  const emitState = (force = false) => {
    const now = Date.now();
    if (!force && now - lastReportAtRef.current < 900) return;
    lastReportAtRef.current = now;
    const v = videoRef.current;
    onReportState({
      isPlaying: v ? !v.paused : isPlaying,
      currentTime: v && Number.isFinite(v.currentTime) ? v.currentTime : currentTime,
      duration: v && Number.isFinite(v.duration) ? v.duration : duration,
      volume: v ? v.volume : volume,
      isMuted: v ? v.muted : isMuted,
    });
  };

  useEffect(() => {
    setPlaybackError('');
    setNeedsUserUnmute(false);
    setBuffering(true);

    if (media.mediaKind === 'embed') return;

    const video = videoRef.current;
    if (!video) return;

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const startPlayback = async () => {
      try {
        video.muted = false;
        setIsMuted(false);
        await video.play();
        setIsPlaying(true);
      } catch {
        try {
          video.muted = true;
          setIsMuted(true);
          setNeedsUserUnmute(true);
          await video.play();
          setIsPlaying(true);
        } catch {
          setIsPlaying(false);
        }
      }
    };

    if (media.mediaKind === 'webrtc') {
      video.removeAttribute('src');
      video.srcObject = incomingRemoteStream;
      if (incomingRemoteStream) {
        void startPlayback();
      }
      return;
    }

    video.srcObject = null;
    const rawTargetUrl = media.url || '';
    const targetUrl = rawTargetUrl.startsWith('/api/')
      ? resolveCastApiUrl(rawTargetUrl)
      : rawTargetUrl;
    if (!targetUrl) {
      setPlaybackError('Aucun flux vidéo reçu.');
      return;
    }

    // Provider streams often lack CORS headers: the Android player does not need them
    const androidDirect = isNativeApp() && targetUrl.startsWith('http://');
    if (media.mediaKind === 'hls' && Hls.isSupported() && !androidDirect) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        maxBufferLength: 25,
      });
      hlsRef.current = hls;
      hls.loadSource(targetUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (media.currentTime > 1) {
          video.currentTime = media.currentTime;
        }
        void startPlayback();
      });
      hls.on(Hls.Events.ERROR, (_ev, data) => {
        if (data.fatal) {
          setPlaybackError('Flux HLS indisponible ou bloqué par le serveur distant.');
        }
      });
    } else {
      video.src = targetUrl;
      video.onloadedmetadata = () => {
        if (media.currentTime > 1 && Number.isFinite(video.duration) && media.currentTime < video.duration) {
          video.currentTime = media.currentTime;
        }
        setDuration(Number.isFinite(video.duration) ? video.duration : 0);
      };
      void startPlayback();
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [media.id, media.url, media.mediaKind, media.currentTime, incomingRemoteStream]);

  useEffect(() => {
    if (!lastCommand) return;
    const v = videoRef.current;

    if (lastCommand.command === 'stop') {
      onClose();
      return;
    }

    if (lastCommand.command === 'fullscreen') {
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      } else {
        void containerRef.current?.requestFullscreen?.().catch(() => {});
      }
      return;
    }

    if (!v) return;

    switch (lastCommand.command) {
      case 'play':
        void v.play().catch(() => {});
        break;
      case 'pause':
        v.pause();
        break;
      case 'toggle':
        if (v.paused) void v.play().catch(() => {});
        else v.pause();
        break;
      case 'seek':
        if (typeof lastCommand.value === 'number' && Number.isFinite(lastCommand.value)) {
          v.currentTime = Math.max(0, lastCommand.value);
          setCurrentTime(v.currentTime);
        }
        break;
      case 'seekBy':
        if (typeof lastCommand.value === 'number' && Number.isFinite(lastCommand.value)) {
          v.currentTime = Math.max(0, (v.currentTime || 0) + lastCommand.value);
          setCurrentTime(v.currentTime);
        }
        break;
      case 'volume':
        if (typeof lastCommand.value === 'number' && Number.isFinite(lastCommand.value)) {
          const nextVol = Math.min(1, Math.max(0, lastCommand.value));
          v.volume = nextVol;
          v.muted = nextVol === 0;
          setVolume(nextVol);
          setIsMuted(v.muted);
          if (nextVol > 0) setNeedsUserUnmute(false);
        }
        break;
      case 'mute': {
        const nextMuted = typeof lastCommand.value === 'boolean' ? lastCommand.value : !v.muted;
        v.muted = nextMuted;
        setIsMuted(nextMuted);
        if (!nextMuted) setNeedsUserUnmute(false);
        break;
      }
    }
    emitState(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastCommand?.seq]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  useEffect(() => {
    const wake = () => {
      setBarsVisible(true);
      setActivityAt(Date.now());
    };
    window.addEventListener('keydown', wake);
    window.addEventListener('pointermove', wake);
    window.addEventListener('pointerdown', wake);
    return () => {
      window.removeEventListener('keydown', wake);
      window.removeEventListener('pointermove', wake);
      window.removeEventListener('pointerdown', wake);
    };
  }, []);
  useEffect(() => {
    if (!isPlaying || playbackError || media.mediaKind === 'embed') return setBarsVisible(true);
    const id = window.setTimeout(() => setBarsVisible(false), 5000);
    return () => window.clearTimeout(id);
  }, [isPlaying, playbackError, media.id, media.mediaKind, activityAt]);

  const togglePlayLocal = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) void v.play().catch(() => {});
    else v.pause();
  };

  const toggleMuteLocal = () => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = !v.muted;
    setIsMuted(v.muted);
    if (!v.muted) setNeedsUserUnmute(false);
    emitState(true);
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else {
      void containerRef.current?.requestFullscreen?.().catch(() => {});
    }
  };

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Lecture Xalam Cast : ${media.title}`}
      data-testid="tv-cast-player-overlay"
      className="fixed inset-0 z-[70] bg-black text-white flex flex-col"
    >
      {!barsVisible && (
        <button
          type="button"
          aria-label="Afficher les commandes"
          ref={(el) => {
            // Invisible target for the OK key: no focus frame over the picture
            el?.style.setProperty('outline', 'none', 'important');
            el?.style.setProperty('box-shadow', 'none', 'important');
            el?.style.setProperty('transform', 'none', 'important');
            el?.focus({ preventScroll: true });
          }}
          onClick={() => {
            setBarsVisible(true);
            setActivityAt(Date.now());
          }}
          className="absolute inset-0 z-10 bg-transparent cursor-default"
        />
      )}
      <div className={`h-14 px-4 sm:px-6 bg-black/90 border-b border-white/10 ${barsVisible ? 'flex' : 'hidden'} items-center justify-between gap-4 shrink-0`}>
        <div className="min-w-0 flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#D9381E] text-white text-[11px] font-mono-num font-bold uppercase tracking-wider shrink-0">
            <Cast className="w-3.5 h-3.5" />
            <span>Xalam Cast · TV {formatCastCodeDisplay(roomCode)}</span>
          </span>
          <div className="min-w-0">
            <h2
              data-testid="tv-cast-media-title"
              className="font-display text-lg sm:text-xl font-semibold uppercase tracking-wide text-white truncate"
            >
              {media.title}
            </h2>
            {media.subtitle && (
              <p className="text-[11px] text-white/65 truncate">{media.subtitle}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 border border-white/15 bg-white/5 text-[11px] text-emerald-400 font-medium">
            <Smartphone className="w-3.5 h-3.5" />
            <span>{phoneCount > 0 ? `${phoneCount} téléphone connecté` : 'En attente'}</span>
          </span>
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? 'Quitter le plein écran' : 'Plein écran'}
            className="h-9 px-3 border border-white/20 bg-white/10 hover:bg-white/20 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
          >
            {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
          </button>
          <button
            type="button"
            data-testid="tv-cast-close-btn"
            onClick={() => {
              onReportState({
                isPlaying: false,
                currentTime: 0,
                duration: 0,
                volume,
                isMuted,
                stopped: true,
              });
              onClose();
            }}
            className="h-9 px-3.5 bg-[#D9381E] hover:bg-[#B82D16] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <X className="w-4 h-4" />
            <span>Fermer le Cast</span>
          </button>
        </div>
      </div>

      <div className="relative flex-1 min-h-0 bg-black flex items-center justify-center overflow-hidden">
        {media.mediaKind === 'embed' && media.url ? (
          <iframe
            src={media.url}
            title={media.title}
            allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
            allowFullScreen
            className="w-full h-full border-0"
          />
        ) : (
          <>
            <video
              ref={videoRef}
              playsInline
              autoPlay
              poster={media.poster}
              onWaiting={() => setBuffering(true)}
              onPlaying={() => setBuffering(false)}
              onPlay={() => {
                setIsPlaying(true);
                emitState(true);
              }}
              onPause={() => {
                setIsPlaying(false);
                emitState(true);
              }}
              onTimeUpdate={(e) => {
                const v = e.currentTarget;
                setCurrentTime(v.currentTime || 0);
                if (Number.isFinite(v.duration)) setDuration(v.duration);
                emitState(false);
              }}
              onError={() => {
                if (media.mediaKind === 'webrtc') return;
                setBuffering(false);
                // The TV's own player reads more formats (iPhone HEVC, MKV)
                const url = media.url?.startsWith('/api/') ? resolveCastApiUrl(media.url) : media.url || '';
                if (
                  getNativeCapabilities().exoPlayer &&
                  launchNativeExoPlayer({ url, title: media.title, bufferPreset: 'balanced', preferredAudioLang: 'auto', hardwareDecode: true }).ok
                ) {
                  return;
                }
                setPlaybackError('Cette TV ne peut pas lire cette vidéo.');
                onReportState({ isPlaying: false, currentTime: 0, duration: 0, volume, isMuted, error: true });
              }}
              className="w-full h-full object-contain bg-black"
            />

            {buffering && !playbackError && media.mediaKind !== 'webrtc' && (
              <p role="status" className="absolute inset-0 flex items-center justify-center text-xl font-semibold bg-black/40">
                {media.mode === 'upload' ? 'Chargement depuis le téléphone…' : 'Chargement…'}
              </p>
            )}

            {media.mediaKind === 'webrtc' && !incomingRemoteStream && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/80 p-6 text-center">
                <Cast className="w-10 h-10 text-[#D9381E] animate-pulse" />
                <p className="font-display text-2xl font-semibold uppercase tracking-wide">
                  Connexion Wi-Fi directe avec le téléphone…
                </p>
                <p className="text-xs text-white/70 max-w-md">
                  {webrtcStatus === 'failed'
                    ? 'La liaison directe a échoué. Mettez la TV et le téléphone sur le même Wi-Fi, puis réessayez.'
                    : 'Réception du flux vidéo local directement depuis la mémoire de votre téléphone.'}
                </p>
              </div>
            )}

            {needsUserUnmute && (
              <button
                type="button"
                onClick={toggleMuteLocal}
                className="absolute top-4 right-4 px-4 py-2 bg-[#D9381E] text-white text-xs font-semibold inline-flex items-center gap-2 shadow-lg"
              >
                <Volume2 className="w-4 h-4" />
                <span>Activer le son sur la TV</span>
              </button>
            )}

            {playbackError && (
              <div className="absolute inset-x-4 bottom-20 mx-auto max-w-lg p-3.5 bg-red-950/95 border border-red-500/50 text-xs text-red-100 text-center">
                {playbackError}
              </div>
            )}
          </>
        )}
      </div>

      {media.mediaKind !== 'embed' && (
        <div className={`px-4 sm:px-6 py-3 bg-black/95 border-t border-white/10 ${barsVisible ? 'flex' : 'hidden'} flex-wrap items-center justify-between gap-3 shrink-0`}>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={togglePlayLocal}
              className="h-9 px-3.5 bg-white text-black hover:bg-white/90 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              <span>{isPlaying ? 'Pause' : 'Lecture'}</span>
            </button>

            {media.mediaKind !== 'webrtc' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (videoRef.current) {
                      videoRef.current.currentTime = Math.max(0, videoRef.current.currentTime - 15);
                      emitState(true);
                    }
                  }}
                  className="h-9 px-2.5 border border-white/20 hover:bg-white/10 text-xs font-mono-num inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>-15s</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (videoRef.current) {
                      videoRef.current.currentTime = videoRef.current.currentTime + 15;
                      emitState(true);
                    }
                  }}
                  className="h-9 px-2.5 border border-white/20 hover:bg-white/10 text-xs font-mono-num inline-flex items-center gap-1"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>+15s</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={toggleMuteLocal}
              className="h-9 px-2.5 border border-white/20 hover:bg-white/10 text-xs inline-flex items-center gap-1"
            >
              {isMuted ? <VolumeX className="w-4 h-4 text-[#D9381E]" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>

          {media.mediaKind !== 'webrtc' && duration > 0 ? (
            <div className="flex-1 min-w-[200px] flex items-center gap-3">
              <span className="text-xs font-mono-num text-white/75">{formatCastClock(currentTime)}</span>
              <input
                type="range"
                min={0}
                max={Math.floor(duration)}
                value={Math.min(Math.floor(currentTime), Math.floor(duration))}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (videoRef.current) {
                    videoRef.current.currentTime = val;
                    setCurrentTime(val);
                    emitState(true);
                  }
                }}
                className="flex-1 accent-[#D9381E]"
                aria-label="Progression vidéo"
              />
              <span className="text-xs font-mono-num text-white/75">{formatCastClock(duration)}</span>
            </div>
          ) : (
            <span className="text-xs font-mono-num text-white/60">
              {media.mediaKind === 'webrtc'
                ? 'Flux direct depuis la mémoire du téléphone · Contrôlez la lecture sur le téléphone'
                : formatCastClock(currentTime)}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
