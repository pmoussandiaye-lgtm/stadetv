export type TvCategory =
  | 'Tous'
  | 'Sport'
  | 'Actualités'
  | 'Cinéma & Séries'
  | 'Documentaires'
  | 'Divertissement'
  | 'Musique'
  | 'Jeunesse'
  | 'Islamique';

export type SportCategory =
  | 'Tous'
  | 'Football'
  | 'Basketball'
  | 'Tennis'
  | 'Sports Mécaniques'
  | 'Combat'
  | 'Cyclisme'
  | 'Multisports'
  | 'Extrême & Glisse';

export type StreamVerificationStatus = 'verified' | 'checking' | 'offline' | 'untested';

export type SourceType = 'builtin' | 'm3u-url' | 'm3u-paste' | 'xtream' | 'iptv-org';

export interface SportsChannel {
  id: string;
  number?: number;
  name: string;
  shortCode: string;
  country: string;
  countryCode: string;
  category: Exclude<TvCategory, 'Tous'>;
  sport?: Exclude<SportCategory, 'Tous'>;
  streamUrl: string;
  fallbackStreamUrl?: string;
  logoUrl?: string;
  backdropKey: 'football' | 'basketball' | 'motorsport' | 'tennis';
  quality: '4K' | '1080p' | '720p' | 'HD';
  language: string;
  isFreePublic: boolean;
  catchupDays: number;
  catchupTemplate?: string;
  tvgId?: string;
  groupTitle?: string;
  sourceId: string;
  sourceName: string;
  status: StreamVerificationStatus;
  latencyMs?: number;
  lastCheckedAt?: string;
  description: string;
}

export interface EpgProgram {
  id: string;
  channelId: string;
  title: string;
  competition: string;
  category: Exclude<TvCategory, 'Tous'>;
  sport?: Exclude<SportCategory, 'Tous'>;
  description: string;
  startIso: string;
  endIso: string;
  isLiveEvent: boolean;
  hasReplay: boolean;
  replayStreamUrl?: string;
}

export interface ReplayItem {
  id: string;
  channelId: string;
  channelName: string;
  title: string;
  competition: string;
  category: Exclude<TvCategory, 'Tous'>;
  sport?: Exclude<SportCategory, 'Tous'>;
  country: string;
  dateLabel: string;
  durationMinutes: number;
  scoreSummary?: string;
  streamUrl: string;
  backdropKey: 'football' | 'basketball' | 'motorsport' | 'tennis';
  quality: string;
}

export interface VodMovieItem {
  id: string;
  title: string;
  categoryName: string;
  year?: string;
  durationMinutes: number;
  rating?: string;
  quality: string;
  language: string;
  synopsis: string;
  streamUrl: string;
  posterUrl?: string;
  backdropKey: 'football' | 'basketball' | 'motorsport' | 'tennis';
  sourceId: string;
  sourceName: string;
  isFreePublic?: boolean;
}

export interface SeriesEpisode {
  id: string;
  seasonNumber: number;
  episodeNumber: number;
  title: string;
  durationMinutes: number;
  streamUrl: string;
  synopsis?: string;
}

export interface VodSeriesItem {
  id: string;
  seriesId?: number;
  title: string;
  categoryName: string;
  year?: string;
  rating?: string;
  language: string;
  synopsis: string;
  posterUrl?: string;
  backdropKey: 'football' | 'basketball' | 'motorsport' | 'tennis';
  sourceId: string;
  sourceName: string;
  isFreePublic?: boolean;
  episodes: SeriesEpisode[];
  xtreamSourceId?: string;
}

export interface LiveMatchScore {
  id: string;
  sport: Exclude<SportCategory, 'Tous'>;
  league: string;
  country: string;
  homeTeam: string;
  awayTeam: string;
  homeScore: string;
  awayScore: string;
  status: 'live' | 'upcoming' | 'finished';
  clock: string;
  startTimeIso: string;
  channelId?: string;
  channelName?: string;
  venue?: string;
  isRealApiData?: boolean;
}

export interface MatchAlert {
  id: string;
  targetId: string;
  kind: 'match' | 'epg';
  title: string;
  subtitle: string;
  startTimeIso: string;
  channelId?: string;
  createdAt: string;
  triggered?: boolean;
}

export interface FavoriteFolder {
  id: string;
  name: string;
  channelIds: string[];
}

export interface PlaylistSource {
  id: string;
  name: string;
  type: SourceType;
  url?: string;
  xtreamServer?: string;
  xtreamUsername?: string;
  xtreamStatus?: string;
  xtreamExpDate?: string | null;
  xtreamMaxConnections?: string | null;
  xtreamVodCount?: number;
  xtreamSeriesCount?: number;
  channelCount: number;
  addedAt: string;
  lastSyncAt: string;
  status: 'active' | 'error';
}

export type ParentalLockTarget =
  | Exclude<TvCategory, 'Tous'>
  | 'VOD'
  | 'Sources M3U';

export interface ParentalConfig {
  enabled: boolean;
  pinHash: string;
  lockedCategories: ParentalLockTarget[];
  lockedChannelIds: string[];
}

export type ThemeMode = 'auto' | 'dark' | 'light';

export type CatalogMode = 'all' | 'xtream_only';

export type AutoLaunchMode = 'ask' | 'all' | 'xtream_only';

export type AppSection =
  | 'live'
  | 'multiview'
  | 'vod'
  | 'epg'
  | 'replay'
  | 'scores'
  | 'favorites'
  | 'sources';
