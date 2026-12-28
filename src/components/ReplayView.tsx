import React, { useMemo, useState } from 'react';
import { Clock, Play, RotateCcw } from 'lucide-react';
import type { ReplayItem, TvCategory } from '../types/iptv';
import { SPORT_BACKDROPS } from '../data/mediaAssets';

interface ReplayViewProps {
  replays: ReplayItem[];
  resumeMap: Record<string, number>;
  onPlayReplay: (item: ReplayItem) => void;
}

export const ReplayView: React.FC<ReplayViewProps> = ({ replays, resumeMap, onPlayReplay }) => {
  const [selectedCategory, setSelectedCategory] = useState<TvCategory>('Tous');

  const categories = useMemo<TvCategory[]>(() => {
    const present = Array.from(new Set(replays.map((r) => r.category)));
    return ['Tous', ...present];
  }, [replays]);

  const filtered = useMemo(() => {
    if (selectedCategory === 'Tous') return replays;
    return replays.filter((r) => r.category === selectedCategory);
  }, [replays, selectedCategory]);

  return (
    <div className="space-y-5">
      {/* Header + Dedicated Full-Width Category Bar */}
      <div className="space-y-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold uppercase tracking-wide text-[#121316] dark:text-[#F3F2EE]">
            Replay &amp; Programmes à la Demande
          </h1>
          <p className="text-xs sm:text-sm text-[#5C5F66] dark:text-[#8E929B] mt-1">
            Revivez matchs complets, éditions spéciales et documentaires avec reprise automatique de lecture.
          </p>
        </div>

        <div
          className="flex items-center gap-5 overflow-x-auto thin-scrollbar border-b border-[#DDDCD5] dark:border-[#22252A]"
          role="tablist"
          aria-label="Filtrer les replays par catégorie"
        >
          {categories.map((cat) => {
            const active = selectedCategory === cat;
            const count = cat === 'Tous' ? replays.length : replays.filter((r) => r.category === cat).length;
            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedCategory(cat)}
                className={`relative pb-2.5 pt-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 inline-flex items-baseline gap-1.5 ${
                  active
                    ? 'text-[#121316] dark:text-[#F3F2EE] font-semibold'
                    : 'text-[#5C5F66] dark:text-[#8E929B] hover:text-[#121316] dark:hover:text-[#F3F2EE]'
                }`}
              >
                <span>{cat}</span>
                <span className="text-[10px] font-mono-num opacity-70">{count}</span>
                {active && <span aria-hidden="true" className="absolute bottom-0 inset-x-0 h-0.5 bg-[#D9381E]" />}
              </button>
            );
          })}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="p-10 text-center border border-[#DDDCD5] dark:border-[#22252A] bg-white dark:bg-[#111316]">
          <p className="text-sm text-[#5C5F66] dark:text-[#8E929B]">Aucun replay disponible dans cette catégorie.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filtered.map((item) => {
            const watchedSecs = resumeMap[item.id] || 0;
            const totalSecs = item.durationMinutes * 60;
            const pct = watchedSecs > 10 ? Math.min(96, Math.round((watchedSecs / totalSecs) * 100)) : 0;

            return (
              <article
                key={item.id}
                className="flex flex-col border border-[#DDDCD5] dark:border-[#22252A] bg-white dark:bg-[#111316] group"
              >
                <div className="relative aspect-video bg-[#08090B] overflow-hidden">
                  <img
                    src={SPORT_BACKDROPS[item.backdropKey]}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />

                  <div className="absolute bottom-3 left-3.5 right-3.5 flex items-end justify-between gap-2 text-white">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-white/80 truncate">
                        {item.channelName} · {item.competition}
                      </p>
                      <p className="text-xs font-mono-num text-white/95 mt-0.5 inline-flex items-center gap-1.5">
                        <Clock className="w-3 h-3" />
                        {item.durationMinutes} min · {item.quality}
                      </p>
                    </div>
                    {item.scoreSummary && (
                      <span className="text-xs font-mono-num font-semibold text-white shrink-0">
                        {item.scoreSummary}
                      </span>
                    )}
                  </div>

                  {pct > 0 && (
                    <div className="absolute bottom-0 inset-x-0 h-1 bg-white/25">
                      <div className="h-full bg-[#D9381E]" style={{ width: `${pct}%` }} />
                    </div>
                  )}
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-[11px] font-mono-num uppercase tracking-wider text-[#5C5F66] dark:text-[#8E929B]">
                      {item.category}
                      {item.sport ? ` · ${item.sport}` : ''} · {item.country}
                    </div>
                    <h2 className="font-display text-lg font-semibold uppercase tracking-wide leading-snug text-[#121316] dark:text-[#F3F2EE]">
                      {item.title}
                    </h2>
                    <p className="text-xs text-[#5C5F66] dark:text-[#8E929B]">{item.dateLabel}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onPlayReplay(item)}
                    className="w-full min-h-[42px] px-4 py-2 bg-[#121316] dark:bg-[#F3F2EE] hover:bg-[#2A2D34] dark:hover:bg-[#E2E0D8] text-white dark:text-[#08090B] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    {pct > 0 ? <RotateCcw className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                    {pct > 0 ? `Reprendre le Replay (${pct}%)` : 'Lancer le Replay'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
