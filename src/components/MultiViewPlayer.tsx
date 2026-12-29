import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  Grid2x2,
  Maximize2,
  RefreshCw,
  SquareSplitHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { SportsChannel } from '../types/iptv';
import { SPORT_BACKDROPS } from '../data/mediaAssets';
import { isNativeApp } from '../utils/xtreamImport';
import {
  DEFAULT_WATERMARK_CONFIG,
  type ChannelWatermarkConfig,
} from '../utils/channelBranding';
import { XalamWatermark } from './XalamWatermark';

interface MultiViewPlayerProps {
  channels: SportsChannel[];
  initialChannelIds: string[];
  onOpenInMainPlayer: (channel: SportsChannel) => void;
  onExitMultiView: () => void;
  watermarkConfig?: ChannelWatermarkConfig;
}

interface TileProps {
  slotIndex: number;
  channel: SportsChannel | null;
  allChannels: SportsChannel[];
  isAudioActive: boolean;
  watermarkConfig: ChannelWatermarkConfig;
  onFocusAudio: () => void;
  onChangeChannel: (channelId: string) => void;
  onMaximize: (channel: SportsChannel) => void;
}

const MultiViewTile: React.FC<TileProps> = ({
  slotIndex,
  channel,
  allChannels,
  isAudioActive,
  watermarkConfig,
  onFocusAudio,
  onChangeChannel,
  onMaximize,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const streamUrl = channel?.streamUrl || '';
  const backdrop = SPORT_BACKDROPS[channel?.backdropKey || 'football'];

  useEffect(() => {
    setFailed(false);
  }, [channel?.id]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !streamUrl) return;

    let cancelled = false;
    setLoading(true);

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const playStream = () => {
      if (cancelled || !video) return;
      video.muted = !isAudioActive;
      video
        .play()
        .then(() => {
          if (!cancelled) setLoading(false);
        })
        .catch(() => {
          if (!cancelled) setLoading(false);
        });
    };

    const handleFailure = () => {
      if (cancelled) return;
      setLoading(false);
      setFailed(true);
    };

    const androidDirect = isNativeApp() && streamUrl.startsWith('http://');
    if (!androidDirect && Hls.isSupported() && (streamUrl.includes('.m3u8') || !video.canPlayType('application/vnd.apple.mpegurl'))) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        maxBufferLength: 12,
        backBufferLength: 10,
        manifestLoadingTimeOut: 7000,
      });
      hlsRef.current = hls;
      hls.loadSource(streamUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, playStream);
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (data.fatal) {
          hls.destroy();
          hlsRef.current = null;
          handleFailure();
        }
      });
    } else {
      video.src = streamUrl;
      video.onloadedmetadata = playStream;
      video.onerror = handleFailure;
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
  }, [streamUrl]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = !isAudioActive;
    }
  }, [isAudioActive]);

  const chNum = channel?.number ? String(channel.number).padStart(2, '0') : `0${slotIndex + 1}`;

  return (
    <div
      className={`flex flex-col border bg-black transition-colors ${
        isAudioActive
          ? 'border-[#D9381E] ring-1 ring-[#D9381E]'
          : 'border-[#DDDCD5] dark:border-[#22252A]'
      }`}
    >
      <div
        onClick={onFocusAudio}
        className="relative aspect-video bg-black overflow-hidden cursor-pointer select-none group"
      >
        <img
          src={backdrop}
          alt={channel?.name || `Écran ${slotIndex + 1}`}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-20"
        />
        <video
          ref={videoRef}
          playsInline
          muted={!isAudioActive}
          className="relative z-10 w-full h-full object-contain"
        />

        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 px-3 py-2 bg-gradient-to-b from-black/85 to-transparent flex items-center justify-between gap-2 text-white">
          <div className="min-w-0 flex items-center gap-2">
            <span className="font-mono-num text-[11px] font-semibold text-[#F04E32] shrink-0">
              {chNum}
            </span>
            <span className="text-xs font-semibold truncate">
              {channel?.name || `Écran ${slotIndex + 1}`}
            </span>
          </div>
          <span
            className={`text-[10px] font-mono-num uppercase tracking-wider px-1.5 py-0.5 shrink-0 ${
              isAudioActive ? 'bg-[#D9381E] text-white' : 'bg-black/60 text-white/70'
            }`}
          >
            {isAudioActive ? 'AUDIO ACTIF' : 'MUET'}
          </span>
        </div>

        <XalamWatermark config={watermarkConfig} compact={true} />

        {failed && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/70 text-xs text-white/90">
            Chaîne indisponible
          </div>
        )}
        {loading && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/45">
            <RefreshCw className="w-5 h-5 animate-spin text-[#D9381E]" />
          </div>
        )}
      </div>

      <div className="px-2.5 py-2 bg-white dark:bg-[#111316] border-t border-[#DDDCD5] dark:border-[#22252A] flex items-center justify-between gap-2">
        <select
          aria-label={`Choisir la chaîne pour l’écran ${slotIndex + 1}`}
          value={channel?.id || ''}
          onChange={(e) => onChangeChannel(e.target.value)}
          className="flex-1 min-w-0 h-8 px-2 text-xs border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#0B0C0E] text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E]"
        >
          {allChannels.map((c) => (
            <option key={c.id} value={c.id}>
              {String(c.number || 0).padStart(2, '0')} · {c.name} ({c.country})
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={onFocusAudio}
          aria-label={isAudioActive ? 'Audio actif sur cet écran' : 'Activer le son sur cet écran'}
          className={`min-w-[32px] h-8 px-2 border inline-flex items-center justify-center transition-colors ${
            isAudioActive
              ? 'border-[#D9381E] bg-[#D9381E] text-white'
              : 'border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#16191F] text-[#5C5F66] dark:text-[#9699A0]'
          }`}
        >
          {isAudioActive ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
        </button>

        {channel && (
          <button
            type="button"
            onClick={() => onMaximize(channel)}
            aria-label={`Ouvrir ${channel.name} en grand écran`}
            title="Ouvrir dans le lecteur principal"
            className="min-w-[32px] h-8 px-2 border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#16191F] text-[#121316] dark:text-[#F3F2EE] hover:border-[#D9381E] inline-flex items-center justify-center transition-colors"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
};

export const MultiViewPlayer: React.FC<MultiViewPlayerProps> = ({
  channels,
  initialChannelIds,
  onOpenInMainPlayer,
  onExitMultiView,
  watermarkConfig = DEFAULT_WATERMARK_CONFIG,
}) => {
  const [layout, setLayout] = useState<2 | 4>(4);
  const [activeAudioSlot, setActiveAudioSlot] = useState<number>(0);

  const [slotChannelIds, setSlotChannelIds] = useState<string[]>(() => {
    const defaults: string[] = [];
    for (const id of initialChannelIds) {
      if (channels.some((c) => c.id === id) && !defaults.includes(id)) {
        defaults.push(id);
      }
    }
    for (const ch of channels) {
      if (defaults.length >= 4) break;
      if (!defaults.includes(ch.id)) defaults.push(ch.id);
    }
    return defaults.slice(0, 4);
  });

  const visibleSlots = layout === 2 ? [0, 1] : [0, 1, 2, 3];

  const handleChangeSlotChannel = (slotIdx: number, channelId: string) => {
    setSlotChannelIds((prev) => {
      const next = [...prev];
      next[slotIdx] = channelId;
      return next;
    });
  };

  return (
    <section aria-label="Mode Mosaïque Multi-Écran" className="space-y-4">
      <div className="border border-[#DDDCD5] dark:border-[#22252A] bg-white dark:bg-[#111316] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold uppercase tracking-wide text-[#121316] dark:text-[#F3F2EE]">
            Mosaïque Multi-Écran
          </h1>
          <p className="text-xs text-[#5C5F66] dark:text-[#9699A0] mt-0.5">
            Suivez jusqu’à 4 directs simultanément. Cliquez sur un écran pour basculer le son instantanément.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setLayout(2);
              if (activeAudioSlot > 1) setActiveAudioSlot(0);
            }}
            aria-pressed={layout === 2}
            className={`px-3 h-9 border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              layout === 2
                ? 'border-[#121316] bg-[#121316] text-white dark:border-[#F3F2EE] dark:bg-[#F3F2EE] dark:text-[#08090B]'
                : 'border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#16191F] text-[#121316] dark:text-[#F3F2EE]'
            }`}
          >
            <SquareSplitHorizontal className="w-3.5 h-3.5" />
            <span>2 Écrans</span>
          </button>

          <button
            type="button"
            onClick={() => setLayout(4)}
            aria-pressed={layout === 4}
            className={`px-3 h-9 border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              layout === 4
                ? 'border-[#121316] bg-[#121316] text-white dark:border-[#F3F2EE] dark:bg-[#F3F2EE] dark:text-[#08090B]'
                : 'border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#16191F] text-[#121316] dark:text-[#F3F2EE]'
            }`}
          >
            <Grid2x2 className="w-3.5 h-3.5" />
            <span>4 Écrans</span>
          </button>

          <button
            type="button"
            onClick={onExitMultiView}
            className="px-3 h-9 border border-[#DDDCD5] dark:border-[#2A2D34] text-xs font-medium text-[#5C5F66] dark:text-[#9699A0] hover:text-[#121316] dark:hover:text-[#F3F2EE]"
          >
            Retour au Direct
          </button>
        </div>
      </div>

      <div
        className={`grid gap-3 ${
          layout === 2 ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1 md:grid-cols-2'
        }`}
      >
        {visibleSlots.map((slotIdx) => {
          const ch = channels.find((c) => c.id === slotChannelIds[slotIdx]) || channels[slotIdx] || null;
          return (
            <MultiViewTile
              key={slotIdx}
              slotIndex={slotIdx}
              channel={ch}
              allChannels={channels}
              isAudioActive={activeAudioSlot === slotIdx}
              watermarkConfig={watermarkConfig}
              onFocusAudio={() => setActiveAudioSlot(slotIdx)}
              onChangeChannel={(id) => handleChangeSlotChannel(slotIdx, id)}
              onMaximize={onOpenInMainPlayer}
            />
          );
        })}
      </div>
    </section>
  );
};
