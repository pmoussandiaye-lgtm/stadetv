import type {
  EpgProgram,
  FavoriteFolder,
  MatchAlert,
  ParentalConfig,
  PlaylistSource,
  SportsChannel,
} from '../types/iptv';
import {
  DEFAULT_WATERMARK_CONFIG,
  normalizeWatermarkConfig,
  type ChannelWatermarkConfig,
} from './channelBranding';
import {
  normalizePromoShowcase,
  type PromoShowcaseConfig,
} from './promoApps';
import type { XtreamUserAgentPreset } from './xtreamClient';

export type BufferPreset = 'fast' | 'balanced' | 'stable';
export type MaxQualityPreference = 'auto' | '1080' | '720' | '480';
export type PreferredAudioLang = 'auto' | 'fr' | 'ar' | 'en';
export type ThemeAccentPreset = 'obsidian' | 'cinema' | 'stadium' | 'gold' | 'violet';
export type DecoderMode = 'web_hls' | 'apk_exoplayer' | 'apk_external';
export type DvrStorageTarget = 'internal' | 'usb' | 'nas';

export interface ProPlayerSettings {
  bufferPreset: BufferPreset;
  autoReconnect: boolean;
  maxQuality: MaxQualityPreference;
  preferredAudioLang: PreferredAudioLang;
  epgOffsetHours: number;
  autoSwitchOnReminder: boolean;
  startOnLastChannel: boolean;
  showStreamStatsOsd: boolean;
  hiddenCountries: string[];
  hiddenGroups: string[];
  themePreset: ThemeAccentPreset;
  decoderMode: DecoderMode;
  hardwareDecode: boolean;
  dvrStorageTarget: DvrStorageTarget;
  dvrCustomPath: string;
  dvrMaxMinutes: number;
  githubUpdateRepo: string;
  autoCheckUpdates: boolean;
  xtreamUserAgent: XtreamUserAgentPreset;
}

export const PRO_SETTINGS_STORAGE_KEY = 'xalam_pro_settings_v1';

export const DEFAULT_PRO_SETTINGS: ProPlayerSettings = {
  bufferPreset: 'balanced',
  autoReconnect: true,
  maxQuality: 'auto',
  preferredAudioLang: 'auto',
  epgOffsetHours: 0,
  autoSwitchOnReminder: true,
  startOnLastChannel: true,
  showStreamStatsOsd: false,
  hiddenCountries: [],
  hiddenGroups: [],
  themePreset: 'obsidian',
  decoderMode: 'web_hls',
  hardwareDecode: true,
  dvrStorageTarget: 'internal',
  dvrCustomPath: '',
  dvrMaxMinutes: 120,
  githubUpdateRepo: '',
  autoCheckUpdates: true,
  xtreamUserAgent: 'auto',
};

export const THEME_PRESET_META: Record<
  ThemeAccentPreset,
  { label: string; hint: string; accent: string; bgPreview: string }
> = {
  obsidian: {
    label: 'Xalam Obsidienne',
    hint: 'Rouge broadcast sur noir studio',
    accent: '#D9381E',
    bgPreview: '#0A0C0F',
  },
  cinema: {
    label: 'Cinéma Bleu Nuit',
    hint: 'Bleu électrique sur nuit profonde',
    accent: '#2563EB',
    bgPreview: '#090F1A',
  },
  stadium: {
    label: 'Stade Émeraude',
    hint: 'Vert terrain sur anthracite sombre',
    accent: '#10B981',
    bgPreview: '#08120F',
  },
  gold: {
    label: 'VIP Or Royal',
    hint: 'Ambre doré sur ébène premium',
    accent: '#D97706',
    bgPreview: '#110E08',
  },
  violet: {
    label: 'Améthyste OLED',
    hint: 'Violet vif sur noir OLED pur',
    accent: '#7C3AED',
    bgPreview: '#0A0712',
  },
};

export const DECODER_MODE_META: Record<DecoderMode, { label: string; hint: string }> = {
  web_hls: {
    label: 'Lecteur intégré (HLS)',
    hint: 'Zapping ultra-fluide avec guide et logo Xalam intégré.',
  },
  apk_exoplayer: {
    label: 'ExoPlayer Matériel (APK)',
    hint: 'Décodage matériel Media3 natif 4K, AC3/DTS, MKV, MPEG-TS et RTSP.',
  },
  apk_external: {
    label: 'Lecteur externe (APK)',
    hint: 'Ouvre le flux dans VLC, MX Player ou Nova installé sur la Fire TV.',
  },
};

export const DVR_STORAGE_META: Record<DvrStorageTarget, { label: string; hint: string }> = {
  internal: {
    label: 'Mémoire interne TV',
    hint: 'Enregistre dans Movies/XalamProDVR sur la Fire TV / Android.',
  },
  usb: {
    label: 'Clé USB / Disque OTG',
    hint: 'Détecte automatiquement la clé USB ou le chemin monté (/storage/...).',
  },
  nas: {
    label: 'NAS / Réseau (WebDAV/SMB)',
    hint: 'Chemin partagé ou dossier monté réseau (ex. smb://192.168.1.20/DVR).',
  },
};

export const BUFFER_PRESET_META: Record<
  BufferPreset,
  { label: string; hint: string }
> = {
  fast: {
    label: 'Rapide',
    hint: 'Zapping ultra-rapide (tampon 10 s)',
  },
  balanced: {
    label: 'Équilibré',
    hint: 'Fluidité et zapping optimal (tampon 25 s)',
  },
  stable: {
    label: 'Anti-coupures',
    hint: 'Grand tampon 55 s pour connexions instables',
  },
};

export const QUALITY_PREF_LABELS: Record<MaxQualityPreference, string> = {
  auto: 'Auto (adaptatif)',
  '1080': '1080p max',
  '720': '720p max',
  '480': '480p (éco)',
};

export const AUDIO_LANG_LABELS: Record<PreferredAudioLang, string> = {
  auto: 'Par défaut',
  fr: 'Français',
  ar: 'Arabe',
  en: 'Anglais',
};

export function clampEpgOffsetHours(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const rounded = Math.round(value * 2) / 2;
  return Math.max(-12, Math.min(12, rounded));
}

export function normalizeProSettings(raw: unknown): ProPlayerSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_PRO_SETTINGS };
  const obj = raw as Record<string, unknown>;

  const bufferPreset: BufferPreset =
    obj.bufferPreset === 'fast' || obj.bufferPreset === 'balanced' || obj.bufferPreset === 'stable'
      ? obj.bufferPreset
      : DEFAULT_PRO_SETTINGS.bufferPreset;

  const maxQuality: MaxQualityPreference =
    obj.maxQuality === 'auto' ||
    obj.maxQuality === '1080' ||
    obj.maxQuality === '720' ||
    obj.maxQuality === '480'
      ? obj.maxQuality
      : DEFAULT_PRO_SETTINGS.maxQuality;

  const preferredAudioLang: PreferredAudioLang =
    obj.preferredAudioLang === 'auto' ||
    obj.preferredAudioLang === 'fr' ||
    obj.preferredAudioLang === 'ar' ||
    obj.preferredAudioLang === 'en'
      ? obj.preferredAudioLang
      : DEFAULT_PRO_SETTINGS.preferredAudioLang;

  const themePreset: ThemeAccentPreset =
    obj.themePreset === 'obsidian' ||
    obj.themePreset === 'cinema' ||
    obj.themePreset === 'stadium' ||
    obj.themePreset === 'gold' ||
    obj.themePreset === 'violet'
      ? obj.themePreset
      : DEFAULT_PRO_SETTINGS.themePreset;

  const decoderMode: DecoderMode =
    obj.decoderMode === 'web_hls' ||
    obj.decoderMode === 'apk_exoplayer' ||
    obj.decoderMode === 'apk_external'
      ? obj.decoderMode
      : DEFAULT_PRO_SETTINGS.decoderMode;

  const dvrStorageTarget: DvrStorageTarget =
    obj.dvrStorageTarget === 'internal' ||
    obj.dvrStorageTarget === 'usb' ||
    obj.dvrStorageTarget === 'nas'
      ? obj.dvrStorageTarget
      : DEFAULT_PRO_SETTINGS.dvrStorageTarget;

  const dvrMaxMinutes =
    typeof obj.dvrMaxMinutes === 'number' && Number.isFinite(obj.dvrMaxMinutes)
      ? Math.max(15, Math.min(360, Math.round(obj.dvrMaxMinutes)))
      : DEFAULT_PRO_SETTINGS.dvrMaxMinutes;

  const hiddenCountries = Array.isArray(obj.hiddenCountries)
    ? Array.from(
        new Set(
          obj.hiddenCountries
            .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
            .map((item) => item.trim())
        )
      )
    : [];

  const hiddenGroups = Array.isArray(obj.hiddenGroups)
    ? Array.from(
        new Set(
          obj.hiddenGroups
            .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
            .map((item) => item.trim())
        )
      )
    : [];

  return {
    bufferPreset,
    autoReconnect:
      typeof obj.autoReconnect === 'boolean' ? obj.autoReconnect : DEFAULT_PRO_SETTINGS.autoReconnect,
    maxQuality,
    preferredAudioLang,
    epgOffsetHours:
      typeof obj.epgOffsetHours === 'number'
        ? clampEpgOffsetHours(obj.epgOffsetHours)
        : DEFAULT_PRO_SETTINGS.epgOffsetHours,
    autoSwitchOnReminder:
      typeof obj.autoSwitchOnReminder === 'boolean'
        ? obj.autoSwitchOnReminder
        : DEFAULT_PRO_SETTINGS.autoSwitchOnReminder,
    startOnLastChannel:
      typeof obj.startOnLastChannel === 'boolean'
        ? obj.startOnLastChannel
        : DEFAULT_PRO_SETTINGS.startOnLastChannel,
    showStreamStatsOsd:
      typeof obj.showStreamStatsOsd === 'boolean'
        ? obj.showStreamStatsOsd
        : DEFAULT_PRO_SETTINGS.showStreamStatsOsd,
    hiddenCountries,
    hiddenGroups,
    themePreset,
    decoderMode,
    hardwareDecode:
      typeof obj.hardwareDecode === 'boolean' ? obj.hardwareDecode : DEFAULT_PRO_SETTINGS.hardwareDecode,
    dvrStorageTarget,
    dvrCustomPath: typeof obj.dvrCustomPath === 'string' ? obj.dvrCustomPath.trim().slice(0, 260) : '',
    dvrMaxMinutes,
    githubUpdateRepo:
      typeof obj.githubUpdateRepo === 'string' ? obj.githubUpdateRepo.trim().slice(0, 200) : '',
    autoCheckUpdates:
      typeof obj.autoCheckUpdates === 'boolean'
        ? obj.autoCheckUpdates
        : DEFAULT_PRO_SETTINGS.autoCheckUpdates,
    xtreamUserAgent:
      obj.xtreamUserAgent === 'auto' ||
      obj.xtreamUserAgent === 'smarters' ||
      obj.xtreamUserAgent === 'tivimate' ||
      obj.xtreamUserAgent === 'vlc' ||
      obj.xtreamUserAgent === 'chrome'
        ? obj.xtreamUserAgent
        : DEFAULT_PRO_SETTINGS.xtreamUserAgent,
  };
}

export interface HlsBufferConfig {
  lowLatencyMode: boolean;
  maxBufferLength: number;
  maxMaxBufferLength: number;
  backBufferLength: number;
  liveSyncDurationCount: number;
  manifestLoadingTimeOut: number;
  fragLoadingTimeOut: number;
}

export function getHlsBufferConfig(preset: BufferPreset, isReplay: boolean): HlsBufferConfig {
  if (preset === 'fast') {
    return {
      lowLatencyMode: !isReplay,
      maxBufferLength: 10,
      maxMaxBufferLength: 20,
      backBufferLength: 30,
      liveSyncDurationCount: 2,
      manifestLoadingTimeOut: 7000,
      fragLoadingTimeOut: 7000,
    };
  }
  if (preset === 'stable') {
    return {
      lowLatencyMode: false,
      maxBufferLength: 55,
      maxMaxBufferLength: 90,
      backBufferLength: 90,
      liveSyncDurationCount: 5,
      manifestLoadingTimeOut: 14000,
      fragLoadingTimeOut: 14000,
    };
  }
  return {
    lowLatencyMode: false,
    maxBufferLength: 25,
    maxMaxBufferLength: 45,
    backBufferLength: 60,
    liveSyncDurationCount: 3,
    manifestLoadingTimeOut: 9000,
    fragLoadingTimeOut: 9000,
  };
}

export function pickInitialQualityLevel(
  levels: Array<{ index: number; height?: number }>,
  pref: MaxQualityPreference
): number {
  if (pref === 'auto' || levels.length === 0) return -1;
  const maxHeight = Number(pref);
  if (!Number.isFinite(maxHeight) || maxHeight <= 0) return -1;

  const eligible = levels
    .filter((lvl) => typeof lvl.height === 'number' && lvl.height > 0 && lvl.height <= maxHeight)
    .sort((a, b) => (b.height ?? 0) - (a.height ?? 0));

  if (eligible.length > 0) return eligible[0].index;

  const lowest = [...levels]
    .filter((lvl) => typeof lvl.height === 'number' && lvl.height > 0)
    .sort((a, b) => (a.height ?? 0) - (b.height ?? 0));

  return lowest.length > 0 ? lowest[0].index : -1;
}

const LANG_MATCHERS: Record<Exclude<PreferredAudioLang, 'auto'>, RegExp> = {
  fr: /\b(fr|fra|fre|french|fran[cç]ais)\b/i,
  ar: /\b(ar|ara|arab|arabic|arabe)\b/i,
  en: /\b(en|eng|english|anglais)\b/i,
};

export function pickPreferredAudioTrack(
  tracks: Array<{ id: number; label: string; lang?: string }>,
  pref: PreferredAudioLang
): number | null {
  if (pref === 'auto' || tracks.length === 0) return null;
  const matcher = LANG_MATCHERS[pref];
  const found = tracks.find((track) => matcher.test(`${track.lang || ''} ${track.label}`));
  return found ? found.id : null;
}

export function applyEpgOffsetToPrograms(
  programs: EpgProgram[],
  offsetHours: number
): EpgProgram[] {
  const clamped = clampEpgOffsetHours(offsetHours);
  if (clamped === 0) return programs;
  const shiftMs = clamped * 3600000;
  return programs.map((prog) => {
    const startMs = new Date(prog.startIso).getTime();
    const endMs = new Date(prog.endIso).getTime();
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return prog;
    return {
      ...prog,
      startIso: new Date(startMs + shiftMs).toISOString(),
      endIso: new Date(endMs + shiftMs).toISOString(),
    };
  });
}

export function findDueProgramReminders(
  alerts: MatchAlert[],
  nowMs: number,
  firedIds: Set<string>,
  leadMinutes = 5
): MatchAlert[] {
  const leadMs = Math.max(0, leadMinutes) * 60000;
  const graceMs = 2 * 60000;
  return alerts.filter((alert) => {
    if (firedIds.has(alert.id)) return false;
    const startMs = new Date(alert.startTimeIso).getTime();
    if (!Number.isFinite(startMs)) return false;
    return nowMs >= startMs - leadMs && nowMs <= startMs + graceMs;
  });
}

export function filterHiddenChannels(
  channels: SportsChannel[],
  settings: Pick<ProPlayerSettings, 'hiddenCountries' | 'hiddenGroups'>
): SportsChannel[] {
  if (settings.hiddenCountries.length === 0 && settings.hiddenGroups.length === 0) {
    return channels;
  }
  const hiddenCountries = new Set(settings.hiddenCountries.map((c) => c.toLowerCase()));
  const hiddenGroups = new Set(settings.hiddenGroups.map((g) => g.toLowerCase()));

  return channels.filter((ch) => {
    const country = (ch.country || 'International').trim().toLowerCase();
    if (hiddenCountries.has(country)) return false;
    const group = (ch.groupTitle || '').trim().toLowerCase();
    if (group && hiddenGroups.has(group)) return false;
    return true;
  });
}

export function formatEpgOffsetLabel(offsetHours: number): string {
  const clamped = clampEpgOffsetHours(offsetHours);
  if (clamped === 0) return 'UTC+0 (Heure locale)';
  const sign = clamped > 0 ? '+' : '';
  return `${sign}${clamped}h`;
}

export interface XalamBackupPayload {
  version: 1;
  app: 'Xalam Pro';
  exportedAt: string;
  settings: ProPlayerSettings;
  watermark: ChannelWatermarkConfig;
  promoShowcase?: PromoShowcaseConfig;
  parental?: ParentalConfig;
  favoriteFolders?: FavoriteFolder[];
  sources?: PlaylistSource[];
  customChannels?: SportsChannel[];
  recentChannelIds?: string[];
  alerts?: MatchAlert[];
}

export function buildXalamBackupPayload(data: {
  settings: ProPlayerSettings;
  watermark: ChannelWatermarkConfig;
  promoShowcase?: PromoShowcaseConfig;
  parental: ParentalConfig;
  favoriteFolders: FavoriteFolder[];
  sources: PlaylistSource[];
  customChannels: SportsChannel[];
  recentChannelIds: string[];
  alerts: MatchAlert[];
}): XalamBackupPayload {
  return {
    version: 1,
    app: 'Xalam Pro',
    exportedAt: new Date().toISOString(),
    settings: normalizeProSettings(data.settings),
    watermark: normalizeWatermarkConfig(data.watermark),
    promoShowcase: data.promoShowcase ? normalizePromoShowcase(data.promoShowcase) : undefined,
    parental: data.parental,
    favoriteFolders: data.favoriteFolders,
    sources: data.sources.filter((s) => s.type !== 'builtin'),
    customChannels: data.customChannels,
    recentChannelIds: data.recentChannelIds.slice(0, 12),
    alerts: data.alerts,
  };
}

export function parseXalamBackupJson(rawText: string): {
  valid: boolean;
  payload?: XalamBackupPayload;
  error?: string;
} {
  try {
    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || parsed.app !== 'Xalam Pro') {
      return { valid: false, error: 'Fichier non reconnu : sélectionnez une sauvegarde Xalam Pro (.json).' };
    }
    const payload: XalamBackupPayload = {
      version: 1,
      app: 'Xalam Pro',
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
      settings: normalizeProSettings(parsed.settings),
      watermark: parsed.watermark ? normalizeWatermarkConfig(parsed.watermark) : { ...DEFAULT_WATERMARK_CONFIG },
      promoShowcase: parsed.promoShowcase
        ? normalizePromoShowcase(parsed.promoShowcase)
        : undefined,
      parental:
        parsed.parental && typeof parsed.parental === 'object'
          ? (parsed.parental as ParentalConfig)
          : undefined,
      favoriteFolders: Array.isArray(parsed.favoriteFolders)
        ? (parsed.favoriteFolders as FavoriteFolder[])
        : undefined,
      sources: Array.isArray(parsed.sources) ? (parsed.sources as PlaylistSource[]) : undefined,
      customChannels: Array.isArray(parsed.customChannels)
        ? (parsed.customChannels as SportsChannel[])
        : undefined,
      recentChannelIds: Array.isArray(parsed.recentChannelIds)
        ? parsed.recentChannelIds.filter((x): x is string => typeof x === 'string')
        : undefined,
      alerts: Array.isArray(parsed.alerts) ? (parsed.alerts as MatchAlert[]) : undefined,
    };
    return { valid: true, payload };
  } catch {
    return { valid: false, error: 'Le fichier JSON de sauvegarde est invalide ou corrompu.' };
  }
}
