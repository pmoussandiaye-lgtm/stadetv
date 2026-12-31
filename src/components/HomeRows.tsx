import React, { useEffect, useMemo, useState } from 'react';
import type { EpgProgram, SportsChannel } from '../types/iptv';
import { SPORT_BACKDROPS } from '../data/mediaAssets';
import { computeProgramMetrics } from '../utils/epgEngine';
import type { WatchedItem } from '../utils/viewing';
import { ChannelLogo } from './ChannelLogo';

interface HomeRowsProps {
  watched: WatchedItem[];
  channels: SportsChannel[];
  /** Channels whose guide is loaded for "En ce moment" */
  guideChannels: SportsChannel[];
  epgPrograms: EpgProgram[];
  onResume: (entry: WatchedItem) => void;
  onOpenChannel: (channel: SportsChannel) => void;
}

const NOW_ROWS: Array<{ category: SportsChannel['category']; label: string }> = [
  { category: 'Sport', label: 'En ce moment · Sport' },
  { category: 'Cinéma & Séries', label: 'En ce moment · Films et séries' },
  { category: 'Actualités', label: 'En ce moment · Infos' },
  { category: 'Jeunesse', label: 'En ce moment · Jeunesse' },
  { category: 'Documentaires', label: 'En ce moment · Documentaires' },
];
const card = 'h-[104px] shrink-0 scroll-my-10 bg-[#12151B] hover:bg-[#1A1E26] text-left overflow-hidden';

const Row: React.FC<{ title: string; testId: string; children: React.ReactNode }> = ({ title, testId, children }) => (
  <section aria-label={title} data-testid={testId}>
    <h2 className="text-base font-semibold text-[#EAECEF] mb-1">{title}</h2>
    <div data-tv-row className="flex gap-3 overflow-x-auto thin-scrollbar -mx-2 px-2 py-2">
      {children}
    </div>
  </section>
);

const Progress: React.FC<{ percent: number }> = ({ percent }) => (
  <span className="block h-1 bg-white/20">
    <span className="block h-full bg-[#D9381E]" style={{ width: `${Math.min(100, percent)}%` }} />
  </span>
);

export const HomeRows: React.FC<HomeRowsProps> = ({ watched, channels, guideChannels, epgPrograms, onResume, onOpenChannel }) => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60000);
    return () => window.clearInterval(id);
  }, []);

  const current = useMemo(() => {
    const map = new Map<string, EpgProgram>();
    const ms = now.getTime();
    for (const p of epgPrograms) {
      if (new Date(p.startIso).getTime() <= ms && new Date(p.endIso).getTime() > ms) map.set(p.channelId, p);
    }
    return map;
  }, [epgPrograms, now]);

  return (
    <div className="flex flex-col gap-3">
      {watched.length > 0 && (
        <Row title="Continuer" testId="home-row-continue">
          {watched.map((w) => {
            const left = Math.max(1, Math.round((w.duration - w.seconds) / 60));
            const isSeries = w.key.startsWith('series-');
            return (
              <button key={w.key} type="button" data-tv-card="true" onClick={() => onResume(w)} className={`${card} w-[270px] flex`}>
                <img
                  src={w.posterUrl || SPORT_BACKDROPS[w.item.backdropKey]}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    e.currentTarget.style.visibility = 'hidden';
                  }}
                  className={`w-[70px] h-full object-cover shrink-0 ${w.posterUrl ? '' : 'opacity-50'}`}
                />
                <span className="flex-1 min-w-0 p-3 flex flex-col justify-between">
                  <span className="block min-w-0">
                    <span className="block text-sm font-semibold leading-snug line-clamp-2">{isSeries ? w.item.channelName : w.item.title}</span>
                    {isSeries && <span className="block text-xs text-[#B5B9C2] truncate mt-0.5">{w.item.title}</span>}
                  </span>
                  <span className="block space-y-1.5">
                    <span className="block text-xs text-[#9BA0AB]">{w.seconds > 10 ? `Reste ${left} min` : 'Épisode suivant'}</span>
                    <Progress percent={w.duration > 0 ? (w.seconds / w.duration) * 100 : 0} />
                  </span>
                </span>
              </button>
            );
          })}
        </Row>
      )}

      {channels.length > 0 && (
        <Row title="Vos chaînes" testId="home-row-channels">
          {channels.map((ch) => {
            const prog = current.get(ch.id);
            return (
              <button key={ch.id} type="button" data-tv-card="true" onClick={() => onOpenChannel(ch)} className={`${card} w-[168px] flex flex-col`}>
                <span className="flex-1 min-h-0 w-full flex items-center justify-center p-2.5 bg-[#1A1E26]">
                  <ChannelLogo channel={ch} className="h-full w-full text-xl" />
                </span>
                <span className="block px-3 py-1.5 w-full">
                  <span className="block text-sm font-medium truncate">{ch.name}</span>
                  {prog && <span className="block text-xs text-[#9BA0AB] truncate">{prog.title}</span>}
                </span>
              </button>
            );
          })}
        </Row>
      )}

      {NOW_ROWS.map(({ category, label }) => {
        const list = guideChannels.filter((c) => c.category === category && current.has(c.id)).slice(0, 12);
        if (list.length === 0) return null;
        return (
          <Row key={category} title={label} testId={`home-row-now-${category}`}>
            {list.map((ch) => {
              const prog = current.get(ch.id)!;
              const metrics = computeProgramMetrics(prog, now);
              return (
                <button key={ch.id} type="button" data-tv-card="true" onClick={() => onOpenChannel(ch)} className={`${card} w-[236px] p-3 flex flex-col justify-between`}>
                  <span className="block text-sm font-semibold leading-snug line-clamp-2">{prog.title}</span>
                  <span className="block space-y-1.5">
                    <span className="flex items-center gap-2 text-xs text-[#9BA0AB]">
                      <ChannelLogo channel={ch} className="w-8 h-5 text-[10px]" />
                      <span className="flex-1 min-w-0 truncate">{ch.name}</span>
                      <span className="shrink-0">{metrics.remainingMinutes} min</span>
                    </span>
                    <Progress percent={metrics.progressPercent} />
                  </span>
                </button>
              );
            })}
          </Row>
        );
      })}
    </div>
  );
};
