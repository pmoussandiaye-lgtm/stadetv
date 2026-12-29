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
  Timer,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { EpgProgram, ReplayItem, SportsChannel } from '../types/iptv';
import { SPORT_BACKDROPS } from '../data/mediaAssets';
import { RELIABLE_FALLBACK_HLS } from '../data/worldSportsCatalog';
import { computeProgramMetrics, formatHourMinute } from '../utils/epgEngine';
import { isNativeApp } from '../utils/xtreamImport';
import {
  computeSeekTarget,
  cycleAspectMode,
  cyclePlaybackRate,
  cycleQualityLevel,
  cycleSleepTimer,
  formatAspectLabel,
  formatPlayerTime,
  type AspectMode,
} from '../utils/playerControls';

export interface VideoPlayerPlaybackState {
  isPlaying: boolean;
  isMuted: boolean;
  volume: number;
  isFullscreen: boolean;
  playerState: 'loading' | 'playing' | 'paused' | 'fallback' | 'error';
  currentTime: number;
  duration: number;
  seekableStart: number;
  seekableEnd: number;
  aspectMode: AspectMode;
  playbackRate: number;
  levels: Array<{ index: number; label: string }>;
  activeLevel: number;
  audioTracks: Array<{ id: number; label: string }>;
  activeAudioTrack: number;
  subtitleTracks: Array<{ id: number; label: string }>;
  activeSubtitleTrack: number;
  sleepMinutes: number;
  sleepRemainingSec: number;
  canPiP: boolean;
}

export interface VideoPlayerHandle {
  togglePlay: () => void;
  toggleFullscreen: () => void;
  toggleMute: () => void;
  setVolume: (vol: number) => void;
  seekBy: (deltaSeconds: number) => void;
  seekTo: (seconds: number) => void;
  jumpToLive: () => void;
  cycleAspect: () => void;
  cyclePlaybackRate: () => void;
  cycleQuality: () => void;
  cycleAudioTrack: () => void;
  cycleSubtitleTrack: () => void;
  cycleSleepTimer: () => void;
  togglePiP: () => void;
  retry: () => void;
}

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
  compactTv?: boolean;
  controlRef?: React.MutableRefObject<VideoPlayerHandle | null>;
  onPlaybackStateChange?: (state: VideoPlayerPlaybackState) => void;
}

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
  compactTv = false,
  controlRef,
  onPlaybackStateChange,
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
  const [audioTracks, setAudioTracks] = useState<Array<{ id: number; label: string }>>([]);
  const [activeAudioTrack, setActiveAudioTrack] = useState<number>(-1);
  const [subtitleTracks, setSubtitleTracks] = useState<Array<{ id: number; label: string }>>([]);
  const [activeSubtitleTrack, setActiveSubtitleTrack] = useState<number>(-1);
  const [sleepMinutes, setSleepMinutes] = useState<number>(0);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number>(0);
  const [sleepPausedNotice, setSleepPausedNotice] = useState<boolean>(false);
  const [playerState, setPlayerState] = useState<'loading' | 'playing' | 'paused' | 'fallback' | 'error'>('loading');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [seekableStart, setSeekableStart] = useState(0);
  const [seekableEnd, setSeekableEnd] = useState(0);
  const [usingFallbackStream, setUsingFallbackStream] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [osdVisible, setOsdVisible] = useState(true);
  const osdTimerRef = useRef<number | null>(null);

  const pokeOsd = () => {
    setOsdVisible(true);
    if (osdTimerRef.current) {
      window.clearTimeout(osdTimerRef.current);
      osdTimerRef.current = null;
    }
    if (isFullscreen && isPlaying && playerState !== 'error' && playerState !== 'loading') {
      osdTimerRef.current = window.setTimeout(() => {
        setOsdVisible(false);
      }, 4500);
    }
  };

  useEffect(() => {
    pokeOsd();
    return () => {
      if (osdTimerRef.current) {
        window.clearTimeout(osdTimerRef.current);
      }
    };
  }, [isFullscreen, isPlaying, playerState, channel?.id, replayItem?.id]);

  const activeTitle = replayItem ? replayItem.title : channel?.name || 'Sélectionnez une chaîne';
  const activeUrl = replayItem ? replayItem.streamUrl : channel?.streamUrl || '';
  const fallbackUrl = replayItem ? RELIABLE_FALLBACK_HLS : channel?.fallbackStreamUrl || RELIABLE_FALLBACK_HLS;
  const backdropSrc = SPORT_BACKDROPS[replayItem ? replayItem.backdropKey : channel?.backdropKey || 'football'];

  useEffect(() => {
    setUsingFallbackStream(false);
    setStatusMessage('');
    setLevels([]);
    setActiveLevel(-1);
    setAudioTracks([]);
    setActiveAudioTrack(-1);
    setSubtitleTracks([]);
    setActiveSubtitleTrack(-1);
    setPlaybackRate(1);
    setSleepPausedNotice(false);
    setCurrentTime(0);
    setDuration(0);
    setSeekableStart(0);
    setSeekableEnd(0);
  }, [activeUrl, replayItem?.id, channel?.id]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activeUrl) return;

    const targetUrl = usingFallbackStream ? fallbackUrl : activeUrl;
    let cancelled = false;
    let failed = false;
    let recoveries = 0;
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
          if (!cancelled && !failed) {
            setIsPlaying(true);
            setPlayerState(usingFallbackStream ? 'fallback' : 'playing');
          }
        })
        .catch(() => {
          if (!cancelled && !failed) {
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
        failed = true;
        setIsPlaying(false);
        setPlayerState('error');
        setStatusMessage('Chaîne indisponible pour le moment (hors ligne ou bloquée dans votre pays).');
      }
    };

    // No picture after 15 s: report the channel as unavailable instead of a black screen
    const watchdog = window.setTimeout(() => {
      if (cancelled || failed || video.readyState >= 2) return;
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      handleStreamFailure();
    }, 15000);

    const startNative = (onFail: () => void) => {
      video.src = targetUrl;
      video.onloadedmetadata = startPlayback;
      video.onerror = onFail;
    };

    const startHls = () => {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: !replayItem,
        backBufferLength: 60,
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

      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, (_event, data) => {
        if (cancelled) return;
        const tracks = (data.audioTracks || []).map((t, idx) => ({
          id: typeof t.id === 'number' ? t.id : idx,
          label: t.name || t.lang || `Audio ${idx + 1}`,
        }));
        setAudioTracks(tracks);
        setActiveAudioTrack(hls.audioTrack);
      });

      hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, (_event, data) => {
        if (cancelled) return;
        const subs = (data.subtitleTracks || []).map((t, idx) => ({
          id: typeof t.id === 'number' ? t.id : idx,
          label: t.name || t.lang || `ST ${idx + 1}`,
        }));
        setSubtitleTracks(subs);
        setActiveSubtitleTrack(hls.subtitleTrack);
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        // hls.js retries transient errors itself; only fatal ones need handling
        if (!data.fatal || cancelled) return;
        if (recoveries < 3 && hls.levels.length > 0) {
          recoveries += 1;
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
            return;
          }
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            hls.startLoad();
            return;
          }
        }
        hls.destroy();
        hlsRef.current = null;
        handleStreamFailure();
      });
    };

    const isVideoFile = /\.(mp4|mkv|mov|webm|avi)(\?|$)/i.test(targetUrl);
    if (isVideoFile || !Hls.isSupported()) {
      startNative(handleStreamFailure);
    } else if (isNativeApp() && targetUrl.startsWith('http://')) {
      // Provider streams often lack CORS headers: the Android player does not need them
      startNative(() => {
        if (cancelled || failed) return;
        video.onerror = null;
        video.onloadedmetadata = null;
        video.removeAttribute('src');
        startHls();
      });
    } else if (targetUrl.includes('.m3u8') || !video.canPlayType('application/vnd.apple.mpegurl')) {
      startHls();
    } else {
      startNative(handleStreamFailure);
    }

    return () => {
      cancelled = true;
      window.clearTimeout(watchdog);
      video.onerror = null;
      video.onloadedmetadata = null;
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeUrl, retryCount, usingFallbackStream, fallbackUrl, replayItem?.id]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const onTimeUpdate = () => {
      setCurrentTime(video.currentTime || 0);
      if (Number.isFinite(video.duration)) {
        setDuration(video.duration);
      } else {
        setDuration(0);
      }
      if (video.seekable && video.seekable.length > 0) {
        const s = video.seekable.start(0);
        const e = video.seekable.end(video.seekable.length - 1);
        setSeekableStart(Number.isFinite(s) ? s : 0);
        setSeekableEnd(Number.isFinite(e) ? e : 0);
      } else {
        setSeekableStart(0);
        setSeekableEnd(0);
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

  useEffect(() => {
    if (sleepRemainingSec <= 0) return;
    const id = window.setInterval(() => {
      setSleepRemainingSec((prev) => {
        if (prev <= 1) {
          if (videoRef.current) {
            videoRef.current.pause();
          }
          setSleepMinutes(0);
          setSleepPausedNotice(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [sleepRemainingSec > 0]);

  useEffect(() => {
    const onMediaKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      const video = videoRef.current;
      if (!video) return;

      if (e.key === 'MediaPlayPause') {
        e.preventDefault();
        pokeOsd();
        if (video.paused) video.play().catch(() => {});
        else video.pause();
        return;
      }

      if (e.key === 'MediaFastForward') {
        e.preventDefault();
        pokeOsd();
        seekBy(15);
        return;
      }

      if (e.key === 'MediaRewind') {
        e.preventDefault();
        pokeOsd();
        seekBy(-15);
        return;
      }

      if (document.fullscreenElement) {
        pokeOsd();
        if (e.key === ' ') {
          e.preventDefault();
          togglePlay();
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          seekBy(-15);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          seekBy(15);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          handleVolumeChange(Math.min(1, Number((volume + 0.1).toFixed(2))));
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          handleVolumeChange(Math.max(0, Number((volume - 0.1).toFixed(2))));
        }
      }
    };
    window.addEventListener('keydown', onMediaKey);
    return () => window.removeEventListener('keydown', onMediaKey);
  });

  const handleSleepTimerChange = (minutes: number) => {
    setSleepMinutes(minutes);
    setSleepRemainingSec(minutes * 60);
    setSleepPausedNotice(false);
  };

  const handleAudioTrackChange = (trackId: number) => {
    setActiveAudioTrack(trackId);
    if (hlsRef.current) {
      hlsRef.current.audioTrack = trackId;
    }
  };

  const handleSubtitleTrackChange = (trackId: number) => {
    setActiveSubtitleTrack(trackId);
    if (hlsRef.current) {
      hlsRef.current.subtitleTrack = trackId;
    }
  };

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    setSleepPausedNotice(false);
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
    if (!video) return;
    const seekableWindow =
      video.seekable && video.seekable.length > 0
        ? {
            start: video.seekable.start(0),
            end: video.seekable.end(video.seekable.length - 1),
          }
        : null;
    const target = computeSeekTarget(video.currentTime, delta, video.duration, seekableWindow);
    if (target === null) return;
    try {
      video.currentTime = target;
      setCurrentTime(target);
    } catch {
      // Ignore seek errors on unbuffered streams
    }
  };

  const seekTo = (seconds: number) => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(seconds)) return;
    try {
      video.currentTime = Math.max(0, seconds);
      setCurrentTime(Math.max(0, seconds));
    } catch {
      // Ignore seek error
    }
  };

  const jumpToLive = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.seekable && video.seekable.length > 0) {
      const liveEdge = video.seekable.end(video.seekable.length - 1);
      if (Number.isFinite(liveEdge)) {
        video.currentTime = Math.max(0, liveEdge - 0.5);
        setCurrentTime(video.currentTime);
      }
    }
    if (video.paused) {
      video.play().catch(() => {});
    }
  };

  const handleSeekBar = (e: React.ChangeEvent<HTMLInputElement>) => {
    seekTo(Number(e.target.value));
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
    setAspectMode((prev) => cycleAspectMode(prev));
  };

  const handleCyclePlaybackRate = () => {
    handleRateChange(cyclePlaybackRate(playbackRate));
  };

  const handleCycleQuality = () => {
    handleLevelChange(cycleQualityLevel(activeLevel, levels));
  };

  const handleCycleAudioTrack = () => {
    if (audioTracks.length <= 1) return;
    const pos = audioTracks.findIndex((t) => t.id === activeAudioTrack);
    const next = audioTracks[(pos + 1) % audioTracks.length];
    handleAudioTrackChange(next.id);
  };

  const handleCycleSubtitleTrack = () => {
    if (subtitleTracks.length === 0) return;
    if (activeSubtitleTrack < 0) {
      handleSubtitleTrackChange(subtitleTracks[0].id);
      return;
    }
    const pos = subtitleTracks.findIndex((t) => t.id === activeSubtitleTrack);
    if (pos < 0 || pos === subtitleTracks.length - 1) {
      handleSubtitleTrackChange(-1);
    } else {
      handleSubtitleTrackChange(subtitleTracks[pos + 1].id);
    }
  };

  const handleCycleSleepTimer = () => {
    handleSleepTimerChange(cycleSleepTimer(sleepMinutes));
  };

  useEffect(() => {
    if (!controlRef) return;
    controlRef.current = {
      togglePlay,
      toggleFullscreen,
      toggleMute,
      setVolume: handleVolumeChange,
      seekBy,
      seekTo,
      jumpToLive,
      cycleAspect,
      cyclePlaybackRate: handleCyclePlaybackRate,
      cycleQuality: handleCycleQuality,
      cycleAudioTrack: handleCycleAudioTrack,
      cycleSubtitleTrack: handleCycleSubtitleTrack,
      cycleSleepTimer: handleCycleSleepTimer,
      togglePiP,
      retry: () => setRetryCount((n) => n + 1),
    };
    return () => {
      controlRef.current = null;
    };
  });

  const canPiP = typeof document !== 'undefined' && Boolean(document.pictureInPictureEnabled);

  useEffect(() => {
    onPlaybackStateChange?.({
      isPlaying,
      isMuted,
      volume,
      isFullscreen,
      playerState,
      currentTime,
      duration,
      seekableStart,
      seekableEnd,
      aspectMode,
      playbackRate,
      levels,
      activeLevel,
      audioTracks,
      activeAudioTrack,
      subtitleTracks,
      activeSubtitleTrack,
      sleepMinutes,
      sleepRemainingSec,
      canPiP,
    });
  }, [
    isPlaying,
    isMuted,
    volume,
    isFullscreen,
    playerState,
    currentTime,
    duration,
    seekableStart,
    seekableEnd,
    aspectMode,
    playbackRate,
    levels,
    activeLevel,
    audioTracks,
    activeAudioTrack,
    subtitleTracks,
    activeSubtitleTrack,
    sleepMinutes,
    sleepRemainingSec,
    canPiP,
    onPlaybackStateChange,
  ]);

  const epgMetrics = currentProgram ? computeProgramMetrics(currentProgram) : null;
  const objectFitClass =
    aspectMode === 'cover' ? 'object-cover' : aspectMode === 'fill' ? 'object-fill' : 'object-contain';

  const chNum = String(channel?.number || channelIndex + 1).padStart(2, '0');

  return (
    <section
      aria-label="Lecteur vidéo intégré"
      className={
        compactTv
          ? 'w-full h-full flex flex-col bg-black'
          : 'flex flex-col border border-[#DDDCD5] dark:border-[#22252A] bg-white dark:bg-[#111316]'
      }
    >
      {/* 16:9 Studio Broadcast Monitor */}
      <div
        ref={containerRef}
        onMouseMove={pokeOsd}
        onTouchStart={pokeOsd}
        onFocusCapture={pokeOsd}
        className={
          compactTv
            ? 'relative w-full h-full bg-black overflow-hidden select-none'
            : 'relative w-full aspect-video bg-black overflow-hidden select-none'
        }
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
          onClick={() => {
            pokeOsd();
            togglePlay();
          }}
          onDoubleClick={toggleFullscreen}
          className={`relative z-10 w-full h-full ${objectFitClass} cursor-pointer`}
        />

        {/* Minimal Broadcast Monitor Top Overlay */}
        <div
          className={`pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-4 px-4 py-3 bg-gradient-to-b from-black/80 via-black/30 to-transparent text-white transition-opacity duration-200 ${
            isFullscreen && !osdVisible ? 'opacity-0' : 'opacity-100'
          }`}
        >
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
                tabIndex={-1}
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
          <div className="pointer-events-none absolute inset-x-0 top-0 bottom-24 z-20 flex flex-col items-center justify-center gap-3 bg-black/40 px-4 text-center text-white">
            {playerState === 'loading' ? (
              <div className="flex flex-col items-center gap-2">
                <RefreshCw className="w-7 h-7 animate-spin text-[#D9381E]" />
                <p className="text-xs font-mono-num tracking-wide text-white/80">
                  SYNCHRONISATION DU FLUX...
                </p>
              </div>
            ) : playerState === 'error' ? (
              <div className="pointer-events-auto flex flex-col items-center gap-3 max-w-md">
                <ShieldAlert className="w-8 h-8 text-amber-400" />
                <p className="text-sm text-white/90">{statusMessage}</p>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setRetryCount((n) => n + 1)}
                  className="px-4 py-2 text-xs font-semibold bg-[#D9381E] hover:bg-[#c23018] text-white transition-colors"
                >
                  Réessayer
                </button>
              </div>
            ) : (
              <button
                type="button"
                tabIndex={-1}
                onClick={togglePlay}
                aria-label="Lancer la lecture"
                className="pointer-events-auto flex items-center justify-center w-14 h-14 bg-[#D9381E] hover:bg-[#c23018] text-white transition-transform active:scale-95"
              >
                <Play className="w-6 h-6 fill-current ml-0.5" />
              </button>
            )}
          </div>
        )}

        {/* Complete In-Player Hardware Control Strip (Embedded TV + Fullscreen) */}
        {(() => {
          let pIdx = 0;
          const nextPlayerIndex = () => pIdx++;

          const hasFiniteDuration = Number.isFinite(duration) && duration > 0;
          const isVodTimeline = Boolean(replayItem) && hasFiniteDuration;
          const liveEnd =
            seekableEnd > seekableStart
              ? seekableEnd
              : hasFiniteDuration
                ? duration
                : 0;
          const liveStart = seekableEnd > seekableStart ? seekableStart : 0;
          const hasLiveSeekWindow = !replayItem && liveEnd - liveStart > 4;
          const showTimeline = Boolean(isVodTimeline || hasLiveSeekWindow);
          const sliderMin = isVodTimeline ? 0 : liveStart;
          const sliderMax = isVodTimeline ? duration : Math.max(liveEnd, liveStart + 1);
          const sliderVal = Math.max(sliderMin, Math.min(sliderMax, currentTime || sliderMin));
          const behindLiveSec = hasLiveSeekWindow
            ? Math.max(0, Math.round(liveEnd - currentTime))
            : 0;

          const activeLevelLabel =
            activeLevel < 0
              ? 'Auto'
              : levels.find((l) => l.index === activeLevel)?.label || 'Auto';
          const activeAudioLabel =
            audioTracks.find((t) => t.id === activeAudioTrack)?.label || 'Audio';
          const activeSubLabel =
            activeSubtitleTrack < 0
              ? 'ST: Off'
              : subtitleTracks.find((s) => s.id === activeSubtitleTrack)?.label || 'ST';
          const sleepLabel =
            sleepRemainingSec > 0
              ? `Veille ${Math.ceil(sleepRemainingSec / 60)}m`
              : sleepMinutes > 0
                ? `Veille ${sleepMinutes}m`
                : 'Veille';

          const hideBar = isFullscreen && !osdVisible;

          return (
            <div
              data-testid="video-player-controls"
              className={`absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-black/95 via-black/80 to-transparent pt-8 pb-2.5 px-3 sm:px-4 text-white space-y-1.5 transition-opacity duration-200 ${
                hideBar ? 'opacity-0 pointer-events-none' : 'opacity-100'
              }`}
            >
              {/* Timeline / Seek Progress Bar (VOD, Replay & Live Timeshift) */}
              {showTimeline && (
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-mono-num text-white/85 shrink-0 min-w-[44px] text-right">
                    {isVodTimeline
                      ? formatPlayerTime(currentTime)
                      : behindLiveSec > 5
                        ? `-${formatPlayerTime(behindLiveSec)}`
                        : 'DIRECT'}
                  </span>
                  <input
                    type="range"
                    tabIndex={-1}
                    aria-label="Position de lecture"
                    min={sliderMin}
                    max={sliderMax}
                    step={1}
                    value={sliderVal}
                    onChange={handleSeekBar}
                    className="flex-1 h-1.5 accent-[#D9381E] cursor-pointer bg-white/25"
                  />
                  {isVodTimeline ? (
                    <span className="text-[11px] font-mono-num text-white/75 shrink-0 min-w-[44px]">
                      {formatPlayerTime(duration)}
                    </span>
                  ) : behindLiveSec > 5 ? (
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-label="Revenir au direct"
                      onClick={jumpToLive}
                      className="px-2 py-0.5 text-[10px] font-mono-num font-bold bg-[#D9381E] hover:bg-[#b82d16] text-white shrink-0 transition-colors"
                    >
                      DIRECT
                    </button>
                  ) : (
                    <span className="text-[10px] font-mono-num font-bold text-[#F04E32] shrink-0">
                      LIVE
                    </span>
                  )}
                </div>
              )}

              {/* Transport + Tools Controls Directly Inside the Video Player */}
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                {/* Left: Core Media Transport */}
                <div className="flex items-center gap-1 flex-wrap">
                  {replayItem ? (
                    <button
                      type="button"
                      data-tv-zone="player"
                      data-tv-index={nextPlayerIndex()}
                      aria-label="Retour au direct"
                      title="Retour au direct"
                      onClick={onExitReplay}
                      className="px-2.5 h-9 bg-black/60 hover:bg-white/20 border border-white/15 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>Direct</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      data-tv-zone="player"
                      data-tv-index={nextPlayerIndex()}
                      onClick={onPrevChannel}
                      aria-label="Chaîne précédente"
                      title="Chaîne précédente"
                      className="w-9 h-9 bg-black/60 hover:bg-white/20 border border-white/15 text-white inline-flex items-center justify-center shrink-0 transition-colors"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                  )}

                  <button
                    type="button"
                    data-tv-zone="player"
                    data-tv-index={nextPlayerIndex()}
                    onClick={() => seekBy(-15)}
                    aria-label="Reculer de 15 secondes"
                    title="Reculer de 15 secondes"
                    className="px-2 h-9 bg-black/60 hover:bg-white/20 border border-white/15 text-white text-xs font-mono-num font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>15s</span>
                  </button>

                  <button
                    type="button"
                    data-tv-zone="player"
                    data-tv-index={nextPlayerIndex()}
                    onClick={() =>
                      playerState === 'error' ? setRetryCount((n) => n + 1) : togglePlay()
                    }
                    aria-label={
                      playerState === 'error'
                        ? 'Réessayer'
                        : isPlaying
                          ? 'Mettre en pause'
                          : 'Lire'
                    }
                    title={
                      playerState === 'error'
                        ? 'Réessayer'
                        : isPlaying
                          ? 'Mettre en pause'
                          : 'Lire'
                    }
                    className="px-3 h-9 bg-white/20 hover:bg-white/30 border border-white/30 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                  >
                    {playerState === 'error' ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 text-[#F04E32]" />
                        <span>Réessayer</span>
                      </>
                    ) : isPlaying ? (
                      <>
                        <Pause className="w-3.5 h-3.5" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Lire</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    data-tv-zone="player"
                    data-tv-index={nextPlayerIndex()}
                    onClick={() => seekBy(15)}
                    aria-label="Avancer de 15 secondes"
                    title="Avancer de 15 secondes"
                    className="px-2 h-9 bg-black/60 hover:bg-white/20 border border-white/15 text-white text-xs font-mono-num font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    <span>15s</span>
                  </button>

                  {!replayItem && (
                    <button
                      type="button"
                      data-tv-zone="player"
                      data-tv-index={nextPlayerIndex()}
                      onClick={onNextChannel}
                      aria-label="Chaîne suivante"
                      title="Chaîne suivante"
                      className="w-9 h-9 bg-black/60 hover:bg-white/20 border border-white/15 text-white inline-flex items-center justify-center shrink-0 transition-colors"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  )}

                  <div className="inline-flex items-center gap-1.5 pl-0.5">
                    <button
                      type="button"
                      data-tv-zone="player"
                      data-tv-index={nextPlayerIndex()}
                      onClick={toggleMute}
                      aria-label={isMuted ? 'Activer le son' : 'Couper le son'}
                      title={isMuted ? 'Activer le son' : 'Couper le son'}
                      className="w-9 h-9 bg-black/60 hover:bg-white/20 border border-white/15 text-white inline-flex items-center justify-center shrink-0 transition-colors"
                    >
                      {isMuted ? (
                        <VolumeX className="w-4 h-4 text-[#F04E32]" />
                      ) : (
                        <Volume2 className="w-4 h-4" />
                      )}
                    </button>

                    <input
                      type="range"
                      tabIndex={-1}
                      aria-label="Volume audio"
                      min={0}
                      max={1}
                      step={0.05}
                      value={isMuted ? 0 : volume}
                      onChange={(e) => handleVolumeChange(Number(e.target.value))}
                      className="hidden sm:block w-16 xl:w-20 h-1 accent-[#D9381E] cursor-pointer"
                    />
                  </div>
                </div>

                {/* Right: Video & Audio Tools + Fullscreen */}
                <div className="flex items-center gap-1 flex-wrap">
                  <button
                    type="button"
                    data-tv-zone="player"
                    data-tv-index={nextPlayerIndex()}
                    onClick={cycleAspect}
                    aria-label="Changer le format d’image"
                    title="Format d’image"
                    className="px-2 h-8 bg-black/60 hover:bg-white/20 border border-white/15 text-white/90 text-[11px] font-mono-num font-semibold whitespace-nowrap transition-colors"
                  >
                    {formatAspectLabel(aspectMode)}
                  </button>

                  {levels.length > 0 && (
                    <button
                      type="button"
                      data-tv-zone="player"
                      data-tv-index={nextPlayerIndex()}
                      onClick={handleCycleQuality}
                      aria-label="Changer la qualité vidéo"
                      title="Qualité vidéo"
                      className="px-2 h-8 bg-black/60 hover:bg-white/20 border border-white/15 text-white/90 text-[11px] font-mono-num font-semibold whitespace-nowrap transition-colors"
                    >
                      {activeLevelLabel}
                    </button>
                  )}

                  <button
                    type="button"
                    data-tv-zone="player"
                    data-tv-index={nextPlayerIndex()}
                    onClick={handleCyclePlaybackRate}
                    aria-label="Changer la vitesse de lecture"
                    title="Vitesse de lecture"
                    className={`px-2 h-8 border text-[11px] font-mono-num font-semibold whitespace-nowrap transition-colors ${
                      playbackRate !== 1
                        ? 'border-[#D9381E] bg-[#D9381E]/30 text-white'
                        : 'border-white/15 bg-black/60 hover:bg-white/20 text-white/90'
                    }`}
                  >
                    {playbackRate}x
                  </button>

                  {audioTracks.length > 1 && (
                    <button
                      type="button"
                      data-tv-zone="player"
                      data-tv-index={nextPlayerIndex()}
                      onClick={handleCycleAudioTrack}
                      aria-label="Changer la piste audio"
                      title="Piste audio"
                      className="px-2 h-8 bg-black/60 hover:bg-white/20 border border-white/15 text-white/90 text-[11px] font-semibold whitespace-nowrap max-w-[100px] truncate transition-colors"
                    >
                      {activeAudioLabel}
                    </button>
                  )}

                  {subtitleTracks.length > 0 && (
                    <button
                      type="button"
                      data-tv-zone="player"
                      data-tv-index={nextPlayerIndex()}
                      onClick={handleCycleSubtitleTrack}
                      aria-label="Changer les sous-titres"
                      title="Sous-titres"
                      className="px-2 h-8 bg-black/60 hover:bg-white/20 border border-white/15 text-white/90 text-[11px] font-semibold whitespace-nowrap max-w-[90px] truncate transition-colors"
                    >
                      {activeSubLabel}
                    </button>
                  )}

                  <button
                    type="button"
                    data-tv-zone="player"
                    data-tv-index={nextPlayerIndex()}
                    onClick={handleCycleSleepTimer}
                    aria-label="Minuterie de veille"
                    title="Minuterie de veille"
                    className={`px-2 h-8 border text-[11px] font-mono-num font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
                      sleepRemainingSec > 0
                        ? 'border-[#D9381E] bg-[#D9381E]/30 text-white'
                        : 'border-white/15 bg-black/60 hover:bg-white/20 text-white/90'
                    }`}
                  >
                    <Timer className="w-3 h-3" />
                    <span>{sleepLabel}</span>
                  </button>

                  {canPiP && (
                    <button
                      type="button"
                      data-tv-zone="player"
                      data-tv-index={nextPlayerIndex()}
                      onClick={togglePiP}
                      aria-label="Mode Image dans l’image"
                      title="Image dans l’image"
                      className="w-8 h-8 bg-black/60 hover:bg-white/20 border border-white/15 text-white/90 hidden sm:inline-flex items-center justify-center shrink-0 transition-colors"
                    >
                      <PictureInPicture2 className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {!replayItem && channel && (
                    <button
                      type="button"
                      data-tv-zone="player"
                      data-tv-index={nextPlayerIndex()}
                      onClick={() => onToggleFavorite(channel.id)}
                      aria-pressed={isFavorite}
                      aria-label={isFavorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                      title={isFavorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                      className={`w-8 h-8 border inline-flex items-center justify-center shrink-0 transition-colors ${
                        isFavorite
                          ? 'border-amber-400/80 bg-amber-500/25 text-amber-300'
                          : 'border-white/15 bg-black/60 hover:bg-white/20 text-white/90'
                      }`}
                    >
                      <Star className={`w-3.5 h-3.5 ${isFavorite ? 'fill-current' : ''}`} />
                    </button>
                  )}

                  <button
                    type="button"
                    data-tv-zone="player"
                    data-tv-index={nextPlayerIndex()}
                    onClick={toggleFullscreen}
                    aria-label={isFullscreen ? 'Quitter le plein écran' : 'Plein écran'}
                    title={isFullscreen ? 'Quitter le plein écran' : 'Plein écran'}
                    className="px-2.5 h-8 bg-[#D9381E] hover:bg-[#b82d16] text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                  >
                    {isFullscreen ? (
                      <Minimize className="w-3.5 h-3.5" />
                    ) : (
                      <Maximize className="w-3.5 h-3.5" />
                    )}
                    <span className="hidden xl:inline">
                      {isFullscreen ? 'Réduire' : 'Plein écran'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Sleep Timer Triggered Notice */}
      {sleepPausedNotice && (
        <div className="px-4 py-2 text-xs bg-[#121316] text-white border-b border-[#D9381E] flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2">
            <Timer className="w-3.5 h-3.5 text-[#D9381E]" />
            Minuterie de veille terminée : la lecture a été mise en pause.
          </span>
          <button
            type="button"
            onClick={togglePlay}
            className="font-semibold text-[#F04E32] hover:underline whitespace-nowrap shrink-0"
          >
            Reprendre
          </button>
        </div>
      )}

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
      {!compactTv && channel && !replayItem && (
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
      {!compactTv && replayItem && (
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
