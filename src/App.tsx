import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  BellRing,
  CalendarClock,
  Cloud,
  CloudOff,
  Film,
  FolderHeart,
  Grid2x2,
  History,
  Home,
  KeyRound,
  Lock,
  Monitor,
  Moon,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sun,
  Trophy,
  Tv,
  X,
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
  SportCategory,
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
  extractChannelGroups,
  formatXtreamExpiration,
  isChannelParentallyLocked,
  isScopeParentallyLocked,
  pushRecentChannelId,
  resolveChannelByZapDigits,
  resolveInitialWelcomeVisible,
  selectCatalogChannels,
  selectCatalogVod,
} from './utils/iptvFeatures';
import { connectXtreamAccount, isNativeApp, xtreamRequest } from './utils/xtreamImport';
import { auth, signInWithGoogle, signOutUser } from './firebase';
import {
  deletePlaylistSourceMetadata,
  saveUserProfileToCloud,
  subscribeUserProfile,
  syncPlaylistSourceMetadata,
  type CloudSyncPayload,
} from './services/cloudSync';
import { VideoPlayer } from './components/VideoPlayer';
import { ChannelBrowser } from './components/ChannelBrowser';
import { EpgGuideView } from './components/EpgGuideView';
import { ReplayView } from './components/ReplayView';
import { LiveScoresView } from './components/LiveScoresView';
import { FavoritesView } from './components/FavoritesView';
import { SourcesPanel, type XtreamVodImportPayload } from './components/SourcesModal';
import { MultiViewPlayer } from './components/MultiViewPlayer';
import { VodView } from './components/VodView';
import { ParentalModal } from './components/ParentalModal';
import { AccountModal } from './components/AccountModal';
import { OfflineIndicator, PWAInstallButton } from './components/PWAControls';
import { WelcomeScreen } from './components/WelcomeScreen';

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
};

type XtreamCredsMap = Record<string, { serverUrl: string; username: string; password: string }>;

declare global {
  interface Window {
    __STADETV_HANDLE_BACK__?: () => boolean;
  }
}

const TV_CATEGORIES: TvCategory[] = [
  'Tous',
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
    channelIds: [
      'cbs-golazo-us',
      'a2i-tv-sn',
      'gms-tv-sn',
      'africa24-sport-fr',
      'france24-fr',
      'cine-action-pluto-fr',
      'real-madrid-tv-es',
    ],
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
  const [sourcesModalOpen, setSourcesModalOpen] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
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
  const [builtinStatuses, setBuiltinStatuses] = useState<
    Record<string, { status: SportsChannel['status']; latencyMs?: number }>
  >({});
  const [favoriteFolders, setFavoriteFolders] = useState<FavoriteFolder[]>(() =>
    readStorage(STORAGE_KEYS.FAVORITE_FOLDERS, DEFAULT_FOLDERS)
  );
  const [alerts, setAlerts] = useState<MatchAlert[]>(() =>
    readStorage(STORAGE_KEYS.ALERTS, [])
  );
  const [replayResume, setReplayResume] = useState<Record<string, number>>(() =>
    readStorage(STORAGE_KEYS.REPLAY_RESUME, {})
  );
  const [themeMode, setThemeMode] = useState<ThemeMode>(() =>
    readStorage<ThemeMode>(STORAGE_KEYS.THEME_MODE, 'auto')
  );
  const [tvMode, setTvMode] = useState<boolean>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.TV_MODE);
    if (saved !== null) {
      return readStorage<boolean>(STORAGE_KEYS.TV_MODE, false);
    }
    if (typeof navigator !== 'undefined') {
      const ua = navigator.userAgent || '';
      if (/\b(AFT[A-Z0-9]+|Android TV|GoogleTV|SmartTV|SMART-TV|Tizen|Web0S)\b/i.test(ua)) {
        return true;
      }
    }
    return false;
  });
  const [recentChannelIds, setRecentChannelIds] = useState<string[]>(() =>
    readStorage<string[]>(STORAGE_KEYS.RECENT_CHANNELS, [
      WORLD_FREE_SPORTS_CHANNELS[0].id,
      'a2i-tv-sn',
      'france24-fr',
    ])
  );
  const [parental, setParental] = useState<ParentalConfig>(() =>
    readStorage<ParentalConfig>(STORAGE_KEYS.PARENTAL, DEFAULT_PARENTAL)
  );
  const [sessionUnlocked, setSessionUnlocked] = useState(false);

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

  const allChannels = useMemo<SportsChannel[]>(() => {
    const base = WORLD_FREE_SPORTS_CHANNELS.map((ch) => {
      const override = builtinStatuses[ch.id];
      return override ? { ...ch, status: override.status, latencyMs: override.latencyMs } : ch;
    });
    return selectCatalogChannels(
      base,
      customChannels,
      sources,
      catalogMode,
      activeXtreamSourceId
    );
  }, [customChannels, builtinStatuses, sources, catalogMode, activeXtreamSourceId]);

  const { movies: allVodMovies, series: allVodSeries } = useMemo(
    () =>
      selectCatalogVod(
        FREE_VOD_MOVIES,
        FREE_VOD_SERIES,
        xtreamVodMovies,
        xtreamVodSeries,
        catalogMode,
        activeXtreamSourceId
      ),
    [xtreamVodMovies, xtreamVodSeries, catalogMode, activeXtreamSourceId]
  );

  const [activeChannelId, setActiveChannelId] = useState<string>(WORLD_FREE_SPORTS_CHANNELS[0].id);
  const [activeReplay, setActiveReplay] = useState<ReplayItem | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<TvCategory>('Tous');
  const [selectedSport, setSelectedSport] = useState<SportCategory>('Tous');
  const [selectedCountry, setSelectedCountry] = useState<string>('Tous');
  const [selectedGroup, setSelectedGroup] = useState<string>('Tous');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [isBatchVerifying, setIsBatchVerifying] = useState(false);

  const [scores, setScores] = useState<LiveMatchScore[]>([]);
  const [scoresLoading, setScoresLoading] = useState(false);
  const [scoresUpdatedAt, setScoresUpdatedAt] = useState<string | null>(null);

  const [liveToast, setLiveToast] = useState<LiveToast | null>(null);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.CUSTOM_CHANNELS, JSON.stringify(customChannels));
  }, [customChannels]);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.SOURCES, JSON.stringify(sources));
  }, [sources]);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.FAVORITE_FOLDERS, JSON.stringify(favoriteFolders));
  }, [favoriteFolders]);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.ALERTS, JSON.stringify(alerts));
  }, [alerts]);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.REPLAY_RESUME, JSON.stringify(replayResume));
  }, [replayResume]);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.THEME_MODE, JSON.stringify(themeMode));
  }, [themeMode]);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.TV_MODE, JSON.stringify(tvMode));
  }, [tvMode]);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.RECENT_CHANNELS, JSON.stringify(recentChannelIds));
  }, [recentChannelIds]);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.PARENTAL, JSON.stringify(parental));
  }, [parental]);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.CATALOG_MODE, JSON.stringify(catalogMode));
  }, [catalogMode]);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.ACTIVE_XTREAM_SOURCE, JSON.stringify(activeXtreamSourceId));
  }, [activeXtreamSourceId]);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.AUTO_LAUNCH, JSON.stringify(autoLaunchMode));
  }, [autoLaunchMode]);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.XTREAM_LOCAL_CREDS, JSON.stringify(localXtreamCreds));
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
            suppressNextCloudWriteRef.current = true;
            setThemeMode(remote.themeMode);
            setTvMode(remote.tvMode);
            if (remote.favoriteFolders.length > 0) setFavoriteFolders(remote.favoriteFolders);
            if (remote.recentChannelIds.length > 0) setRecentChannelIds(remote.recentChannelIds);
            setAlerts(remote.alerts);
            setReplayResume(remote.replayResume);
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
    if (!user || !user.emailVerified) return;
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
  }, [user, cloudPayload]);

  const handleManualCloudSync = async () => {
    if (!user || !user.emailVerified) return;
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
    document.documentElement.classList.toggle('tv-mode', tvMode);
  }, [tvMode]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [showWelcomeScreen]);

  const fetchLiveScores = useCallback(async () => {
    setScoresLoading(true);
    try {
      const res = await fetch('/api/live-scores');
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
  const epgPrograms = useMemo(() => Object.values(epgByChannel).flat(), [epgByChannel]);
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
      const loaded = await loadXtreamEpg(due);
      setEpgByChannel((prev) => ({ ...prev, ...loaded }));
    } catch {
      due.forEach((c) => requestedAt.delete(c.id));
    }
  }, []);

  const categoryCounts = useMemo(() => {
    const counts: Record<TvCategory, number> = {
      Tous: allChannels.length,
      Sport: 0,
      Actualités: 0,
      'Cinéma & Séries': 0,
      Documentaires: 0,
      Divertissement: 0,
      Musique: 0,
      Jeunesse: 0,
    };
    for (const ch of allChannels) {
      counts[ch.category] = (counts[ch.category] || 0) + 1;
    }
    return counts;
  }, [allChannels]);

  const allCountries = useMemo(() => {
    const subset = selectedCategory === 'Tous' ? allChannels : allChannels.filter((c) => c.category === selectedCategory);
    const set = new Set(subset.map((c) => c.country));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [allChannels, selectedCategory]);

  const allGroups = useMemo(() => {
    const subset = selectedCategory === 'Tous' ? allChannels : allChannels.filter((c) => c.category === selectedCategory);
    return extractChannelGroups(subset);
  }, [allChannels, selectedCategory]);

  const filteredChannels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allChannels.filter((ch) => {
      if (selectedCategory !== 'Tous' && ch.category !== selectedCategory) return false;
      if (selectedCategory === 'Sport' && selectedSport !== 'Tous' && ch.sport !== selectedSport) return false;
      if (selectedCountry !== 'Tous' && ch.country !== selectedCountry) return false;
      if (selectedGroup !== 'Tous' && ch.groupTitle !== selectedGroup) return false;
      if (verifiedOnly && ch.status !== 'verified') return false;
      if (q) {
        const haystack = `${ch.name} ${ch.country} ${ch.category} ${ch.sport || ''} ${ch.groupTitle || ''} ${ch.description}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [allChannels, searchQuery, selectedCategory, selectedSport, selectedCountry, selectedGroup, verifiedOnly]);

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
    const ids = new Set<string>();
    favoriteFolders.forEach((f) => f.channelIds.forEach((id) => ids.add(id)));
    return ids;
  }, [favoriteFolders]);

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
    setActiveChannelId(ch.id);
    setRecentChannelIds((prev) => pushRecentChannelId(prev, ch.id, 10));
    setSection('live');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleSelectChannel = useCallback(
    (ch: SportsChannel) => {
      if (isChannelParentallyLocked(ch, parental, sessionUnlocked)) {
        requestUnlockFor(`${ch.name} (${ch.category})`, () => activateChannelDirectly(ch));
        return;
      }
      activateChannelDirectly(ch);
    },
    [parental, sessionUnlocked, requestUnlockFor, activateChannelDirectly]
  );

  const handleNavigateSection = useCallback(
    (next: AppSection) => {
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

  const handleBackNavigation = useCallback((): boolean => {
    const action = computeBackNavigationAction({
      showWelcomeScreen,
      hasZapDigits: Boolean(zapDigits),
      isFullscreen: Boolean(document.fullscreenElement),
      hasOpenModal: sourcesModalOpen || accountModalOpen || parentalModal.open,
      hasActiveReplay: Boolean(activeReplay),
      section,
    });

    switch (action) {
      case 'clear_zap':
        if (zapTimerRef.current) window.clearTimeout(zapTimerRef.current);
        setZapDigits('');
        return true;
      case 'exit_fullscreen':
        document.exitFullscreen().catch(() => {});
        return true;
      case 'close_modal':
        if (sourcesModalOpen) setSourcesModalOpen(false);
        if (accountModalOpen) setAccountModalOpen(false);
        if (parentalModal.open) setParentalModal((p) => ({ ...p, open: false }));
        return true;
      case 'exit_replay':
        setActiveReplay(null);
        return true;
      case 'go_live':
        setSection('live');
        return true;
      case 'open_welcome':
        setShowWelcomeScreen(true);
        return true;
      case 'none':
      default:
        return false;
    }
  }, [
    showWelcomeScreen,
    zapDigits,
    sourcesModalOpen,
    accountModalOpen,
    parentalModal.open,
    activeReplay,
    section,
  ]);

  useEffect(() => {
    window.__STADETV_HANDLE_BACK__ = handleBackNavigation;
    return () => {
      delete window.__STADETV_HANDLE_BACK__;
    };
  }, [handleBackNavigation]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping = target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);

      if (e.key === 'Escape' || e.key === 'GoBack' || e.key === 'BrowserBack') {
        if (isTyping && e.key !== 'Escape') return;
        const handled = handleBackNavigation();
        if (handled) {
          e.preventDefault();
        }
        return;
      }

      if (showWelcomeScreen || isTyping || sourcesModalOpen || accountModalOpen || parentalModal.open) return;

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
    showWelcomeScreen,
    sourcesModalOpen,
    accountModalOpen,
    parentalModal.open,
    zapDigits,
    zapChannel,
    commitNumericZap,
    handleBackNavigation,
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
      const res = await fetch('/api/verify-stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: channel.streamUrl }),
      });
      const data = await res.json();
      if (data.reachable) {
        updateStatus('verified', data.latencyMs);
      } else if (channel.fallbackStreamUrl) {
        const fbRes = await fetch('/api/verify-stream', {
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

  const handleBatchVerify = async () => {
    setIsBatchVerifying(true);
    const targets = filteredChannels.slice(0, 6);
    await Promise.all(targets.map((ch) => verifyChannel(ch)));
    setIsBatchVerifying(false);
  };

  const handleSelectCategory = (cat: TvCategory) => {
    if (cat !== 'Tous' && isScopeParentallyLocked(cat, parental, sessionUnlocked)) {
      requestUnlockFor(`Catégorie ${cat}`, () => {
        setSelectedCategory(cat);
        if (cat !== 'Sport') setSelectedSport('Tous');
        setSelectedCountry('Tous');
      });
      return;
    }
    setSelectedCategory(cat);
    if (cat !== 'Sport') {
      setSelectedSport('Tous');
    }
    setSelectedCountry('Tous');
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
            : [channelId, ...folder.channelIds],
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

  const handleMoveChannelInFolder = (folderId: string, channelId: string, dir: 'up' | 'down') => {
    setFavoriteFolders((prev) =>
      prev.map((f) => {
        if (f.id !== folderId) return f;
        const idx = f.channelIds.indexOf(channelId);
        if (idx < 0) return f;
        const target = dir === 'up' ? idx - 1 : idx + 1;
        if (target < 0 || target >= f.channelIds.length) return f;
        const next = [...f.channelIds];
        [next[idx], next[target]] = [next[target], next[idx]];
        return { ...f, channelIds: next };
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
    setSearchQuery('');
    setSelectedCategory('Tous');
    setSelectedSport('Tous');
    setSelectedCountry('Tous');
    setSelectedGroup('Tous');
    setVerifiedOnly(false);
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

  const handleEnterSavedXtreamOnly = (sourceId: string, rememberChoice = false) => {
    setCatalogMode('xtream_only');
    setActiveXtreamSourceId(sourceId);
    setAutoLaunchMode(rememberChoice ? 'xtream_only' : 'ask');
    resetChannelFilters();
    setActiveReplay(null);
    const sourceChannels = customChannels.filter((ch) => ch.sourceId === sourceId);
    if (sourceChannels.length > 0) {
      setActiveChannelId(sourceChannels[0].id);
      setSection('live');
    } else {
      setSection('vod');
    }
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

  const handleSaveReplayProgress = useCallback((replayId: string, seconds: number) => {
    setReplayResume((prev) => (prev[replayId] === seconds ? prev : { ...prev, [replayId]: seconds }));
  }, []);

  const cycleThemeMode = () => {
    setThemeMode((prev) => (prev === 'auto' ? 'dark' : prev === 'dark' ? 'light' : 'auto'));
  };

  const liveMatches = useMemo(() => scores.filter((s) => s.status === 'live'), [scores]);

  const desktopNavItems: Array<{
    id: AppSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'live', label: 'Direct', icon: Radio },
    { id: 'multiview', label: 'Mosaïque', icon: Grid2x2 },
    { id: 'vod', label: 'VOD', icon: Film },
    { id: 'epg', label: 'Guide TV', icon: CalendarClock },
    { id: 'replay', label: 'Replay', icon: RotateCcw },
    { id: 'scores', label: 'Scores', icon: Trophy },
    { id: 'favorites', label: 'Favoris', icon: FolderHeart },
  ];

  const mobileNavItems: Array<{
    id: AppSection;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'live', shortLabel: 'Direct', icon: Radio },
    { id: 'vod', shortLabel: 'VOD', icon: Film },
    { id: 'epg', shortLabel: 'Guide', icon: CalendarClock },
    { id: 'scores', shortLabel: 'Scores', icon: Trophy },
    { id: 'favorites', shortLabel: 'Favoris', icon: FolderHeart },
  ];

  if (showWelcomeScreen) {
    return (
      <>
        <OfflineIndicator />
        <WelcomeScreen
          builtinChannelCount={WORLD_FREE_SPORTS_CHANNELS.length}
          builtinVodCount={FREE_VOD_MOVIES.length + FREE_VOD_SERIES.length}
          xtreamSources={xtreamSources}
          xtreamChannelCounts={xtreamChannelCounts}
          refreshableSourceIds={refreshableSourceIds}
          refreshingSourceId={refreshingSourceId}
          autoLaunchMode={autoLaunchMode}
          themeMode={themeMode}
          tvMode={tvMode}
          onCycleTheme={cycleThemeMode}
          onToggleTvMode={() => setTvMode((v) => !v)}
          onEnterAppCatalog={handleEnterAppCatalog}
          onEnterSavedXtreamOnly={handleEnterSavedXtreamOnly}
          onRefreshXtreamSource={handleRefreshXtreamSource}
          onForgetLocalXtreamCreds={handleForgetLocalXtreamCreds}
          onConnectXtreamOnly={handleConnectXtreamOnly}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F3F2EE] dark:bg-[#08090B] text-[#121316] dark:text-[#F3F2EE]">
      <OfflineIndicator />

      <header className="sticky top-0 z-30 h-14 border-b border-[#DDDCD5] dark:border-[#22252A] bg-white/95 dark:bg-[#08090B]/95 backdrop-blur-sm">
        <div className="h-full max-w-[1640px] mx-auto px-4 lg:px-6 flex items-center justify-between gap-4">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setSection('live');
            }}
            className="font-display text-2xl font-bold uppercase tracking-wider text-[#121316] dark:text-[#F3F2EE] whitespace-nowrap shrink-0 flex items-baseline gap-1"
          >
            <span>Xalam</span>
            <span className="text-[#D9381E]">Pro</span>
          </a>

          <nav aria-label="Navigation principale" className="hidden lg:flex items-center h-full gap-6">
            {desktopNavItems.map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigateSection(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`relative h-full inline-flex items-center gap-1.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'text-[#121316] dark:text-[#F3F2EE] font-semibold'
                      : 'text-[#5C5F66] dark:text-[#8E929B] hover:text-[#121316] dark:hover:text-[#F3F2EE]'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.id === 'vod' && isScopeParentallyLocked('VOD', parental, sessionUnlocked) && (
                    <Lock className="w-3 h-3 text-[#D9381E]" />
                  )}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 inset-x-0 h-[2px] bg-[#D9381E]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={handleOpenSourcesModal}
            className="px-3.5 py-2 min-h-[36px] bg-[#121316] dark:bg-[#F3F2EE] hover:bg-[#2A2D34] dark:hover:bg-[#E2E0D8] text-white dark:text-[#08090B] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Sources M3U</span>
          </button>
        </div>
      </header>

      <div className="border-b border-[#DDDCD5] dark:border-[#22252A] bg-[#FAF9F6] dark:bg-[#0D0F12]">
        <div className="max-w-[1640px] mx-auto px-4 lg:px-6 flex items-center justify-between gap-4">
          {section === 'live' ? (
            <div
              className="flex items-center gap-5 overflow-x-auto thin-scrollbar"
              role="tablist"
              aria-label="Catégories TV"
            >
              {TV_CATEGORIES.map((cat) => {
                const active = selectedCategory === cat;
                const locked = cat !== 'Tous' && isScopeParentallyLocked(cat, parental, sessionUnlocked);
                return (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleSelectCategory(cat)}
                    className={`relative py-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 inline-flex items-baseline gap-1.5 ${
                      active
                        ? 'text-[#121316] dark:text-[#F3F2EE] font-semibold'
                        : 'text-[#5C5F66] dark:text-[#8E929B] hover:text-[#121316] dark:hover:text-[#F3F2EE]'
                    }`}
                  >
                    <span>{cat}</span>
                    {locked ? (
                      <Lock className="w-2.5 h-2.5 text-[#D9381E] self-center" />
                    ) : (
                      <span className="text-[10px] font-mono-num opacity-65">{categoryCounts[cat]}</span>
                    )}
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-0 inset-x-0 h-[2px] bg-[#D9381E]"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="py-2 text-xs text-[#5C5F66] dark:text-[#8E929B] flex items-center gap-2 truncate">
              <button
                type="button"
                onClick={() => setSection('live')}
                className="hover:text-[#121316] dark:hover:text-[#F3F2EE] transition-colors"
              >
                Direct ({allChannels.length})
              </button>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-[#121316] dark:text-[#F3F2EE]">
                {desktopNavItems.find((n) => n.id === section)?.label || 'Sources M3U'}
              </span>
            </div>
          )}

          <div className="hidden sm:flex items-center gap-1.5 py-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowWelcomeScreen(true)}
              title={
                catalogMode === 'xtream_only'
                  ? `Mode Xtream uniquement (${activeXtreamSource?.name || 'Xtream'}) — Cliquer pour changer de source`
                  : 'Revenir à l’écran d’accueil (Na ga def) pour choisir App ou Xtream seul'
              }
              className={`px-2.5 h-7 border text-[11px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                catalogMode === 'xtream_only'
                  ? 'border-[#D9381E]/60 bg-[#D9381E]/10 text-[#D9381E]'
                  : 'border-[#DDDCD5] dark:border-[#2A2D34] bg-white dark:bg-[#14171C] text-[#121316] dark:text-[#E5E7EB] hover:border-[#D9381E]'
              }`}
            >
              {catalogMode === 'xtream_only' ? (
                <KeyRound className="w-3 h-3" />
              ) : (
                <Home className="w-3 h-3" />
              )}
              <span>{catalogMode === 'xtream_only' ? 'Xtream seul' : 'Accueil'}</span>
            </button>

            <button
              type="button"
              onClick={() => setAccountModalOpen(true)}
              title={user ? `Connecté : ${user.email}` : 'Synchroniser vos données avec Google'}
              className={`px-2.5 h-7 border text-[11px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                user
                  ? 'border-emerald-600/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                  : 'border-[#DDDCD5] dark:border-[#2A2D34] bg-white dark:bg-[#14171C] text-[#121316] dark:text-[#E5E7EB] hover:border-[#D9381E]'
              }`}
            >
              {user ? <Cloud className="w-3 h-3" /> : <CloudOff className="w-3 h-3 text-[#7E828C]" />}
              <span>{user ? (syncStatus === 'syncing' ? 'Sync...' : 'Cloud') : 'Cloud'}</span>
            </button>

            <button
              type="button"
              onClick={() => setParentalModal({ open: true, mode: 'settings' })}
              title="Contrôle parental par code PIN"
              className={`px-2.5 h-7 border text-[11px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                parental.enabled
                  ? 'border-[#D9381E]/50 bg-[#D9381E]/10 text-[#D9381E]'
                  : 'border-[#DDDCD5] dark:border-[#2A2D34] bg-white dark:bg-[#14171C] text-[#121316] dark:text-[#E5E7EB] hover:border-[#D9381E]'
              }`}
            >
              {parental.enabled ? <Lock className="w-3 h-3" /> : <ShieldCheck className="w-3 h-3" />}
              <span>PIN</span>
            </button>

            <PWAInstallButton />

            <button
              type="button"
              onClick={cycleThemeMode}
              title="Basculer le thème (Auto / Sombre / Clair)"
              className="px-2.5 h-7 border border-[#DDDCD5] dark:border-[#2A2D34] bg-white dark:bg-[#14171C] text-[11px] font-medium text-[#121316] dark:text-[#E5E7EB] hover:bg-[#ECEAE3] dark:hover:bg-[#1E222A] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              {themeMode === 'dark' ? (
                <Moon className="w-3 h-3 text-[#D9381E]" />
              ) : themeMode === 'light' ? (
                <Sun className="w-3 h-3 text-amber-600" />
              ) : (
                <Monitor className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
              )}
              <span>{themeMode === 'auto' ? 'Auto' : themeMode === 'dark' ? 'Sombre' : 'Clair'}</span>
            </button>

            <button
              type="button"
              onClick={() => setTvMode((v) => !v)}
              aria-pressed={tvMode}
              className={`px-2.5 h-7 border text-[11px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                tvMode
                  ? 'border-[#D9381E] bg-[#D9381E] text-white'
                  : 'border-[#DDDCD5] dark:border-[#2A2D34] bg-white dark:bg-[#14171C] text-[#121316] dark:text-[#E5E7EB] hover:bg-[#ECEAE3] dark:hover:bg-[#1E222A]'
              }`}
            >
              <Tv className="w-3 h-3" />
              <span>TV</span>
            </button>
          </div>
        </div>
      </div>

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

      <main className="flex-1 w-full max-w-[1640px] mx-auto px-4 lg:px-6 py-4 lg:py-5 pb-20 lg:pb-8 space-y-5">
        <div className="flex sm:hidden items-center gap-1.5 overflow-x-auto thin-scrollbar pb-0.5">
          <button
            type="button"
            onClick={() => setShowWelcomeScreen(true)}
            className={`px-2.5 h-8 border text-[11px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              catalogMode === 'xtream_only'
                ? 'border-[#D9381E] bg-[#D9381E]/10 text-[#D9381E]'
                : 'border-[#DDDCD5] dark:border-[#2A2D34] bg-white dark:bg-[#111316]'
            }`}
          >
            {catalogMode === 'xtream_only' ? (
              <KeyRound className="w-3 h-3" />
            ) : (
              <Home className="w-3 h-3" />
            )}
            <span>{catalogMode === 'xtream_only' ? 'Xtream seul' : 'Accueil'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleNavigateSection('multiview')}
            className={`px-2.5 h-8 border text-[11px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              section === 'multiview'
                ? 'border-[#D9381E] bg-[#D9381E] text-white'
                : 'border-[#DDDCD5] dark:border-[#2A2D34] bg-white dark:bg-[#111316]'
            }`}
          >
            <Grid2x2 className="w-3 h-3" />
            <span>Mosaïque</span>
          </button>
          <button
            type="button"
            onClick={() => handleNavigateSection('replay')}
            className={`px-2.5 h-8 border text-[11px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              section === 'replay'
                ? 'border-[#D9381E] bg-[#D9381E] text-white'
                : 'border-[#DDDCD5] dark:border-[#2A2D34] bg-white dark:bg-[#111316]'
            }`}
          >
            <RotateCcw className="w-3 h-3" />
            <span>Replay</span>
          </button>
          <button
            type="button"
            onClick={() => setAccountModalOpen(true)}
            className="px-2.5 h-8 border border-[#DDDCD5] dark:border-[#2A2D34] bg-white dark:bg-[#111316] text-[11px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {user ? <Cloud className="w-3 h-3 text-emerald-500" /> : <CloudOff className="w-3 h-3" />}
            <span>Cloud</span>
          </button>
          <button
            type="button"
            onClick={() => setParentalModal({ open: true, mode: 'settings' })}
            className="px-2.5 h-8 border border-[#DDDCD5] dark:border-[#2A2D34] bg-white dark:bg-[#111316] text-[11px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Lock className={`w-3 h-3 ${parental.enabled ? 'text-[#D9381E]' : ''}`} />
            <span>PIN</span>
          </button>
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={cycleThemeMode}
            className="px-2.5 h-8 border border-[#DDDCD5] dark:border-[#2A2D34] bg-white dark:bg-[#111316] text-[11px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {themeMode === 'dark' ? <Moon className="w-3 h-3" /> : themeMode === 'light' ? <Sun className="w-3 h-3" /> : <Monitor className="w-3 h-3" />}
            <span>{themeMode === 'auto' ? 'Auto' : themeMode === 'dark' ? 'Sombre' : 'Clair'}</span>
          </button>
        </div>

        {liveToast && (
          <div
            role="status"
            aria-live="polite"
            className="p-3.5 sm:p-4 border border-[#D9381E] bg-[#121316] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-3 min-w-0">
              <BellRing className="w-4 h-4 text-[#D9381E] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-sm font-semibold leading-snug">{liveToast.title}</p>
                <p className="text-xs text-white/75 mt-0.5">{liveToast.body}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {liveToast.channelId && (
                <button
                  type="button"
                  onClick={() => {
                    handleWatchChannelById(liveToast.channelId!);
                    setLiveToast(null);
                  }}
                  className="px-3 py-1.5 bg-[#D9381E] hover:bg-[#B82D16] text-white text-xs font-semibold whitespace-nowrap"
                >
                  Regarder le direct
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

        {section === 'live' && (
          <div className="space-y-5">
            {catalogMode === 'xtream_only' && (
              <div className="px-4 py-2.5 border border-[#DDDCD5] dark:border-[#242830] bg-white dark:bg-[#111316] flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#5C5F66] dark:text-[#A4A8B1]">
                  <KeyRound className="w-3.5 h-3.5 text-[#D9381E] shrink-0" />
                  <span>
                    Affichage exclusif Xtream :{' '}
                    <strong className="font-semibold text-[#121316] dark:text-[#F3F2EE]">
                      {activeXtreamSource?.name || 'Mon compte Xtream'}
                    </strong>{' '}
                    ({allChannels.length} chaîne{allChannels.length > 1 ? 's' : ''})
                  </span>
                  {activeXtreamSource?.xtreamExpDate && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num text-[11px] text-[#121316] dark:text-[#E5E7EB]">
                        {formatXtreamExpiration(activeXtreamSource.xtreamExpDate).label}
                      </span>
                    </>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  {activeXtreamSource && refreshableSourceIds.has(activeXtreamSource.id) && (
                    <button
                      type="button"
                      disabled={refreshingSourceId === activeXtreamSource.id}
                      onClick={() => void handleRefreshXtreamSource(activeXtreamSource.id)}
                      className="text-xs font-semibold text-[#121316] dark:text-[#F3F2EE] hover:text-[#D9381E] inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${
                          refreshingSourceId === activeXtreamSource.id ? 'animate-spin' : ''
                        }`}
                      />
                      <span>Actualiser</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowWelcomeScreen(true)}
                    className="text-xs font-semibold text-[#D9381E] hover:underline whitespace-nowrap"
                  >
                    Changer de mode →
                  </button>
                </div>
              </div>
            )}

            {catalogMode === 'xtream_only' && allChannels.length === 0 ? (
              <section className="border border-[#DDDCD5] dark:border-[#242830] bg-white dark:bg-[#111316] p-8 text-center space-y-4">
                <h2 className="font-display text-2xl font-semibold text-[#121316] dark:text-[#F3F2EE]">
                  Aucune chaîne en direct sur ce compte Xtream
                </h2>
                <p className="text-sm text-[#5C5F66] dark:text-[#9699A0] max-w-md mx-auto">
                  Connectez un autre code Xtream Codes ou ouvrez le catalogue complet de l’application pour regarder les chaînes disponibles.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowWelcomeScreen(true)}
                    className="px-5 py-2.5 min-h-[42px] bg-[#D9381E] hover:bg-[#B82D16] text-white text-xs font-semibold transition-colors"
                  >
                    Retour à l’accueil (Na ga def)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEnterAppCatalog(false)}
                    className="px-5 py-2.5 min-h-[42px] border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#181B20] text-[#121316] dark:text-[#F3F2EE] text-xs font-semibold"
                  >
                    Ouvrir le catalogue de l’application
                  </button>
                </div>
              </section>
            ) : (
            <div className="grid grid-cols-1 xl:grid-cols-[1fr_380px] gap-4 items-start">
              <VideoPlayer
                channel={activeChannel}
                channelIndex={activeChannelIndex}
                replayItem={activeReplay}
                currentProgram={currentProgram}
                nextProgram={nextProgram}
                isFavorite={activeChannel ? favoriteIds.has(activeChannel.id) : false}
                onToggleFavorite={handleToggleFavorite}
                onPrevChannel={() => zapChannel(-1)}
                onNextChannel={() => zapChannel(1)}
                onVerifyChannel={verifyChannel}
                onExitReplay={() => setActiveReplay(null)}
                replayProgressSeconds={activeReplay ? replayResume[activeReplay.id] || 0 : 0}
                onSaveReplayProgress={handleSaveReplayProgress}
                tvMode={tvMode}
              />

              <ChannelBrowser
                channels={filteredChannels}
                allCountries={allCountries}
                allGroups={allGroups}
                activeChannelId={activeReplay ? null : activeChannel?.id || null}
                favoriteIds={favoriteIds}
                epgPrograms={epgPrograms}
                searchQuery={searchQuery}
                selectedCategory={selectedCategory}
                selectedSport={selectedSport}
                selectedCountry={selectedCountry}
                selectedGroup={selectedGroup}
                verifiedOnly={verifiedOnly}
                isBatchVerifying={isBatchVerifying}
                onSearchChange={setSearchQuery}
                onSportChange={setSelectedSport}
                onCountryChange={setSelectedCountry}
                onGroupChange={setSelectedGroup}
                onToggleVerifiedOnly={() => setVerifiedOnly((v) => !v)}
                onBatchVerify={handleBatchVerify}
                onSelectChannel={handleSelectChannel}
                onToggleFavorite={handleToggleFavorite}
                onResetFilters={resetChannelFilters}
              />
            </div>
            )}

            {recentChannels.length > 0 && (
              <section
                aria-label="Chaînes récemment regardées"
                className="border border-[#DDDCD5] dark:border-[#22252A] bg-white dark:bg-[#111316]"
              >
                <div className="px-4 py-2 border-b border-[#DDDCD5] dark:border-[#22252A] bg-[#F8F7F4] dark:bg-[#0B0C0E] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <History className="w-3.5 h-3.5 text-[#D9381E]" />
                    <span className="font-display text-xs font-semibold uppercase tracking-wider text-[#121316] dark:text-[#F3F2EE]">
                      Récemment regardées
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="hidden md:inline text-[11px] font-mono-num text-[#7E828C]">
                      Astuce : tapez un numéro (ex. 40) au clavier pour zapper
                    </span>
                    <button
                      type="button"
                      onClick={() => handleNavigateSection('multiview')}
                      className="text-xs font-semibold text-[#121316] dark:text-[#F3F2EE] hover:text-[#D9381E] inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <Grid2x2 className="w-3.5 h-3.5" />
                      <span>Ouvrir Mosaïque</span>
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-2 p-2.5 overflow-x-auto thin-scrollbar">
                  {recentChannels.map((ch) => {
                    const isCurrent = !activeReplay && activeChannel?.id === ch.id;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => handleSelectChannel(ch)}
                        className={`px-3 py-1.5 border text-left transition-colors shrink-0 inline-flex items-center gap-2 ${
                          isCurrent
                            ? 'border-[#D9381E] bg-[#D9381E]/10 text-[#121316] dark:text-[#F3F2EE]'
                            : 'border-[#DDDCD5] dark:border-[#22252A] bg-[#FAF9F6] dark:bg-[#14171D] hover:border-[#D9381E]'
                        }`}
                      >
                        <span className="font-mono-num text-[11px] font-semibold text-[#D9381E]">
                          {String(ch.number || 0).padStart(2, '0')}
                        </span>
                        <span className="text-xs font-semibold whitespace-nowrap">{ch.name}</span>
                        <span className="text-[10px] text-[#7E828C] whitespace-nowrap">{ch.countryCode}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {catalogMode !== 'xtream_only' && liveMatches.length > 0 && (
              <section
                aria-label="Scores sportifs en direct"
                className="border border-[#DDDCD5] dark:border-[#22252A] bg-white dark:bg-[#111316]"
              >
                <div className="px-4 py-2.5 border-b border-[#DDDCD5] dark:border-[#22252A] bg-[#F8F7F4] dark:bg-[#0B0C0E] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-display text-xs font-semibold uppercase tracking-wider text-[#121316] dark:text-[#F3F2EE]">
                      Scores Sportifs en Direct
                    </span>
                    <span className="text-[11px] font-mono-num text-[#D9381E] font-semibold">
                      {liveMatches.length} EN COURS
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSection('scores')}
                    className="text-xs font-semibold text-[#121316] dark:text-[#F3F2EE] hover:text-[#D9381E] transition-colors whitespace-nowrap"
                  >
                    Tous les scores &amp; alertes →
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#ECEAE3] dark:divide-[#1D2026]">
                  {liveMatches.slice(0, 4).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => (m.channelId ? handleWatchChannelById(m.channelId) : setSection('scores'))}
                      className="p-3.5 text-left hover:bg-[#F8F7F4] dark:hover:bg-[#171A1F] transition-colors flex flex-col justify-between gap-1.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-medium text-[#5C5F66] dark:text-[#8E929B] truncate">{m.league}</span>
                        <span className="font-mono-num font-semibold text-[#D9381E] shrink-0">{m.clock}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#121316] dark:text-[#F3F2EE]">
                        <span className="truncate">{m.homeTeam}</span>
                        <span className="font-mono-num font-bold shrink-0">
                          {m.homeScore} — {m.awayScore}
                        </span>
                        <span className="truncate text-right">{m.awayTeam}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {section === 'multiview' && (
          <MultiViewPlayer
            channels={multiviewEligibleChannels.length > 0 ? multiviewEligibleChannels : allChannels}
            initialChannelIds={[
              activeChannel?.id || WORLD_FREE_SPORTS_CHANNELS[0].id,
              ...recentChannelIds,
            ]}
            onOpenInMainPlayer={(ch) => handleSelectChannel(ch)}
            onExitMultiView={() => setSection('live')}
          />
        )}

        {section === 'vod' && (
          <VodView
            movies={allVodMovies}
            series={allVodSeries}
            resumeMap={replayResume}
            onPlayVod={handlePlayReplay}
            onLoadXtreamSeriesEpisodes={handleLoadXtreamSeriesEpisodes}
            onOpenSources={handleOpenSourcesModal}
          />
        )}

        {section === 'epg' && (
          <EpgGuideView
            channels={guideChannels}
            onRequestPrograms={requestEpg}
            programs={epgPrograms}
            alerts={alerts}
            onWatchChannel={handleSelectChannel}
            onPlayProgramReplay={handlePlayProgramReplay}
            onToggleProgramAlert={handleToggleProgramAlert}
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
            onCreateFolder={handleCreateFolder}
            onDeleteFolder={handleDeleteFolder}
            onAddChannelToFolder={handleAddChannelToFolder}
            onRemoveChannelFromFolder={handleRemoveChannelFromFolder}
            onMoveChannelInFolder={handleMoveChannelInFolder}
            onWatchChannel={handleSelectChannel}
          />
        )}

        {section === 'sources' && (
          <SourcesPanel
            sources={sources}
            onImportChannels={handleImportChannels}
            onRemoveSource={handleRemoveSource}
          />
        )}
      </main>

      <nav
        aria-label="Navigation mobile"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-14 grid grid-cols-5 items-center border-t border-[#DDDCD5] dark:border-[#22252A] bg-white/95 dark:bg-[#08090B]/95 backdrop-blur-sm"
      >
        {mobileNavItems.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigateSection(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center h-full transition-colors ${
                active
                  ? 'text-[#121316] dark:text-[#F3F2EE]'
                  : 'text-[#5C5F66] dark:text-[#8E929B]'
              }`}
            >
              {active && <span aria-hidden="true" className="absolute top-0 inset-x-3 h-[2px] bg-[#D9381E]" />}
              <Icon className="w-4 h-4" />
              <span className="text-[10px] font-medium mt-1 leading-none">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {sourcesModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Ajouter une source M3U ou Xtream Codes"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSourcesModalOpen(false);
          }}
        >
          <SourcesPanel
            sources={sources}
            onImportChannels={handleImportChannels}
            onRemoveSource={handleRemoveSource}
            onClose={() => setSourcesModalOpen(false)}
            isModal
          />
        </div>
      )}

      {parentalModal.open && (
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
    </div>
  );
}
