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

const PROVIDER_PREFIX_RE =
  /^(?:[|[\(]?\s*(?:fr|france|sn|senegal|be|belgium|belgique|ch|swiss|suisse|ca|canada|qc|uk|gb|us|usa|ar|arab|ma|maroc|dz|algerie|tn|tunisie|es|spain|it|italy|de|germany|pt|portugal|tr|turkey|af|afrique|africa|eu|europe|int|world|vip|prime|gold|uhd|4k|fhd|hevc|hd|sd)\s*[|:\-–—\]\)]+\s*)/i;

const QUALITY_RANK: Record<string, number> = {
  '4K': 40,
  '1080p': 30,
  '720p': 20,
  HD: 15,
};

function stripDiacritics(input: string): string {
  return input.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function normalizeStreamUrlForDedupe(url: string): string {
  const trimmed = (url || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.protocol.toLowerCase()}//${parsed.host.toLowerCase()}${cleanPath}${parsed.search}`;
  } catch {
    return trimmed.toLowerCase().replace(/\/+$/, '');
  }
}

export function buildChannelDedupeKey(name: string, country?: string): string {
  let clean = stripDiacritics((name || '').trim()).toLowerCase();

  // Strip stacked Xtream/M3U provider prefixes (e.g. "|FR| VIP - TF1 FHD")
  for (let i = 0; i < 3; i += 1) {
    const next = clean.replace(PROVIDER_PREFIX_RE, '');
    if (next === clean) break;
    clean = next;
  }

  // Normalize well-known French/broadcast naming variants
  clean = clean
    .replace(/\bcanal\s*plus\b/g, 'canal+')
    .replace(/\bbfm\s*tv\b/g, 'bfm tv')
    .replace(/\bl['’`\s]*equipe\b/g, 'lequipe')
    .replace(/\btf\s*1\b/g, 'tf1');

  // Remove bracketed / parenthetical metadata tags without touching channel numbers
  clean = clean
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(
      /\(\s*(?:4k|uhd|fhd|full\s*hd|hd|sd|lq|hq|hevc|h\.?265|h\.?264|1080[pi]|720p|576p|540p|480p|360p|240p|fr|vf|vostfr|french|francais|backup|bkp|alt|secours|live|direct|geo-?blocked|not\s*24\/7|pluto\s*tv|rakuten\s*tv|france|senegal|suisse|belgique|canada|maroc)[^)]*\)/gi,
      ' '
    );

  // Remove standalone quality, codec, platform, and mirror/backup tokens (preserving channel numbers like France 2, beIN 1)
  clean = clean
    .replace(/\b(?:by|x)\s+(?:pluto|rakuten)\s*tv\b/gi, ' ')
    .replace(/\b(?:backup|bkp|secours|mirror|server|srv|alt|flux)\s*#?\d*\b/gi, ' ')
    .replace(
      /\b(?:4k|uhd|fhd|full\s*hd|hd|sd|lq|hq|hevc|h\.?265|h\.?264|1080[pi]|720p|576p|540p|480p|360p|240p|50fps|60fps|raw|vip|officiel|official|pluto\s*tv|rakuten\s*tv)\b/gi,
      ' '
    );

  const normalizedCountry = stripDiacritics(normalizeCountryLabel(country)).toLowerCase();

  // Strip redundant trailing country/language suffixes matching the channel's own country
  if (normalizedCountry === 'france') {
    clean = clean.replace(/\s+\b(?:francais|french|fr|france)\b$/i, '');
  } else if (normalizedCountry === 'senegal') {
    clean = clean.replace(/\s+\b(?:senegal|sn)\b$/i, '');
  } else {
    clean = clean.replace(/\s+\b(?:live|direct)\b$/i, '');
  }

  // Keep letters, digits, and '+' (so Canal+ != Canal and France 2 != France 3)
  clean = clean
    .replace(/[^a-z0-9+]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!clean) return '';
  return `${clean}::${normalizedCountry}`;
}

export function normalizeTvgIdForDedupe(tvgId?: string): string {
  const raw = (tvgId || '').trim().toLowerCase();
  if (!raw) return '';
  // Strip iptv-org quality/feed suffixes (e.g. "2MMonde.ma@SD", "LEquipe.fr@HD")
  // while keeping distinct time-shift feeds like "@Plus1" separate.
  return raw
    .replace(/@(?:sd|hd|fhd|uhd|4k|hq|lq|alt\d*|backup\d*|live|direct)$/i, '')
    .trim();
}

function scoreChannelCandidate(ch: SportsChannel): number {
  let score = QUALITY_RANK[ch.quality] ?? 10;
  const lowerName = ch.name.toLowerCase();
  const lowerDesc = (ch.description || '').toLowerCase();
  if (!/\b(backup|bkp|secours|low|sd|lq)\b/.test(lowerName)) score += 100;
  if (!/geo-?blocked/.test(lowerName) && !/geo-?blocked/.test(lowerDesc)) score += 25;
  if (ch.sourceId === 'builtin' && ch.status !== 'offline') score += 50;
  if (ch.status === 'verified') score += 15;
  if (ch.country && ch.country !== 'International') score += 8;
  if (ch.tvgId) score += 5;
  if (ch.logoUrl) score += 3;
  return score;
}

export function deduplicateChannels(channels: SportsChannel[]): SportsChannel[] {
  const result: SportsChannel[] = [];
  const urlToIndex = new Map<string, number>();
  const tvgToIndex = new Map<string, number>();
  const keyToIndex = new Map<string, number>();
  const compactKeyToIndex = new Map<string, number>();
  const baseNameToIndex = new Map<string, number>();

  const registerIndices = (
    idx: number,
    normUrl: string,
    normTvg: string,
    dedupeKey: string,
    compactKey: string,
    compactBase: string
  ) => {
    if (normUrl) urlToIndex.set(normUrl, idx);
    if (normTvg) tvgToIndex.set(normTvg, idx);
    if (dedupeKey) keyToIndex.set(dedupeKey, idx);
    if (compactKey) compactKeyToIndex.set(compactKey, idx);
    if (compactBase) baseNameToIndex.set(compactBase, idx);
  };

  for (const ch of channels) {
    const normUrl = normalizeStreamUrlForDedupe(ch.streamUrl);
    const normTvg = normalizeTvgIdForDedupe(ch.tvgId);
    const dedupeKey = buildChannelDedupeKey(ch.name, ch.country);
    const sepIdx = dedupeKey.indexOf('::');
    const baseName = sepIdx > 0 ? dedupeKey.slice(0, sepIdx) : '';
    const normCountry = sepIdx > 0 ? dedupeKey.slice(sepIdx + 2) : 'international';
    // Compact name removes internal spaces (so "TV5 Monde Info" == "TV5Monde Info") while preserving "+"
    const compactBase = baseName.replace(/\s+/g, '');
    const compactKey = compactBase ? `${compactBase}::${normCountry}` : '';

    let matchIdx: number | undefined =
      (normUrl ? urlToIndex.get(normUrl) : undefined) ??
      (normTvg ? tvgToIndex.get(normTvg) : undefined) ??
      (dedupeKey ? keyToIndex.get(dedupeKey) : undefined) ??
      (compactKey ? compactKeyToIndex.get(compactKey) : undefined);

    // Cross-playlist dedupe: if one list lacks a country tag ("International") while another
    // identifies the exact same channel name with a specific country, collapse them together.
    if (matchIdx === undefined && compactBase) {
      const candidateIdx = baseNameToIndex.get(compactBase);
      if (candidateIdx !== undefined) {
        const incumbentCountry = stripDiacritics(normalizeCountryLabel(result[candidateIdx].country)).toLowerCase();
        if (normCountry === 'international' || incumbentCountry === 'international') {
          matchIdx = candidateIdx;
        }
      }
    }

    if (matchIdx === undefined) {
      const nextIdx = result.length;
      result.push(ch);
      registerIndices(nextIdx, normUrl, normTvg, dedupeKey, compactKey, compactBase);
      continue;
    }

    const incumbent = result[matchIdx];
    if (scoreChannelCandidate(ch) > scoreChannelCandidate(incumbent)) {
      result[matchIdx] = ch;
    }
    registerIndices(matchIdx, normUrl, normTvg, dedupeKey, compactKey, compactBase);
  }

  return result;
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
    return deduplicateChannels(filtered).map((ch, idx) => ({ ...ch, number: idx + 1 }));
  }

  return deduplicateChannels([...customChannels, ...builtinChannels]).map((ch, idx) => ({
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

function stripSearchAccents(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function filterChannelsForTv(
  channels: SportsChannel[],
  options: {
    browseMode: TvBrowseMode;
    selectedCountry: string;
    selectedCategory: string;
    selectedGroup: string;
    hasProviderGroups: boolean;
    searchQuery?: string;
  }
): SportsChannel[] {
  const tokens = stripSearchAccents(options.searchQuery || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (tokens.length > 0) {
    const matched = channels.filter((ch) => {
      const haystack = stripSearchAccents(
        [
          ch.name,
          ch.country,
          ch.countryCode,
          ch.category,
          ch.groupTitle || '',
          ch.sport || '',
          ch.number !== undefined ? String(ch.number) : '',
        ].join(' ')
      );
      return tokens.every((tok) => haystack.includes(tok));
    });
    return sortChannelsByCountry(matched);
  }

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

export interface ParsedXtreamCredentials {
  serverUrl: string;
  username: string;
  password: string;
}

/**
 * Extracts Xtream Codes host, username, and password from a full provider link
 * such as http://host:8080/get.php?username=USER&password=PASS&type=m3u_plus
 */
export function parseXtreamUrlCredentials(rawInput: string): ParsedXtreamCredentials | null {
  const trimmed = rawInput.trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    const username = parsed.searchParams.get('username')?.trim() || '';
    const password = parsed.searchParams.get('password')?.trim() || '';
    if (!username || !password) return null;
    return {
      serverUrl: `${parsed.protocol}//${parsed.host}`,
      username,
      password,
    };
  } catch {
    return null;
  }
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
  if (state.showWelcomeScreen) return state.hasOpenModal ? 'close_modal' : 'none';
  if (state.hasZapDigits) return 'clear_zap';
  if (state.isFullscreen) return 'exit_fullscreen';
  if (state.hasOpenModal) return 'close_modal';
  if (state.hasActiveReplay) return 'exit_replay';
  if (state.section !== 'live') return 'go_live';
  return 'open_welcome';
}
