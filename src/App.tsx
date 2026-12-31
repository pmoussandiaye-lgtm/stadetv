import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  BellRing,
  Cast,
  Home,
  KeyRound,
  Lock,
  Plus,
  Settings,
  X,
  Users,
} from 'lucide-react';
import type {
  AppSection,
  AutoLaunchMode,
  CatalogMode,
  EpgProgram,
  FavoriteFolder,
  LiveMatchScore,
  MatchAlert,
  ParentalConfig,
  PlaylistSource,
  ReplayItem,
  SeriesEpisode,
  SportsChannel,
  ThemeMode,
  TvCategory,
  VodMovieItem,
  VodSeriesItem,
} from './types/iptv';
import {
  REPLAY_CATALOG,
  WORLD_FREE_SPORTS_CHANNELS,
} from './data/worldSportsCatalog';
import { FREE_VOD_MOVIES, FREE_VOD_SERIES } from './data/vodCatalog';
import { getCurrentProgramForChannel, getNextProgramForChannel, loadXtreamEpg, parseXtreamLiveUrl } from './utils/epgEngine';
import {
  buildXtreamSeriesEpisodeUrl,
  computeBackNavigationAction,
  deduplicateChannels,
  extractChannelCountries,
  extractChannelGroups,
  filterChannelsForTv,
  formatXtreamExpiration,
  isChannelParentallyLocked,
  isScopeParentallyLocked,
  pushRecentChannelId,
  resolveChannelByZapDigits,
  resolveInitialWelcomeVisible,
  selectCatalogChannels,
  selectCatalogVod,
  type TvBrowseMode,
} from './utils/iptvFeatures';
import { parseM3uPlaylist } from './utils/m3uParser';
import { connectXtreamAccount, isNativeApp, xtreamRequest } from './utils/xtreamImport';
import { auth, signInWithGoogle, signOutUser } from './firebase';
import {
  deletePlaylistSourceMetadata,
  saveUserProfileToCloud,
  subscribeUserProfile,
  syncPlaylistSourceMetadata,
  type CloudSyncPayload,
} from './services/cloudSync';
import { TvLiveLayout } from './components/TvLiveLayout';
import { EpgGuideView } from './components/EpgGuideView';
import { ReplayView } from './components/ReplayView';
import { LiveScoresView } from './components/LiveScoresView';
import { FavoritesView } from './components/FavoritesView';
import { SourcesPanel, type XtreamVodImportPayload } from './components/SourcesModal';
import { MultiViewPlayer } from './components/MultiViewPlayer';
import { VodView } from './components/VodView';
import { ParentalModal } from './components/ParentalModal';
import { AccountModal } from './components/AccountModal';
import { OfflineIndicator } from './components/PWAControls';
import { WelcomeScreen, type HomeTarget } from './components/WelcomeScreen';
import {
  computeTvDpadTransition,
  detectTvDevice,
  isHandheldDevice,
  isTvSelectKey,
  resolveTvKeyDirection,
  type DpadDirection,
  type TvZone,
} from './utils/tvNavigation';
import {
  focusInitialDialogElement,
  getFocusableElements,
  getTopmostDialog,
  moveSpatialFocusInContainer,
  shouldAllowSpatialArrow,
} from './utils/tvSpatialFocus';
import {
  WATERMARK_STORAGE_KEY,
  normalizeWatermarkConfig,
  type ChannelWatermarkConfig,
} from './utils/channelBranding';
import {
  PRO_SETTINGS_STORAGE_KEY,
  applyEpgOffsetToPrograms,
  buildXalamBackupPayload,
  filterHiddenChannels,
  findDueProgramReminders,
  normalizeProSettings,
  type ProPlayerSettings,
  type XalamBackupPayload,
} from './utils/proSettings';
import { XalamBrandMark } from './components/XalamWatermark';
import { SettingsModal, type SettingsTab } from './components/SettingsModal';
import {
  DEFAULT_PROMO_SHOWCASE,
  PROMO_SHOWCASE_STORAGE_KEY,
  normalizePromoShowcase,
  type PromoShowcaseConfig,
} from './utils/promoApps';
import { parseCastQueryParams } from './utils/castHelpers';
import { useXalamCast } from './hooks/useXalamCast';
import { WatchTogether } from './components/WatchTogether';
import { parseWatchRoomId } from './utils/watchTogether';
import { closeOpenLocalDialog } from './utils/tvLocalDialog';
import { TvClock } from './components/TvClock';
import { resolveCastApiUrl } from './utils/castHelpers';
import { TvSelectPicker } from './components/TvSelectPicker';
import {
  CastStudioModal,
  type ActivePlayingMediaContext,
} from './components/CastStudioModal';
import { TvCastPlayerOverlay } from './components/TvCastPlayerOverlay';
import { AppUpdateModal } from './components/AppUpdateModal';
import { TvVirtualKeyboard } from './components/TvVirtualKeyboard';
import {
  checkForGithubAppUpdate,
  getInstalledAppVersion,
  openNativeTvTextInput,
} from './utils/nativeAndroidBridge';
import {
  applyValueToReactInput,
  isEditableTextElement,
  resolveTvInputKind,
  resolveTvInputLabel,
  type TvEditableElement,
  type TvInputKind,
} from './utils/tvInputHelper';
import type { AppUpdateCheckResult } from './utils/appUpdater';
import { HomeRows } from './components/HomeRows';
import { ProfilePicker, profileColor } from './components/ProfilePicker';
import {
  DEFAULT_PROFILES,
  EMPTY_FOLDERS,
  MAIN_PROFILE_ID,
  isFinished,
  isKidsChannel,
  isKidsVodCategory,
  movieToReplay,
  pickGuideCandidates,
  profileKey,
  saveWatched,
  startWatching,
  topChannels,
  withoutPresetFavorites,
  type ChannelMinutes,
  type PlayMeta,
  type ViewerProfile,
  type WatchedItem,
} from './utils/viewing';

const STORAGE_KEYS = {
  CUSTOM_CHANNELS: 'stadetv_custom_channels_v2',
  SOURCES: 'stadetv_sources_v3',
  FAVORITE_FOLDERS: 'stadetv_favorite_folders_v3',
  ALERTS: 'stadetv_alerts_v1',
  REPLAY_RESUME: 'stadetv_replay_resume_v1',
  THEME_MODE: 'stadetv_theme_mode_v1',
  TV_MODE: 'stadetv_tv_mode_v1',
  RECENT_CHANNELS: 'stadetv_recent_channels_v1',
  PARENTAL: 'stadetv_parental_v1',
  CATALOG_MODE: 'stadetv_catalog_mode_v1',
  ACTIVE_XTREAM_SOURCE: 'stadetv_active_xtream_source_v1',
  AUTO_LAUNCH: 'stadetv_auto_launch_v1',
  XTREAM_LOCAL_CREDS: 'stadetv_xtream_local_creds_v1',
  XTREAM_VOD_MOVIES: 'stadetv_xtream_vod_movies_v1',
  XTREAM_VOD_SERIES: 'stadetv_xtream_vod_series_v1',
  BROWSE_MODE: 'stadetv_browse_mode_v1',
  GITHUB_IPTV_ORG: 'stadetv_github_iptv_org_v3',
  UPDATE_DISMISSED: 'xalam_update_dismissed_v1',
  PROFILES: 'xalam_profiles_v1',
  ACTIVE_PROFILE: 'xalam_active_profile_v1',
  WATCHED: 'xalam_watched_v1',
  CHANNEL_MINUTES: 'xalam_channel_minutes_v1',
};

type XtreamCredsMap = Record<string, { serverUrl: string; username: string; password: string }>;

declare global {
  interface Window {
    __STADETV_HANDLE_BACK__?: () => boolean;
    __XALAM_DPAD__?: (key: string) => boolean;
  }
}

const TV_CATEGORIES: TvCategory[] = [
  'Tous',
  'Islamique',
  'Sport',
  'Actualités',
  'Cinéma & Séries',
  'Documentaires',
  'Divertissement',
  'Musique',
  'Jeunesse',
];

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeStorage(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota overflow (e.g. large Xtream channel lists)
  }
}

const DEFAULT_SOURCES: PlaylistSource[] = [
  {
    id: 'builtin',
    name: 'Catalogue Mondial Vérifié (Sénégal, Afrique, Europe & Monde)',
    type: 'builtin',
    channelCount: WORLD_FREE_SPORTS_CHANNELS.length,
    addedAt: '2026-01-01T00:00:00.000Z',
    lastSyncAt: new Date().toISOString(),
    status: 'active',
  },
];

const DEFAULT_FOLDERS: FavoriteFolder[] = [
  {
    id: 'default',
    name: 'Mes Favoris',
    channelIds: [],
  },
  {
    id: 'senegal-afrique',
    name: 'Sénégal & Afrique',
    channelIds: [
      'a2i-tv-sn',
      'gms-tv-sn',
      'seneweb-tv-sn',
      'diaspora24-sn',
      'a2i-music-sn',
      'louga-tv-sn',
      'senjeunes-tv-sn',
      'africa24-sport-fr',
      'crtv-cm',
      'medi1tv-afrique-ma',
    ],
  },
  {
    id: 'sport-direct',
    name: 'Soirée Sport',
    channelIds: [
      'cbs-golazo-us',
      'africa24-sport-fr',
      'real-madrid-tv-es',
      'motorsport-tv-uk',
      'dazn-combat-int',
      'tennis-channel-us',
      'eurovision-sport-uk',
    ],
  },
  {
    id: 'info-cinema',
    name: 'Infos & Cinéma',
    channelIds: ['france24-fr', 'figaro-tv-fr', 'cine-action-pluto-fr', 'cine-scifi-pluto-fr', 'dw-documentary-de'],
  },
];

// First channel on a new install: worldwide, around the clock, in French
const DEFAULT_CHANNEL_ID = 'france24-fr';

const DEFAULT_PARENTAL: ParentalConfig = {
  enabled: false,
  pinHash: '',
  lockedCategories: [],
  lockedChannelIds: [],
};

interface LiveToast {
  id: string;
  title: string;
  body: string;
  channelId?: string;
}

export default function App() {
  const [profiles, setProfiles] = useState<ViewerProfile[]>(() => readStorage(STORAGE_KEYS.PROFILES, DEFAULT_PROFILES));
  const [profileId, setProfileId] = useState<string>(() => {
    const saved = readStorage<string>(STORAGE_KEYS.ACTIVE_PROFILE, MAIN_PROFILE_ID);
    return profiles.some((p) => p.id === saved) ? saved : MAIN_PROFILE_ID;
  });
  const profile = profiles.find((p) => p.id === profileId) || profiles[0];
  const profileIdRef = useRef(profileId);
  profileIdRef.current = profileId;
  const [profilesOpen, setProfilesOpen] = useState(
    () => profiles.length > 1 && !/[?&](autostart|cast|shareUrl|watch)=/.test(window.location.search)
  );
  const [watched, setWatched] = useState<WatchedItem[]>(() => readStorage(profileKey(STORAGE_KEYS.WATCHED, profileId), []));
  const [channelMinutes, setChannelMinutes] = useState<ChannelMinutes>(() =>
    readStorage(profileKey(STORAGE_KEYS.CHANNEL_MINUTES, profileId), {})
  );
  const [vodMeta, setVodMeta] = useState<PlayMeta | null>(null);

  const [autoLaunchMode, setAutoLaunchMode] = useState<AutoLaunchMode>(() =>
    readStorage<AutoLaunchMode>(STORAGE_KEYS.AUTO_LAUNCH, 'ask')
  );
  const [sources, setSources] = useState<PlaylistSource[]>(() =>
    readStorage(STORAGE_KEYS.SOURCES, DEFAULT_SOURCES)
  );
  const [showWelcomeScreen, setShowWelcomeScreen] = useState<boolean>(() => {
    const autostart =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('autostart') === '1';
    const savedAuto = readStorage<AutoLaunchMode>(STORAGE_KEYS.AUTO_LAUNCH, 'ask');
    const savedSources = readStorage<PlaylistSource[]>(STORAGE_KEYS.SOURCES, DEFAULT_SOURCES);
    const hasXtream = savedSources.some((s) => s.type === 'xtream');
    return resolveInitialWelcomeVisible(autostart, savedAuto, hasXtream);
  });
  const [catalogMode, setCatalogMode] = useState<CatalogMode>(() => {
    const savedAuto = readStorage<AutoLaunchMode>(STORAGE_KEYS.AUTO_LAUNCH, 'ask');
    if (savedAuto === 'all' || savedAuto === 'xtream_only') return savedAuto;
    return readStorage<CatalogMode>(STORAGE_KEYS.CATALOG_MODE, 'all');
  });
  const [activeXtreamSourceId, setActiveXtreamSourceId] = useState<string | null>(() =>
    readStorage<string | null>(STORAGE_KEYS.ACTIVE_XTREAM_SOURCE, null)
  );
  const [section, setSection] = useState<AppSection>('live');
  const returnToVodRef = useRef(false);
  const returnToHomeRef = useRef(false);
  const returnToFavoritesRef = useRef(false);
  /** Screen opened from a home tile: Back returns to the home, not to the live channels */
  const openedFromHomeRef = useRef(false);
  const [vodTab, setVodTab] = useState<'movies' | 'series'>('movies');
  const [sourcesModalOpen, setSourcesModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [appUpdateResult, setAppUpdateResult] = useState<AppUpdateCheckResult | null>(null);
  const [appUpdateModalOpen, setAppUpdateModalOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>('player');
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const cast = useXalamCast();
  const [castModalOpen, setCastModalOpen] = useState(false);
  const [watchRoomId, setWatchRoomId] = useState<string | null>(() => parseWatchRoomId(window.location.search));
  const [watchOpen, setWatchOpen] = useState<boolean>(() => watchRoomId !== null);
  const [castModalInitialTab, setCastModalInitialTab] = useState<'tv' | 'phone'>('tv');
  const [castInitialJoinCode, setCastInitialJoinCode] = useState<string | null>(null);
  const [castInitialSharedUrl, setCastInitialSharedUrl] = useState<string | null>(null);
  const [castInitialSharedTitle, setCastInitialSharedTitle] = useState<string | null>(null);
  const [castCurrentTimeSnapshot, setCastCurrentTimeSnapshot] = useState<number>(0);
  const [dismissedCastMediaId, setDismissedCastMediaId] = useState<string | null>(null);
  const [parentalModal, setParentalModal] = useState<{
    open: boolean;
    mode: 'settings' | 'unlock';
    targetLabel?: string;
  }>({ open: false, mode: 'settings' });
  const pendingUnlockActionRef = useRef<(() => void) | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const lastCloudFingerprintRef = useRef<string>('');
  const suppressNextCloudWriteRef = useRef<boolean>(false);

  const [customChannels, setCustomChannels] = useState<SportsChannel[]>(() =>
    readStorage(STORAGE_KEYS.CUSTOM_CHANNELS, [])
  );
  const [githubIptvChannels, setGithubIptvChannels] = useState<SportsChannel[]>(() =>
    readStorage<SportsChannel[]>(STORAGE_KEYS.GITHUB_IPTV_ORG, [])
  );
  const [builtinStatuses, setBuiltinStatuses] = useState<
    Record<string, { status: SportsChannel['status']; latencyMs?: number }>
  >({});
  const [favoriteFolders, setFavoriteFolders] = useState<FavoriteFolder[]>(() =>
    withoutPresetFavorites(
      readStorage(profileKey(STORAGE_KEYS.FAVORITE_FOLDERS, profileId), profileId === MAIN_PROFILE_ID ? DEFAULT_FOLDERS : EMPTY_FOLDERS)
    )
  );
  const [alerts, setAlerts] = useState<MatchAlert[]>(() =>
    readStorage(STORAGE_KEYS.ALERTS, [])
  );
  const [replayResume, setReplayResume] = useState<Record<string, number>>(() =>
    readStorage(profileKey(STORAGE_KEYS.REPLAY_RESUME, profileId), {})
  );
  const [themeMode, setThemeMode] = useState<ThemeMode>(() =>
    readStorage<ThemeMode>(STORAGE_KEYS.THEME_MODE, 'dark')
  );
  const tvMode = true;
  const [recentChannelIds, setRecentChannelIds] = useState<string[]>(() =>
    readStorage<string[]>(profileKey(STORAGE_KEYS.RECENT_CHANNELS, profileId), profileId === MAIN_PROFILE_ID ? [DEFAULT_CHANNEL_ID, 'a2i-tv-sn'] : [])
  );
  const [parental, setParental] = useState<ParentalConfig>(() =>
    readStorage<ParentalConfig>(STORAGE_KEYS.PARENTAL, DEFAULT_PARENTAL)
  );
  const [watermarkConfig, setWatermarkConfig] = useState<ChannelWatermarkConfig>(() =>
    normalizeWatermarkConfig(readStorage<unknown>(WATERMARK_STORAGE_KEY, null))
  );
  const [proSettings, setProSettings] = useState<ProPlayerSettings>(() =>
    normalizeProSettings(readStorage<unknown>(PRO_SETTINGS_STORAGE_KEY, null))
  );
  const [promoShowcase, setPromoShowcase] = useState<PromoShowcaseConfig>(() =>
    normalizePromoShowcase(readStorage<unknown>(PROMO_SHOWCASE_STORAGE_KEY, DEFAULT_PROMO_SHOWCASE))
  );
  const [liveSearchQuery, setLiveSearchQuery] = useState('');
  const [sessionUnlocked, setSessionUnlocked] = useState(false);
  const firedReminderIdsRef = useRef<Set<string>>(new Set());

  const [xtreamVodMovies, setXtreamVodMovies] = useState<VodMovieItem[]>(() =>
    readStorage<VodMovieItem[]>(STORAGE_KEYS.XTREAM_VOD_MOVIES, [])
  );
  const [xtreamVodSeries, setXtreamVodSeries] = useState<VodSeriesItem[]>(() =>
    readStorage<VodSeriesItem[]>(STORAGE_KEYS.XTREAM_VOD_SERIES, [])
  );
  const [localXtreamCreds, setLocalXtreamCreds] = useState<XtreamCredsMap>(() =>
    readStorage<XtreamCredsMap>(STORAGE_KEYS.XTREAM_LOCAL_CREDS, {})
  );
  const xtreamSessionCredsRef = useRef<XtreamCredsMap>(
    readStorage<XtreamCredsMap>(STORAGE_KEYS.XTREAM_LOCAL_CREDS, {})
  );
  const [refreshingSourceId, setRefreshingSourceId] = useState<string | null>(null);

  const [zapDigits, setZapDigits] = useState<string>('');
  const zapTimerRef = useRef<number | null>(null);

  const xtreamSources = useMemo(
    () => sources.filter((s) => s.type === 'xtream'),
    [sources]
  );

  const xtreamChannelCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const ch of customChannels) {
      counts[ch.sourceId] = (counts[ch.sourceId] || 0) + 1;
    }
    return counts;
  }, [customChannels]);

  const activeXtreamSource = useMemo(
    () => xtreamSources.find((s) => s.id === activeXtreamSourceId) || xtreamSources[0] || null,
    [xtreamSources, activeXtreamSourceId]
  );

  const mergedFreeCatalogChannels = useMemo<SportsChannel[]>(() => {
    const base = WORLD_FREE_SPORTS_CHANNELS.map((ch) => {
      const override = builtinStatuses[ch.id];
      return override ? { ...ch, status: override.status, latencyMs: override.latencyMs } : ch;
    });
    return deduplicateChannels([...base, ...githubIptvChannels]);
  }, [builtinStatuses, githubIptvChannels]);

  const unfilteredCatalogChannels = useMemo<SportsChannel[]>(() => {
    return selectCatalogChannels(
      mergedFreeCatalogChannels,
      customChannels,
      sources,
      catalogMode,
      activeXtreamSourceId
    );
  }, [mergedFreeCatalogChannels, customChannels, sources, catalogMode, activeXtreamSourceId]);

  // Auto-sync official GitHub IPTV-Org playlists (Sénégal, Sport, Francophone) and deduplicate
  useEffect(() => {
    let active = true;
    fetch(resolveCastApiUrl('/api/iptv-org-bundle'))
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { packs?: Array<{ key: string; label: string; content: string }> } | null) => {
        if (!active || !data || !Array.isArray(data.packs)) return;
        const parsedAll: SportsChannel[] = [];
        for (const pack of data.packs) {
          const parsed = parseM3uPlaylist(pack.content || '', {
            sourceId: `iptv-org-${pack.key}`,
            sourceName: pack.label,
            sportsOnly: false,
            defaultCategory: pack.key === 'sports' ? 'Sport' : undefined,
            defaultCountry: pack.key === 'sn' ? { country: 'Sénégal', code: 'SN' } : undefined,
            maxChannels: 600,
          });
          parsedAll.push(...parsed);
        }
        const deduped = deduplicateChannels(parsedAll);
        if (deduped.length > 0) {
          setGithubIptvChannels(deduped);
          writeStorage(STORAGE_KEYS.GITHUB_IPTV_ORG, deduped);
        }
      })
      .catch(() => {
        // Offline or GitHub unavailable: keep cached channels
      });
    return () => {
      active = false;
    };
  }, []);

  const allChannels = useMemo<SportsChannel[]>(() => {
    const visible = filterHiddenChannels(unfilteredCatalogChannels, proSettings);
    if (profile.kids) {
      const forKids = visible.filter(isKidsChannel);
      return forKids.length > 0 ? forKids : mergedFreeCatalogChannels.filter(isKidsChannel);
    }
    return visible.length > 0 ? visible : unfilteredCatalogChannels;
  }, [unfilteredCatalogChannels, proSettings, profile.kids, mergedFreeCatalogChannels]);

  const { movies: allVodMovies, series: allVodSeries } = useMemo(
    () => {
      const vod = selectCatalogVod(
        FREE_VOD_MOVIES,
        FREE_VOD_SERIES,
        xtreamVodMovies,
        xtreamVodSeries,
        catalogMode,
        activeXtreamSourceId
      );
      if (!profile.kids) return vod;
      return {
        movies: vod.movies.filter((m) => isKidsVodCategory(m.categoryName)),
        series: vod.series.filter((m) => isKidsVodCategory(m.categoryName)),
      };
    },
    [xtreamVodMovies, xtreamVodSeries, catalogMode, activeXtreamSourceId, profile.kids]
  );

  const [activeChannelId, setActiveChannelId] = useState<string>(() => {
    const savedSettings = normalizeProSettings(readStorage<unknown>(PRO_SETTINGS_STORAGE_KEY, null));
    if (savedSettings.startOnLastChannel) {
      const savedRecent = readStorage<string[]>(profileKey(STORAGE_KEYS.RECENT_CHANNELS, profileId), []);
      if (savedRecent.length > 0 && savedRecent[0]) {
        return savedRecent[0];
      }
    }
    return DEFAULT_CHANNEL_ID;
  });
  const [previousChannelId, setPreviousChannelId] = useState<string | null>(() => {
    const savedRecent = readStorage<string[]>(profileKey(STORAGE_KEYS.RECENT_CHANNELS, profileId), []);
    return savedRecent.length > 1 ? savedRecent[1] : null;
  });
  const [activeReplay, setActiveReplay] = useState<ReplayItem | null>(null);

  const [browseMode, setBrowseMode] = useState<TvBrowseMode>(() =>
    readStorage<TvBrowseMode>(STORAGE_KEYS.BROWSE_MODE, 'country')
  );
  const [selectedCountry, setSelectedCountry] = useState<string>('Tous');
  const [selectedCategory, setSelectedCategory] = useState<TvCategory>('Tous');
  const [selectedGroup, setSelectedGroup] = useState<string>('Tous');

  const [scores, setScores] = useState<LiveMatchScore[]>([]);
  const [scoresLoading, setScoresLoading] = useState(false);
  const [scoresUpdatedAt, setScoresUpdatedAt] = useState<string | null>(null);

  const [liveToast, setLiveToast] = useState<LiveToast | null>(null);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.CUSTOM_CHANNELS, customChannels);
  }, [customChannels]);
  useEffect(() => {
    writeStorage(STORAGE_KEYS.SOURCES, sources);
  }, [sources]);
  useEffect(() => {
    writeStorage(profileKey(STORAGE_KEYS.FAVORITE_FOLDERS, profileIdRef.current), favoriteFolders);
  }, [favoriteFolders]);
  useEffect(() => {
    writeStorage(STORAGE_KEYS.ALERTS, alerts);
  }, [alerts]);
  useEffect(() => {
    writeStorage(profileKey(STORAGE_KEYS.REPLAY_RESUME, profileIdRef.current), replayResume);
  }, [replayResume]);
  useEffect(() => {
    writeStorage(STORAGE_KEYS.THEME_MODE, themeMode);
  }, [themeMode]);
  useEffect(() => {
    writeStorage(STORAGE_KEYS.TV_MODE, tvMode);
  }, [tvMode]);
  useEffect(() => {
    writeStorage(STORAGE_KEYS.BROWSE_MODE, browseMode);
  }, [browseMode]);
  useEffect(() => {
    writeStorage(profileKey(STORAGE_KEYS.RECENT_CHANNELS, profileIdRef.current), recentChannelIds);
  }, [recentChannelIds]);
  useEffect(() => {
    writeStorage(profileKey(STORAGE_KEYS.WATCHED, profileIdRef.current), watched);
  }, [watched]);
  useEffect(() => {
    writeStorage(profileKey(STORAGE_KEYS.CHANNEL_MINUTES, profileIdRef.current), channelMinutes);
  }, [channelMinutes]);
  useEffect(() => {
    writeStorage(STORAGE_KEYS.PROFILES, profiles);
    writeStorage(STORAGE_KEYS.ACTIVE_PROFILE, profileId);
  }, [profiles, profileId]);
  useEffect(() => {
    writeStorage(STORAGE_KEYS.PARENTAL, parental);
  }, [parental]);
  useEffect(() => {
    writeStorage(WATERMARK_STORAGE_KEY, watermarkConfig);
  }, [watermarkConfig]);
  useEffect(() => {
    writeStorage(PROMO_SHOWCASE_STORAGE_KEY, promoShowcase);
  }, [promoShowcase]);
  useEffect(() => {
    writeStorage(STORAGE_KEYS.CATALOG_MODE, catalogMode);
  }, [catalogMode]);
  useEffect(() => {
    writeStorage(STORAGE_KEYS.ACTIVE_XTREAM_SOURCE, activeXtreamSourceId);
  }, [activeXtreamSourceId]);
  useEffect(() => {
    writeStorage(STORAGE_KEYS.AUTO_LAUNCH, autoLaunchMode);
  }, [autoLaunchMode]);
  useEffect(() => {
    writeStorage(STORAGE_KEYS.XTREAM_LOCAL_CREDS, localXtreamCreds);
  }, [localXtreamCreds]);
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.XTREAM_VOD_MOVIES, JSON.stringify(xtreamVodMovies.slice(0, 150)));
    } catch {
      // Ignore storage quota overflow on huge VOD libraries
    }
  }, [xtreamVodMovies]);
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.XTREAM_VOD_SERIES, JSON.stringify(xtreamVodSeries.slice(0, 100)));
    } catch {
      // Ignore storage quota overflow
    }
  }, [xtreamVodSeries]);

  const cloudPayload = useMemo<CloudSyncPayload>(
    () => ({
      themeMode,
      tvMode,
      favoriteFolders,
      recentChannelIds,
      alerts,
      replayResume,
      parental,
    }),
    [themeMode, tvMode, favoriteFolders, recentChannelIds, alerts, replayResume, parental]
  );

  useEffect(() => {
    let unsubProfile: (() => void) | null = null;
    const unsubAuth = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }
      if (firebaseUser && firebaseUser.emailVerified) {
        setSyncStatus('syncing');
        unsubProfile = subscribeUserProfile(
          firebaseUser.uid,
          (remote) => {
            const fingerprint = JSON.stringify(remote);
            lastCloudFingerprintRef.current = fingerprint;
            setThemeMode(remote.themeMode);
            setAlerts(remote.alerts);
            // The online account belongs to the main profile
            if (profileIdRef.current === MAIN_PROFILE_ID) {
              suppressNextCloudWriteRef.current = true;
              if (remote.favoriteFolders.length > 0) setFavoriteFolders(withoutPresetFavorites(remote.favoriteFolders));
              if (remote.recentChannelIds.length > 0) setRecentChannelIds(remote.recentChannelIds);
              setReplayResume(remote.replayResume);
            } else {
              if (remote.favoriteFolders.length > 0) writeStorage(STORAGE_KEYS.FAVORITE_FOLDERS, remote.favoriteFolders);
              if (remote.recentChannelIds.length > 0) writeStorage(STORAGE_KEYS.RECENT_CHANNELS, remote.recentChannelIds);
              writeStorage(STORAGE_KEYS.REPLAY_RESUME, remote.replayResume);
            }
            setParental(remote.parental);
            setSyncStatus('synced');
            setLastSyncedAt(new Date().toISOString());
          },
          () => setSyncStatus('error')
        );
      } else {
        setSyncStatus('idle');
      }
    });

    return () => {
      if (unsubProfile) unsubProfile();
      unsubAuth();
    };
  }, []);

  useEffect(() => {
    if (!user || !user.emailVerified || profileId !== MAIN_PROFILE_ID) return;
    const fingerprint = JSON.stringify(cloudPayload);
    if (suppressNextCloudWriteRef.current) {
      suppressNextCloudWriteRef.current = false;
      lastCloudFingerprintRef.current = fingerprint;
      return;
    }
    if (fingerprint === lastCloudFingerprintRef.current) return;

    const timer = window.setTimeout(async () => {
      setSyncStatus('syncing');
      try {
        await saveUserProfileToCloud(user.uid, cloudPayload);
        lastCloudFingerprintRef.current = fingerprint;
        setSyncStatus('synced');
        setLastSyncedAt(new Date().toISOString());
      } catch {
        setSyncStatus('error');
      }
    }, 1800);

    return () => window.clearTimeout(timer);
  }, [user, cloudPayload, profileId]);

  const handleManualCloudSync = async () => {
    if (!user || !user.emailVerified || profileId !== MAIN_PROFILE_ID) return;
    setSyncStatus('syncing');
    await saveUserProfileToCloud(user.uid, cloudPayload);
    lastCloudFingerprintRef.current = JSON.stringify(cloudPayload);
    setSyncStatus('synced');
    setLastSyncedAt(new Date().toISOString());
  };

  useEffect(() => {
    const root = document.documentElement;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const hour = new Date().getHours();
      const isEvening = hour >= 19 || hour < 7;
      const shouldBeDark =
        themeMode === 'dark' || (themeMode === 'auto' && (mq.matches || isEvening));
      root.classList.toggle('dark', shouldBeDark);
    };

    applyTheme();
    mq.addEventListener('change', applyTheme);
    const interval = window.setInterval(applyTheme, 60000);
    return () => {
      mq.removeEventListener('change', applyTheme);
      window.clearInterval(interval);
    };
  }, [themeMode]);

  useEffect(() => {
    document.documentElement.classList.add('tv-mode');
  }, []);

  useEffect(() => {
    document.documentElement.dataset.themeAccent = proSettings.themePreset;
  }, [proSettings.themePreset]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [showWelcomeScreen]);

  const fetchLiveScores = useCallback(async () => {
    setScoresLoading(true);
    try {
      const res = await fetch(resolveCastApiUrl('/api/live-scores'));
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.matches)) {
          setScores(data.matches);
          setScoresUpdatedAt(data.updatedAt || new Date().toISOString());
        }
      }
    } catch {
      // Hors ligne : on garde les derniers scores reels recus
    } finally {
      setScoresLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLiveScores();
  }, [fetchLiveScores]);

  // Real guide only: programmes come from the user's own Xtream provider
  const [epgByChannel, setEpgByChannel] = useState<Record<string, EpgProgram[]>>({});
  const epgRequestedAtRef = useRef<Map<string, number>>(new Map());
  const rawEpgPrograms = useMemo(() => Object.values(epgByChannel).flat(), [epgByChannel]);
  const epgPrograms = useMemo(
    () => applyEpgOffsetToPrograms(rawEpgPrograms, proSettings.epgOffsetHours),
    [rawEpgPrograms, proSettings.epgOffsetHours]
  );
  const guideChannels = useMemo(
    () => allChannels.filter((c) => c.sourceId.startsWith('xtream-') && parseXtreamLiveUrl(c.streamUrl) !== null),
    [allChannels]
  );
  const requestEpg = useCallback(async (channels: SportsChannel[]) => {
    const requestedAt = epgRequestedAtRef.current;
    const due = channels.filter(
      (c) => c.sourceId.startsWith('xtream-') && parseXtreamLiveUrl(c.streamUrl) !== null && Date.now() - (requestedAt.get(c.id) || 0) > 20 * 60000
    );
    if (due.length === 0) return;
    due.forEach((c) => requestedAt.set(c.id, Date.now()));
    try {
      // The guide answers for 24 channels at a time
      for (let i = 0; i < due.length; i += 24) {
        const loaded = await loadXtreamEpg(due.slice(i, i + 24));
        setEpgByChannel((prev) => ({ ...prev, ...loaded }));
      }
    } catch {
      due.forEach((c) => requestedAt.delete(c.id));
    }
  }, []);

  const allUnfilteredCountries = useMemo(
    () => extractChannelCountries(unfilteredCatalogChannels),
    [unfilteredCatalogChannels]
  );

  const allUnfilteredGroups = useMemo(
    () => extractChannelGroups(unfilteredCatalogChannels),
    [unfilteredCatalogChannels]
  );

  const availableCountries = useMemo(
    () => extractChannelCountries(allChannels),
    [allChannels]
  );

  const allGroups = useMemo(() => {
    const subset = selectedCategory === 'Tous' ? allChannels : allChannels.filter((c) => c.category === selectedCategory);
    return extractChannelGroups(subset);
  }, [allChannels, selectedCategory]);

  useEffect(() => {
    try {
      localStorage.setItem(PRO_SETTINGS_STORAGE_KEY, JSON.stringify(proSettings));
    } catch {
      // Ignore storage quota issues
    }
  }, [proSettings]);

  // Silent background check for a newer GitHub APK release (once per session when enabled)
  const autoUpdateCheckedRef = useRef(false);
  useEffect(() => {
    if (autoUpdateCheckedRef.current || !proSettings.autoCheckUpdates) return;
    const installed = getInstalledAppVersion();
    const targetRepo = (proSettings.githubUpdateRepo || installed.githubRepo || '').trim();
    if (!targetRepo) return;
    autoUpdateCheckedRef.current = true;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      checkForGithubAppUpdate(targetRepo)
        .then((res) => {
          if (cancelled) return;
          setAppUpdateResult(res);
          if (
            res.status === 'update_available' &&
            res.remote &&
            readStorage<string>(STORAGE_KEYS.UPDATE_DISMISSED, '') !== res.remote.versionName
          ) {
            setAppUpdateModalOpen(true);
          }
        })
        .catch(() => {
          // Silent background failure
        });
    }, 2500);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [proSettings.autoCheckUpdates, proSettings.githubUpdateRepo]);

  const filteredChannels = useMemo(
    () =>
      filterChannelsForTv(allChannels, {
        browseMode,
        selectedCountry,
        selectedCategory,
        selectedGroup,
        hasProviderGroups: false,
        searchQuery: liveSearchQuery,
      }),
    [
      allChannels,
      browseMode,
      selectedCountry,
      selectedCategory,
      selectedGroup,
      allGroups.length,
      liveSearchQuery,
    ]
  );

  const activeChannel = useMemo(
    () => allChannels.find((c) => c.id === activeChannelId) || allChannels[0] || null,
    [allChannels, activeChannelId]
  );

  const activeChannelIndex = useMemo(() => {
    if (!activeChannel) return 1;
    return activeChannel.number ?? 1;
  }, [activeChannel]);

  const recentChannels = useMemo(() => {
    return recentChannelIds
      .map((id) => allChannels.find((c) => c.id === id))
      .filter((c): c is SportsChannel => Boolean(c));
  }, [recentChannelIds, allChannels]);

  const multiviewEligibleChannels = useMemo(
    () => allChannels.filter((c) => !isChannelParentallyLocked(c, parental, sessionUnlocked)),
    [allChannels, parental, sessionUnlocked]
  );

  const favoriteIds = useMemo(() => {
    // The star means "Mes Favoris" only: other lists must not light it up, or it could not be switched off
    return new Set(favoriteFolders.find((f) => f.id === 'default')?.channelIds || []);
  }, [favoriteFolders]);
  const favoritesElsewhere = useMemo(() => {
    if (profile.kids) return 0;
    const here = new Set(allChannels.map((c) => c.id));
    return [...mergedFreeCatalogChannels, ...customChannels].filter((c) => favoriteIds.has(c.id) && !here.has(c.id)).length;
  }, [favoriteIds, allChannels, mergedFreeCatalogChannels, customChannels, profile.kids]);

  useEffect(() => {
    if (activeChannel) void requestEpg([activeChannel]);
  }, [activeChannel, requestEpg]);

  const currentProgram = activeChannel ? getCurrentProgramForChannel(epgPrograms, activeChannel.id) : undefined;
  const nextProgram = activeChannel ? getNextProgramForChannel(epgPrograms, activeChannel.id) : undefined;

  const requestUnlockFor = useCallback((label: string, onUnlockedAction: () => void) => {
    pendingUnlockActionRef.current = onUnlockedAction;
    setParentalModal({ open: true, mode: 'unlock', targetLabel: label });
  }, []);

  const activateChannelDirectly = useCallback((ch: SportsChannel) => {
    setActiveReplay(null);
    setActiveChannelId((currentId) => {
      if (currentId && currentId !== ch.id) {
        setPreviousChannelId(currentId);
      }
      return ch.id;
    });
    setRecentChannelIds((prev) => pushRecentChannelId(prev, ch.id, 10));
    setSection('live');
    if (!tvMode) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [tvMode]);

  const handleSelectChannel = useCallback(
    (ch: SportsChannel) => {
      if (isChannelParentallyLocked(ch, parental, sessionUnlocked)) {
        // The PIN box cannot be seen under the fullscreen picture
        const wasFullscreen = Boolean(document.querySelector('[data-testid="video-player-stage"][data-fullscreen="true"]'));
        if (wasFullscreen) window.dispatchEvent(new Event('xalam:exit-fullscreen'));
        requestUnlockFor(`${ch.name} (${ch.category})`, () => {
          activateChannelDirectly(ch);
          if (wasFullscreen) window.setTimeout(() => window.dispatchEvent(new Event('xalam:enter-fullscreen')), 250);
        });
        return;
      }
      activateChannelDirectly(ch);
    },
    [parental, sessionUnlocked, requestUnlockFor, activateChannelDirectly]
  );

  /** Picking a channel from Favoris, the guide or multi-écran opens it straight in fullscreen (after the PIN when it is locked). */
  const handleOpenChannelFullscreen = useCallback(
    (ch: SportsChannel) => {
      returnToFavoritesRef.current = false;
      const open = () => {
        activateChannelDirectly(ch);
        window.setTimeout(() => window.dispatchEvent(new Event('xalam:enter-fullscreen')), 250);
      };
      if (isChannelParentallyLocked(ch, parental, sessionUnlocked)) {
        requestUnlockFor(`${ch.name} (${ch.category})`, open);
        return;
      }
      open();
    },
    [parental, sessionUnlocked, requestUnlockFor, activateChannelDirectly]
  );

  // One minute watched = one point for "Vos chaînes"
  useEffect(() => {
    if (showWelcomeScreen || section !== 'live' || activeReplay || !activeChannel) return;
    const id = window.setInterval(() => {
      const video = document.querySelector('video');
      if (!video || video.paused || video.readyState < 2) return;
      setChannelMinutes((prev) => ({ ...prev, [activeChannel.id]: (prev[activeChannel.id] || 0) + 1 }));
    }, 60000);
    return () => window.clearInterval(id);
  }, [showWelcomeScreen, section, activeReplay, activeChannel?.id]);

  const homeChannels = useMemo(() => {
    const used = Object.keys(channelMinutes).length > 0 || recentChannelIds.length > 2;
    return used ? topChannels(channelMinutes, recentChannelIds, allChannels) : [];
  }, [channelMinutes, recentChannelIds, allChannels]);
  const homeGuideChannels = useMemo(() => {
    const favourites = allChannels.filter((c) => favoriteIds.has(c.id));
    const open = (list: SportsChannel[]) => list.filter((c) => !isChannelParentallyLocked(c, parental, sessionUnlocked));
    const guided = (list: SportsChannel[]) => list.filter((c) => c.sourceId.startsWith('xtream-'));
    return pickGuideCandidates(guided(open([...homeChannels, ...favourites])), guided(open(allChannels)));
  }, [homeChannels, allChannels, favoriteIds, parental, sessionUnlocked]);
  useEffect(() => {
    if (!showWelcomeScreen) return;
    void requestEpg(homeGuideChannels);
    const id = window.setInterval(() => void requestEpg(homeGuideChannels), 5 * 60000);
    return () => window.clearInterval(id);
  }, [showWelcomeScreen, homeGuideChannels, requestEpg]);

  /** Films left unfinished, from the sources in use; those started before this list existed are added at the end */
  const homeWatched = useMemo(() => {
    const inUse = (sourceId: string) =>
      catalogMode === 'xtream_only' ? sourceId === activeXtreamSource?.id : sourceId === 'builtin-vod' || sources.some((s) => s.id === sourceId);
    const list = watched.filter(
      (w) => inUse(w.item.channelId) && (w.seconds > 10 || w.key.startsWith('series-')) && (!profile.kids || isKidsVodCategory(w.item.competition))
    );
    const known = new Set(watched.map((w) => w.key));
    const older = allVodMovies
      .map((m) => ({ ...movieToReplay(m), seconds: replayResume[`vod-movie-${m.id}`] || 0 }))
      .filter((o) => o.seconds > 10 && !known.has(o.meta.key) && !isFinished(o.seconds, o.item.durationMinutes * 60))
      .map((o): WatchedItem => ({ ...o.meta, item: o.item, seconds: o.seconds, duration: o.item.durationMinutes * 60 }));
    return [...list, ...older].slice(0, 12);
  }, [watched, allVodMovies, replayResume, catalogMode, activeXtreamSource?.id, sources, profile.kids]);

  const recallChannel = useMemo(() => {
    const candidateId =
      previousChannelId && previousChannelId !== activeChannel?.id
        ? previousChannelId
        : recentChannelIds.find((id) => id !== activeChannel?.id) || null;
    if (!candidateId) return null;
    return allChannels.find((c) => c.id === candidateId) || null;
  }, [previousChannelId, recentChannelIds, activeChannel?.id, allChannels]);

  const handleRecallChannel = useCallback(() => {
    if (recallChannel) {
      handleSelectChannel(recallChannel);
    }
  }, [recallChannel, handleSelectChannel]);

  const handleNavigateSection = useCallback(
    (next: AppSection) => {
      openedFromHomeRef.current = false;
      if (next === 'vod' && isScopeParentallyLocked('VOD', parental, sessionUnlocked)) {
        requestUnlockFor('Catalogue VOD (Films & Séries)', () => setSection('vod'));
        return;
      }
      if (next === 'sources' && isScopeParentallyLocked('Sources M3U', parental, sessionUnlocked)) {
        requestUnlockFor('Sources M3U & Xtream', () => setSection('sources'));
        return;
      }
      setSection(next);
    },
    [parental, sessionUnlocked, requestUnlockFor]
  );

  const handleOpenSourcesModal = () => {
    if (isScopeParentallyLocked('Sources M3U', parental, sessionUnlocked)) {
      requestUnlockFor('Sources M3U & Xtream', () => setSourcesModalOpen(true));
      return;
    }
    setSourcesModalOpen(true);
  };

  const zapChannel = useCallback(
    (delta: number) => {
      const list = filteredChannels.length > 0 ? filteredChannels : allChannels;
      if (list.length === 0) return;
      const idx = list.findIndex((c) => c.id === activeChannel?.id);
      const nextIdx = idx < 0 ? 0 : (idx + delta + list.length) % list.length;
      handleSelectChannel(list[nextIdx]);
    },
    [filteredChannels, allChannels, activeChannel?.id, handleSelectChannel]
  );

  const commitNumericZap = useCallback(
    (digits: string) => {
      if (zapTimerRef.current) {
        window.clearTimeout(zapTimerRef.current);
        zapTimerRef.current = null;
      }
      const target = resolveChannelByZapDigits(allChannels, digits);
      setZapDigits('');
      if (target) {
        handleSelectChannel(target);
      }
    },
    [allChannels, handleSelectChannel]
  );

  const [tvKeyboardSession, setTvKeyboardSession] = useState<{
    target: TvEditableElement;
    label: string;
    initialValue: string;
    kind: TvInputKind;
  } | null>(null);

  const [selectTarget, setSelectTarget] = useState<HTMLSelectElement | null>(null);

  const openTvKeyboardForElement = useCallback((el: TvEditableElement) => {
    const label = resolveTvInputLabel(el);
    const kind = resolveTvInputKind(el);
    const currentValue = el.value;

    // 1. Inside the Fire TV / Android TV APK: open the native Android EditText dialog
    //    which guarantees the official Fire TV keyboard + Alexa voice dictation pops up.
    const openedNative = openNativeTvTextInput({
      label,
      currentValue,
      inputKind: kind,
      onResult: (nextValue) => {
        applyValueToReactInput(el, nextValue);
        window.requestAnimationFrame(() => {
          el.focus({ preventScroll: true });
        });
      },
      onCancel: () => {
        window.requestAnimationFrame(() => {
          el.focus({ preventScroll: true });
        });
      },
    });
    if (openedNative) return;

    // 2. In Fire TV Silk / Smart TV browser (or older APK): open our built-in D-pad TV keyboard.
    setTvKeyboardSession({
      target: el,
      label,
      initialValue: currentValue,
      kind,
    });
  }, []);

  /** "Later" stays later: the same version is not offered again at each start (Settings still offers it). */
  const dismissAppUpdate = useCallback(() => {
    if (appUpdateResult?.remote) writeStorage(STORAGE_KEYS.UPDATE_DISMISSED, appUpdateResult.remote.versionName);
    setAppUpdateModalOpen(false);
  }, [appUpdateResult]);

  const handleBackNavigation = useCallback((): boolean => {
    if (tvKeyboardSession) {
      const prevEl = tvKeyboardSession.target;
      setTvKeyboardSession(null);
      if (prevEl && prevEl.isConnected) {
        window.requestAnimationFrame(() => {
          prevEl.focus({ preventScroll: true });
        });
      }
      return true;
    }

    const higherModalOpen =
      sourcesModalOpen || settingsModalOpen || accountModalOpen || parentalModal.open || castModalOpen || watchOpen || appUpdateModalOpen;
    if ((selectTarget || !higherModalOpen) && closeOpenLocalDialog()) return true;

    const isStageFullscreen = Boolean(
      document.fullscreenElement ||
        document.querySelector('[data-testid="video-player-stage"][data-fullscreen="true"]')
    );

    const action = computeBackNavigationAction({
      showWelcomeScreen,
      hasZapDigits: Boolean(zapDigits),
      isFullscreen: isStageFullscreen,
      hasOpenModal:
        sourcesModalOpen ||
        settingsModalOpen ||
        accountModalOpen ||
        parentalModal.open ||
        castModalOpen ||
        watchOpen ||
        appUpdateModalOpen,
      hasActiveReplay: Boolean(activeReplay),
      section,
    });

    switch (action) {
      case 'clear_zap':
        if (zapTimerRef.current) window.clearTimeout(zapTimerRef.current);
        setZapDigits('');
        return true;
      case 'exit_fullscreen':
        window.dispatchEvent(new Event('xalam:exit-fullscreen'));
        if (activeReplay && returnToVodRef.current) {
          returnToVodRef.current = false;
          setActiveReplay(null);
          setSection('vod');
          if (returnToHomeRef.current) setShowWelcomeScreen(true);
          returnToHomeRef.current = false;
          if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
          return true;
        }
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        }
        if (!activeReplay && returnToFavoritesRef.current) {
          returnToFavoritesRef.current = false;
          setSection('favorites');
          return true;
        }
        window.setTimeout(() => {
          document.querySelector<HTMLElement>('[data-tv-zone="channels"][data-tv-active="true"]')?.focus();
        }, 50);
        return true;
      case 'close_modal':
        if (appUpdateModalOpen) dismissAppUpdate();
        if (sourcesModalOpen) setSourcesModalOpen(false);
        if (settingsModalOpen) setSettingsModalOpen(false);
        if (accountModalOpen) setAccountModalOpen(false);
        if (castModalOpen) setCastModalOpen(false);
        if (watchOpen) {
          setWatchOpen(false);
          setWatchRoomId(null);
        }
        if (parentalModal.open) setParentalModal((p) => ({ ...p, open: false }));
        return true;
      case 'exit_replay':
        setActiveReplay(null);
        if (returnToVodRef.current) setSection('vod');
        if (returnToHomeRef.current) setShowWelcomeScreen(true);
        returnToHomeRef.current = false;
        returnToVodRef.current = false;
        return true;
      case 'go_live':
        setSection('live');
        if (openedFromHomeRef.current) setShowWelcomeScreen(true);
        openedFromHomeRef.current = false;
        return true;
      case 'open_welcome':
        setShowWelcomeScreen(true);
        return true;
      case 'none':
      default:
        return false;
    }
  }, [
    dismissAppUpdate,
    selectTarget,
    tvKeyboardSession,
    showWelcomeScreen,
    zapDigits,
    sourcesModalOpen,
    settingsModalOpen,
    accountModalOpen,
    parentalModal.open,
    castModalOpen,
    watchOpen,
    appUpdateModalOpen,
    activeReplay,
    section,
  ]);

  useEffect(() => {
    window.__STADETV_HANDLE_BACK__ = handleBackNavigation;
    return () => {
      delete window.__STADETV_HANDLE_BACK__;
    };
  }, [handleBackNavigation]);

  // Keep Fire TV / Android TV focus inside any open [role="dialog"] modal and restore focus on close
  const lastTopDialogRef = useRef<HTMLElement | null>(null);
  const focusBeforeDialogRef = useRef<HTMLElement | null>(null);
  const backgroundShellRef = useRef<HTMLDivElement | null>(null);
  const isTvCastOverlayOpen = Boolean(
    cast.role === 'tv' &&
      cast.activeMedia &&
      cast.activeMedia.id !== dismissedCastMediaId
  );
  const isAnyModalOpen = Boolean(
    settingsModalOpen ||
      castModalOpen ||
      watchOpen ||
      sourcesModalOpen ||
      accountModalOpen ||
      parentalModal.open ||
      isTvCastOverlayOpen ||
      tvKeyboardSession
  );

  // A screen that opens without its own starting point keeps the remote on the menu instead of nowhere
  useEffect(() => {
    if (showWelcomeScreen || section === 'live' || section === 'vod') return;
    const id = window.setTimeout(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      document.querySelector<HTMLElement>('[data-tv-zone="nav"][aria-current="page"]')?.focus();
    }, 100);
    return () => window.clearTimeout(id);
  }, [section, showWelcomeScreen]);

  // Lock background shell with HTML `inert` whenever a modal is open so Smart TV / Fire TV WebView
  // spatial focus can NEVER escape or touch controls behind Cast TV, Ensemble, or Paramètres.
  useEffect(() => {
    const el = backgroundShellRef.current;
    if (!el) return;
    (el as HTMLElement & { inert: boolean }).inert = isAnyModalOpen;
  }, [isAnyModalOpen, showWelcomeScreen]);

  /** In fullscreen with hidden controls, OK first brings the controls back instead of pressing an invisible button. */
  const revealFullscreenControls = useCallback((): boolean => {
    const stage = document.querySelector<HTMLElement>('[data-testid="video-player-stage"][data-fullscreen="true"]');
    if (!stage || getTopmostDialog()) return false;
    if (stage.dataset.osd === 'true' && stage.contains(document.activeElement)) return false;
    window.dispatchEvent(new Event('xalam:show-osd'));
    stage.querySelector<HTMLElement>('[data-player-primary]')?.focus({ preventScroll: true });
    return true;
  }, []);

  // Native Fire TV / Android TV APK D-pad bridge (MainActivity.java -> window.__XALAM_DPAD__)
  useEffect(() => {
    window.__XALAM_DPAD__ = (key: string) => {
      const activeEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (key === 'Select') {
        if (revealFullscreenControls()) return true;
        if (activeEl && activeEl !== document.body) {
          if (isEditableTextElement(activeEl)) {
            openTvKeyboardForElement(activeEl);
            return true;
          }
          if (activeEl instanceof HTMLSelectElement) {
            setSelectTarget(activeEl);
            return true;
          }
          activeEl.click();
          return true;
        }
        const topDialog = getTopmostDialog();
        if (topDialog) {
          const focused = focusInitialDialogElement(topDialog);
          if (focused && isEditableTextElement(focused)) {
            openTvKeyboardForElement(focused);
          } else {
            focused?.click();
          }
          return Boolean(focused);
        }
        return false;
      }

      if (
        (key === 'ArrowLeft' || key === 'ArrowRight') &&
        activeEl instanceof HTMLInputElement &&
        !shouldAllowSpatialArrow(activeEl, key)
      ) {
        try {
          const cur = activeEl.selectionStart ?? activeEl.value.length;
          const next = Math.max(0, Math.min(activeEl.value.length, cur + (key === 'ArrowRight' ? 1 : -1)));
          activeEl.setSelectionRange(next, next);
          return true;
        } catch {
          return false;
        }
      }

      const target: EventTarget = activeEl || window;
      const evt = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      target.dispatchEvent(evt);
      return evt.defaultPrevented;
    };
    return () => {
      delete window.__XALAM_DPAD__;
    };
  }, [openTvKeyboardForElement, revealFullscreenControls]);

  useEffect(() => {
    const syncDialogFocus = () => {
      const topDialog = getTopmostDialog();
      if (topDialog) {
        if (lastTopDialogRef.current !== topDialog) {
          if (
            !lastTopDialogRef.current &&
            document.activeElement instanceof HTMLElement &&
            document.activeElement !== document.body &&
            !topDialog.contains(document.activeElement)
          ) {
            focusBeforeDialogRef.current = document.activeElement;
          }
          lastTopDialogRef.current = topDialog;
          window.requestAnimationFrame(() => {
            const currentTop = getTopmostDialog();
            if (currentTop && (!document.activeElement || !currentTop.contains(document.activeElement))) {
              focusInitialDialogElement(currentTop);
            }
          });
        } else if (
          !document.activeElement ||
          document.activeElement === document.body ||
          !topDialog.contains(document.activeElement)
        ) {
          window.requestAnimationFrame(() => {
            const currentTop = getTopmostDialog();
            if (currentTop && (!document.activeElement || !currentTop.contains(document.activeElement))) {
              focusInitialDialogElement(currentTop);
            }
          });
        }
      } else if (lastTopDialogRef.current) {
        lastTopDialogRef.current = null;
        const prev = focusBeforeDialogRef.current;
        focusBeforeDialogRef.current = null;
        if (prev && prev.isConnected) {
          window.requestAnimationFrame(() => {
            prev.focus({ preventScroll: true });
          });
        }
      }
    };

    syncDialogFocus();
    const observer = new MutationObserver(() => {
      syncDialogFocus();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [
    castModalOpen,
    watchOpen,
    settingsModalOpen,
    sourcesModalOpen,
    accountModalOpen,
    parentalModal.open,
    cast.role,
    cast.activeMedia?.id,
    dismissedCastMediaId,
    tvKeyboardSession,
  ]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping = target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
      const activeEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;

      if (e.key === 'Escape' || e.key === 'GoBack' || e.key === 'BrowserBack') {
        if (isTyping && !tvKeyboardSession && e.key !== 'Escape') return;
        const handled = handleBackNavigation();
        if (handled) {
          e.preventDefault();
        }
        return;
      }

      // Fire TV / Android TV / Smart TV remote center OK key ("Select" / OK / keyCode 23 / 66)
      const isTvSelect = isTvSelectKey(e.key, e.keyCode);
      if ((isTvSelect || e.key === 'Enter') && !isTyping && revealFullscreenControls()) {
        e.preventDefault();
        return;
      }

      // Opening TV keyboard when pressing OK/Select (or Enter in TV browser mode) on an editable text input
      if (
        !tvKeyboardSession &&
        activeEl &&
        isEditableTextElement(activeEl) &&
        (isTvSelect || (tvMode && e.key === 'Enter'))
      ) {
        e.preventDefault();
        openTvKeyboardForElement(activeEl);
        return;
      }

      if (
        (isTvSelect || e.key === 'Enter') &&
        activeEl instanceof HTMLInputElement &&
        activeEl.type === 'checkbox'
      ) {
        e.preventDefault();
        activeEl.click();
        return;
      }
      if (isTvSelect && activeEl instanceof HTMLSelectElement) {
        e.preventDefault();
        setSelectTarget(activeEl);
        return;
      }
      if (isTvSelect && activeEl && activeEl !== document.body && !isTyping) {
        e.preventDefault();
        activeEl.click();
        return;
      }

      const topDialog = getTopmostDialog();

      // Trap Tab key inside the topmost open dialog
      if (e.key === 'Tab' && topDialog) {
        const focusables = getFocusableElements(topDialog);
        if (focusables.length > 0) {
          const currentIdx = activeEl ? focusables.indexOf(activeEl) : -1;
          e.preventDefault();
          const nextIdx =
            currentIdx === -1
              ? 0
              : (currentIdx + (e.shiftKey ? -1 : 1) + focusables.length) % focusables.length;
          focusables[nextIdx].focus({ preventScroll: true });
          focusables[nextIdx].scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
        return;
      }

      const arrowDir = resolveTvKeyDirection(e.key, e.keyCode);
      const normalizedArrowKey = arrowDir
        ? (`Arrow${arrowDir[0].toUpperCase()}${arrowDir.slice(1)}` as string)
        : e.key;

      // 1. Any open modal ([role="dialog"]): full spatial D-pad navigation trapped inside modal
      if (arrowDir && topDialog) {
        if (shouldAllowSpatialArrow(activeEl, normalizedArrowKey)) {
          e.preventDefault();
          moveSpatialFocusInContainer(topDialog, arrowDir);
        }
        return;
      }

      const isStageFullscreen = Boolean(
        document.fullscreenElement ||
          document.querySelector('[data-testid="video-player-stage"][data-fullscreen="true"]')
      );

      // 2. WelcomeScreen or non-live TV views: deterministic 2D spatial D-pad navigation
      if (
        arrowDir &&
        tvMode &&
        !isStageFullscreen &&
        (showWelcomeScreen || section !== 'live')
      ) {
        if (shouldAllowSpatialArrow(activeEl, normalizedArrowKey)) {
          e.preventDefault();
          moveSpatialFocusInContainer(document.body, arrowDir);
        }
        return;
      }

      if (showWelcomeScreen || isTyping || sourcesModalOpen || settingsModalOpen || accountModalOpen || parentalModal.open || castModalOpen || watchOpen) return;

      // Fullscreen: Up/Down change channel (live) or show the controls (film); Left/Right move across visible controls, or skip 15 s in a film
      if (isStageFullscreen && section === 'live' && arrowDir) {
        e.preventDefault();
        const stage = document.querySelector<HTMLElement>('[data-testid="video-player-stage"]');
        const osdOpen = stage?.dataset.osd === 'true';
        if (arrowDir === 'up' || arrowDir === 'down') {
          if (activeReplay) revealFullscreenControls();
          else zapChannel(arrowDir === 'down' ? 1 : -1);
          return;
        }
        if (activeReplay && !osdOpen) {
          window.dispatchEvent(new CustomEvent('xalam:seek', { detail: arrowDir === 'right' ? 15 : -15 }));
          return;
        }
        // Left opens the channel list, unless the viewer is already moving across the controls
        if (arrowDir === 'left' && !activeReplay && !(osdOpen && stage?.contains(activeEl))) {
          window.dispatchEvent(new Event('xalam:open-channel-list'));
          return;
        }
        if (revealFullscreenControls()) return;
        const buttons = Array.from(stage?.querySelectorAll<HTMLElement>('[data-tv-zone="player"]') || []);
        if (buttons.length === 0) return;
        const cur = activeEl ? buttons.indexOf(activeEl) : 0;
        buttons[(cur + (arrowDir === 'right' ? 1 : -1) + buttons.length) % buttons.length].focus({ preventScroll: true });
        return;
      }

      if ((e.key === 'r' || e.key === 'R') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (recallChannel) {
          e.preventDefault();
          handleRecallChannel();
        }
        return;
      }

      if (/^[0-9]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setZapDigits((prev) => {
          const next = (prev + e.key).slice(-4);
          if (zapTimerRef.current) window.clearTimeout(zapTimerRef.current);
          zapTimerRef.current = window.setTimeout(() => {
            commitNumericZap(next);
          }, 1100);
          return next;
        });
        return;
      }

      if (e.key === 'Enter' && zapDigits) {
        e.preventDefault();
        commitNumericZap(zapDigits);
        return;
      }

      if (
        tvMode &&
        section === 'live' &&
        !isStageFullscreen &&
        arrowDir
      ) {
        const counts = {
          nav: document.querySelectorAll('[data-tv-zone="nav"]').length,
          mode: document.querySelectorAll('[data-tv-zone="mode"]').length,
          groups: document.querySelectorAll('[data-tv-zone="groups"]').length,
          channels: document.querySelectorAll('[data-tv-zone="channels"]').length,
          player: document.querySelectorAll('[data-tv-zone="player"]').length,
        };
        if (counts.nav + counts.mode + counts.groups + counts.channels + counts.player > 0) {
          e.preventDefault();
          const currentZone = activeEl?.dataset?.tvZone as TvZone | undefined;
          const currentIndex = Number(activeEl?.dataset?.tvIndex ?? '0');
          const activeFilteredIdx = Math.max(
            0,
            filteredChannels.findIndex((c) => c.id === activeChannel?.id)
          );
          const activeGroupEl = document.querySelector<HTMLElement>(
            '[data-tv-zone="groups"][data-tv-active-group="true"]'
          );
          const activeGroupIdx = Number(activeGroupEl?.dataset?.tvIndex ?? '0');

          const nextTarget = currentZone
            ? computeTvDpadTransition(
                { zone: currentZone, index: Number.isFinite(currentIndex) ? currentIndex : 0 },
                arrowDir,
                counts,
                activeFilteredIdx,
                Number.isFinite(activeGroupIdx) ? activeGroupIdx : 0
              )
            : counts.channels > 0
              ? { zone: 'channels' as TvZone, index: activeFilteredIdx }
              : counts.nav > 0
                ? { zone: 'nav' as TvZone, index: 0 }
                : null;

          if (nextTarget) {
            const nextEl = document.querySelector<HTMLElement>(
              `[data-tv-zone="${nextTarget.zone}"][data-tv-index="${nextTarget.index}"]`
            );
            if (nextEl) {
              nextEl.focus({ preventScroll: true });
              nextEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            }
          }
          return;
        }
      }

      if (e.key === 'PageUp' || e.key === 'ChannelUp' || e.key === 'MediaTrackNext') {
        e.preventDefault();
        zapChannel(1);
      } else if (e.key === 'PageDown' || e.key === 'ChannelDown' || e.key === 'MediaTrackPrevious') {
        e.preventDefault();
        zapChannel(-1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    tvMode,
    section,
    filteredChannels,
    activeChannel?.id,
    showWelcomeScreen,
    sourcesModalOpen,
    accountModalOpen,
    settingsModalOpen,
    parentalModal.open,
    castModalOpen,
    watchOpen,
    zapDigits,
    zapChannel,
    commitNumericZap,
    handleBackNavigation,
    recallChannel,
    handleRecallChannel,
    tvKeyboardSession,
    openTvKeyboardForElement,
  ]);

  const zapPreviewChannel = useMemo(
    () => (zapDigits ? resolveChannelByZapDigits(allChannels, zapDigits) : null),
    [allChannels, zapDigits]
  );

  const verifyChannel = useCallback(async (channel: SportsChannel) => {
    const updateStatus = (status: SportsChannel['status'], latencyMs?: number) => {
      if (channel.sourceId === 'builtin') {
        setBuiltinStatuses((prev) => ({ ...prev, [channel.id]: { status, latencyMs } }));
      } else {
        setCustomChannels((prev) =>
          prev.map((c) => (c.id === channel.id ? { ...c, status, latencyMs } : c))
        );
      }
    };

    // The web server cannot judge a provider that only accepts the user's own network
    if (isNativeApp() && channel.sourceId.startsWith('xtream-')) return;

    updateStatus('checking');
    try {
      const res = await fetch(resolveCastApiUrl('/api/verify-stream'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: channel.streamUrl }),
      });
      const data = await res.json();
      if (data.reachable) {
        updateStatus('verified', data.latencyMs);
      } else if (channel.fallbackStreamUrl) {
        const fbRes = await fetch(resolveCastApiUrl('/api/verify-stream'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: channel.fallbackStreamUrl }),
        });
        const fbData = await fbRes.json();
        updateStatus(fbData.reachable ? 'verified' : 'offline', fbData.latencyMs || data.latencyMs);
      } else {
        updateStatus('offline');
      }
    } catch {
      updateStatus('offline');
    }
  }, []);

  const handleSelectCategory = (cat: TvCategory) => {
    if (cat !== 'Tous' && isScopeParentallyLocked(cat, parental, sessionUnlocked)) {
      requestUnlockFor(`Catégorie ${cat}`, () => {
        setSelectedCategory(cat);
      });
      return;
    }
    setSelectedCategory(cat);
  };

  const handleToggleFavorite = (channelId: string) => {
    setFavoriteFolders((prev) =>
      prev.map((folder) => {
        if (folder.id !== 'default') return folder;
        const exists = folder.channelIds.includes(channelId);
        return {
          ...folder,
          channelIds: exists
            ? folder.channelIds.filter((id) => id !== channelId)
            : [...folder.channelIds, channelId],
        };
      })
    );
  };

  const handleCreateFolder = (name: string) => {
    setFavoriteFolders((prev) => [...prev, { id: `folder-${Date.now()}`, name, channelIds: [] }]);
  };

  const handleDeleteFolder = (folderId: string) => {
    setFavoriteFolders((prev) => prev.filter((f) => f.id !== folderId));
  };

  const handleAddChannelToFolder = (folderId: string, channelId: string) => {
    setFavoriteFolders((prev) =>
      prev.map((f) =>
        f.id === folderId && !f.channelIds.includes(channelId)
          ? { ...f, channelIds: [...f.channelIds, channelId] }
          : f
      )
    );
  };

  const handleRemoveChannelFromFolder = (folderId: string, channelId: string) => {
    setFavoriteFolders((prev) =>
      prev.map((f) =>
        f.id === folderId ? { ...f, channelIds: f.channelIds.filter((id) => id !== channelId) } : f
      )
    );
  };

  const handleMoveChannelInFolder = (folderId: string, channelId: string, beforeId: string) => {
    setFavoriteFolders((prev) =>
      prev.map((f) => {
        if (f.id !== folderId || !f.channelIds.includes(channelId)) return f;
        const rest = f.channelIds.filter((id) => id !== channelId);
        const at = rest.indexOf(beforeId);
        return at < 0 ? f : { ...f, channelIds: [...rest.slice(0, at), channelId, ...rest.slice(at)] };
      })
    );
  };

  const handleImportChannels = (
    newSource: PlaylistSource,
    imported: SportsChannel[],
    vodPayload?: XtreamVodImportPayload
  ) => {
    setSources((prev) => {
      const withoutDup = prev.filter((s) => s.id !== newSource.id);
      return [newSource, ...withoutDup];
    });
    if (imported.length > 0) {
      setCustomChannels((prev) => {
        const withoutOld = prev.filter((c) => c.sourceId !== newSource.id);
        return [...imported, ...withoutOld];
      });
    }
    if (vodPayload) {
      xtreamSessionCredsRef.current[vodPayload.sourceId] = vodPayload.sessionCreds;
      setXtreamVodMovies((prev) => [
        ...vodPayload.movies,
        ...prev.filter((m) => m.sourceId !== vodPayload.sourceId),
      ]);
      setXtreamVodSeries((prev) => [
        ...vodPayload.series,
        ...prev.filter((s) => s.sourceId !== vodPayload.sourceId),
      ]);
    }
    if (user && user.emailVerified) {
      void syncPlaylistSourceMetadata(user.uid, newSource).catch(() => {});
    }
    if (imported.length > 0) {
      activateChannelDirectly(imported[0]);
      setSelectedCategory('Tous');
    } else if (vodPayload && (vodPayload.movies.length > 0 || vodPayload.series.length > 0)) {
      setSection('vod');
    }
  };

  const handleRemoveSource = (sourceId: string) => {
    setSources((prev) => prev.filter((s) => s.id !== sourceId));
    setCustomChannels((prev) => prev.filter((c) => c.sourceId !== sourceId));
    setXtreamVodMovies((prev) => prev.filter((m) => m.sourceId !== sourceId));
    setXtreamVodSeries((prev) => prev.filter((s) => s.sourceId !== sourceId));
    setWatched((prev) => prev.filter((w) => w.item.channelId !== sourceId));
    delete xtreamSessionCredsRef.current[sourceId];
    setLocalXtreamCreds((prev) => {
      if (!(sourceId in prev)) return prev;
      const next = { ...prev };
      delete next[sourceId];
      return next;
    });
    if (activeXtreamSourceId === sourceId) {
      const remainingXtream = sources.find((s) => s.type === 'xtream' && s.id !== sourceId);
      setActiveXtreamSourceId(remainingXtream ? remainingXtream.id : null);
    }
    if (user && user.emailVerified) {
      void deletePlaylistSourceMetadata(user.uid, sourceId).catch(() => {});
    }
  };

  const resetChannelFilters = () => {
    setSelectedCountry('Tous');
    setSelectedCategory('Tous');
    setSelectedGroup('Tous');
  };

  const handleEnterAppCatalog = (rememberChoice = false) => {
    setCatalogMode('all');
    setActiveXtreamSourceId(null);
    setAutoLaunchMode(rememberChoice ? 'all' : 'ask');
    resetChannelFilters();
    setActiveReplay(null);
    setSection('live');
    setShowWelcomeScreen(false);
  };

  /** Switches between the free channels (null) and one of the user's subscriptions, staying on the current screen. */
  const handleSelectHomeSource = (sourceId: string | null) => {
    const nextMode: CatalogMode = sourceId ? 'xtream_only' : 'all';
    setCatalogMode(nextMode);
    setActiveXtreamSourceId(sourceId);
    setAutoLaunchMode((prev) => (prev === 'ask' ? 'ask' : nextMode));
    resetChannelFilters();
    setActiveReplay(null);
    if (sourceId && activeChannel?.sourceId !== sourceId) {
      const first = customChannels.find((ch) => ch.sourceId === sourceId);
      if (first) setActiveChannelId(first.id);
    }
  };

  const handleOpenFromHome = (target: HomeTarget, sourceId: string | null) => {
    const currentSource = catalogMode === 'xtream_only' ? activeXtreamSource?.id || null : null;
    if (currentSource !== sourceId) handleSelectHomeSource(sourceId);
    setActiveReplay(null);
    if (target === 'movies' || target === 'series') setVodTab(target);
    setSection('live');
    if (target !== 'live') handleNavigateSection(target === 'movies' || target === 'series' ? 'vod' : target);
    openedFromHomeRef.current = target !== 'live';
    setShowWelcomeScreen(false);
  };

  const handleConnectXtreamOnly = (
    newSource: PlaylistSource,
    imported: SportsChannel[],
    vodPayload: XtreamVodImportPayload,
    rememberLocalCreds = true,
    rememberChoice = false
  ) => {
    handleImportChannels(newSource, imported, vodPayload);
    if (rememberLocalCreds) {
      setLocalXtreamCreds((prev) => ({
        ...prev,
        [newSource.id]: vodPayload.sessionCreds,
      }));
    }
    setCatalogMode('xtream_only');
    setActiveXtreamSourceId(newSource.id);
    setAutoLaunchMode(rememberChoice ? 'xtream_only' : 'ask');
    resetChannelFilters();
    setShowWelcomeScreen(false);
  };

  const refreshableSourceIds = useMemo(() => {
    const ids = new Set<string>(Object.keys(localXtreamCreds));
    for (const key of Object.keys(xtreamSessionCredsRef.current)) {
      ids.add(key);
    }
    return ids;
  }, [localXtreamCreds, sources]);

  const handleRefreshXtreamSource = async (sourceId: string) => {
    const creds = xtreamSessionCredsRef.current[sourceId] || localXtreamCreds[sourceId];
    const existing = sources.find((s) => s.id === sourceId);
    if (!creds || !existing) return;

    setRefreshingSourceId(sourceId);
    try {
      const result = await connectXtreamAccount({
        name: existing.name,
        serverUrl: creds.serverUrl,
        username: creds.username,
        password: creds.password,
        existingSourceId: sourceId,
      });
      handleImportChannels(result.source, result.channels, result.vodPayload);
      fireToastAlert(
        `Source Xtream actualisée : ${result.source.name}`,
        `${result.channels.length} chaîne(s), ${result.vodPayload.movies.length} film(s) et ${result.vodPayload.series.length} série(s).`
      );
    } catch (err) {
      fireToastAlert(
        'Actualisation Xtream impossible',
        err instanceof Error ? err.message : 'Serveur Xtream injoignable.'
      );
    } finally {
      setRefreshingSourceId(null);
    }
  };

  const handleForgetLocalXtreamCreds = (sourceId: string) => {
    delete xtreamSessionCredsRef.current[sourceId];
    setLocalXtreamCreds((prev) => {
      const next = { ...prev };
      delete next[sourceId];
      return next;
    });
  };

  const handleLoadXtreamSeriesEpisodes = async (seriesItem: VodSeriesItem): Promise<SeriesEpisode[]> => {
    if (!seriesItem.xtreamSourceId || !seriesItem.seriesId) return [];
    const creds = xtreamSessionCredsRef.current[seriesItem.xtreamSourceId];
    if (!creds) return [];

    try {
      const data = await xtreamRequest('series-info', {
        serverUrl: creds.serverUrl,
        username: creds.username,
        password: creds.password,
        seriesId: seriesItem.seriesId,
      });
      if (!Array.isArray(data.episodes)) return [];
      return data.episodes.map(
        (ep: {
          id: string;
          seasonNumber: number;
          episodeNumber: number;
          title: string;
          durationMinutes: number;
          containerExtension: string;
          synopsis?: string;
        }) => ({
          id: ep.id,
          seasonNumber: ep.seasonNumber,
          episodeNumber: ep.episodeNumber,
          title: ep.title,
          durationMinutes: ep.durationMinutes,
          streamUrl: buildXtreamSeriesEpisodeUrl(creds, ep.id, ep.containerExtension),
          synopsis: ep.synopsis,
        })
      );
    } catch {
      return [];
    }
  };

  const fireToastAlert = (title: string, body: string, channelId?: string) => {
    const id = `toast-${Date.now()}`;
    setLiveToast({ id, title, body, channelId });
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification(title, { body });
      } catch {
        // Ignore in sandboxed iframe
      }
    }
  };

  const toggleAlert = (
    targetId: string,
    kind: 'match' | 'epg',
    title: string,
    subtitle: string,
    startTimeIso: string,
    channelId?: string
  ) => {
    const exists = alerts.find((a) => a.targetId === targetId);
    if (exists) {
      setAlerts((prev) => prev.filter((a) => a.targetId !== targetId));
      return;
    }

    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }

    const newAlert: MatchAlert = {
      id: `al-${Date.now()}`,
      targetId,
      kind,
      title,
      subtitle,
      startTimeIso,
      channelId,
      createdAt: new Date().toISOString(),
    };
    setAlerts((prev) => [newAlert, ...prev]);
    fireToastAlert('Alerte activée', `${title} — ${subtitle}`, channelId);
  };

  const handleToggleProgramAlert = (prog: EpgProgram, ch: SportsChannel) => {
    toggleAlert(prog.id, 'epg', prog.title, `${ch.name} · ${prog.competition}`, prog.startIso, ch.id);
  };

  const handleToggleMatchAlert = (m: LiveMatchScore) => {
    toggleAlert(
      m.id,
      'match',
      `${m.homeTeam} vs ${m.awayTeam}`,
      `${m.league} · ${m.clock}`,
      m.startTimeIso,
      m.channelId
    );
  };

  const handleTriggerTestAlert = () => {
    const liveMatch = scores.find((s) => s.status === 'live') || scores[0];
    if (liveMatch) {
      fireToastAlert(
        `Match en direct : ${liveMatch.homeTeam} ${liveMatch.homeScore} - ${liveMatch.awayScore} ${liveMatch.awayTeam}`,
        `${liveMatch.league} (${liveMatch.clock}) sur ${liveMatch.channelName || 'Xalam Pro'}`,
        liveMatch.channelId
      );
    }
  };

  const handleWatchChannelById = (channelId: string) => {
    const found = allChannels.find((c) => c.id === channelId);
    if (found) {
      handleSelectChannel(found);
    }
  };

  const handlePlayReplay = (item: ReplayItem) => {
    returnToVodRef.current = false;
    returnToHomeRef.current = false;
    setVodMeta(null);
    setActiveReplay(item);
    setSection('live');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePlayProgramReplay = (prog: EpgProgram, ch: SportsChannel) => {
    const dynamicReplay: ReplayItem = {
      id: `epg-rep-${prog.id}`,
      channelId: ch.id,
      channelName: ch.name,
      title: prog.title,
      competition: prog.competition,
      category: prog.category,
      sport: prog.sport,
      country: ch.country,
      dateLabel: 'Replay EPG',
      durationMinutes: 90,
      streamUrl: prog.replayStreamUrl || ch.fallbackStreamUrl || ch.streamUrl,
      backdropKey: ch.backdropKey,
      quality: ch.quality,
    };
    handlePlayReplay(dynamicReplay);
  };

  /** Films and episodes: always in fullscreen, remembered in "Continuer" */
  const handlePlayVod = (item: ReplayItem, meta: PlayMeta, fromHome = false) => {
    handlePlayReplay(item);
    returnToVodRef.current = true;
    returnToHomeRef.current = fromHome;
    setVodMeta(meta);
    setWatched((prev) => startWatching(prev, item, meta));
    setShowWelcomeScreen(false);
    window.setTimeout(() => window.dispatchEvent(new Event('xalam:enter-fullscreen')), 250);
  };

  const nextEpisode = activeReplay ? vodMeta?.next[0] || null : null;
  const handlePlayNextEpisode = () => {
    if (!vodMeta || vodMeta.next.length === 0) return;
    handlePlayVod(vodMeta.next[0], { ...vodMeta, next: vodMeta.next.slice(1) }, returnToHomeRef.current);
  };

  const handleResumeFromHome = (entry: WatchedItem) => {
    const play = () => handlePlayVod(entry.item, { key: entry.key, posterUrl: entry.posterUrl, next: entry.next }, true);
    if (isScopeParentallyLocked('VOD', parental, sessionUnlocked)) requestUnlockFor('Catalogue VOD (Films & Séries)', play);
    else play();
  };

  const handleOpenChannelFromHome = (ch: SportsChannel) => {
    const open = () => {
      setShowWelcomeScreen(false);
      activateChannelDirectly(ch);
      window.setTimeout(() => window.dispatchEvent(new Event('xalam:enter-fullscreen')), 250);
    };
    if (isChannelParentallyLocked(ch, parental, sessionUnlocked)) requestUnlockFor(`${ch.name} (${ch.category})`, open);
    else open();
  };

  const handleSaveReplayProgress = useCallback((replayId: string, seconds: number, duration: number) => {
    const resumeAt = isFinished(seconds, duration) ? 0 : seconds;
    setReplayResume((prev) => (prev[replayId] === resumeAt ? prev : { ...prev, [replayId]: resumeAt }));
    setWatched((prev) => saveWatched(prev, replayId, seconds, duration));
  }, []);

  const closeProfiles = () => {
    setProfilesOpen(false);
    // The remote needs a starting point once the dialog is gone
    window.setTimeout(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      document.querySelector<HTMLElement>('[data-testid="home-tile-live"], [data-tv-active="true"]')?.focus();
    }, 120);
  };

  const loadProfile = (next: ViewerProfile) => {
    const read = <T,>(key: string, fallback: T) => readStorage<T>(profileKey(key, next.id), fallback);
    const isMain = next.id === MAIN_PROFILE_ID;
    const recents = read<string[]>(STORAGE_KEYS.RECENT_CHANNELS, isMain ? [DEFAULT_CHANNEL_ID, 'a2i-tv-sn'] : []);
    setProfileId(next.id);
    setFavoriteFolders(withoutPresetFavorites(read(STORAGE_KEYS.FAVORITE_FOLDERS, isMain ? DEFAULT_FOLDERS : EMPTY_FOLDERS)));
    setRecentChannelIds(recents);
    setReplayResume(read(STORAGE_KEYS.REPLAY_RESUME, {}));
    setWatched(read(STORAGE_KEYS.WATCHED, []));
    setChannelMinutes(read(STORAGE_KEYS.CHANNEL_MINUTES, {}));
    setActiveReplay(null);
    setVodMeta(null);
    setActiveChannelId(recents[0] || DEFAULT_CHANNEL_ID);
    setPreviousChannelId(recents[1] || null);
    resetChannelFilters();
    setSection('live');
    if (next.kids) setSessionUnlocked(false);
    closeProfiles();
    setShowWelcomeScreen(true);
  };

  const handleSelectProfile = (next: ViewerProfile) => {
    if (next.id === profile.id) return closeProfiles();
    if (profile.kids && !next.kids && parental.enabled && parental.pinHash) {
      requestUnlockFor(`Profil ${next.name}`, () => loadProfile(next));
      return;
    }
    loadProfile(next);
  };

  const handleSaveProfile = (next: ViewerProfile) => {
    const exists = profiles.some((p) => p.id === next.id);
    setProfiles((prev) => (exists ? prev.map((p) => (p.id === next.id ? next : p)) : [...prev, next]));
  };

  const handleDeleteProfile = (id: string) => {
    setProfiles((prev) => prev.filter((p) => p.id !== id));
    [
      STORAGE_KEYS.FAVORITE_FOLDERS,
      STORAGE_KEYS.RECENT_CHANNELS,
      STORAGE_KEYS.REPLAY_RESUME,
      STORAGE_KEYS.WATCHED,
      STORAGE_KEYS.CHANNEL_MINUTES,
    ].forEach((key) => localStorage.removeItem(profileKey(key, id)));
  };

  const cycleThemeMode = () => {
    setThemeMode((prev) => (prev === 'auto' ? 'dark' : prev === 'dark' ? 'light' : 'auto'));
  };

  // Scheduled EPG / Match Reminder watcher with optional auto-switch
  useEffect(() => {
    if (alerts.length === 0) return;
    const checkDue = () => {
      const due = findDueProgramReminders(alerts, Date.now(), firedReminderIdsRef.current, 5);
      for (const al of due) {
        firedReminderIdsRef.current.add(al.id);
        fireToastAlert(`Rappel : ${al.title}`, al.subtitle, al.channelId);
        if (proSettings.autoSwitchOnReminder && al.channelId) {
          const targetCh = allChannels.find((c) => c.id === al.channelId);
          if (targetCh) {
            handleSelectChannel(targetCh);
          }
        }
      }
    };
    checkDue();
    const timer = window.setInterval(checkDue, 30000);
    return () => window.clearInterval(timer);
  }, [alerts, proSettings.autoSwitchOnReminder, allChannels, handleSelectChannel]);

  const handleExportBackup = useCallback((): XalamBackupPayload => {
    return buildXalamBackupPayload({
      settings: proSettings,
      watermark: watermarkConfig,
      promoShowcase,
      parental,
      favoriteFolders,
      sources,
      customChannels,
      recentChannelIds,
      alerts,
    });
  }, [
    proSettings,
    watermarkConfig,
    promoShowcase,
    parental,
    favoriteFolders,
    sources,
    customChannels,
    recentChannelIds,
    alerts,
  ]);

  const handleImportBackup = useCallback((payload: XalamBackupPayload) => {
    setProSettings(payload.settings);
    setWatermarkConfig(payload.watermark);
    if (payload.promoShowcase) setPromoShowcase(payload.promoShowcase);
    if (payload.parental) setParental(payload.parental);
    if (payload.favoriteFolders && payload.favoriteFolders.length > 0) {
      setFavoriteFolders(withoutPresetFavorites(payload.favoriteFolders));
    }
    if (payload.customChannels) {
      setCustomChannels(payload.customChannels);
    }
    if (payload.sources) {
      const nonBuiltin = payload.sources.filter((s) => s.type !== 'builtin');
      setSources([...DEFAULT_SOURCES, ...nonBuiltin]);
    }
    if (payload.recentChannelIds) {
      setRecentChannelIds(payload.recentChannelIds);
    }
    if (payload.alerts) {
      setAlerts(payload.alerts);
    }
  }, []);

  const tvNavItems: Array<{ id: AppSection; label: string }> = [
    { id: 'live', label: 'Direct' },
    { id: 'vod', label: 'Films & Séries' },
    { id: 'epg', label: 'Guide TV' },
    { id: 'favorites', label: 'Favoris' },
    { id: 'multiview', label: 'Multi-écran' },
  ];

  // Auto-open Xalam Cast Phone Sender when opened via TV QR Code (?cast=XXXXXX) or Android Share (?shareUrl=...)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const { castCode, sharedUrl, sharedTitle } = parseCastQueryParams(window.location.search);
    if (castCode || sharedUrl) {
      setCastModalInitialTab('phone');
      setCastInitialJoinCode(castCode);
      setCastInitialSharedUrl(sharedUrl);
      setCastInitialSharedTitle(sharedTitle);
      setCastModalOpen(true);
      if (castCode) {
        cast.connectToTv(castCode);
      }
    }
    // Run once on mount to handle incoming QR/share deep-links
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-open TV Cast Player automatically when a new video arrives from a connected phone
  useEffect(() => {
    if (cast.role === 'tv' && cast.activeMedia?.id && cast.activeMedia.id !== dismissedCastMediaId) {
      setDismissedCastMediaId(null);
      setCastModalOpen(false);
    }
  }, [cast.role, cast.activeMedia?.id, dismissedCastMediaId]);

  const currentWatchingForCast: ActivePlayingMediaContext | null = useMemo(() => {
    if (activeReplay) {
      return {
        title: activeReplay.title,
        subtitle: `${activeReplay.channelName} · ${activeReplay.competition}`,
        url: activeReplay.streamUrl,
        mediaKind: /\.m3u8(\?|$)/i.test(activeReplay.streamUrl) ? 'hls' : 'video',
        currentTime: castCurrentTimeSnapshot || replayResume[activeReplay.id] || 0,
      };
    }
    if (activeChannel) {
      return {
        title: activeChannel.name,
        subtitle: `${activeChannel.category} · ${activeChannel.country} · ${activeChannel.quality}`,
        url: activeChannel.streamUrl,
        mediaKind: /\.m3u8(\?|$)/i.test(activeChannel.streamUrl) ? 'hls' : 'video',
        poster: activeChannel.logoUrl,
        currentTime: castCurrentTimeSnapshot,
      };
    }
    return null;
  }, [activeChannel, activeReplay, castCurrentTimeSnapshot, replayResume]);

  const handleOpenCastFromPlayer = useCallback(
    (currentTime: number) => {
      setCastCurrentTimeSnapshot(currentTime);
      setCastModalInitialTab(cast.role !== 'phone' && detectTvDevice(navigator.userAgent) ? 'tv' : 'phone');
      setCastModalOpen(true);
    },
    [cast.role]
  );

  const settingsModalNode = settingsModalOpen ? (
    <SettingsModal
      settings={proSettings}
      onChangeSettings={setProSettings}
      themeMode={themeMode}
      onChangeThemeMode={setThemeMode}
      promoShowcase={promoShowcase}
      onChangePromoShowcase={setPromoShowcase}
      initialTab={settingsInitialTab}
      allCountries={allUnfilteredCountries}
      allGroups={allUnfilteredGroups}
      alerts={alerts}
      onRemoveAlert={(id) => setAlerts((prev) => prev.filter((a) => a.id !== id))}
      parental={parental}
      onOpenParental={() => setParentalModal({ open: true, mode: 'settings' })}
      userEmail={user?.email || null}
      onOpenAccount={() => setAccountModalOpen(true)}
      onExportBackup={handleExportBackup}
      onImportBackup={handleImportBackup}
      appUpdateResult={appUpdateResult}
      onAppUpdateResult={setAppUpdateResult}
      onClose={() => setSettingsModalOpen(false)}
    />
  ) : null;

  const appUpdateModalNode =
    appUpdateModalOpen && appUpdateResult?.status === 'update_available' && appUpdateResult.remote ? (
      <AppUpdateModal
        updateInfo={appUpdateResult}
        onClose={dismissAppUpdate}
      />
    ) : null;

  const parentalModalNode = parentalModal.open ? (
        <ParentalModal
          mode={parentalModal.mode}
          unlockTargetLabel={parentalModal.targetLabel}
          config={parental}
          sessionUnlocked={sessionUnlocked}
          onUpdateConfig={(next) => {
            setParental(next);
            if (!next.enabled) setSessionUnlocked(false);
          }}
          onSessionUnlock={() => {
            setSessionUnlocked(true);
            const pending = pendingUnlockActionRef.current;
            pendingUnlockActionRef.current = null;
            if (pending) pending();
          }}
          onSessionLock={() => setSessionUnlocked(false)}
          onClose={() => {
            pendingUnlockActionRef.current = null;
            setParentalModal((p) => ({ ...p, open: false }));
          }}
        />
      ) : null;

  const profilesNode = profilesOpen ? (
    <ProfilePicker
      profiles={profiles}
      activeId={profile.id}
      hasPin={parental.enabled && Boolean(parental.pinHash)}
      onSelect={handleSelectProfile}
      onSave={handleSaveProfile}
      onDelete={handleDeleteProfile}
      onCreatePin={() => setParentalModal({ open: true, mode: 'settings' })}
      onClose={closeProfiles}
    />
  ) : null;
  const hasHomeRows = homeWatched.length > 0 || homeChannels.length > 0 || Object.values(epgByChannel).some((p) => p.length > 0);

  const castModalNode = castModalOpen ? (
    <CastStudioModal
      cast={cast}
      initialTab={castModalInitialTab}
      initialJoinCode={castInitialJoinCode}
      initialSharedUrl={castInitialSharedUrl}
      initialSharedTitle={castInitialSharedTitle}
      currentWatching={showWelcomeScreen ? null : currentWatchingForCast}
      onClose={() => setCastModalOpen(false)}
    />
  ) : null;

  const openWatchTogether = () => {
    setCastCurrentTimeSnapshot(document.querySelector('video')?.currentTime || 0);
    setWatchOpen(true);
  };

  const watchTogetherNode = watchOpen ? (
    <WatchTogether
      current={showWelcomeScreen ? null : currentWatchingForCast}
      currentIsPrivate={
        activeReplay
          ? /xtream-/.test(`${activeReplay.id} ${activeReplay.channelId}`)
          : Boolean(activeChannel?.sourceId.startsWith('xtream-'))
      }
      initialRoomId={watchRoomId}
      onClose={() => {
        setWatchOpen(false);
        if (watchRoomId) {
          setWatchRoomId(null);
          window.history.replaceState(null, '', window.location.pathname);
        }
      }}
    />
  ) : null;

  const tvCastOverlayNode =
    cast.role === 'tv' &&
    cast.activeMedia &&
    cast.activeMedia.id !== dismissedCastMediaId ? (
      <TvCastPlayerOverlay
        media={cast.activeMedia}
        roomCode={cast.roomCode}
        phoneCount={cast.phoneCount}
        incomingRemoteStream={cast.incomingRemoteStream}
        webrtcStatus={cast.webrtcStatus}
        lastCommand={cast.lastCommand}
        onReportState={cast.reportTvState}
        onClose={() => {
          setDismissedCastMediaId(cast.activeMedia?.id || 'closed');
        }}
      />
    ) : null;

  const selectPickerNode = selectTarget ? <TvSelectPicker target={selectTarget} onClose={() => setSelectTarget(null)} /> : null;

  if (showWelcomeScreen) {
    return (
      <>
        <div ref={backgroundShellRef}>
          <OfflineIndicator />
          <WelcomeScreen
            builtinChannelCount={mergedFreeCatalogChannels.length}
            builtinMovieCount={FREE_VOD_MOVIES.length}
            builtinSeriesCount={FREE_VOD_SERIES.length}
            xtreamSources={xtreamSources}
            xtreamChannelCounts={xtreamChannelCounts}
            activeSourceId={catalogMode === 'xtream_only' ? activeXtreamSource?.id || null : null}
            lastChannel={activeChannel}
            refreshableSourceIds={refreshableSourceIds}
            refreshingSourceId={refreshingSourceId}
            autoLaunchMode={autoLaunchMode}
            promoShowcase={promoShowcase}
            castActive={cast.role !== 'idle' && cast.connectionStatus === 'connected'}
            castRoomCode={cast.roomCode}
            onOpenPromoSettings={() => {
              setSettingsInitialTab('promos');
              setSettingsModalOpen(true);
            }}
            onOpenSettings={() => {
              setSettingsInitialTab('player');
              setSettingsModalOpen(true);
            }}
            onOpenCast={() => {
              setCastModalInitialTab(cast.role === 'phone' || isHandheldDevice() ? 'phone' : 'tv');
              setCastModalOpen(true);
            }}
            onOpenWatch={openWatchTogether}
            onOpenTarget={handleOpenFromHome}
            onSelectSource={handleSelectHomeSource}
            onToggleAutoLaunch={(enabled) => setAutoLaunchMode(enabled ? catalogMode : 'ask')}
            onRefreshXtreamSource={handleRefreshXtreamSource}
            onForgetLocalXtreamCreds={handleForgetLocalXtreamCreds}
            onConnectXtreamOnly={handleConnectXtreamOnly}
            profile={profile}
            kidsCounts={profile.kids ? { channels: allChannels.length, movies: allVodMovies.length, series: allVodSeries.length } : null}
            profileColor={profileColor(profiles, profile.id)}
            onOpenProfiles={() => setProfilesOpen(true)}
            rows={
              hasHomeRows ? (
                <HomeRows
                  watched={homeWatched}
                  channels={homeChannels}
                  guideChannels={homeGuideChannels}
                  epgPrograms={epgPrograms}
                  onResume={handleResumeFromHome}
                  onOpenChannel={handleOpenChannelFromHome}
                />
              ) : null
            }
          />
          {profilesNode}
        </div>
        {parentalModalNode}
        {settingsModalNode}
        {castModalNode}
        {tvCastOverlayNode}
        {watchTogetherNode}
        {appUpdateModalNode}
        {selectPickerNode}
        {tvKeyboardSession && (
          <TvVirtualKeyboard
            label={tvKeyboardSession.label}
            initialValue={tvKeyboardSession.initialValue}
            kind={tvKeyboardSession.kind}
            onChangeLive={(val) => {
              if (tvKeyboardSession.target.isConnected) {
                applyValueToReactInput(tvKeyboardSession.target, val);
              }
            }}
            onConfirm={(val) => {
              const targetEl = tvKeyboardSession.target;
              if (targetEl.isConnected) {
                applyValueToReactInput(targetEl, val);
              }
              setTvKeyboardSession(null);
              if (targetEl.isConnected) {
                window.requestAnimationFrame(() => {
                  targetEl.focus({ preventScroll: true });
                });
              }
            }}
            onCancel={() => {
              const targetEl = tvKeyboardSession.target;
              const prevVal = tvKeyboardSession.initialValue;
              if (targetEl.isConnected) {
                applyValueToReactInput(targetEl, prevVal);
              }
              setTvKeyboardSession(null);
              if (targetEl.isConnected) {
                window.requestAnimationFrame(() => {
                  targetEl.focus({ preventScroll: true });
                });
              }
            }}
          />
        )}
      </>
    );
  }

  return (
    <>
      <div
        ref={backgroundShellRef}
        className={
          section === 'live' || section === 'vod'
            ? 'h-screen overflow-hidden flex flex-col bg-[#08090B] text-[#F3F2EE]'
            : 'min-h-screen flex flex-col bg-[#08090B] text-[#F3F2EE]'
        }
      >
      <OfflineIndicator />

      <header className="h-[52px] shrink-0 sticky top-0 z-30 bg-[#0A0C0F] text-[#F3F2EE]">
        <div className="h-full w-full px-3 sm:px-4 flex items-center gap-3">
          <button
            type="button"
            data-tv-zone="nav"
            data-tv-index={0}
            onClick={() => setShowWelcomeScreen(true)}
            aria-label="Accueil"
            className="h-10 px-2 font-display text-lg font-bold uppercase tracking-wider whitespace-nowrap shrink-0 inline-flex items-center gap-2"
          >
            <XalamBrandMark className="w-6 h-6 shrink-0" />
            <span className="hidden lg:inline">
              Xalam <span className="text-[#FF5A36]">Pro</span>
            </span>
          </button>

          <nav aria-label="Navigation TV" className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto thin-scrollbar h-full">
            {tvNavItems.map((item, idx) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-tv-zone="nav"
                  data-tv-index={idx + 1}
                  onClick={() => handleNavigateSection(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`px-3.5 h-10 text-sm font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                    active ? 'bg-[#171B22] text-white' : 'text-[#B5B9C2] hover:text-white'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.id === 'vod' && isScopeParentallyLocked('VOD', parental, sessionUnlocked) && (
                    <Lock className="w-3.5 h-3.5" />
                  )}
                </button>
              );
            })}
          </nav>

          {!profile.kids && (
            <>
          <button
            type="button"
            data-tv-zone="nav"
            data-tv-index={tvNavItems.length + 1}
            data-testid="open-watch-btn"
            onClick={openWatchTogether}
            aria-label="Regarder ensemble à distance"
            title="Regarder ensemble"
            className="w-10 h-10 shrink-0 text-[#B5B9C2] hover:text-white inline-flex items-center justify-center"
          >
            <Users className="w-5 h-5" />
          </button>
          <button
            type="button"
            data-tv-zone="nav"
            data-tv-index={tvNavItems.length + 2}
            data-testid="open-settings-btn"
            onClick={() => setSettingsModalOpen(true)}
            aria-label="Paramètres"
            title="Paramètres"
            className="w-10 h-10 shrink-0 text-[#B5B9C2] hover:text-white inline-flex items-center justify-center"
          >
            <Settings className="w-5 h-5" />
          </button>
            </>
          )}
          <TvClock />
        </div>
      </header>
      {liveToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 max-w-md p-3.5 border border-[#D9381E] bg-[#121316]/95 text-white shadow-2xl flex items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <BellRing className="w-4 h-4 text-[#D9381E] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-xs font-semibold leading-snug">{liveToast.title}</p>
              <p className="text-[11px] text-white/75 mt-0.5">{liveToast.body}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {liveToast.channelId && (
              <button
                type="button"
                onClick={() => {
                  handleWatchChannelById(liveToast.channelId!);
                  setLiveToast(null);
                }}
                className="px-2.5 py-1.5 bg-[#D9381E] hover:bg-[#B82D16] text-white text-xs font-semibold whitespace-nowrap"
              >
                Regarder
              </button>
            )}
            <button
              type="button"
              onClick={() => setLiveToast(null)}
              aria-label="Fermer l’alerte"
              className="min-w-[32px] min-h-[32px] flex items-center justify-center text-white/75 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {zapDigits && (
        <div
          role="status"
          aria-live="assertive"
          className="fixed top-20 right-6 z-50 border-2 border-[#D9381E] bg-[#08090B]/95 text-white px-5 py-3 shadow-2xl min-w-[200px]"
        >
          <div className="flex items-baseline justify-between gap-4">
            <span className="font-mono-num text-[11px] uppercase tracking-widest text-[#F04E32]">
              ZAPPING CH
            </span>
            <span className="font-mono-num text-3xl font-bold tracking-wider">
              {zapDigits.padStart(2, '0')}
            </span>
          </div>
          <p className="text-xs text-white/80 mt-1 truncate max-w-[240px]">
            {zapPreviewChannel
              ? `${zapPreviewChannel.name} (${zapPreviewChannel.country})`
              : 'Aucune chaîne sur ce numéro'}
          </p>
        </div>
      )}

      {section === 'live' ? (
        <main className="flex-1 min-h-0 w-full overflow-hidden">
          <TvLiveLayout
            channels={filteredChannels}
            activeChannel={activeChannel}
            activeChannelIndex={activeChannelIndex}
            activeReplay={activeReplay}
            epgPrograms={epgPrograms}
            currentProgram={currentProgram}
            nextProgram={nextProgram}
            favoriteIds={favoriteIds}
            browseMode={browseMode}
            countries={availableCountries}
            selectedCountry={selectedCountry}
            categories={TV_CATEGORIES}
            selectedCategory={selectedCategory}
            allGroups={allGroups}
            selectedGroup={selectedGroup}
            catalogMode={catalogMode}
            activeXtreamName={activeXtreamSource?.name}
            canRefreshXtream={Boolean(
              catalogMode === 'xtream_only' &&
                activeXtreamSource &&
                refreshableSourceIds.has(activeXtreamSource.id)
            )}
            isRefreshingXtream={Boolean(
              activeXtreamSource && refreshingSourceId === activeXtreamSource.id
            )}
            replayProgressSeconds={activeReplay ? replayResume[activeReplay.id] || 0 : 0}
            onSelectBrowseMode={(mode) => {
              setLiveSearchQuery('');
              setBrowseMode(mode);
            }}
            onSelectCountry={(country) => {
              setLiveSearchQuery('');
              setSelectedCountry(country);
            }}
            onSelectCategory={(cat) => {
              setLiveSearchQuery('');
              handleSelectCategory(cat);
            }}
            onSelectGroup={(group) => {
              setLiveSearchQuery('');
              setSelectedGroup(group);
            }}
            onSelectChannel={(ch) => {
              returnToFavoritesRef.current = false;
              handleSelectChannel(ch);
            }}
            onToggleFavorite={handleToggleFavorite}
            onPrevChannel={() => zapChannel(-1)}
            onNextChannel={() => zapChannel(1)}
            onVerifyChannel={verifyChannel}
            onExitReplay={() => setActiveReplay(null)}
            onSaveReplayProgress={handleSaveReplayProgress}
            nextEpisode={nextEpisode}
            onPlayNextEpisode={handlePlayNextEpisode}
            onQuickSelect={handleSelectChannel}
            onNeedGuide={requestEpg}
            onRefreshXtream={
              activeXtreamSource
                ? () => void handleRefreshXtreamSource(activeXtreamSource.id)
                : undefined
            }
            onOpenWelcome={() => setShowWelcomeScreen(true)}
            onEnterAppCatalog={() => handleEnterAppCatalog(false)}
            searchQuery={liveSearchQuery}
            onSearchQueryChange={setLiveSearchQuery}
            watermarkConfig={watermarkConfig}
            proSettings={proSettings}
            recentChannels={recentChannels}
            recallChannel={recallChannel}
            onRecallChannel={handleRecallChannel}
            hiddenCountryCount={proSettings.hiddenCountries.length}
            onOpenSettings={profile.kids ? undefined : () => setSettingsModalOpen(true)}
            onOpenCast={profile.kids ? undefined : handleOpenCastFromPlayer}
          />
        </main>
      ) : section === 'vod' ? (
        <main className="flex-1 min-h-0 w-full overflow-hidden">
          <VodView
            movies={allVodMovies}
            series={allVodSeries}
            tab={vodTab}
            onChangeTab={setVodTab}
            resumeMap={replayResume}
            onPlayVod={(item, meta) => handlePlayVod(item, meta)}
            onLoadXtreamSeriesEpisodes={handleLoadXtreamSeriesEpisodes}
            onOpenSources={handleOpenSourcesModal}
          />
        </main>
      ) : (
      <main className="flex-1 w-full max-w-[1640px] mx-auto px-4 lg:px-6 py-4 lg:py-5 pb-6 space-y-5">
        {section === 'multiview' && (
          <MultiViewPlayer
            channels={multiviewEligibleChannels.length > 0 ? multiviewEligibleChannels : allChannels}
            initialChannelIds={[
              activeChannel?.id || WORLD_FREE_SPORTS_CHANNELS[0].id,
              ...recentChannelIds,
            ]}
            onOpenInMainPlayer={handleOpenChannelFullscreen}
            onExitMultiView={() => setSection('live')}
          />
        )}

        {section === 'epg' && (
          <EpgGuideView
            channels={guideChannels}
            onRequestPrograms={requestEpg}
            programs={epgPrograms}
            alerts={alerts}
            onWatchChannel={handleOpenChannelFullscreen}
            onPlayProgramReplay={handlePlayProgramReplay}
            onToggleProgramAlert={handleToggleProgramAlert}
            epgOffsetHours={proSettings.epgOffsetHours}
            onChangeEpgOffset={(hours) =>
              setProSettings((prev) => ({ ...prev, epgOffsetHours: hours }))
            }
            autoSwitchOnReminder={proSettings.autoSwitchOnReminder}
            onToggleAutoSwitchReminder={(enabled) =>
              setProSettings((prev) => ({ ...prev, autoSwitchOnReminder: enabled }))
            }
          />
        )}

        {section === 'replay' && (
          <ReplayView
            replays={catalogMode === 'xtream_only' ? [] : REPLAY_CATALOG}
            resumeMap={replayResume}
            onPlayReplay={handlePlayReplay}
          />
        )}

        {section === 'scores' && (
          <LiveScoresView
            matches={scores}
            alerts={alerts}
            isLoading={scoresLoading}
            lastUpdated={scoresUpdatedAt}
            onRefreshScores={fetchLiveScores}
            onToggleMatchAlert={handleToggleMatchAlert}
            onRemoveAlert={(id) => setAlerts((prev) => prev.filter((a) => a.id !== id))}
            onTriggerTestAlert={handleTriggerTestAlert}
            onWatchMatchChannel={handleWatchChannelById}
          />
        )}

        {section === 'favorites' && (
          <FavoritesView
            channels={allChannels}
            folders={favoriteFolders}
            epgPrograms={epgPrograms}
            elsewhereCount={favoritesElsewhere}
            onNeedGuide={requestEpg}
            onCreateFolder={handleCreateFolder}
            onDeleteFolder={handleDeleteFolder}
            onAddChannelToFolder={handleAddChannelToFolder}
            onRemoveChannelFromFolder={handleRemoveChannelFromFolder}
            onMoveChannelInFolder={handleMoveChannelInFolder}
            onWatchChannel={(ch) => {
              handleOpenChannelFullscreen(ch);
              returnToFavoritesRef.current = true;
            }}
          />
        )}

        {section === 'sources' && (
          <SourcesPanel
            sources={sources}
            onImportChannels={handleImportChannels}
            onRemoveSource={handleRemoveSource}
            watermarkConfig={watermarkConfig}
            onChangeWatermarkConfig={setWatermarkConfig}
          />
        )}
      </main>
      )}
      </div>

      {sourcesModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Ajouter une source M3U ou Xtream Codes"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSourcesModalOpen(false);
          }}
        >
          <SourcesPanel
            sources={sources}
            onImportChannels={handleImportChannels}
            onRemoveSource={handleRemoveSource}
            watermarkConfig={watermarkConfig}
            onChangeWatermarkConfig={setWatermarkConfig}
            onClose={() => setSourcesModalOpen(false)}
            isModal
          />
        </div>
      )}

      {parentalModalNode}
      {settingsModalNode}
      {castModalNode}
      {tvCastOverlayNode}
      {watchTogetherNode}
      {appUpdateModalNode}
      {selectPickerNode}
        {tvKeyboardSession && (
        <TvVirtualKeyboard
          label={tvKeyboardSession.label}
          initialValue={tvKeyboardSession.initialValue}
          kind={tvKeyboardSession.kind}
          onChangeLive={(val) => {
            if (tvKeyboardSession.target.isConnected) {
              applyValueToReactInput(tvKeyboardSession.target, val);
            }
          }}
          onConfirm={(val) => {
            const targetEl = tvKeyboardSession.target;
            if (targetEl.isConnected) {
              applyValueToReactInput(targetEl, val);
            }
            setTvKeyboardSession(null);
            if (targetEl.isConnected) {
              window.requestAnimationFrame(() => {
                targetEl.focus({ preventScroll: true });
              });
            }
          }}
          onCancel={() => {
            const targetEl = tvKeyboardSession.target;
            const prevVal = tvKeyboardSession.initialValue;
            if (targetEl.isConnected) {
              applyValueToReactInput(targetEl, prevVal);
            }
            setTvKeyboardSession(null);
            if (targetEl.isConnected) {
              window.requestAnimationFrame(() => {
                targetEl.focus({ preventScroll: true });
              });
            }
          }}
        />
      )}

      {accountModalOpen && (
        <AccountModal
          user={user}
          syncStatus={syncStatus}
          lastSyncedAt={lastSyncedAt}
          onSignInGoogle={async () => {
            await signInWithGoogle();
          }}
          onSignOut={async () => {
            await signOutUser();
          }}
          onManualSync={handleManualCloudSync}
          onClose={() => setAccountModalOpen(false)}
        />
      )}
    </>
  );
}
