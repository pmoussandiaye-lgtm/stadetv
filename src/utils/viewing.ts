import type { FavoriteFolder, ReplayItem, SeriesEpisode, SportsChannel, VodMovieItem, VodSeriesItem } from '../types/iptv';

/** What the home screen needs to propose something at once: unfinished films, favourite channels, one space per person. */

export interface PlayMeta {
  /** One entry per film, or per series whatever the episode */
  key: string;
  posterUrl?: string;
  /** Episodes that follow, in order */
  next: ReplayItem[];
}

export interface WatchedItem extends PlayMeta {
  item: ReplayItem;
  seconds: number;
  duration: number;
}

export type ChannelMinutes = Record<string, number>;

export interface ViewerProfile {
  id: string;
  name: string;
  kids: boolean;
}

export const MAIN_PROFILE_ID = 'main';
export const MAX_PROFILES = 6;
export const DEFAULT_PROFILES: ViewerProfile[] = [{ id: MAIN_PROFILE_ID, name: 'Principal', kids: false }];
export const EMPTY_FOLDERS: FavoriteFolder[] = [{ id: 'default', name: 'Mes Favoris', channelIds: [] }];
/** Channels the app used to put in "Mes Favoris" by itself: favourites are only what the viewer starred. */
const OLD_PRESET = ['cbs-golazo-us', 'a2i-tv-sn', 'gms-tv-sn', 'africa24-sport-fr', 'france24-fr', 'cine-action-pluto-fr', 'real-madrid-tv-es'];
export const withoutPresetFavorites = (folders: FavoriteFolder[]): FavoriteFolder[] =>
  folders.map((f) =>
    f.id === 'default' && OLD_PRESET.every((id) => f.channelIds.includes(id))
      ? { ...f, channelIds: f.channelIds.filter((id) => !OLD_PRESET.includes(id)) }
      : f
  );
const MAX_WATCHED = 12;
const MAX_NEXT_SAVED = 20;

/** The main profile keeps the original keys, so nothing saved before profiles existed is lost. */
export const profileKey = (key: string, profileId: string): string =>
  profileId === MAIN_PROFILE_ID ? key : `${key}__${profileId}`;

export const isFinished = (seconds: number, duration: number): boolean => duration > 0 && seconds / duration >= 0.95;

export const episodeCode = (ep: SeriesEpisode): string =>
  `S${String(ep.seasonNumber).padStart(2, '0')}E${String(ep.episodeNumber).padStart(2, '0')}`;

export function movieToReplay(movie: VodMovieItem): { item: ReplayItem; meta: PlayMeta } {
  const id = `vod-movie-${movie.id}`;
  return {
    item: {
      id,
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
    },
    meta: { key: id, posterUrl: movie.posterUrl, next: [] },
  };
}

export function episodeToReplay(series: VodSeriesItem, episodes: SeriesEpisode[], episode: SeriesEpisode): { item: ReplayItem; meta: PlayMeta } {
  const toItem = (ep: SeriesEpisode): ReplayItem => ({
    id: `vod-ep-${series.id}-${ep.id}`,
    channelId: series.sourceId,
    channelName: series.title,
    title: `${episodeCode(ep)} — ${ep.title}`,
    competition: series.categoryName,
    category: 'Cinéma & Séries',
    country: series.language,
    dateLabel: series.year ? `Série · ${series.year}` : 'Série VOD',
    durationMinutes: ep.durationMinutes,
    streamUrl: ep.streamUrl,
    backdropKey: series.backdropKey,
    quality: '1080p',
  });
  const ordered = [...episodes].sort((a, b) => a.seasonNumber - b.seasonNumber || a.episodeNumber - b.episodeNumber);
  return {
    item: toItem(episode),
    meta: {
      key: `series-${series.id}`,
      posterUrl: series.posterUrl,
      next: ordered.slice(ordered.findIndex((e) => e.id === episode.id) + 1).map(toItem),
    },
  };
}

export function startWatching(list: WatchedItem[], item: ReplayItem, meta: PlayMeta): WatchedItem[] {
  const known = list.find((w) => w.key === meta.key && w.item.id === item.id);
  const entry: WatchedItem = {
    ...meta,
    next: meta.next.slice(0, MAX_NEXT_SAVED),
    item,
    seconds: known?.seconds || 0,
    duration: known?.duration || item.durationMinutes * 60,
  };
  return [entry, ...list.filter((w) => w.key !== meta.key)].slice(0, MAX_WATCHED);
}

/** A finished film leaves the list; a finished episode gives its place to the next one. */
export function saveWatched(list: WatchedItem[], itemId: string, seconds: number, duration: number): WatchedItem[] {
  const index = list.findIndex((w) => w.item.id === itemId);
  if (index < 0) return list;
  const entry = list[index];
  const total = duration > 0 ? duration : entry.duration;
  const copy = [...list];
  if (!isFinished(seconds, total)) {
    copy[index] = { ...entry, seconds, duration: total };
  } else if (entry.next.length > 0) {
    const [item, ...next] = entry.next;
    copy[index] = { ...entry, item, next, seconds: 0, duration: item.durationMinutes * 60 };
  } else {
    copy.splice(index, 1);
  }
  return copy;
}

/** Most watched channels first, then the last ones opened. */
export function topChannels(minutes: ChannelMinutes, recentIds: string[], channels: SportsChannel[], max = 12): SportsChannel[] {
  const watched = Object.keys(minutes).sort((a, b) => minutes[b] - minutes[a]);
  const byId = new Map(channels.map((c) => [c.id, c]));
  return [...new Set([...watched, ...recentIds])]
    .map((id) => byId.get(id))
    .filter((c): c is SportsChannel => Boolean(c))
    .slice(0, max);
}

/** Channels worth asking the guide about: the viewer's own first, then a few of each kind. */
export function pickGuideCandidates(own: SportsChannel[], channels: SportsChannel[], max = 48): SportsChannel[] {
  const picked = new Map(own.slice(0, 18).map((c) => [c.id, c]));
  for (const category of ['Sport', 'Cinéma & Séries', 'Actualités', 'Jeunesse', 'Documentaires']) {
    channels
      .filter((c) => c.category === category && !picked.has(c.id))
      .slice(0, 8)
      .forEach((c) => picked.set(c.id, c));
  }
  return [...picked.values()].slice(0, max);
}

export const isKidsChannel = (c: Pick<SportsChannel, 'category'>): boolean => c.category === 'Jeunesse';

export function isKidsVodCategory(name: string): boolean {
  const n = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (/adult|xxx|horreur|horror|(^|\D)1[68]\s*\+|\+\s*1[68]/.test(n)) return false;
  return /enfant|\bkids?\b|jeunesse|junior|dessins? anime|famille|\bfamily\b|children|cartoon/.test(n);
}
