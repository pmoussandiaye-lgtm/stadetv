import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  ShieldAlert,
  Star,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { EpgProgram, ReplayItem, SportsChannel } from '../types/iptv';
import { SPORT_BACKDROPS } from '../data/mediaAssets';
import { RELIABLE_FALLBACK_HLS } from '../data/worldSportsCatalog';
import { computeProgramMetrics, formatHourMinute } from '../utils/epgEngine';

interface VideoPlayerProps {
  channel: SportsChannel | null;
  channelIndex: number;
  replayItem: ReplayItem | null;
  currentProgram?: EpgProgram;
  nextProgram?: EpgProgram;
  isFavorite: boolean;
  onToggleFavorite: (channelId: string) => void;
  onPrevChannel: () => void;
  onNextChannel: () => void;
  onVerifyChannel: (channel: SportsChannel) => void;
  onExitReplay: () => void;
  replayProgressSeconds: number;
  onSaveReplayProgress: (replayId: string, seconds: number) => void;
  tvMode: boolean;
}

type AspectMode = 'contain' | 'cover' | 'fill';

export const VideoPlayer: React.FC<VideoPlayerProps> = ({
  channel,
  channelIndex,
  replayItem,
  currentProgram,
  nextProgram,
  isFavorite,
  onToggleFavorite,
  onPrevChannel,
  onNextChannel,
  onVerifyChannel,
  onExitReplay,
  replayProgressSeconds,
  onSaveReplayProgress,
  tvMode,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [volume, setVolume] = useState(0.8);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [aspectMode, setAspectMode] = useState<AspectMode>('contain');
  const [playbackRate, setPlaybackRate] = useState(1);
  const [levels, setLevels] = useState<Array<{ index: number; label: string }>>([]);
  const [activeLevel, setActiveLevel] = useState<number>(-1);
  const [playerState, setPlayerState] = useState<'loading' | 'playing' | 'paused' | 'fallback' | 'error'>('loading');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [usingFallbackStream, setUsingFallbackStream] = useState(false);

  const activeTitle = replayItem ? replayItem.title : channel?.name || 'Sélectionnez une chaîne';
  const activeUrl = replayItem ? replayItem.streamUrl : channel?.streamUrl || '';
  const fallbackUrl = replayItem ? RELIABLE_FALLBACK_HLS : channel?.fallbackStreamUrl || RELIABLE_FALLBACK_HLS;
  const backdropSrc = SPORT_BACKDROPS[replayItem ? replayItem.backdropKey : channel?.backdropKey || 'football'];

  useEffect(() => {
    setUsingFallbackStream(false);
    setStatusMessage('');
    setLevels([]);
    setActiveLevel(-1);
    setPlaybackRate(1);
  }, [activeUrl, replayItem?.id, channel?.id]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activeUrl) return;

    const targetUrl = usingFallbackStream ? fallbackUrl : activeUrl;
    let cancelled = false;
    setPlayerState('loading');

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const startPlayback = () => {
      if (cancelled || !video) return;
      if (replayItem && replayProgressSeconds > 5 && video.currentTime < 2) {
        try {
          video.currentTime = replayProgressSeconds;
        } catch {
          // Ignore seek before metadata ready
        }
      }
      video.muted = isMuted;
      video.volume = volume;
      video.playbackRate = playbackRate;
      video
        .play()
        .then(() => {
          if (!cancelled) {
            setIsPlaying(true);
            setPlayerState(usingFallbackStream ? 'fallback' : 'playing');
          }
        })
        .catch(() => {
          if (!cancelled) {
            setIsPlaying(false);
            setPlayerState('paused');
          }
        });
    };

    const handleStreamFailure = () => {
      if (cancelled) return;
      if (!usingFallbackStream && fallbackUrl && fallbackUrl !== activeUrl) {
        setUsingFallbackStream(true);
        setStatusMessage('Flux source géo-restreint ou saturé : bascule automatique sur flux secours vérifié.');
      } else {
        setPlayerState('error');
        setStatusMessage('Impossible de lire ce flux dans le navigateur (restriction réseau ou serveur hors ligne).');
      }
    };

    if (Hls.isSupported() && (targetUrl.includes('.m3u8') || !video.canPlayType('application/vnd.apple.mpegurl'))) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: !replayItem,
        backBufferLength: 30,
        manifestLoadingTimeOut: 7000,
        fragLoadingTimeOut: 7000,
      });
      hlsRef.current = hls;
      hls.loadSource(targetUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
        if (cancelled) return;
        const parsedLevels = data.levels.map((lvl, idx) => ({
          index: idx,
          label: lvl.height ? `${lvl.height}p` : `${Math.round(lvl.bitrate / 1000)}k`,
        }));
        setLevels(parsedLevels);
        startPlayback();
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (
          data.fatal ||
          data.details === Hls.ErrorDetails.LEVEL_LOAD_ERROR ||
          data.details === Hls.ErrorDetails.MANIFEST_LOAD_ERROR
        ) {
          hls.destroy();
          hlsRef.current = null;
          handleStreamFailure();
        }
      });
    } else {
      video.src = targetUrl;
      video.onloadedmetadata = startPlayback;
      video.onerror = handleStreamFailure;
    }

    return () => {
      cancelled = true;
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeUrl, usingFallbackStream, fallbackUrl, replayItem?.id]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const onTimeUpdate = () => {
      setCurrentTime(video.currentTime || 0);
      if (Number.isFinite(video.duration)) {
        setDuration(video.duration);
      }
      if (replayItem && video.currentTime > 5 && Math.floor(video.currentTime) % 5 === 0) {
        onSaveReplayProgress(replayItem.id, Math.floor(video.currentTime));
      }
    };

    const onPlay = () => {
      setIsPlaying(true);
      setPlayerState((prev) => (prev === 'loading' ? (usingFallbackStream ? 'fallback' : 'playing') : prev));
    };
    const onPause = () => setIsPlaying(false);

    video.addEventListener('timeupdate', onTimeUpdate);
    video.addEventListener('play', onPlay);
    video.addEventListener('playing', onPlay);
    video.addEventListener('pause', onPause);
    return () => {
      video.removeEventListener('timeupdate', onTimeUpdate);
      video.removeEventListener('play', onPlay);
      video.removeEventListener('playing', onPlay);
      video.removeEventListener('pause', onPause);
    };
  }, [replayItem, onSaveReplayProgress, usingFallbackStream]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  };

  const toggleMute = () => {
    const video = videoRef.current;
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (video) {
      video.muted = nextMuted;
      if (!nextMuted && video.volume === 0) {
        video.volume = 0.7;
        setVolume(0.7);
      }
    }
  };

  const handleVolumeChange = (nextVol: number) => {
    setVolume(nextVol);
    const video = videoRef.current;
    if (video) {
      video.volume = nextVol;
      video.muted = nextVol === 0;
    }
    setIsMuted(nextVol === 0);
  };

  const handleLevelChange = (levelIndex: number) => {
    setActiveLevel(levelIndex);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelIndex;
    }
  };

  const handleRateChange = (rate: number) => {
    setPlaybackRate(rate);
    if (videoRef.current) {
      videoRef.current.playbackRate = rate;
    }
  };

  const seekBy = (delta: number) => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.duration)) return;
    video.currentTime = Math.max(0, Math.min(video.duration, video.currentTime + delta));
  };

  const handleSeekBar = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    if (videoRef.current && Number.isFinite(val)) {
      videoRef.current.currentTime = val;
      setCurrentTime(val);
    }
  };

  const toggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen restricted
    }
  };

  const togglePiP = async () => {
    const video = videoRef.current;
    if (!video || !document.pictureInPictureEnabled) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await video.requestPictureInPicture();
      }
    } catch {
      // PiP unsupported
    }
  };

  const cycleAspect = () => {
    setAspectMode((prev) => (prev === 'contain' ? 'cover' : prev === 'cover' ? 'fill' : 'contain'));
  };

  const formatTimer = (secs: number) => {
    if (!Number.isFinite(secs) || secs < 0) return '00:00';
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = Math.floor(secs % 60);
    const pad = (n: number) => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  };

  const epgMetrics = currentProgram ? computeProgramMetrics(currentProgram) : null;
  const objectFitClass =
    aspectMode === 'cover' ? 'object-cover' : aspectMode === 'fill' ? 'object-fill' : 'object-contain';

  const chNum = String(channel?.number || channelIndex + 1).padStart(2, '0');

  return (
    <section
      aria-label="Lecteur vidéo intégré"
      className="flex flex-col border border-[#DDDCD5] dark:border-[#22252A] bg-white dark:bg-[#111316]"
    >
      {/* 16:9 Studio Broadcast Monitor */}
      <div
        ref={containerRef}
        className="relative w-full aspect-video bg-black overflow-hidden select-none"
      >
        <img
          src={backdropSrc}
          alt={activeTitle}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-25"
        />

        <video
          ref={videoRef}
          playsInline
          muted={isMuted}
          onClick={togglePlay}
          className={`relative z-10 w-full h-full ${objectFitClass} cursor-pointer`}
        />

        {/* Minimal Broadcast Monitor Top Overlay */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-4 px-4 py-3 bg-gradient-to-b from-black/80 via-black/30 to-transparent text-white">
          <div className="min-w-0 flex items-center gap-3">
            {replayItem ? (
              <span className="font-mono-num text-[11px] font-semibold tracking-wider text-amber-400 whitespace-nowrap shrink-0">
                REPLAY
              </span>
            ) : (
              <span className="font-mono-num text-[11px] font-semibold tracking-wider text-[#F04E32] whitespace-nowrap shrink-0">
                EN DIRECT
              </span>
            )}
            <span className="text-white/30" aria-hidden="true">|</span>
            {!replayItem && (
              <span className="font-mono-num text-xs text-white/70 shrink-0">{chNum}</span>
            )}
            <span className="text-sm font-medium tracking-tight truncate">{activeTitle}</span>
          </div>

          <div className="pointer-events-auto flex items-center gap-2 shrink-0">
            {replayItem && (
              <button
                type="button"
                onClick={onExitReplay}
                className="px-3 py-1 text-xs font-medium bg-white/15 hover:bg-white/25 text-white transition-colors whitespace-nowrap"
              >
                Retour au direct
              </button>
            )}
            {channel && !replayItem && (
              <span className="text-[11px] font-mono-num text-white/75 hidden sm:inline">
                {channel.country} · {channel.quality}
              </span>
            )}
          </div>
        </div>

        {/* Center Buffering / Error / Play Gate */}
        {(playerState === 'loading' || playerState === 'error' || !isPlaying) && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-black/50 px-4 text-center text-white">
            {playerState === 'loading' ? (
              <div className="flex flex-col items-center gap-2">
                <RefreshCw className="w-7 h-7 animate-spin text-[#D9381E]" />
                <p className="text-xs font-mono-num tracking-wide text-white/80">
                  SYNCHRONISATION DU FLUX...
                </p>
              </div>
            ) : playerState === 'error' ? (
              <div className="flex flex-col items-center gap-3 max-w-md">
                <ShieldAlert className="w-8 h-8 text-amber-400" />
                <p className="text-sm text-white/90">{statusMessage}</p>
                <button
                  type="button"
                  onClick={() => setUsingFallbackStream((v) => !v)}
                  className="px-4 py-2 text-xs font-semibold bg-[#D9381E] hover:bg-[#c23018] text-white transition-colors"
                >
                  Basculer sur le flux de secours
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={togglePlay}
                aria-label="Lancer la lecture"
                className="flex items-center justify-center w-14 h-14 bg-[#D9381E] hover:bg-[#c23018] text-white transition-transform active:scale-95"
              >
                <Play className="w-6 h-6 fill-current ml-0.5" />
              </button>
            )}
          </div>
        )}

        {/* Bottom Hardware Control Strip */}
        <div className="absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-black/95 via-black/75 to-transparent pt-8 pb-2.5 px-3 sm:px-4 text-white">
          {(replayItem || (duration > 0 && Number.isFinite(duration))) && (
            <div className="flex items-center gap-3 mb-2">
              <span className="text-[11px] font-mono-num text-white/75 w-11 text-right">
                {formatTimer(currentTime)}
              </span>
              <input
                type="range"
                aria-label="Position de lecture"
                min={0}
                max={duration > 0 ? duration : 100}
                step={1}
                value={Math.min(currentTime, duration || 100)}
                onChange={handleSeekBar}
                className="flex-1 h-1 accent-[#D9381E] cursor-pointer bg-white/25"
              />
              <span className="text-[11px] font-mono-num text-white/75 w-11">
                {formatTimer(duration)}
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={togglePlay}
                aria-label={isPlaying ? 'Mettre en pause' : 'Lire'}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center hover:bg-white/15 transition-colors"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
              </button>

              {!replayItem && (
                <>
                  <button
                    type="button"
                    onClick={onPrevChannel}
                    aria-label="Chaîne précédente"
                    className="min-w-[40px] min-h-[40px] flex items-center justify-center hover:bg-white/15 transition-colors"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={onNextChannel}
                    aria-label="Chaîne suivante"
                    className="min-w-[40px] min-h-[40px] flex items-center justify-center hover:bg-white/15 transition-colors"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}

              {replayItem && (
                <>
                  <button
                    type="button"
                    onClick={() => seekBy(-15)}
                    aria-label="Reculer de 15 secondes"
                    className="min-w-[40px] min-h-[40px] flex items-center justify-center hover:bg-white/15 transition-colors"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => seekBy(15)}
                    aria-label="Avancer de 15 secondes"
                    className="min-w-[40px] min-h-[40px] flex items-center justify-center hover:bg-white/15 transition-colors"
                  >
                    <RotateCw className="w-4 h-4" />
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? 'Activer le son' : 'Couper le son'}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center hover:bg-white/15 transition-colors"
              >
                {isMuted ? <VolumeX className="w-4 h-4 text-[#F04E32]" /> : <Volume2 className="w-4 h-4" />}
              </button>

              <input
                type="range"
                aria-label="Volume audio"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                className="hidden sm:block w-20 h-1 accent-[#D9381E] cursor-pointer"
              />
            </div>

            <div className="flex items-center gap-1.5">
              {levels.length > 0 && (
                <select
                  aria-label="Qualité vidéo"
                  value={activeLevel}
                  onChange={(e) => handleLevelChange(Number(e.target.value))}
                  className="bg-black/70 border border-white/20 px-2 py-1 text-xs font-mono-num text-white focus:outline-none focus:border-[#D9381E]"
                >
                  <option value={-1}>Auto</option>
                  {levels.map((l) => (
                    <option key={l.index} value={l.index}>
                      {l.label}
                    </option>
                  ))}
                </select>
              )}

              {replayItem && (
                <select
                  aria-label="Vitesse de lecture"
                  value={playbackRate}
                  onChange={(e) => handleRateChange(Number(e.target.value))}
                  className="bg-black/70 border border-white/20 px-2 py-1 text-xs font-mono-num text-white focus:outline-none focus:border-[#D9381E]"
                >
                  <option value={0.75}>0.75x</option>
                  <option value={1}>1x</option>
                  <option value={1.25}>1.25x</option>
                  <option value={1.5}>1.5x</option>
                  <option value={2}>2x</option>
                </select>
              )}

              <button
                type="button"
                onClick={cycleAspect}
                aria-label="Changer le format d’image"
                className="px-2 h-9 hover:bg-white/15 text-xs font-mono-num text-white/85 transition-colors whitespace-nowrap hidden sm:inline-flex items-center"
              >
                {aspectMode === 'contain' ? '16:9' : aspectMode === 'cover' ? 'ZOOM' : 'FULL'}
              </button>

              <button
                type="button"
                onClick={togglePiP}
                aria-label="Mode Image dans l’image"
                className="min-w-[40px] min-h-[40px] hidden sm:flex items-center justify-center hover:bg-white/15 transition-colors"
              >
                <PictureInPicture2 className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={toggleFullscreen}
                aria-label={isFullscreen ? 'Quitter le plein écran' : 'Plein écran'}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center hover:bg-white/15 transition-colors"
              >
                {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Fallback Stream Notice */}
      {statusMessage && playerState === 'fallback' && (
        <div className="px-4 py-2 text-xs bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-300 border-b border-[#DDDCD5] dark:border-[#22252A] flex items-center justify-between gap-3">
          <span>{statusMessage}</span>
          <button
            type="button"
            onClick={() => setUsingFallbackStream(false)}
            className="font-semibold underline whitespace-nowrap shrink-0"
          >
            Retenter flux d’origine
          </button>
        </div>
      )}

      {/* Architectural Channel Information Bar */}
      {channel && !replayItem && (
        <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="min-w-0 space-y-2">
            <div className="flex items-baseline gap-3">
              <span className="font-mono-num text-sm font-semibold text-[#5C5F66] dark:text-[#7E828C] shrink-0">
                {chNum}
              </span>
              <h1 className="font-display text-2xl sm:text-[26px] font-semibold uppercase tracking-wide text-[#121316] dark:text-[#F3F2EE] truncate">
                {channel.name}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#5C5F66] dark:text-[#9699A0]">
              <span className="font-medium text-[#121316] dark:text-[#D5D7DC]">{channel.category}</span>
              {channel.sport && (
                <>
                  <span aria-hidden="true">/</span>
                  <span>{channel.sport}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>{channel.country}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">{channel.quality}</span>
              <span aria-hidden="true">·</span>
              <span>{channel.catchupDays > 0 ? `Replay ${channel.catchupDays}j` : 'Direct'}</span>
              <span aria-hidden="true">·</span>
              <span
                className={
                  channel.status === 'verified'
                    ? 'text-emerald-700 dark:text-emerald-400 font-medium inline-flex items-center gap-1'
                    : channel.status === 'offline'
                      ? 'text-[#D9381E] font-medium'
                      : 'text-[#5C5F66] dark:text-[#9699A0]'
                }
              >
                {channel.status === 'verified' && <Check className="w-3.5 h-3.5" />}
                {channel.status === 'verified'
                  ? `Flux vérifié${channel.latencyMs ? ` · ${channel.latencyMs} ms` : ''}`
                  : channel.status === 'checking'
                    ? 'Test en cours...'
                    : channel.status === 'offline'
                      ? 'Indisponible'
                      : 'Non vérifié'}
              </span>
            </div>

            {currentProgram && (
              <div className="pt-2 border-t border-[#EAE9E3] dark:border-[#1E2025] space-y-1.5">
                <div className="flex flex-wrap items-center gap-x-2 text-xs">
                  <span className="font-mono-num font-semibold text-[#D9381E]">
                    {formatHourMinute(currentProgram.startIso)} – {formatHourMinute(currentProgram.endIso)}
                  </span>
                  <span className="font-semibold text-[#121316] dark:text-[#F3F2EE]">
                    {currentProgram.title}
                  </span>
                </div>
                {epgMetrics && (
                  <div className="w-full max-w-md h-[2px] bg-[#DDDCD5] dark:bg-[#25282E]">
                    <div
                      className="h-full bg-[#D9381E] transition-all"
                      style={{ width: `${epgMetrics.progressPercent}%` }}
                    />
                  </div>
                )}
                {nextProgram && (
                  <p className="text-xs text-[#5C5F66] dark:text-[#8E929B] truncate">
                    À suivre · <span className="font-mono-num">{formatHourMinute(nextProgram.startIso)}</span> — {nextProgram.title}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onVerifyChannel(channel)}
              disabled={channel.status === 'checking'}
              className="px-3.5 py-2 min-h-[40px] text-xs font-medium border border-[#DDDCD5] dark:border-[#2C3038] bg-[#F8F7F4] dark:bg-[#181B20] text-[#121316] dark:text-[#F3F2EE] hover:bg-[#ECEAE3] dark:hover:bg-[#22262D] transition-colors inline-flex items-center gap-2 whitespace-nowrap disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${channel.status === 'checking' ? 'animate-spin' : ''}`} />
              Vérifier le flux
            </button>

            <button
              type="button"
              onClick={() => onToggleFavorite(channel.id)}
              aria-pressed={isFavorite}
              className={`px-3.5 py-2 min-h-[40px] text-xs font-semibold border transition-colors inline-flex items-center gap-2 whitespace-nowrap ${
                isFavorite
                  ? 'border-[#121316] bg-[#121316] text-white dark:border-[#F3F2EE] dark:bg-[#F3F2EE] dark:text-[#0B0C0E]'
                  : 'border-[#DDDCD5] dark:border-[#2C3038] bg-white dark:bg-[#111316] text-[#121316] dark:text-[#F3F2EE] hover:bg-[#F3F2EE] dark:hover:bg-[#1C1F25]'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${isFavorite ? 'fill-current' : ''}`} />
              {isFavorite ? 'Favori' : 'Ajouter aux favoris'}
            </button>
          </div>
        </div>
      )}

      {/* Replay Footer Details */}
      {replayItem && (
        <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-semibold uppercase tracking-wide text-[#121316] dark:text-[#F3F2EE] truncate">
              {replayItem.title}
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C5F66] dark:text-[#9699A0] mt-1">
              <span>{replayItem.channelName}</span>
              <span aria-hidden="true">·</span>
              <span>{replayItem.competition}</span>
              <span aria-hidden="true">·</span>
              <span>{replayItem.dateLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">{replayItem.durationMinutes} min</span>
              {replayItem.scoreSummary && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num font-semibold text-[#121316] dark:text-[#F3F2EE]">
                    {replayItem.scoreSummary}
                  </span>
                </>
              )}
            </div>
          </div>
          {tvMode && (
            <span className="text-xs font-mono-num text-[#5C5F66] dark:text-[#9699A0] whitespace-nowrap">
              Flèches / PageUp-Down
            </span>
          )}
        </div>
      )}
    </section>
  );
};
