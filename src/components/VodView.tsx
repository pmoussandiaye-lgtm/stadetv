import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Play, Search, X } from 'lucide-react';
import type { ReplayItem, SeriesEpisode, VodMovieItem, VodSeriesItem } from '../types/iptv';
import { SPORT_BACKDROPS } from '../data/mediaAssets';
import { useGrowingCount, useTvLocalDialog } from '../utils/tvLocalDialog';

interface VodViewProps {
  movies: VodMovieItem[];
  series: VodSeriesItem[];
  tab: 'movies' | 'series';
  onChangeTab: (tab: 'movies' | 'series') => void;
  resumeMap: Record<string, number>;
  onPlayVod: (item: ReplayItem) => void;
  onLoadXtreamSeriesEpisodes?: (seriesItem: VodSeriesItem) => Promise<SeriesEpisode[]>;
  onOpenSources: () => void;
}

const ALL = 'Tous';
const RESUME = '__RESUME__';
/** Where the viewer was, so Back from a film returns to the same poster. */
let lastPlace = { tab: '', category: ALL, id: '' };
const episodeCode = (ep: SeriesEpisode) =>
  `S${String(ep.seasonNumber).padStart(2, '0')}E${String(ep.episodeNumber).padStart(2, '0')}`;

/** Films and series: categories on the left, posters on the right, everything reachable with the remote. */
export const VodView: React.FC<VodViewProps> = ({
  movies,
  series,
  tab,
  onChangeTab,
  resumeMap,
  onPlayVod,
  onLoadXtreamSeriesEpisodes,
  onOpenSources,
}) => {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState(() => (lastPlace.tab === tab ? lastPlace.category : ALL));
  const [openSeries, setOpenSeries] = useState<VodSeriesItem | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadedEpisodes, setLoadedEpisodes] = useState<Record<string, SeriesEpisode[]>>({});

  useTvLocalDialog(openSeries !== null, () => setOpenSeries(null));

  // The remote needs a starting point: the first poster, or the Films/Series tab when there is none
  const rootRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      const root = rootRef.current;
      if (!root || root.contains(document.activeElement)) return;
      (root.querySelector<HTMLElement>('[data-vod-last="true"]') ||
        root.querySelector<HTMLElement>('[data-testid="vod-card"]') || root.querySelector<HTMLElement>('[role="tab"]'))?.focus();
    });
    return () => window.cancelAnimationFrame(id);
  }, []);

  const items: Array<VodMovieItem | VodSeriesItem> = tab === 'movies' ? movies : series;
  const resumeOf = (id: string) => resumeMap[`vod-movie-${id}`] || 0;
  const resumeCount = useMemo(
    () => (tab === 'movies' ? movies.filter((m) => (resumeMap[`vod-movie-${m.id}`] || 0) > 10).length : 0),
    [tab, movies, resumeMap]
  );

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const i of items) counts.set(i.categoryName, (counts.get(i.categoryName) || 0) + 1);
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0], 'fr'));
  }, [items]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((i) => {
      if (category === RESUME) {
        if ((resumeMap[`vod-movie-${i.id}`] || 0) <= 10) return false;
      } else if (category !== ALL && i.categoryName !== category) return false;
      return !q || i.title.toLowerCase().includes(q);
    });
  }, [items, search, category, resumeMap]);

  const [count, reach] = useGrowingCount(shown.length, `${tab}|${category}|${search}`, 60, shown.findIndex((i) => i.id === lastPlace.id) + 20);

  const playMovie = (movie: VodMovieItem) =>
    onPlayVod({
      id: `vod-movie-${movie.id}`,
      channelId: movie.sourceId,
      channelName: movie.sourceName,
      title: movie.title,
      competition: movie.categoryName,
      category: 'Cinéma & Séries',
      country: movie.language,
      dateLabel: movie.year ? `VOD · ${movie.year}` : 'VOD Film',
      durationMinutes: movie.durationMinutes,
      scoreSummary: movie.rating ? `Note ${movie.rating}/10` : undefined,
      streamUrl: movie.streamUrl,
      backdropKey: movie.backdropKey,
      quality: movie.quality,
    });

  const playEpisode = (s: VodSeriesItem, ep: SeriesEpisode) =>
    onPlayVod({
      id: `vod-ep-${s.id}-${ep.id}`,
      channelId: s.sourceId,
      channelName: s.title,
      title: `${episodeCode(ep)} — ${ep.title}`,
      competition: s.categoryName,
      category: 'Cinéma & Séries',
      country: s.language,
      dateLabel: s.year ? `Série · ${s.year}` : 'Série VOD',
      durationMinutes: ep.durationMinutes,
      streamUrl: ep.streamUrl,
      backdropKey: s.backdropKey,
      quality: '1080p',
    });

  const openSeriesDialog = async (s: VodSeriesItem) => {
    setOpenSeries(s);
    if (s.episodes.length > 0 || loadedEpisodes[s.id] || !onLoadXtreamSeriesEpisodes) return;
    setLoading(true);
    try {
      const eps = await onLoadXtreamSeriesEpisodes(s);
      if (eps.length > 0) setLoadedEpisodes((prev) => ({ ...prev, [s.id]: eps }));
    } finally {
      setLoading(false);
    }
  };

  const episodes = openSeries ? (openSeries.episodes.length > 0 ? openSeries.episodes : loadedEpisodes[openSeries.id] || []) : [];
  const categoryButton = (value: string, label: string, n: number) => (
    <button
      key={value}
      type="button"
      aria-pressed={category === value}
      onClick={() => setCategory(value)}
      className={`w-full min-h-[44px] shrink-0 px-3 text-left text-sm font-medium flex items-center justify-between gap-2 ${
        category === value ? 'bg-[#D9381E] text-white' : 'text-[#C8CBD2] hover:bg-[#1A1E26]'
      }`}
    >
      <span className="truncate">{label}</span>
      <span className="text-xs font-mono-num opacity-80">{n}</span>
    </button>
  );

  return (
    <section ref={rootRef} aria-label="Films et séries" className="h-full w-full flex flex-col sm:flex-row gap-2 sm:gap-3 px-2 sm:px-3 pb-3 pt-2">
      <aside className="sm:w-[210px] max-h-[26%] sm:max-h-none shrink-0 flex flex-col gap-2 min-h-0">
        <div role="tablist" className="grid grid-cols-2 gap-1 shrink-0">
          {(['movies', 'series'] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => {
                onChangeTab(t);
                setCategory(ALL);
              }}
              className={`h-11 text-sm font-semibold ${tab === t ? 'bg-[#F3F2EE] text-[#08090B]' : 'bg-[#12151B] text-[#B5B9C2]'}`}
            >
              {t === 'movies' ? 'Films' : 'Séries'}
            </button>
          ))}
        </div>
        <div data-tv-column className="flex-1 min-h-0 overflow-y-auto thin-scrollbar bg-[#0E1116]">
          {categoryButton(ALL, tab === 'movies' ? 'Tous les films' : 'Toutes les séries', items.length)}
          {resumeCount > 0 && categoryButton(RESUME, 'Reprendre', resumeCount)}
          {categories.map(([name, n]) => categoryButton(name, name, n))}
        </div>
      </aside>

      <div className="flex-1 min-w-0 min-h-0 flex flex-col gap-2">
        <div className="relative shrink-0">
          <Search aria-hidden="true" className="w-4 h-4 text-[#7E828C] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            aria-label={tab === 'movies' ? 'Rechercher un film' : 'Rechercher une série'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tab === 'movies' ? 'Rechercher un film' : 'Rechercher une série'}
            className="w-full h-11 pl-10 pr-3 text-sm bg-[#12151B] text-[#F3F2EE] placeholder:text-[#7E828C] focus:outline-none"
          />
        </div>

        <div data-tv-column className="flex-1 min-h-0 overflow-y-auto thin-scrollbar p-1" onScroll={(e) => {
          const el = e.currentTarget;
          if (el.scrollTop + el.clientHeight > el.scrollHeight - 600) reach(count);
        }}>
          {shown.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center gap-4 text-center">
              <p className="text-base text-[#C8CBD2]">
                {items.length === 0
                  ? tab === 'movies'
                    ? 'Aucun film dans cette source.'
                    : 'Aucune série dans cette source.'
                  : 'Aucun résultat pour cette recherche.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  if (items.length === 0) return onOpenSources();
                  setSearch('');
                  setCategory(ALL);
                }}
                className="h-11 px-5 bg-[#D9381E] text-white text-sm font-semibold"
              >
                {items.length === 0 ? 'Ajouter une source' : 'Tout afficher'}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-[repeat(auto-fill,minmax(120px,1fr))] lg:grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3">
              {shown.slice(0, count).map((item, idx) => {
                const isMovie = tab === 'movies';
                const seen = isMovie ? resumeOf(item.id) : 0;
                const pct = isMovie
                  ? Math.min(100, Math.round((seen / Math.max(1, (item as VodMovieItem).durationMinutes * 60)) * 100))
                  : 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-tv-card="true"
                    data-testid="vod-card"
                    data-vod-last={lastPlace.tab === tab && lastPlace.id === item.id ? 'true' : undefined}
                    onFocus={() => reach(idx)}
                    onClick={() => {
                      lastPlace = { tab, category, id: item.id };
                      if (isMovie) playMovie(item as VodMovieItem);
                      else void openSeriesDialog(item as VodSeriesItem);
                    }}
                    className="text-left bg-[#12151B] flex flex-col"
                  >
                    <span className="relative block w-full aspect-[2/3] bg-[#1A1E26] overflow-hidden">
                      <img
                        src={item.posterUrl || SPORT_BACKDROPS[item.backdropKey]}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          e.currentTarget.style.visibility = 'hidden';
                        }}
                        className={`w-full h-full object-cover ${item.posterUrl ? '' : 'opacity-40'}`}
                      />
                      {item.rating && Number(item.rating) > 0 && (
                        <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 bg-black/75 text-white text-xs font-mono-num">
                          ★ {Number(item.rating).toFixed(1)}
                        </span>
                      )}
                      {seen > 10 && (
                        <span className="absolute bottom-0 inset-x-0 h-1.5 bg-white/25">
                          <span className="block h-full bg-[#D9381E]" style={{ width: `${pct}%` }} />
                        </span>
                      )}
                    </span>
                    <span className="block px-2 py-2 text-sm font-medium leading-snug line-clamp-2 min-h-[52px] text-[#EAECEF]">{item.title}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {openSeries && (
        <div
          role="dialog"
          aria-label={openSeries.title}
          data-local-dialog="true"
          className="fixed inset-0 z-50 bg-[#0A0C0F] px-4 sm:px-[5vw] py-5 sm:py-[4.5vh] flex flex-col gap-3"
        >
          <div className="flex items-start justify-between gap-4 shrink-0">
            <div className="min-w-0">
              <h2 className="font-display text-2xl font-semibold truncate">{openSeries.title}</h2>
              <p className="text-sm text-[#9BA0AB] line-clamp-2 mt-1 max-w-3xl">{openSeries.synopsis}</p>
            </div>
            <button type="button" aria-label="Fermer" onClick={() => setOpenSeries(null)} className="w-11 h-11 shrink-0 inline-flex items-center justify-center bg-[#171B22]">
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto thin-scrollbar space-y-1.5 p-1">
            {loading && (
              <p className="p-4 text-sm text-[#C8CBD2] flex items-center gap-2">
                <Loader2 className="w-5 h-5 animate-spin text-[#FF5A36]" /> Chargement des épisodes…
              </p>
            )}
            {!loading && episodes.length === 0 && (
              <p className="p-4 text-sm text-[#C8CBD2]">
                Épisodes introuvables. Actualisez votre abonnement depuis l’accueil, puis réessayez.
              </p>
            )}
            {episodes.map((ep) => {
              const seen = resumeMap[`vod-ep-${openSeries.id}-${ep.id}`] || 0;
              return (
                <button
                  key={ep.id}
                  type="button"
                  data-testid="vod-episode"
                  onClick={() => playEpisode(openSeries, ep)}
                  className="w-full min-h-[52px] px-4 py-2 bg-[#12151B] hover:bg-[#1A1E26] text-left flex items-center gap-4"
                >
                  <Play className="w-4 h-4 fill-current text-[#FF5A36] shrink-0" />
                  <span className="font-mono-num text-sm text-[#9BA0AB] shrink-0">{episodeCode(ep)}</span>
                  <span className="flex-1 min-w-0 truncate text-sm font-medium">{ep.title}</span>
                  <span className="text-sm text-[#9BA0AB] shrink-0">{seen > 10 ? 'Reprendre' : `${ep.durationMinutes} min`}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
