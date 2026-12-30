import React, { useEffect, useRef, useState } from 'react';
import {
  BellRing,
  Check,
  Clock,
  Cloud,
  Cpu,
  Download,
  Eye,
  EyeOff,
  HardDrive,
  Image as ImageIcon,
  Lock,
  Megaphone,
  Monitor,
  Moon,
  Palette,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Trash2,
  Upload,
  Usb,
  X,
} from 'lucide-react';
import type { MatchAlert, ParentalConfig, ThemeMode } from '../types/iptv';
import type { CountrySummary } from '../utils/iptvFeatures';
import {
  AUDIO_LANG_LABELS,
  BUFFER_PRESET_META,
  DECODER_MODE_META,
  DEFAULT_PRO_SETTINGS,
  DVR_STORAGE_META,
  QUALITY_PREF_LABELS,
  THEME_PRESET_META,
  clampEpgOffsetHours,
  formatEpgOffsetLabel,
  parseXalamBackupJson,
  type BufferPreset,
  type DecoderMode,
  type DvrStorageTarget,
  type MaxQualityPreference,
  type PreferredAudioLang,
  type ProPlayerSettings,
  type ThemeAccentPreset,
  type XalamBackupPayload,
} from '../utils/proSettings';
import {
  checkForGithubAppUpdate,
  deleteNativeDvrRecording,
  formatDvrBytes,
  getInstalledAppVersion,
  getNativeApkUpdateStatus,
  getNativeCapabilities,
  installDownloadedNativeApk,
  listNativeDvrRecordings,
  openNativeInstallPermissionSettings,
  playNativeDvrRecording,
  startNativeApkUpdate,
  type NativeDvrRecordingItem,
} from '../utils/nativeAndroidBridge';
import {
  formatApkSizeMb,
  isSafeGithubApkUrl,
  normalizeGithubRepoInput,
  type AppUpdateCheckResult,
  type NativeApkUpdateStatus,
} from '../utils/appUpdater';
import {
  DEFAULT_PROMO_SHOWCASE,
  PROMO_ACCENT_SWATCHES,
  getPromoMonogram,
  isSafePromoUrl,
  type PromoAppItem,
  type PromoShowcaseConfig,
} from '../utils/promoApps';
import {
  XTREAM_UA_PRESETS,
  type XtreamUserAgentPreset,
} from '../utils/xtreamClient';
import { isSafeLogoDataUrl } from '../utils/channelBranding';

export type SettingsTab = 'player' | 'theme' | 'apk' | 'promos' | 'epg' | 'visibility' | 'backup';

interface SettingsModalProps {
  settings: ProPlayerSettings;
  onChangeSettings: (next: ProPlayerSettings) => void;
  themeMode: ThemeMode;
  onChangeThemeMode: (mode: ThemeMode) => void;
  promoShowcase: PromoShowcaseConfig;
  onChangePromoShowcase: (next: PromoShowcaseConfig) => void;
  initialTab?: SettingsTab;
  allCountries: CountrySummary[];
  allGroups: string[];
  alerts: MatchAlert[];
  onRemoveAlert: (alertId: string) => void;
  parental: ParentalConfig;
  onOpenParental: () => void;
  userEmail: string | null;
  onOpenAccount: () => void;
  onExportBackup: () => XalamBackupPayload;
  onImportBackup: (payload: XalamBackupPayload) => void;
  appUpdateResult?: AppUpdateCheckResult | null;
  onAppUpdateResult?: (res: AppUpdateCheckResult) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onChangeSettings,
  themeMode,
  onChangeThemeMode,
  promoShowcase,
  onChangePromoShowcase,
  initialTab = 'player',
  allCountries,
  allGroups,
  alerts,
  onRemoveAlert,
  parental,
  onOpenParental,
  userEmail,
  onOpenAccount,
  onExportBackup,
  onImportBackup,
  appUpdateResult = null,
  onAppUpdateResult,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [nativeCaps] = useState(() => getNativeCapabilities());
  const [installedVer] = useState(() => getInstalledAppVersion());
  const [recordings, setRecordings] = useState<NativeDvrRecordingItem[]>([]);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [localUpdateResult, setLocalUpdateResult] = useState<AppUpdateCheckResult | null>(
    appUpdateResult
  );
  const [apkInstallState, setApkInstallState] = useState<NativeApkUpdateStatus>({
    state: 'idle',
    progress: 0,
    bytesDownloaded: 0,
    totalBytes: 0,
  });

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (appUpdateResult) setLocalUpdateResult(appUpdateResult);
  }, [appUpdateResult]);

  useEffect(() => {
    if (
      !nativeCaps.inAppUpdater ||
      (apkInstallState.state !== 'downloading' && apkInstallState.state !== 'verifying')
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      const next = getNativeApkUpdateStatus();
      if (next) setApkInstallState(next);
    }, 450);
    return () => window.clearInterval(timer);
  }, [nativeCaps.inAppUpdater, apkInstallState.state]);

  const effectiveGithubRepo = settings.githubUpdateRepo || installedVer.githubRepo || '';

  const handleCheckGithubUpdates = async () => {
    const normalized = normalizeGithubRepoInput(effectiveGithubRepo);
    if (!normalized) {
      setLocalUpdateResult({
        status: 'error',
        installed: installedVer,
        message: 'Format invalide : indiquez utilisateur/depot (ex. monpseudo/xalam-pro).',
        checkedAt: new Date().toISOString(),
      });
      return;
    }
    if (normalized !== settings.githubUpdateRepo) {
      onChangeSettings({ ...settings, githubUpdateRepo: normalized });
    }
    setCheckingUpdate(true);
    try {
      const result = await checkForGithubAppUpdate(normalized, { force: true });
      setLocalUpdateResult(result);
      onAppUpdateResult?.(result);
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleLaunchApkUpdate = () => {
    const remote = localUpdateResult?.remote;
    if (!remote || !isSafeGithubApkUrl(remote.apkUrl)) return;
    if (nativeCaps.inAppUpdater) {
      const next = startNativeApkUpdate({
        apkUrl: remote.apkUrl,
        expectedSha256: remote.sha256,
        versionName: remote.versionName,
      });
      setApkInstallState(next);
    }
  };

  const restoreFileInputRef = useRef<HTMLInputElement | null>(null);

  const updatePromoApp = (appId: string, patch: Partial<PromoAppItem>) => {
    onChangePromoShowcase({
      ...promoShowcase,
      apps: promoShowcase.apps.map((app) => (app.id === appId ? { ...app, ...patch } : app)),
    });
  };

  const handleUploadPromoLogo = (appId: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 400 * 1024) {
      setFeedback({ kind: 'err', text: 'Logo trop lourd (maximum 400 Ko).' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (!isSafeLogoDataUrl(dataUrl)) {
        setFeedback({ kind: 'err', text: 'Format non pris en charge (utilisez PNG, WebP ou SVG).' });
        return;
      }
      updatePromoApp(appId, { logoDataUrl: dataUrl });
      setFeedback({ kind: 'ok', text: 'Logo de l’application mis à jour sur l’Accueil.' });
    };
    reader.readAsDataURL(file);
  };

  const handleAddPromoApp = () => {
    if (promoShowcase.apps.length >= 6) {
      setFeedback({ kind: 'err', text: 'Maximum 6 applications affichables sur l’Accueil.' });
      return;
    }
    const idx = promoShowcase.apps.length + 1;
    const newApp: PromoAppItem = {
      id: `app-${Date.now()}`,
      name: `Mon App ${idx}`,
      badge: 'Nouveau',
      tagline: 'Découvrez notre nouvelle application sur mobile, Web et TV.',
      url: '',
      accentColor: PROMO_ACCENT_SWATCHES[(idx - 1) % PROMO_ACCENT_SWATCHES.length],
      enabled: true,
    };
    onChangePromoShowcase({
      ...promoShowcase,
      apps: [...promoShowcase.apps, newApp],
    });
  };

  useEffect(() => {
    if (activeTab === 'apk' && nativeCaps.isApk) {
      setRecordings(listNativeDvrRecordings());
    }
  }, [activeTab, nativeCaps.isApk]);

  const toggleHiddenCountry = (country: string) => {
    const exists = settings.hiddenCountries.includes(country);
    const next = exists
      ? settings.hiddenCountries.filter((c) => c !== country)
      : [...settings.hiddenCountries, country];
    onChangeSettings({ ...settings, hiddenCountries: next });
  };

  const toggleHiddenGroup = (group: string) => {
    const exists = settings.hiddenGroups.includes(group);
    const next = exists
      ? settings.hiddenGroups.filter((g) => g !== group)
      : [...settings.hiddenGroups, group];
    onChangeSettings({ ...settings, hiddenGroups: next });
  };

  const handleDownloadBackup = () => {
    const payload = onExportBackup();
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateTag = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `xalam-pro-backup-${dateTag}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setFeedback({
      kind: 'ok',
      text: 'Sauvegarde complète exportée (.json). Transférez ce fichier sur une autre Fire TV pour tout restaurer en 1 clic.',
    });
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = parseXalamBackupJson(String(reader.result || ''));
      if (!result.valid || !result.payload) {
        setFeedback({ kind: 'err', text: result.error || 'Sauvegarde invalide.' });
        return;
      }
      onImportBackup(result.payload);
      setFeedback({
        kind: 'ok',
        text: 'Sauvegarde Xalam Pro restaurée avec succès (réglages, thème, logo, favoris et sources).',
      });
    };
    reader.readAsText(file);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Paramètres Xalam Pro"
      data-testid="settings-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white dark:bg-[#111316] border border-[#DDDCD5] dark:border-[#2A2D34] w-full max-w-5xl max-h-[90vh] h-[86vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-[#DDDCD5] dark:border-[#22252A] bg-[#FAF9F6] dark:bg-[#0D0F12] shrink-0">
          <div>
            <h2 className="font-display text-2xl font-semibold uppercase tracking-wide text-[#121316] dark:text-[#F3F2EE]">
              Paramètres du Lecteur Pro
            </h2>
            <p className="text-xs text-[#5C5F66] dark:text-[#9699A0] mt-0.5">
              Navigation TV : Haut/Bas pour les catégories · Droite pour régler · OK pour valider · Retour pour fermer.
            </p>
          </div>
          <button
            type="button"
            data-testid="settings-close-header-btn"
            onClick={onClose}
            aria-label="Fermer les paramètres"
            className="px-4 h-11 border border-[#DDDCD5] dark:border-[#2A2D34] bg-white dark:bg-[#181B21] hover:border-[#D9381E] text-xs sm:text-sm font-semibold text-[#121316] dark:text-[#F3F2EE] inline-flex items-center gap-2 shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
            <span>Fermer</span>
          </button>
        </div>

        {/* Smarters Pro 2-Column Body: Left Category Rail + Right Options Panel */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          <div
            role="tablist"
            aria-label="Catégories de paramètres"
            className="md:w-64 shrink-0 border-b md:border-b-0 md:border-r border-[#DDDCD5] dark:border-[#22252A] bg-[#F6F5F0] dark:bg-[#0B0D10] p-2.5 flex md:flex-col gap-1.5 overflow-x-auto md:overflow-y-auto thin-scrollbar"
          >
            {[
              { id: 'player' as const, label: 'Lecteur & Flux', icon: SlidersHorizontal },
              { id: 'theme' as const, label: 'Thème', icon: Palette },
              { id: 'apk' as const, label: 'APK · DVR & Matériel', icon: HardDrive },
              { id: 'promos' as const, label: 'Pub & Apps', icon: Megaphone },
              { id: 'epg' as const, label: 'EPG & Rappels', icon: Clock },
              {
                id: 'visibility' as const,
                label: `Pays${settings.hiddenCountries.length > 0 ? ` (${settings.hiddenCountries.length})` : ''}`,
                icon: EyeOff,
              },
              { id: 'backup' as const, label: 'Sécurité & Sauvegarde', icon: ShieldCheck },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`settings-tab-${tab.id}`}
                  onFocus={() => {
                    if (activeTab !== tab.id) {
                      setActiveTab(tab.id);
                      setFeedback(null);
                    }
                  }}
                  onClick={() => {
                    setActiveTab(tab.id);
                    setFeedback(null);
                  }}
                  className={`min-h-[46px] px-3.5 py-2.5 text-left text-xs sm:text-sm font-semibold flex items-center gap-3 border-b-2 md:border-b-0 md:border-l-4 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-[#D9381E] bg-[#D9381E]/15 text-[#121316] dark:text-white'
                      : 'border-transparent bg-transparent text-[#5C5F66] dark:text-[#9699A0] hover:bg-black/5 dark:hover:bg-white/5 hover:text-[#121316] dark:hover:text-white'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#D9381E]' : ''}`} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex-1 min-w-0 p-5 space-y-5 overflow-y-auto thin-scrollbar">

          {feedback && (
            <div
              role={feedback.kind === 'err' ? 'alert' : 'status'}
              className={`p-3 border text-xs font-medium flex items-center gap-2 ${
                feedback.kind === 'err'
                  ? 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900/60 text-red-800 dark:text-red-300'
                  : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-300'
              }`}
            >
              {feedback.kind === 'ok' && <Check className="w-4 h-4 shrink-0" />}
              <span>{feedback.text}</span>
            </div>
          )}

          {/* TAB 1: PLAYER & HLS STREAM */}
          {activeTab === 'player' && (
            <div className="space-y-5">
              {/* Buffer Preset */}
              <div className="space-y-2">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-[#5C5F66] dark:text-[#8E929B]">
                  Taille du tampon vidéo (Buffer HLS)
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(['fast', 'balanced', 'stable'] as BufferPreset[]).map((preset) => {
                    const active = settings.bufferPreset === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        aria-pressed={active}
                        data-testid={`buffer-preset-${preset}`}
                        onClick={() => onChangeSettings({ ...settings, bufferPreset: preset })}
                        className={`p-3 border text-left transition-colors ${
                          active
                            ? 'border-[#D9381E] bg-[#D9381E]/15 text-[#121316] dark:text-white'
                            : 'border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#16191F] text-[#5C5F66] dark:text-[#9699A0]'
                        }`}
                      >
                        <span className="block text-xs font-semibold text-[#121316] dark:text-[#F3F2EE]">
                          {BUFFER_PRESET_META[preset].label}
                        </span>
                        <span className="block text-[11px] mt-0.5 opacity-80">
                          {BUFFER_PRESET_META[preset].hint}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quality & Audio Defaults */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <span className="block text-[11px] font-semibold uppercase tracking-wider text-[#5C5F66] dark:text-[#8E929B]">
                    Qualité maximale par défaut
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['auto', '1080', '720', '480'] as MaxQualityPreference[]).map((q) => (
                      <button
                        key={q}
                        type="button"
                        aria-pressed={settings.maxQuality === q}
                        onClick={() => onChangeSettings({ ...settings, maxQuality: q })}
                        className={`px-2.5 py-2 text-xs font-semibold border transition-colors ${
                          settings.maxQuality === q
                            ? 'border-[#D9381E] bg-[#D9381E]/15 text-[#121316] dark:text-white'
                            : 'border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#16191F] text-[#5C5F66] dark:text-[#9699A0]'
                        }`}
                      >
                        {QUALITY_PREF_LABELS[q]}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="block text-[11px] font-semibold uppercase tracking-wider text-[#5C5F66] dark:text-[#8E929B]">
                    Langue audio prioritaire
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['auto', 'fr', 'ar', 'en'] as PreferredAudioLang[]).map((lang) => (
                      <button
                        key={lang}
                        type="button"
                        aria-pressed={settings.preferredAudioLang === lang}
                        onClick={() => onChangeSettings({ ...settings, preferredAudioLang: lang })}
                        className={`px-2.5 py-2 text-xs font-semibold border transition-colors ${
                          settings.preferredAudioLang === lang
                            ? 'border-[#D9381E] bg-[#D9381E]/15 text-[#121316] dark:text-white'
                            : 'border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#16191F] text-[#5C5F66] dark:text-[#9699A0]'
                        }`}
                      >
                        {AUDIO_LANG_LABELS[lang]}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Toggles */}
              <div className="divide-y divide-[#ECEAE3] dark:divide-[#1F2228] border border-[#DDDCD5] dark:border-[#22252A]">
                <label className="flex items-center justify-between gap-4 p-3.5 cursor-pointer bg-[#FAF9F6] dark:bg-[#0D0F12]">
                  <div>
                    <span className="block text-xs font-semibold text-[#121316] dark:text-[#F3F2EE]">
                      Reconnexion automatique sur coupure
                    </span>
                    <span className="block text-[11px] text-[#5C5F66] dark:text-[#8E929B]">
                      Tente jusqu’à 5 récupérations automatiques en cas de perte réseau passagère.
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.autoReconnect}
                    onChange={(e) =>
                      onChangeSettings({ ...settings, autoReconnect: e.target.checked })
                    }
                    className="w-4 h-4 accent-[#D9381E] shrink-0"
                  />
                </label>

                <label className="flex items-center justify-between gap-4 p-3.5 cursor-pointer bg-[#FAF9F6] dark:bg-[#0D0F12]">
                  <div>
                    <span className="block text-xs font-semibold text-[#121316] dark:text-[#F3F2EE]">
                      Reprendre la dernière chaîne au démarrage
                    </span>
                    <span className="block text-[11px] text-[#5C5F66] dark:text-[#8E929B]">
                      Ouvre automatiquement la dernière chaîne regardée à chaque lancement.
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.startOnLastChannel}
                    onChange={(e) =>
                      onChangeSettings({ ...settings, startOnLastChannel: e.target.checked })
                    }
                    className="w-4 h-4 accent-[#D9381E] shrink-0"
                  />
                </label>

                <label className="flex items-center justify-between gap-4 p-3.5 cursor-pointer bg-[#FAF9F6] dark:bg-[#0D0F12]">
                  <div>
                    <span className="block text-xs font-semibold text-[#121316] dark:text-[#F3F2EE]">
                      Afficher les informations techniques du flux (Info OSD)
                    </span>
                    <span className="block text-[11px] text-[#5C5F66] dark:text-[#8E929B]">
                      Résolution réelle, débit (Mbps), tampon et images perdues en haut du lecteur.
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.showStreamStatsOsd}
                    onChange={(e) =>
                      onChangeSettings({ ...settings, showStreamStatsOsd: e.target.checked })
                    }
                    className="w-4 h-4 accent-[#D9381E] shrink-0"
                  />
                </label>
              </div>
            </div>
          )}

          {/* TAB 2: THEME & APPEARANCE */}
          {activeTab === 'theme' && (
            <div className="space-y-5">
              {/* Light / Dark / Auto Mode */}
              <div className="space-y-2">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-[#5C5F66] dark:text-[#8E929B]">
                  Mode d’affichage
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    {
                      mode: 'dark' as ThemeMode,
                      label: 'Sombre (TV / Salon)',
                      hint: 'Contraste optimal pour Fire TV et soirées.',
                      icon: Moon,
                    },
                    {
                      mode: 'light' as ThemeMode,
                      label: 'Clair (Jour)',
                      hint: 'Interface lumineuse pour écran en plein jour.',
                      icon: Sun,
                    },
                    {
                      mode: 'auto' as ThemeMode,
                      label: 'Automatique',
                      hint: 'S’adapte au système et bascule en sombre le soir.',
                      icon: Monitor,
                    },
                  ].map((item) => {
                    const Icon = item.icon;
                    const active = themeMode === item.mode;
                    return (
                      <button
                        key={item.mode}
                        type="button"
                        aria-pressed={active}
                        data-testid={`theme-mode-${item.mode}`}
                        onClick={() => onChangeThemeMode(item.mode)}
                        className={`p-3.5 border text-left transition-colors ${
                          active
                            ? 'border-[#D9381E] bg-[#D9381E]/15 text-[#121316] dark:text-white'
                            : 'border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#16191F] text-[#5C5F66] dark:text-[#9699A0]'
                        }`}
                      >
                        <div className="flex items-center gap-2 text-xs font-semibold text-[#121316] dark:text-[#F3F2EE]">
                          <Icon className="w-4 h-4 text-[#FF5A36]" />
                          <span>{item.label}</span>
                        </div>
                        <p className="text-[11px] mt-1 opacity-80">{item.hint}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Accent / Color Palette */}
              <div className="space-y-2">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-[#5C5F66] dark:text-[#8E929B]">
                  Palette &amp; Ambiance visuelle
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {(Object.keys(THEME_PRESET_META) as ThemeAccentPreset[]).map((presetKey) => {
                    const meta = THEME_PRESET_META[presetKey];
                    const active = settings.themePreset === presetKey;
                    return (
                      <button
                        key={presetKey}
                        type="button"
                        aria-pressed={active}
                        data-testid={`theme-preset-${presetKey}`}
                        onClick={() => onChangeSettings({ ...settings, themePreset: presetKey })}
                        className={`p-3.5 border text-left transition-colors flex items-start gap-3 ${
                          active
                            ? 'border-[#D9381E] bg-[#D9381E]/15'
                            : 'border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#16191F] hover:border-[#D9381E]'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="w-9 h-9 shrink-0 border border-white/20 flex items-end justify-end p-1"
                          style={{ backgroundColor: meta.bgPreview }}
                        >
                          <span
                            className="w-4 h-4 block"
                            style={{ backgroundColor: meta.accent }}
                          />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-1 text-xs font-semibold text-[#121316] dark:text-[#F3F2EE]">
                            <span className="truncate">{meta.label}</span>
                            {active && <Check className="w-3.5 h-3.5 text-[#FF5A36] shrink-0" />}
                          </span>
                          <span className="block text-[11px] text-[#5C5F66] dark:text-[#9699A0] mt-0.5">
                            {meta.hint}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: APK HARDWARE DECODING & DVR (USB / NAS / INTERNAL) */}
          {activeTab === 'apk' && (
            <div className="space-y-5">
              {/* Native Environment Status */}
              <div
                className={`p-3.5 border text-xs flex flex-wrap items-center justify-between gap-2 ${
                  nativeCaps.isApk
                    ? 'bg-emerald-950/25 border-emerald-700/60 text-emerald-300'
                    : 'bg-[#FAF9F6] dark:bg-[#0D0F12] border-[#DDDCD5] dark:border-[#2A2D34] text-[#5C5F66] dark:text-[#A4A8B2]'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-[#FF5A36] shrink-0" />
                  <span>
                    {nativeCaps.isApk
                      ? `Mode APK Fire TV / Android actif (v${installedVer.versionName} · code ${installedVer.versionCode} · API ${nativeCaps.androidApi}).`
                      : `Version web v${installedVer.versionName} — Modules Media3 ExoPlayer, DVR USB/NAS et Mise à jour TV GitHub intégrés dans l’APK.`}
                  </span>
                </div>
              </div>

              {/* GitHub Direct TV OTA Auto-Update (Zero-Uninstall) */}
              <div
                data-testid="github-ota-update-card"
                className="p-4 border border-[#DDDCD5] dark:border-[#262A32] bg-[#FAF9F6] dark:bg-[#0D0F12] space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#121316] dark:text-[#F3F2EE] flex items-center gap-1.5">
                      <Download className="w-3.5 h-3.5 text-[#FF5A36]" />
                      <span>Mise à jour TV en direct via GitHub (sans désinstaller)</span>
                    </h3>
                    <p className="text-[11px] text-[#5C5F66] dark:text-[#8E929B] mt-0.5">
                      Dès qu’un nouveau fichier est partagé sur GitHub, mettez Xalam Pro à jour sur votre TV en 1 clic tout en gardant vos codes Xtream et favoris.
                    </p>
                  </div>
                  <span className="px-2 py-1 border border-[#DDDCD5] dark:border-[#2A2D34] text-[10px] font-mono-num text-[#5C5F66] dark:text-[#A4A8B2]">
                    v{installedVer.versionName} (#{installedVer.versionCode})
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                  <div className="sm:col-span-2 space-y-1">
                    <label
                      htmlFor="github-update-repo"
                      className="block text-[11px] font-semibold text-[#5C5F66] dark:text-[#9699A0]"
                    >
                      Dépôt GitHub (utilisateur/depot ou lien GitHub)
                    </label>
                    <input
                      id="github-update-repo"
                      data-testid="github-update-repo-input"
                      type="text"
                      value={effectiveGithubRepo}
                      onChange={(e) =>
                        onChangeSettings({ ...settings, githubUpdateRepo: e.target.value })
                      }
                      placeholder="ex. monpseudo/xalam-pro"
                      className="w-full h-10 px-3 bg-white dark:bg-[#14171C] border border-[#DDDCD5] dark:border-[#2A2D34] text-xs font-mono-num text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E]"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={checkingUpdate}
                    onClick={handleCheckGithubUpdates}
                    data-testid="check-github-update-btn"
                    className="h-10 px-4 bg-[#D9381E] hover:bg-[#B82D16] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
                    <span>{checkingUpdate ? 'Vérification…' : 'Vérifier les mises à jour'}</span>
                  </button>
                </div>

                <label className="flex items-center justify-between gap-4 pt-1 cursor-pointer">
                  <span className="text-[11px] text-[#5C5F66] dark:text-[#A4A8B2]">
                    Vérifier automatiquement au démarrage de Xalam Pro sur la TV
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.autoCheckUpdates}
                    onChange={(e) =>
                      onChangeSettings({ ...settings, autoCheckUpdates: e.target.checked })
                    }
                    className="w-4 h-4 accent-[#D9381E] shrink-0"
                  />
                </label>

                {/* Update Check Feedback & 1-Click TV Installer */}
                {localUpdateResult && (
                  <div
                    data-testid="github-update-status"
                    className={`p-3 border text-xs space-y-2 ${
                      localUpdateResult.status === 'update_available'
                        ? 'border-[#D9381E]/60 bg-[#D9381E]/10 text-[#F3F2EE]'
                        : localUpdateResult.status === 'up_to_date'
                          ? 'border-emerald-700/60 bg-emerald-950/25 text-emerald-300'
                          : 'border-amber-700/50 bg-amber-950/25 text-amber-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold">
                        {localUpdateResult.message}
                        {localUpdateResult.remote?.fileSizeBytes
                          ? ` (${formatApkSizeMb(localUpdateResult.remote.fileSizeBytes)})`
                          : ''}
                      </span>

                      {localUpdateResult.status === 'update_available' &&
                        localUpdateResult.remote &&
                        isSafeGithubApkUrl(localUpdateResult.remote.apkUrl) &&
                        (nativeCaps.inAppUpdater ? (
                          <button
                            type="button"
                            disabled={
                              apkInstallState.state === 'downloading' ||
                              apkInstallState.state === 'verifying'
                            }
                            onClick={
                              apkInstallState.state === 'permission_required'
                                ? () => setApkInstallState(installDownloadedNativeApk())
                                : handleLaunchApkUpdate
                            }
                            data-testid="settings-install-tv-update-btn"
                            className="px-3.5 h-9 bg-[#D9381E] hover:bg-[#B82D16] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>
                              {apkInstallState.state === 'downloading'
                                ? `Téléchargement ${apkInstallState.progress}%`
                                : apkInstallState.state === 'permission_required'
                                  ? 'Installer maintenant'
                                  : 'Télécharger & Mettre à jour'}
                            </span>
                          </button>
                        ) : (
                          <a
                            href={localUpdateResult.remote.apkUrl}
                            download="Xalam-Pro-FireTV.apk"
                            data-testid="settings-download-apk-link"
                            className="px-3.5 h-9 bg-[#D9381E] hover:bg-[#B82D16] text-white text-xs font-bold inline-flex items-center gap-1.5"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Télécharger l’APK v{localUpdateResult.remote.versionName}</span>
                          </a>
                        ))}
                    </div>

                    {(apkInstallState.state === 'downloading' ||
                      apkInstallState.state === 'verifying') && (
                      <div className="w-full h-1.5 bg-[#1B1E24] overflow-hidden">
                        <div
                          className="h-full bg-[#FF5A36] transition-all duration-300"
                          style={{ width: `${Math.max(4, apkInstallState.progress)}%` }}
                        />
                      </div>
                    )}

                    {apkInstallState.state === 'permission_required' && (
                      <div className="text-[11px] text-amber-200 flex flex-wrap items-center justify-between gap-2 pt-1">
                        <span>
                          Autorisez « Installer des applications inconnues » pour Xalam Pro puis cliquez sur Installer maintenant.
                        </span>
                        <button
                          type="button"
                          onClick={() => openNativeInstallPermissionSettings()}
                          className="underline font-semibold text-amber-100"
                        >
                          Ouvrir les paramètres TV
                        </button>
                      </div>
                    )}

                    {apkInstallState.state === 'error' && apkInstallState.error && (
                      <p className="text-[11px] text-red-300">{apkInstallState.error}</p>
                    )}
                  </div>
                )}
              </div>

              {/* Decoder Mode */}
              <div className="space-y-2">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-[#5C5F66] dark:text-[#8E929B]">
                  Décodeur vidéo principal
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(['web_hls', 'apk_exoplayer', 'apk_external'] as DecoderMode[]).map((mode) => {
                    const active = settings.decoderMode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        aria-pressed={active}
                        data-testid={`decoder-mode-${mode}`}
                        onClick={() => onChangeSettings({ ...settings, decoderMode: mode })}
                        className={`p-3 border text-left transition-colors ${
                          active
                            ? 'border-[#D9381E] bg-[#D9381E]/15'
                            : 'border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#16191F]'
                        }`}
                      >
                        <span className="block text-xs font-semibold text-[#121316] dark:text-[#F3F2EE]">
                          {DECODER_MODE_META[mode].label}
                        </span>
                        <span className="block text-[11px] text-[#5C5F66] dark:text-[#9699A0] mt-0.5">
                          {DECODER_MODE_META[mode].hint}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <label className="flex items-center justify-between gap-4 p-3.5 border border-[#DDDCD5] dark:border-[#22252A] bg-[#FAF9F6] dark:bg-[#0D0F12] cursor-pointer">
                  <div>
                    <span className="block text-xs font-semibold text-[#121316] dark:text-[#F3F2EE]">
                      Accélération matérielle MediaCodec (HW)
                    </span>
                    <span className="block text-[11px] text-[#5C5F66] dark:text-[#8E929B]">
                      Décode H.264 / HEVC 4K / AC3 directement sur la puce GPU de la Fire TV avec bascule logicielle auto si nécessaire.
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.hardwareDecode}
                    onChange={(e) =>
                      onChangeSettings({ ...settings, hardwareDecode: e.target.checked })
                    }
                    className="w-4 h-4 accent-[#D9381E] shrink-0"
                  />
                </label>
              </div>

              {/* Xtream Codes Anti-403 User-Agent Profile */}
              <div className="space-y-2.5 pt-2 border-t border-[#ECEAE3] dark:border-[#1F2228]">
                <div className="flex items-center justify-between gap-2">
                  <span className="block text-[11px] font-semibold uppercase tracking-wider text-[#5C5F66] dark:text-[#8E929B]">
                    Profil User-Agent IPTV (anti-erreur HTTP 403)
                  </span>
                </div>
                <p className="text-[11px] text-[#5C5F66] dark:text-[#9699A0]">
                  En mode Auto, Xalam Pro essaie successivement IPTV Smarters Pro, TiviMate, VLC et Chrome Fire TV si votre fournisseur Xtream renvoie une erreur HTTP 403.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {(
                    [
                      {
                        id: 'auto' as XtreamUserAgentPreset,
                        label: 'Auto (recommandé)',
                        hint: 'Rotation Smarters Pro → TiviMate → VLC',
                      },
                      {
                        id: 'smarters' as XtreamUserAgentPreset,
                        label: XTREAM_UA_PRESETS.smarters.label,
                        hint: XTREAM_UA_PRESETS.smarters.hint,
                      },
                      {
                        id: 'tivimate' as XtreamUserAgentPreset,
                        label: XTREAM_UA_PRESETS.tivimate.label,
                        hint: XTREAM_UA_PRESETS.tivimate.hint,
                      },
                      {
                        id: 'vlc' as XtreamUserAgentPreset,
                        label: XTREAM_UA_PRESETS.vlc.label,
                        hint: XTREAM_UA_PRESETS.vlc.hint,
                      },
                      {
                        id: 'chrome' as XtreamUserAgentPreset,
                        label: XTREAM_UA_PRESETS.chrome.label,
                        hint: XTREAM_UA_PRESETS.chrome.hint,
                      },
                    ]
                  ).map((opt) => {
                    const active = settings.xtreamUserAgent === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        data-testid={`xtream-ua-${opt.id}`}
                        onClick={() => onChangeSettings({ ...settings, xtreamUserAgent: opt.id })}
                        className={`p-3 border text-left transition-colors ${
                          active
                            ? 'border-[#D9381E] bg-[#D9381E]/15'
                            : 'border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#16191F]'
                        }`}
                      >
                        <span className="block text-xs font-semibold text-[#121316] dark:text-[#F3F2EE]">
                          {opt.label}
                        </span>
                        <span className="block text-[11px] text-[#5C5F66] dark:text-[#9699A0] mt-0.5">
                          {opt.hint}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* DVR Storage Target */}
              <div className="space-y-3 pt-2 border-t border-[#ECEAE3] dark:border-[#1F2228]">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-[#5C5F66] dark:text-[#8E929B]">
                  Destination d’enregistrement DVR (bouton REC)
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(['internal', 'usb', 'nas'] as DvrStorageTarget[]).map((target) => {
                    const active = settings.dvrStorageTarget === target;
                    return (
                      <button
                        key={target}
                        type="button"
                        aria-pressed={active}
                        data-testid={`dvr-target-${target}`}
                        onClick={() => onChangeSettings({ ...settings, dvrStorageTarget: target })}
                        className={`p-3 border text-left transition-colors ${
                          active
                            ? 'border-[#D9381E] bg-[#D9381E]/15'
                            : 'border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#16191F]'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 text-xs font-semibold text-[#121316] dark:text-[#F3F2EE]">
                          {target === 'usb' ? (
                            <Usb className="w-3.5 h-3.5 text-[#FF5A36]" />
                          ) : (
                            <HardDrive className="w-3.5 h-3.5 text-[#FF5A36]" />
                          )}
                          <span>{DVR_STORAGE_META[target].label}</span>
                        </span>
                        <span className="block text-[11px] text-[#5C5F66] dark:text-[#9699A0] mt-0.5">
                          {DVR_STORAGE_META[target].hint}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Custom USB / NAS path & Max Duration */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2 space-y-1">
                    <label
                      htmlFor="dvr-custom-path"
                      className="block text-[11px] font-semibold text-[#5C5F66] dark:text-[#9699A0]"
                    >
                      Chemin personnalisé USB / NAS monté (optionnel)
                    </label>
                    <input
                      id="dvr-custom-path"
                      type="text"
                      value={settings.dvrCustomPath}
                      onChange={(e) =>
                        onChangeSettings({ ...settings, dvrCustomPath: e.target.value })
                      }
                      placeholder={
                        settings.dvrStorageTarget === 'nas'
                          ? '/storage/NAS/XalamProDVR ou smb://192.168.1.20/DVR'
                          : '/storage/USB0/XalamProDVR (auto si vide)'
                      }
                      className="w-full h-10 px-3 bg-white dark:bg-[#0D0F12] border border-[#DDDCD5] dark:border-[#2A2D34] text-xs font-mono-num text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E]"
                    />
                  </div>
                  <div className="space-y-1">
                    <span className="block text-[11px] font-semibold text-[#5C5F66] dark:text-[#9699A0]">
                      Durée max par enregistrement
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {[60, 120, 180, 240].map((mins) => (
                        <button
                          key={mins}
                          type="button"
                          onClick={() => onChangeSettings({ ...settings, dvrMaxMinutes: mins })}
                          className={`h-10 border text-xs font-mono-num font-semibold ${
                            settings.dvrMaxMinutes === mins
                              ? 'border-[#D9381E] bg-[#D9381E]/15 text-[#121316] dark:text-white'
                              : 'border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#16191F] text-[#5C5F66] dark:text-[#9699A0]'
                          }`}
                        >
                          {mins / 60}h
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {nativeCaps.usbPaths.length > 0 && (
                  <div className="text-[11px] text-emerald-400 font-mono-num">
                    Clé USB détectée : {nativeCaps.usbPaths.join(' · ')}
                  </div>
                )}

                {/* Native DVR Recordings List (visible inside APK) */}
                {nativeCaps.isApk && (
                  <div className="space-y-2 pt-2 border-t border-[#ECEAE3] dark:border-[#1F2228]">
                    <div className="flex items-center justify-between">
                      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#5C5F66] dark:text-[#8E929B]">
                        Mes enregistrements DVR ({recordings.length})
                      </h3>
                      <button
                        type="button"
                        onClick={() => setRecordings(listNativeDvrRecordings())}
                        className="text-[11px] font-semibold text-[#FF5A36] hover:underline"
                      >
                        Actualiser
                      </button>
                    </div>
                    {recordings.length === 0 ? (
                      <p className="text-xs text-[#5C5F66] dark:text-[#8E929B] p-3 border border-[#DDDCD5] dark:border-[#22252A] bg-[#FAF9F6] dark:bg-[#0D0F12]">
                        Aucun enregistrement trouvé. Cliquez sur le bouton <strong>REC</strong> du lecteur pendant une chaîne en direct.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#1F2228] border border-[#22252A]">
                        {recordings.map((rec) => (
                          <div
                            key={rec.filePath}
                            className="flex items-center justify-between gap-3 px-3 py-2 bg-[#0D0F12]"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[#F3F2EE] truncate">{rec.name}</p>
                              <p className="text-[11px] font-mono-num text-[#8E929B]">
                                {formatDvrBytes(rec.sizeBytes)} · {rec.storageTarget.toUpperCase()}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => playNativeDvrRecording(rec.filePath, rec.name)}
                                className="px-2.5 h-8 bg-[#D9381E] text-white text-[11px] font-semibold inline-flex items-center gap-1"
                              >
                                <Play className="w-3 h-3 fill-current" />
                                Lire
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (deleteNativeDvrRecording(rec.filePath)) {
                                    setRecordings(listNativeDvrRecordings());
                                  }
                                }}
                                aria-label={`Supprimer ${rec.name}`}
                                className="w-8 h-8 border border-[#2A2D34] text-[#9699A0] hover:text-red-400 inline-flex items-center justify-center"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB: PUB & APPS (SEMETRIQUE, OLIO, OVALKO) */}
          {activeTab === 'promos' && (
            <div className="space-y-4">
              <div className="p-4 border border-[#DDDCD5] dark:border-[#22252A] bg-[#FAF9F6] dark:bg-[#0D0F12] space-y-3">
                <label className="flex items-center justify-between gap-4 cursor-pointer">
                  <div>
                    <span className="block text-xs font-semibold text-[#121316] dark:text-[#F3F2EE]">
                      Afficher la vitrine « Nos Applications » sur l’écran d’Accueil
                    </span>
                    <span className="block text-[11px] text-[#5C5F66] dark:text-[#8E929B]">
                      Présente vos propres applications (Semetrique, Olio, Ovalko…) avec lien direct et QR Code scannable sur Fire TV.
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={promoShowcase.enabled}
                    onChange={(e) =>
                      onChangePromoShowcase({ ...promoShowcase, enabled: e.target.checked })
                    }
                    className="w-4 h-4 accent-[#D9381E] shrink-0"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-[#ECEAE3] dark:border-[#1F2228]">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="promo-section-title"
                      className="block text-[11px] font-semibold text-[#5C5F66] dark:text-[#9699A0] mb-1"
                    >
                      Titre de la section sur l’Accueil
                    </label>
                    <input
                      id="promo-section-title"
                      type="text"
                      value={promoShowcase.sectionTitle}
                      onChange={(e) =>
                        onChangePromoShowcase({ ...promoShowcase, sectionTitle: e.target.value })
                      }
                      className="w-full h-9 px-3 bg-white dark:bg-[#14171C] border border-[#DDDCD5] dark:border-[#2A2D34] text-xs text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E]"
                    />
                  </div>
                  <div className="flex items-end gap-2">
                    <button
                      type="button"
                      data-testid="promo-add-app-btn"
                      onClick={handleAddPromoApp}
                      className="flex-1 h-9 px-3 bg-[#D9381E] hover:bg-[#B82D16] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Ajouter</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onChangePromoShowcase({
                          ...DEFAULT_PROMO_SHOWCASE,
                          apps: DEFAULT_PROMO_SHOWCASE.apps.map((a) => ({ ...a })),
                        });
                        setFeedback({
                          kind: 'ok',
                          text: 'Vitrine Semetrique, Olio et Ovalko réinitialisée.',
                        });
                      }}
                      title="Réinitialiser Semetrique, Olio, Ovalko"
                      className="h-9 px-2.5 border border-[#DDDCD5] dark:border-[#2A2D34] text-[#5C5F66] dark:text-[#9699A0] hover:border-[#D9381E] inline-flex items-center justify-center"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                {promoShowcase.apps.map((app) => {
                  const hasUrl = app.url.trim().length > 0;
                  const urlValid = !hasUrl || isSafePromoUrl(app.url);
                  return (
                    <div
                      key={app.id}
                      data-testid={`promo-editor-${app.id}`}
                      className="p-4 border border-[#DDDCD5] dark:border-[#242830] bg-[#FAF9F6] dark:bg-[#0D0F12] space-y-3"
                      style={{ borderLeftWidth: '4px', borderLeftColor: app.accentColor }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div
                            className="w-9 h-9 shrink-0 flex items-center justify-center border border-white/15 overflow-hidden"
                            style={{
                              backgroundColor: app.logoDataUrl ? 'transparent' : app.accentColor,
                            }}
                          >
                            {app.logoDataUrl ? (
                              <img
                                src={app.logoDataUrl}
                                alt={app.name}
                                className="w-full h-full object-contain"
                              />
                            ) : (
                              <span className="font-display text-sm font-bold text-white">
                                {getPromoMonogram(app.name)}
                              </span>
                            )}
                          </div>
                          <span className="text-xs font-semibold text-[#121316] dark:text-[#F3F2EE]">
                            {app.name || 'Sans nom'}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <label className="px-2.5 h-8 border border-[#DDDCD5] dark:border-[#2A2D34] bg-white dark:bg-[#16191F] hover:border-[#D9381E] text-[11px] font-semibold text-[#121316] dark:text-[#F3F2EE] cursor-pointer inline-flex items-center gap-1.5">
                            <ImageIcon className="w-3.5 h-3.5" />
                            <span>{app.logoDataUrl ? 'Changer logo' : 'Logo PNG/SVG'}</span>
                            <input
                              type="file"
                              accept="image/png,image/webp,image/svg+xml"
                              onChange={(e) => handleUploadPromoLogo(app.id, e)}
                              className="sr-only"
                            />
                          </label>

                          <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#5C5F66] dark:text-[#9699A0] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={app.enabled}
                              onChange={(e) => updatePromoApp(app.id, { enabled: e.target.checked })}
                              className="w-3.5 h-3.5 accent-[#D9381E]"
                            />
                            <span>Visible</span>
                          </label>

                          {promoShowcase.apps.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                onChangePromoShowcase({
                                  ...promoShowcase,
                                  apps: promoShowcase.apps.filter((a) => a.id !== app.id),
                                })
                              }
                              aria-label={`Supprimer ${app.name}`}
                              className="w-8 h-8 border border-[#DDDCD5] dark:border-[#2A2D34] text-[#7E828C] hover:text-red-500 inline-flex items-center justify-center"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#5C5F66] dark:text-[#8E929B] mb-1">
                            Nom de l’app
                          </label>
                          <input
                            type="text"
                            value={app.name}
                            onChange={(e) => updatePromoApp(app.id, { name: e.target.value })}
                            className="w-full h-9 px-2.5 bg-white dark:bg-[#14171C] border border-[#DDDCD5] dark:border-[#2A2D34] text-xs text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#5C5F66] dark:text-[#8E929B] mb-1">
                            Étiquette
                          </label>
                          <input
                            type="text"
                            value={app.badge}
                            onChange={(e) => updatePromoApp(app.id, { badge: e.target.value })}
                            placeholder="Application / Gratuit / Nouveau"
                            className="w-full h-9 px-2.5 bg-white dark:bg-[#14171C] border border-[#DDDCD5] dark:border-[#2A2D34] text-xs text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#5C5F66] dark:text-[#8E929B] mb-1">
                            Couleur d’accent
                          </label>
                          <div className="flex items-center gap-1.5 h-9">
                            {PROMO_ACCENT_SWATCHES.map((hex) => (
                              <button
                                key={hex}
                                type="button"
                                onClick={() => updatePromoApp(app.id, { accentColor: hex })}
                                aria-label={`Couleur ${hex}`}
                                className={`w-6 h-6 border-2 ${
                                  app.accentColor === hex
                                    ? 'border-white scale-110'
                                    : 'border-transparent opacity-75 hover:opacity-100'
                                }`}
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#5C5F66] dark:text-[#8E929B] mb-1">
                            Slogan / Description courte
                          </label>
                          <input
                            type="text"
                            value={app.tagline}
                            onChange={(e) => updatePromoApp(app.id, { tagline: e.target.value })}
                            placeholder="Courte phrase de présentation…"
                            className="w-full h-9 px-2.5 bg-white dark:bg-[#14171C] border border-[#DDDCD5] dark:border-[#2A2D34] text-xs text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#5C5F66] dark:text-[#8E929B] mb-1">
                            Lien web / Play Store (génère automatiquement le QR Code TV)
                          </label>
                          <input
                            type="url"
                            data-testid={`promo-url-input-${app.id}`}
                            value={app.url}
                            onChange={(e) => updatePromoApp(app.id, { url: e.target.value })}
                            placeholder="https://semetrique.com ou lien Play Store"
                            className={`w-full h-9 px-2.5 bg-white dark:bg-[#14171C] border text-xs font-mono-num text-[#121316] dark:text-[#F3F2EE] focus:outline-none ${
                              urlValid
                                ? 'border-[#DDDCD5] dark:border-[#2A2D34] focus:border-[#D9381E]'
                                : 'border-red-500'
                            }`}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 4: EPG OFFSET & REMINDERS */}
          {activeTab === 'epg' && (
            <div className="space-y-5">
              <div className="p-4 border border-[#DDDCD5] dark:border-[#22252A] bg-[#FAF9F6] dark:bg-[#0D0F12] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-[#121316] dark:text-[#F3F2EE]">
                      Décalage horaire du Guide TV (EPG Offset)
                    </h3>
                    <p className="text-[11px] text-[#5C5F66] dark:text-[#8E929B]">
                      Recalez les horaires si votre serveur IPTV est sur un autre fuseau (ex. France / Sénégal).
                    </p>
                  </div>
                  <span className="px-2.5 py-1 bg-[#D9381E]/15 border border-[#D9381E]/50 text-xs font-mono-num font-bold text-[#121316] dark:text-white">
                    {formatEpgOffsetLabel(settings.epgOffsetHours)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {[-1, -0.5, 0, 0.5, 1].map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      onClick={() =>
                        onChangeSettings({
                          ...settings,
                          epgOffsetHours:
                            delta === 0 ? 0 : clampEpgOffsetHours(settings.epgOffsetHours + delta),
                        })
                      }
                      className="px-3 py-1.5 border border-[#DDDCD5] dark:border-[#2A2D34] bg-white dark:bg-[#16191F] hover:border-[#D9381E] text-xs font-mono-num font-semibold text-[#121316] dark:text-[#F3F2EE]"
                    >
                      {delta === 0 ? 'Réinitialiser (0h)' : delta > 0 ? `+${delta}h` : `${delta}h`}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center justify-between gap-4 p-3.5 border border-[#DDDCD5] dark:border-[#22252A] bg-[#FAF9F6] dark:bg-[#0D0F12] cursor-pointer">
                <div>
                  <span className="block text-xs font-semibold text-[#121316] dark:text-[#F3F2EE]">
                    Bascule automatique sur la chaîne au coup d’envoi
                  </span>
                  <span className="block text-[11px] text-[#5C5F66] dark:text-[#8E929B]">
                    Lorsqu’un rappel programmé depuis le Guide TV arrive à l’heure, passe automatiquement sur la chaîne.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.autoSwitchOnReminder}
                  onChange={(e) =>
                    onChangeSettings({ ...settings, autoSwitchOnReminder: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#D9381E] shrink-0"
                />
              </label>

              <div className="space-y-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#5C5F66] dark:text-[#8E929B] flex items-center gap-1.5">
                  <BellRing className="w-3.5 h-3.5 text-[#FF5A36]" />
                  <span>Rappels programmés ({alerts.length})</span>
                </h3>
                {alerts.length === 0 ? (
                  <p className="text-xs text-[#5C5F66] dark:text-[#8E929B] p-4 border border-[#DDDCD5] dark:border-[#22252A] bg-[#FAF9F6] dark:bg-[#0D0F12]">
                    Aucun rappel actif. Ouvrez le <strong>Guide TV</strong> et cliquez sur « Activer l’alerte » sur n’importe quel programme.
                  </p>
                ) : (
                  <div className="divide-y divide-[#ECEAE3] dark:divide-[#1F2228] border border-[#DDDCD5] dark:border-[#22252A]">
                    {alerts.map((al) => (
                      <div
                        key={al.id}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-[#FAF9F6] dark:bg-[#0D0F12]"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#121316] dark:text-[#F3F2EE] truncate">
                            {al.title}
                          </p>
                          <p className="text-[11px] text-[#5C5F66] dark:text-[#8E929B] truncate">
                            {al.subtitle}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemoveAlert(al.id)}
                          aria-label={`Supprimer le rappel ${al.title}`}
                          className="p-1.5 text-[#7E828C] hover:text-[#D9381E]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 5: HIDE COUNTRIES & BOUQUETS */}
          {activeTab === 'visibility' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-[#5C5F66] dark:text-[#9699A0]">
                  Cliquez sur un pays pour le masquer ou le réafficher dans la liste Direct (comme sur TiviMate).
                </p>
                {(settings.hiddenCountries.length > 0 || settings.hiddenGroups.length > 0) && (
                  <button
                    type="button"
                    onClick={() =>
                      onChangeSettings({ ...settings, hiddenCountries: [], hiddenGroups: [] })
                    }
                    className="px-3 py-1.5 border border-[#D9381E] text-[#FF5A36] hover:bg-[#D9381E]/15 text-xs font-semibold"
                  >
                    Tout réafficher
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-[300px] overflow-y-auto thin-scrollbar pr-1">
                {allCountries.map((c) => {
                  const isHidden = settings.hiddenCountries.includes(c.country);
                  return (
                    <button
                      key={c.country}
                      type="button"
                      aria-pressed={!isHidden}
                      data-testid={`toggle-country-${c.country}`}
                      onClick={() => toggleHiddenCountry(c.country)}
                      className={`px-2.5 py-2 border text-left text-xs flex items-center justify-between gap-1.5 transition-colors ${
                        isHidden
                          ? 'border-[#2A2D34] bg-[#0B0D10] text-[#6B707B] line-through opacity-70'
                          : 'border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#16191F] text-[#121316] dark:text-[#F3F2EE] hover:border-[#D9381E]'
                      }`}
                    >
                      <span className="truncate font-medium">{c.country}</span>
                      <span className="inline-flex items-center gap-1 shrink-0 text-[10px] font-mono-num">
                        <span>{c.count}</span>
                        {isHidden ? (
                          <EyeOff className="w-3 h-3 text-[#FF5A36]" />
                        ) : (
                          <Eye className="w-3 h-3 text-emerald-500" />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 6: PARENTAL, CLOUD ACCOUNT & JSON BACKUP */}
          {activeTab === 'backup' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-4 border border-[#DDDCD5] dark:border-[#22252A] bg-[#FAF9F6] dark:bg-[#0D0F12] flex flex-col justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#121316] dark:text-[#F3F2EE]">
                      <Lock className="w-4 h-4 text-[#FF5A36]" />
                      <span>Contrôle parental (Code PIN)</span>
                    </div>
                    <p className="text-[11px] text-[#5C5F66] dark:text-[#8E929B]">
                      Statut :{' '}
                      <strong className={parental.enabled ? 'text-emerald-500' : ''}>
                        {parental.enabled ? 'Activé' : 'Désactivé'}
                      </strong>{' '}
                      — verrouillez la VOD, des catégories ou des chaînes par PIN 4 chiffres.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenParental();
                    }}
                    className="px-3.5 py-2 border border-[#DDDCD5] dark:border-[#2A2D34] bg-white dark:bg-[#16191F] hover:border-[#D9381E] text-xs font-semibold text-[#121316] dark:text-[#F3F2EE] text-center"
                  >
                    Configurer le code PIN →
                  </button>
                </div>

                <div className="p-4 border border-[#DDDCD5] dark:border-[#22252A] bg-[#FAF9F6] dark:bg-[#0D0F12] flex flex-col justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#121316] dark:text-[#F3F2EE]">
                      <Cloud className="w-4 h-4 text-[#FF5A36]" />
                      <span>Compte &amp; Synchro Cloud</span>
                    </div>
                    <p className="text-[11px] text-[#5C5F66] dark:text-[#8E929B] truncate">
                      {userEmail
                        ? `Connecté : ${userEmail}`
                        : 'Synchronisez favoris et sources entre téléphone, PC et Fire TV.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAccount();
                    }}
                    className="px-3.5 py-2 border border-[#DDDCD5] dark:border-[#2A2D34] bg-white dark:bg-[#16191F] hover:border-[#D9381E] text-xs font-semibold text-[#121316] dark:text-[#F3F2EE] text-center"
                  >
                    {userEmail ? 'Gérer le compte →' : 'Se connecter avec Google →'}
                  </button>
                </div>
              </div>

              {/* iMPlayer-style Backup & Restore */}
              <div className="p-4 border border-[#DDDCD5] dark:border-[#22252A] bg-[#FAF9F6] dark:bg-[#0D0F12] space-y-3">
                <div>
                  <h3 className="text-xs font-semibold text-[#121316] dark:text-[#F3F2EE]">
                    Sauvegarde &amp; Restauration locale (1 fichier)
                  </h3>
                  <p className="text-[11px] text-[#5C5F66] dark:text-[#8E929B] mt-0.5">
                    Sauvegardez tous vos réglages, thème, DVR, favoris, dossiers, logo Xalam et sources pour cloner Xalam Pro sur une autre Fire TV.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    data-testid="settings-export-backup-btn"
                    onClick={handleDownloadBackup}
                    className="px-4 h-10 bg-[#D9381E] hover:bg-[#B82D16] text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    <span>Exporter la sauvegarde (.json)</span>
                  </button>

                  <input
                    ref={restoreFileInputRef}
                    type="file"
                    accept=".json,application/json"
                    onChange={handleImportFile}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => restoreFileInputRef.current?.click()}
                    className="px-4 h-10 border border-[#DDDCD5] dark:border-[#2A2D34] bg-white dark:bg-[#16191F] hover:border-[#D9381E] text-xs font-semibold text-[#121316] dark:text-[#F3F2EE] inline-flex items-center gap-2 transition-colors"
                  >
                    <Upload className="w-4 h-4" />
                    <span>Restaurer une sauvegarde</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onChangeSettings({ ...DEFAULT_PRO_SETTINGS });
                      setFeedback({
                        kind: 'ok',
                        text: 'Paramètres du lecteur réinitialisés aux valeurs par défaut.',
                      });
                    }}
                    className="px-3.5 h-10 border border-[#DDDCD5] dark:border-[#2A2D34] bg-transparent hover:border-[#D9381E] text-xs font-semibold text-[#5C5F66] dark:text-[#9699A0] hover:text-white inline-flex items-center gap-1.5 transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Réinitialiser</span>
                  </button>
                </div>
              </div>
            </div>
          )}
          </div>
        </div>

        {/* Persistent Footer Bar */}
        <div className="px-5 py-3.5 border-t border-[#DDDCD5] dark:border-[#22252A] bg-[#FAF9F6] dark:bg-[#0D0F12] flex items-center justify-between gap-4 shrink-0">
          <span className="text-[11px] font-mono-num text-[#5C5F66] dark:text-[#8E929B]">
            Modifications appliquées automatiquement · Retour / Échap pour fermer
          </span>
          <button
            type="button"
            data-testid="settings-close-footer-btn"
            onClick={onClose}
            className="px-6 h-11 bg-[#D9381E] hover:bg-[#B82D16] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
            <span>Fermer</span>
          </button>
        </div>
      </div>
    </div>
  );
};
