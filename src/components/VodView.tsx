import React, { useMemo, useState } from 'react';
import { Clapperboard, Film, Loader2, Play, Search, Tv2 } from 'lucide-react';
import type { ReplayItem, SeriesEpisode, VodMovieItem, VodSeriesItem } from '../types/iptv';
import { SPORT_BACKDROPS } from '../data/mediaAssets';

interface VodViewProps {
  movies: VodMovieItem[];
  series: VodSeriesItem[];
  resumeMap: Record<string, number>;
  onPlayVod: (item: ReplayItem) => void;
  onLoadXtreamSeriesEpisodes?: (seriesItem: VodSeriesItem) => Promise<SeriesEpisode[]>;
  onOpenSources: () => void;
}

export const VodView: React.FC<VodViewProps> = ({
  movies,
  series,
  resumeMap,
  onPlayVod,
  onLoadXtreamSeriesEpisodes,
  onOpenSources,
}) => {
  const [tab, setTab] = useState<'movies' | 'series'>('movies');
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Tous');
  const [resumeOnly, setResumeOnly] = useState(false);
  const [expandedSeriesId, setExpandedSeriesId] = useState<string | null>(null);
  const [loadingSeriesId, setLoadingSeriesId] = useState<string | null>(null);
  const [loadedEpisodesMap, setLoadedEpisodesMap] = useState<Record<string, SeriesEpisode[]>>({});

  const categories = useMemo(() => {
    const items = tab === 'movies' ? movies : series;
    const set = new Set(items.map((i) => i.categoryName));
    return ['Tous', ...Array.from(set).sort((a, b) => a.localeCompare(b, 'fr'))];
  }, [tab, movies, series]);

  const inProgressMoviesCount = useMemo(
    () => movies.filter((m) => (resumeMap[`vod-movie-${m.id}`] || 0) > 10).length,
    [movies, resumeMap]
  );

  const filteredMovies = useMemo(() => {
    const q = search.trim().toLowerCase();
    return movies.filter((m) => {
      if (resumeOnly && (resumeMap[`vod-movie-${m.id}`] || 0) <= 10) return false;
      if (selectedCategory !== 'Tous' && m.categoryName !== selectedCategory) return false;
      if (q && !`${m.title} ${m.categoryName} ${m.synopsis}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [movies, search, selectedCategory, resumeOnly, resumeMap]);

  const filteredSeries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return series.filter((s) => {
      if (selectedCategory !== 'Tous' && s.categoryName !== selectedCategory) return false;
      if (q && !`${s.title} ${s.categoryName} ${s.synopsis}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [series, search, selectedCategory]);

  const handlePlayMovie = (movie: VodMovieItem) => {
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
  };

  const handlePlayEpisode = (s: VodSeriesItem, ep: SeriesEpisode) => {
    onPlayVod({
      id: `vod-ep-${s.id}-${ep.id}`,
      channelId: s.sourceId,
      channelName: s.title,
      title: `S${String(ep.seasonNumber).padStart(2, '0')}E${String(ep.episodeNumber).padStart(2, '0')} — ${ep.title}`,
      competition: s.categoryName,
      category: 'Cinéma & Séries',
      country: s.language,
      dateLabel: s.year ? `Série · ${s.year}` : 'Série VOD',
      durationMinutes: ep.durationMinutes,
      streamUrl: ep.streamUrl,
      backdropKey: s.backdropKey,
      quality: '1080p',
    });
  };

  const handleToggleSeries = async (s: VodSeriesItem) => {
    if (expandedSeriesId === s.id) {
      setExpandedSeriesId(null);
      return;
    }
    setExpandedSeriesId(s.id);
    if (s.episodes.length === 0 && !loadedEpisodesMap[s.id] && onLoadXtreamSeriesEpisodes) {
      setLoadingSeriesId(s.id);
      try {
        const eps = await onLoadXtreamSeriesEpisodes(s);
        setLoadedEpisodesMap((prev) => ({ ...prev, [s.id]: eps }));
      } finally {
        setLoadingSeriesId(null);
      }
    }
  };

  return (
    <section aria-label="Catalogue VOD Films et Séries" className="space-y-4">
      <div className="border border-[#DDDCD5] dark:border-[#22252A] bg-white dark:bg-[#111316] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-semibold uppercase tracking-wide text-[#121316] dark:text-[#F3F2EE]">
              VOD — Films &amp; Séries
            </h1>
            <p className="text-xs text-[#5C5F66] dark:text-[#9699A0] mt-0.5">
              Catalogue ouvert prêt à lire + import automatique des bibliothèques Films &amp; Séries de votre compte Xtream Codes.
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenSources}
            className="px-3.5 h-9 border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#16191F] hover:border-[#D9381E] text-xs font-semibold text-[#121316] dark:text-[#F3F2EE] whitespace-nowrap self-start md:self-auto"
          >
            Connecter un catalogue Xtream VOD
          </button>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-2 border-t border-[#ECEAE3] dark:border-[#1E2127]">
          <div className="flex items-center gap-6" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'movies'}
              onClick={() => {
                setTab('movies');
                setSelectedCategory('Tous');
              }}
              className={`relative pb-2 text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
                tab === 'movies'
                  ? 'text-[#121316] dark:text-[#F3F2EE]'
                  : 'text-[#5C5F66] dark:text-[#8E929B]'
              }`}
            >
              <Film className="w-3.5 h-3.5" />
              <span>Films ({movies.length})</span>
              {tab === 'movies' && <span className="absolute bottom-0 inset-x-0 h-[2px] bg-[#D9381E]" />}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={tab === 'series'}
              onClick={() => {
                setTab('series');
                setSelectedCategory('Tous');
              }}
              className={`relative pb-2 text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
                tab === 'series'
                  ? 'text-[#121316] dark:text-[#F3F2EE]'
                  : 'text-[#5C5F66] dark:text-[#8E929B]'
              }`}
            >
              <Tv2 className="w-3.5 h-3.5" />
              <span>Séries ({series.length})</span>
              {tab === 'series' && <span className="absolute bottom-0 inset-x-0 h-[2px] bg-[#D9381E]" />}
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#7E828C] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher un film, une série..."
                className="w-full sm:w-64 h-9 pl-8 pr-3 text-xs border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#0B0C0E] text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E]"
              />
            </div>

            <select
              aria-label="Filtrer par catégorie VOD"
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="h-9 px-2.5 text-xs border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#0B0C0E] text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E]"
            >
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            {tab === 'movies' && inProgressMoviesCount > 0 && (
              <button
                type="button"
                onClick={() => setResumeOnly((v) => !v)}
                aria-pressed={resumeOnly}
                className={`h-9 px-3 border text-xs font-semibold whitespace-nowrap transition-colors ${
                  resumeOnly
                    ? 'border-[#D9381E] bg-[#D9381E] text-white'
                    : 'border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#16191F] text-[#121316] dark:text-[#F3F2EE] hover:border-[#D9381E]'
                }`}
              >
                En cours ({inProgressMoviesCount})
              </button>
            )}
          </div>
        </div>
      </div>

      {tab === 'movies' && (
        filteredMovies.length === 0 ? (
          <div className="border border-[#DDDCD5] dark:border-[#22252A] bg-white dark:bg-[#111316] p-8 text-center space-y-3">
            <p className="text-sm font-medium text-[#121316] dark:text-[#F3F2EE]">
              Aucun film disponible pour cette sélection.
            </p>
            <p className="text-xs text-[#5C5F66] dark:text-[#9699A0]">
              Réinitialisez les filtres ou actualisez votre compte Xtream Codes pour charger vos films VOD.
            </p>
            {(search || selectedCategory !== 'Tous' || resumeOnly) && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setSelectedCategory('Tous');
                  setResumeOnly(false);
                }}
                className="px-4 py-2 bg-[#121316] dark:bg-[#F3F2EE] text-white dark:text-[#08090B] text-xs font-semibold"
              >
                Tout afficher
              </button>
            )}
          </div>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredMovies.map((movie) => {
            const resumeSec = resumeMap[`vod-movie-${movie.id}`] || 0;
            const pct = Math.min(100, Math.round((resumeSec / Math.max(1, movie.durationMinutes * 60)) * 100));
            return (
              <article
                key={movie.id}
                className="border border-[#DDDCD5] dark:border-[#22252A] bg-white dark:bg-[#111316] flex flex-col justify-between overflow-hidden"
              >
                <div>
                  <div className="relative aspect-video bg-black overflow-hidden">
                    <img
                      src={movie.posterUrl || SPORT_BACKDROPS[movie.backdropKey]}
                      alt={movie.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover opacity-80"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
                    <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 text-[10px] font-mono-num uppercase text-white">
                      <span className="px-1.5 py-0.5 bg-black/75 border border-white/20">{movie.quality}</span>
                      {movie.year && <span className="px-1.5 py-0.5 bg-black/75">{movie.year}</span>}
                    </div>
                    {movie.rating && (
                      <span className="absolute top-2.5 right-2.5 px-1.5 py-0.5 bg-[#D9381E] text-white text-[10px] font-mono-num font-semibold">
                        ★ {movie.rating}
                      </span>
                    )}
                    {resumeSec > 5 && (
                      <div className="absolute bottom-0 inset-x-0 h-1 bg-white/25">
                        <div className="h-full bg-[#D9381E]" style={{ width: `${pct}%` }} />
                      </div>
                    )}
                  </div>

                  <div className="p-4 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#5C5F66] dark:text-[#8E929B]">
                      <span className="font-medium truncate">{movie.categoryName}</span>
                      <span className="font-mono-num shrink-0">{movie.durationMinutes} min</span>
                    </div>
                    <h2 className="font-display text-lg font-semibold uppercase tracking-wide text-[#121316] dark:text-[#F3F2EE] line-clamp-1">
                      {movie.title}
                    </h2>
                    <p className="text-xs text-[#5C5F66] dark:text-[#9699A0] line-clamp-2 leading-relaxed">
                      {movie.synopsis}
                    </p>
                  </div>
                </div>

                <div className="px-4 pb-4 pt-2 flex items-center justify-between gap-2 border-t border-[#ECEAE3] dark:border-[#1E2127]">
                  <span className="text-[11px] text-[#7E828C] truncate">{movie.sourceName}</span>
                  <button
                    type="button"
                    onClick={() => handlePlayMovie(movie)}
                    className="px-3.5 h-9 bg-[#121316] dark:bg-[#F3F2EE] text-white dark:text-[#08090B] hover:opacity-90 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>{resumeSec > 10 ? 'Reprendre' : 'Regarder'}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
        )
      )}

      {tab === 'series' && (
        filteredSeries.length === 0 ? (
          <div className="border border-[#DDDCD5] dark:border-[#22252A] bg-white dark:bg-[#111316] p-8 text-center space-y-3">
            <p className="text-sm font-medium text-[#121316] dark:text-[#F3F2EE]">
              Aucune série disponible pour cette sélection.
            </p>
            <p className="text-xs text-[#5C5F66] dark:text-[#9699A0]">
              Connectez ou actualisez votre compte Xtream Codes pour charger votre catalogue de séries.
            </p>
          </div>
        ) : (
        <div className="space-y-3">
          {filteredSeries.map((s) => {
            const isExpanded = expandedSeriesId === s.id;
            const episodes = s.episodes.length > 0 ? s.episodes : loadedEpisodesMap[s.id] || [];
            return (
              <article
                key={s.id}
                className="border border-[#DDDCD5] dark:border-[#22252A] bg-white dark:bg-[#111316]"
              >
                <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-4 min-w-0">
                    <div className="w-24 aspect-video bg-black shrink-0 overflow-hidden border border-[#DDDCD5] dark:border-[#22252A]">
                      <img
                        src={s.posterUrl || SPORT_BACKDROPS[s.backdropKey]}
                        alt={s.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#5C5F66] dark:text-[#8E929B]">
                        <span className="font-semibold text-[#D9381E]">{s.categoryName}</span>
                        {s.year && <span className="font-mono-num">· {s.year}</span>}
                        {s.rating && <span className="font-mono-num">· ★ {s.rating}</span>}
                        <span>· {s.sourceName}</span>
                      </div>
                      <h2 className="font-display text-xl font-semibold uppercase tracking-wide text-[#121316] dark:text-[#F3F2EE] truncate">
                        {s.title}
                      </h2>
                      <p className="text-xs text-[#5C5F66] dark:text-[#9699A0] line-clamp-2">
                        {s.synopsis}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleToggleSeries(s)}
                    className="px-4 h-9 bg-[#121316] dark:bg-[#F3F2EE] text-white dark:text-[#08090B] text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 self-start sm:self-center"
                  >
                    <Clapperboard className="w-3.5 h-3.5" />
                    <span>{isExpanded ? 'Masquer épisodes' : `Voir épisodes (${episodes.length || 'Xtream'})`}</span>
                  </button>
                </div>

                {isExpanded && (
                  <div className="border-t border-[#ECEAE3] dark:border-[#1E2127] bg-[#FAF9F6] dark:bg-[#0B0C0E] divide-y divide-[#ECEAE3] dark:divide-[#1D2026]">
                    {loadingSeriesId === s.id ? (
                      <div className="p-4 text-xs text-[#5C5F66] dark:text-[#8E929B] flex items-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin text-[#D9381E]" />
                        Chargement des saisons et épisodes depuis le serveur Xtream...
                      </div>
                    ) : episodes.length === 0 ? (
                      <div className="p-4 text-xs text-[#5C5F66] dark:text-[#8E929B]">
                        Aucun épisode disponible pour cette série.
                      </div>
                    ) : (
                      episodes.map((ep) => {
                        const epResumeSec = resumeMap[`vod-ep-${s.id}-${ep.id}`] || 0;
                        const epPct = Math.min(
                          100,
                          Math.round((epResumeSec / Math.max(1, ep.durationMinutes * 60)) * 100)
                        );
                        return (
                        <div
                          key={ep.id}
                          className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#F3F2EE] dark:hover:bg-[#14171D] transition-colors"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-[#121316] dark:text-[#F3F2EE] truncate">
                              <span className="font-mono-num text-[#D9381E] mr-2">
                                S{String(ep.seasonNumber).padStart(2, '0')}E{String(ep.episodeNumber).padStart(2, '0')}
                              </span>
                              {ep.title}
                            </p>
                            {ep.synopsis && (
                              <p className="text-[11px] text-[#5C5F66] dark:text-[#8E929B] truncate mt-0.5">
                                {ep.synopsis}
                              </p>
                            )}
                            {epResumeSec > 10 && (
                              <div className="mt-1.5 flex items-center gap-2 max-w-[200px]">
                                <div className="flex-1 h-1 bg-[#DDDCD5] dark:bg-[#25282E]">
                                  <div className="h-full bg-[#D9381E]" style={{ width: `${epPct}%` }} />
                                </div>
                                <span className="text-[10px] font-mono-num text-[#D9381E]">{epPct}%</span>
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            <span className="text-[11px] font-mono-num text-[#7E828C]">
                              {ep.durationMinutes} min
                            </span>
                            <button
                              type="button"
                              onClick={() => handlePlayEpisode(s, ep)}
                              className="px-3 h-8 border border-[#121316] dark:border-[#F3F2EE] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#121316] hover:text-white dark:hover:bg-[#F3F2EE] dark:hover:text-[#08090B] transition-colors whitespace-nowrap"
                            >
                              <Play className="w-3 h-3 fill-current" />
                              {epResumeSec > 10 ? 'Reprendre' : 'Lire'}
                            </button>
                          </div>
                        </div>
                        );
                      })
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
        )
      )}
    </section>
  );
};
