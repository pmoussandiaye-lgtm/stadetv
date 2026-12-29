import type {
  AppSection,
  AutoLaunchMode,
  CatalogMode,
  ParentalConfig,
  ParentalLockTarget,
  PlaylistSource,
  SportsChannel,
  VodMovieItem,
  VodSeriesItem,
} from '../types/iptv.ts';

const PIN_SALT = 'stadetv-pro-parental-v1:';

export function resolveChannelByZapDigits(
  channels: SportsChannel[],
  digits: string
): SportsChannel | null {
  const cleaned = digits.replace(/\D/g, '');
  if (!cleaned) return null;
  const num = Number.parseInt(cleaned, 10);
  if (!Number.isFinite(num) || num <= 0) return null;
  return channels.find((c, idx) => (c.number ?? idx + 1) === num) || null;
}

export function pushRecentChannelId(
  currentIds: string[],
  channelId: string,
  maxItems = 10
): string[] {
  if (!channelId) return currentIds;
  const filtered = currentIds.filter((id) => id !== channelId);
  return [channelId, ...filtered].slice(0, Math.max(1, maxItems));
}

export function isValidFourDigitPin(pin: string): boolean {
  return /^\d{4}$/.test(pin);
}

export async function hashParentalPin(pin: string): Promise<string> {
  if (!isValidFourDigitPin(pin)) {
    throw new Error('Le code PIN doit contenir exactement 4 chiffres.');
  }
  const data = new TextEncoder().encode(`${PIN_SALT}${pin}`);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function verifyParentalPin(pin: string, expectedHash: string): Promise<boolean> {
  if (!isValidFourDigitPin(pin) || !expectedHash) return false;
  const computed = await hashParentalPin(pin);
  if (computed.length !== expectedHash.length) return false;
  let diff = 0;
  for (let i = 0; i < computed.length; i += 1) {
    diff |= computed.charCodeAt(i) ^ expectedHash.charCodeAt(i);
  }
  return diff === 0;
}

export function isChannelParentallyLocked(
  channel: Pick<SportsChannel, 'id' | 'category'>,
  config: ParentalConfig,
  sessionUnlocked: boolean
): boolean {
  if (!config.enabled || !config.pinHash || sessionUnlocked) return false;
  if (config.lockedChannelIds.includes(channel.id)) return true;
  return config.lockedCategories.includes(channel.category);
}

export function isScopeParentallyLocked(
  scope: ParentalLockTarget,
  config: ParentalConfig,
  sessionUnlocked: boolean
): boolean {
  if (!config.enabled || !config.pinHash || sessionUnlocked) return false;
  return config.lockedCategories.includes(scope);
}

export function buildXtreamVodStreamUrl(
  creds: { serverUrl: string; username: string; password: string },
  streamId: number | string,
  containerExtension = 'mp4'
): string {
  const base = creds.serverUrl.trim().replace(/\/+$/, '');
  const normalizedBase = /^https?:\/\//i.test(base) ? base : `http://${base}`;
  const ext = (containerExtension || 'mp4').replace(/^\.+/, '');
  return `${normalizedBase}/movie/${encodeURIComponent(creds.username)}/${encodeURIComponent(creds.password)}/${encodeURIComponent(String(streamId))}.${encodeURIComponent(ext)}`;
}

export function buildXtreamSeriesEpisodeUrl(
  creds: { serverUrl: string; username: string; password: string },
  episodeId: number | string,
  containerExtension = 'mp4'
): string {
  const base = creds.serverUrl.trim().replace(/\/+$/, '');
  const normalizedBase = /^https?:\/\//i.test(base) ? base : `http://${base}`;
  const ext = (containerExtension || 'mp4').replace(/^\.+/, '');
  return `${normalizedBase}/series/${encodeURIComponent(creds.username)}/${encodeURIComponent(creds.password)}/${encodeURIComponent(String(episodeId))}.${encodeURIComponent(ext)}`;
}

export function selectCatalogChannels(
  builtinChannels: SportsChannel[],
  customChannels: SportsChannel[],
  sources: PlaylistSource[],
  mode: CatalogMode,
  activeXtreamSourceId: string | null
): SportsChannel[] {
  if (mode === 'xtream_only') {
    const xtreamSourceIds = new Set(
      sources.filter((s) => s.type === 'xtream').map((s) => s.id)
    );
    const filtered = customChannels.filter((ch) => {
      if (activeXtreamSourceId) {
        return ch.sourceId === activeXtreamSourceId;
      }
      return xtreamSourceIds.has(ch.sourceId);
    });
    return filtered.map((ch, idx) => ({ ...ch, number: idx + 1 }));
  }

  return [...customChannels, ...builtinChannels].map((ch, idx) => ({
    ...ch,
    number: idx + 1,
  }));
}

export function selectCatalogVod(
  builtinMovies: VodMovieItem[],
  builtinSeries: VodSeriesItem[],
  xtreamMovies: VodMovieItem[],
  xtreamSeries: VodSeriesItem[],
  mode: CatalogMode,
  activeXtreamSourceId: string | null
): { movies: VodMovieItem[]; series: VodSeriesItem[] } {
  if (mode === 'xtream_only') {
    const movies = activeXtreamSourceId
      ? xtreamMovies.filter((m) => m.sourceId === activeXtreamSourceId)
      : xtreamMovies;
    const series = activeXtreamSourceId
      ? xtreamSeries.filter((s) => s.sourceId === activeXtreamSourceId)
      : xtreamSeries;
    return { movies, series };
  }
  return {
    movies: [...xtreamMovies, ...builtinMovies],
    series: [...xtreamSeries, ...builtinSeries],
  };
}

export interface XtreamExpirationSummary {
  label: string;
  state: 'ok' | 'expiring' | 'expired' | 'unlimited';
  daysRemaining: number | null;
}

export function formatXtreamExpiration(
  expDate: string | number | null | undefined,
  nowMs = Date.now()
): XtreamExpirationSummary {
  if (expDate === null || expDate === undefined || String(expDate).trim() === '' || String(expDate).trim() === '0') {
    return { label: 'Illimité', state: 'unlimited', daysRemaining: null };
  }
  const numeric = Number(expDate);
  const targetMs = Number.isFinite(numeric)
    ? numeric > 1e12
      ? numeric
      : numeric * 1000
    : Date.parse(String(expDate));

  if (!Number.isFinite(targetMs)) {
    return { label: 'Illimité', state: 'unlimited', daysRemaining: null };
  }

  const formattedDate = new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(targetMs));

  const diffDays = Math.ceil((targetMs - nowMs) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) {
    return { label: `Expiré le ${formattedDate}`, state: 'expired', daysRemaining: diffDays };
  }
  if (diffDays <= 7) {
    return {
      label: `Expire le ${formattedDate} (${diffDays}j)`,
      state: 'expiring',
      daysRemaining: diffDays,
    };
  }
  return { label: `Valide jusqu’au ${formattedDate}`, state: 'ok', daysRemaining: diffDays };
}

export function extractChannelGroups(channels: Pick<SportsChannel, 'groupTitle'>[]): string[] {
  const set = new Set<string>();
  for (const ch of channels) {
    const trimmed = ch.groupTitle?.trim();
    if (trimmed) set.add(trimmed);
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'fr'));
}

export type TvBrowseMode = 'country' | 'category';

export interface CountrySummary {
  country: string;
  countryCode: string;
  count: number;
}

function normalizeCountryLabel(country?: string): string {
  const trimmed = country?.trim();
  return trimmed || 'International';
}

function compareCountryLabels(a: string, b: string): number {
  const aInt = a.toLowerCase() === 'international';
  const bInt = b.toLowerCase() === 'international';
  if (aInt && !bInt) return 1;
  if (!aInt && bInt) return -1;
  return a.localeCompare(b, 'fr', { sensitivity: 'base' });
}

export function extractChannelCountries(
  channels: Pick<SportsChannel, 'country' | 'countryCode'>[]
): CountrySummary[] {
  const map = new Map<string, CountrySummary>();
  for (const ch of channels) {
    const label = normalizeCountryLabel(ch.country);
    const existing = map.get(label);
    if (existing) {
      existing.count += 1;
    } else {
      map.set(label, {
        country: label,
        countryCode: ch.countryCode?.trim() || 'INT',
        count: 1,
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => compareCountryLabels(a.country, b.country));
}

export function sortChannelsByCountry<
  T extends Pick<SportsChannel, 'country' | 'name' | 'number'>
>(channels: T[]): T[] {
  return [...channels].sort((a, b) => {
    const countryDiff = compareCountryLabels(
      normalizeCountryLabel(a.country),
      normalizeCountryLabel(b.country)
    );
    if (countryDiff !== 0) return countryDiff;
    const nameDiff = a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' });
    if (nameDiff !== 0) return nameDiff;
    return (a.number ?? 0) - (b.number ?? 0);
  });
}

export function filterChannelsForTv(
  channels: SportsChannel[],
  options: {
    browseMode: TvBrowseMode;
    selectedCountry: string;
    selectedCategory: string;
    selectedGroup: string;
    hasProviderGroups: boolean;
  }
): SportsChannel[] {
  const filtered = channels.filter((ch) => {
    if (options.browseMode === 'country') {
      if (options.selectedCountry === 'Tous') return true;
      return normalizeCountryLabel(ch.country) === options.selectedCountry;
    }
    if (options.hasProviderGroups) {
      if (options.selectedGroup !== 'Tous' && ch.groupTitle !== options.selectedGroup) return false;
      return true;
    }
    if (options.selectedCategory !== 'Tous' && ch.category !== options.selectedCategory) return false;
    return true;
  });

  return sortChannelsByCountry(filtered);
}

export function resolveInitialWelcomeVisible(
  autostartParam: boolean,
  autoLaunchMode: AutoLaunchMode,
  hasXtreamSource: boolean
): boolean {
  if (autostartParam) return false;
  if (autoLaunchMode === 'all') return false;
  if (autoLaunchMode === 'xtream_only' && hasXtreamSource) return false;
  return true;
}

export type BackNavigationAction =
  | 'clear_zap'
  | 'exit_fullscreen'
  | 'close_modal'
  | 'exit_replay'
  | 'go_live'
  | 'open_welcome'
  | 'none';

export function computeBackNavigationAction(state: {
  showWelcomeScreen: boolean;
  hasZapDigits: boolean;
  isFullscreen: boolean;
  hasOpenModal: boolean;
  hasActiveReplay: boolean;
  section: AppSection;
}): BackNavigationAction {
  if (state.showWelcomeScreen) return 'none';
  if (state.hasZapDigits) return 'clear_zap';
  if (state.isFullscreen) return 'exit_fullscreen';
  if (state.hasOpenModal) return 'close_modal';
  if (state.hasActiveReplay) return 'exit_replay';
  if (state.section !== 'live') return 'go_live';
  return 'open_welcome';
}
