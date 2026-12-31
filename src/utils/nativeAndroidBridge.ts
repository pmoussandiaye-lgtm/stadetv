import { resolveCastApiUrl } from './castHelpers';
import type { BufferPreset, DvrStorageTarget, PreferredAudioLang } from './proSettings';
import { getPreferredXtreamUserAgent, type XtreamUserAgentPreset } from './xtreamClient';
import {
  getBuildTimeAppVersion,
  isRemoteVersionNewer,
  isSafeGithubApkUrl,
  normalizeGithubRepoInput,
  parseGithubReleasePayload,
  type AppUpdateCheckResult,
  type GithubReleaseApiResponse,
  type InstalledAppVersion,
  type NativeApkUpdateStatus,
  type RemoteAppUpdateInfo,
  type XalamUpdateManifestJson,
} from './appUpdater';

export interface NativeAndroidCapabilities {
  isApk: boolean;
  exoPlayer: boolean;
  hardwareDecode: boolean;
  dvrInternal: boolean;
  dvrUsb: boolean;
  dvrNas: boolean;
  externalPlayer: boolean;
  inAppUpdater: boolean;
  androidApi: number;
  versionCode?: number;
  versionName?: string;
  usbPaths: string[];
}

export interface NativeDvrStatus {
  recording: boolean;
  channelName: string;
  filePath: string;
  bytesWritten: number;
  elapsedSec: number;
  storageTarget: DvrStorageTarget;
  error?: string;
}

export interface NativeDvrRecordingItem {
  name: string;
  filePath: string;
  sizeBytes: number;
  modifiedAt: number;
  storageTarget: DvrStorageTarget;
}

interface XalamAndroidNativeInterface {
  getCapabilitiesJson?: () => string;
  openExoPlayer?: (
    url: string,
    title: string,
    bufferPreset: string,
    preferredAudioLang: string,
    hardwareDecode: boolean
  ) => boolean;
  openExoPlayerWithUa?: (
    url: string,
    title: string,
    bufferPreset: string,
    preferredAudioLang: string,
    hardwareDecode: boolean,
    userAgent: string
  ) => boolean;
  xtreamHttpGet?: (url: string, userAgent: string) => string;
  xtreamHttpPost?: (url: string, formBody: string, userAgent: string) => string;
  xtreamHttpStart?: (id: string, method: string, url: string, formBody: string, userAgent: string) => boolean;
  xtreamHttpTake?: (id: string) => string;
  setImmersiveFullscreen?: (enabled: boolean) => boolean;
  openExternalPlayer?: (url: string, title: string) => boolean;
  startDvrRecording?: (
    url: string,
    channelName: string,
    storageTarget: string,
    customPath: string,
    maxMinutes: number
  ) => string;
  stopDvrRecording?: () => string;
  getDvrStatusJson?: () => string;
  listDvrRecordingsJson?: () => string;
  playLocalRecording?: (filePath: string, title: string) => boolean;
  deleteRecording?: (filePath: string) => boolean;
  getAppVersionJson?: () => string;
  canInstallApkUpdates?: () => boolean;
  openInstallPermissionSettings?: () => boolean;
  startApkUpdate?: (apkUrl: string, expectedSha256: string, versionName: string) => string;
  getApkUpdateStatusJson?: () => string;
  installDownloadedApk?: () => string;
  openTvTextInput?: (label: string, currentValue: string, inputKind: string) => boolean;
  showSoftKeyboard?: (normX: number, normY: number) => boolean;
}

declare global {
  interface Window {
    XalamAndroidNative?: XalamAndroidNativeInterface;
    __XALAM_NATIVE_INPUT_RESULT__?: (value: string) => void;
    __XALAM_NATIVE_INPUT_CANCEL__?: () => void;
  }
}

export const WEB_FALLBACK_CAPABILITIES: NativeAndroidCapabilities = {
  isApk: false,
  exoPlayer: false,
  hardwareDecode: false,
  dvrInternal: false,
  dvrUsb: false,
  dvrNas: false,
  externalPlayer: false,
  inAppUpdater: false,
  androidApi: 0,
  usbPaths: [],
};

function getBridge(): XalamAndroidNativeInterface | null {
  if (typeof window === 'undefined') return null;
  return window.XalamAndroidNative ?? null;
}

export function isAndroidApkEnvironment(): boolean {
  return Boolean(getBridge()?.getCapabilitiesJson);
}

export function getNativeCapabilities(): NativeAndroidCapabilities {
  const bridge = getBridge();
  if (!bridge?.getCapabilitiesJson) return { ...WEB_FALLBACK_CAPABILITIES };
  try {
    const parsed = JSON.parse(bridge.getCapabilitiesJson()) as Partial<NativeAndroidCapabilities>;
    return {
      isApk: Boolean(parsed.isApk ?? true),
      exoPlayer: Boolean(parsed.exoPlayer ?? true),
      hardwareDecode: Boolean(parsed.hardwareDecode ?? true),
      dvrInternal: Boolean(parsed.dvrInternal ?? true),
      dvrUsb: Boolean(parsed.dvrUsb ?? true),
      dvrNas: Boolean(parsed.dvrNas ?? true),
      externalPlayer: Boolean(parsed.externalPlayer ?? true),
      inAppUpdater: Boolean(parsed.inAppUpdater ?? Boolean(bridge.startApkUpdate)),
      androidApi: typeof parsed.androidApi === 'number' ? parsed.androidApi : 30,
      versionCode: typeof parsed.versionCode === 'number' ? parsed.versionCode : undefined,
      versionName: typeof parsed.versionName === 'string' ? parsed.versionName : undefined,
      usbPaths: Array.isArray(parsed.usbPaths)
        ? parsed.usbPaths.filter((p): p is string => typeof p === 'string' && p.length > 0)
        : [],
    };
  } catch {
    return { ...WEB_FALLBACK_CAPABILITIES };
  }
}

export function getInstalledAppVersion(): InstalledAppVersion {
  const buildVer = getBuildTimeAppVersion();
  const bridge = getBridge();
  if (!bridge?.getAppVersionJson) return buildVer;
  try {
    const nativeVer = JSON.parse(bridge.getAppVersionJson()) as Partial<InstalledAppVersion>;
    return {
      appId: nativeVer.appId || buildVer.appId,
      versionCode:
        typeof nativeVer.versionCode === 'number' && nativeVer.versionCode > 0
          ? nativeVer.versionCode
          : buildVer.versionCode,
      versionName:
        typeof nativeVer.versionName === 'string' && nativeVer.versionName.trim()
          ? nativeVer.versionName.trim()
          : buildVer.versionName,
      builtAt: buildVer.builtAt,
      githubRepo: buildVer.githubRepo,
    };
  } catch {
    return buildVer;
  }
}

export function canNativeInstallUpdates(): boolean {
  const bridge = getBridge();
  if (!bridge?.canInstallApkUpdates) return false;
  try {
    return Boolean(bridge.canInstallApkUpdates());
  } catch {
    return false;
  }
}

export function openNativeInstallPermissionSettings(): boolean {
  const bridge = getBridge();
  if (!bridge?.openInstallPermissionSettings) return false;
  try {
    return Boolean(bridge.openInstallPermissionSettings());
  } catch {
    return false;
  }
}

export function startNativeApkUpdate(params: {
  apkUrl: string;
  expectedSha256?: string;
  versionName?: string;
}): NativeApkUpdateStatus {
  const bridge = getBridge();
  if (!bridge?.startApkUpdate) {
    return {
      state: 'error',
      progress: 0,
      bytesDownloaded: 0,
      totalBytes: 0,
      error:
        'L’installation automatique en 1 clic nécessite la version APK Xalam Pro (v2.1+) installée sur Fire TV / Android TV.',
    };
  }
  if (!isSafeGithubApkUrl(params.apkUrl)) {
    return {
      state: 'error',
      progress: 0,
      bytesDownloaded: 0,
      totalBytes: 0,
      error: 'Lien APK refusé : seuls les liens HTTPS GitHub officiels sont acceptés.',
    };
  }
  try {
    const raw = bridge.startApkUpdate(
      params.apkUrl,
      params.expectedSha256 || '',
      params.versionName || ''
    );
    return JSON.parse(raw) as NativeApkUpdateStatus;
  } catch {
    return {
      state: 'error',
      progress: 0,
      bytesDownloaded: 0,
      totalBytes: 0,
      error: 'Impossible de démarrer le téléchargement de la mise à jour sur la TV.',
    };
  }
}

export function getNativeApkUpdateStatus(): NativeApkUpdateStatus | null {
  const bridge = getBridge();
  if (!bridge?.getApkUpdateStatusJson) return null;
  try {
    return JSON.parse(bridge.getApkUpdateStatusJson()) as NativeApkUpdateStatus;
  } catch {
    return null;
  }
}

export function installDownloadedNativeApk(): NativeApkUpdateStatus {
  const bridge = getBridge();
  if (!bridge?.installDownloadedApk) {
    return {
      state: 'error',
      progress: 0,
      bytesDownloaded: 0,
      totalBytes: 0,
      error: 'Installateur natif indisponible hors APK Android TV.',
    };
  }
  try {
    return JSON.parse(bridge.installDownloadedApk()) as NativeApkUpdateStatus;
  } catch {
    return {
      state: 'error',
      progress: 0,
      bytesDownloaded: 0,
      totalBytes: 0,
      error: 'Impossible de relancer l’installateur Android TV.',
    };
  }
}

/**
 * Checks GitHub Releases for a newer Xalam Pro APK.
 * Uses our server route first (faster + cached + avoids CORS issues), and falls back
 * directly to public api.github.com when running standalone/offline inside Capacitor APK.
 */
export async function checkForGithubAppUpdate(
  repoInput: string,
  options?: { force?: boolean }
): Promise<AppUpdateCheckResult> {
  const installed = getInstalledAppVersion();
  const checkedAt = new Date().toISOString();
  const safeRepo = normalizeGithubRepoInput(repoInput || installed.githubRepo || '');

  if (!safeRepo) {
    return {
      status: 'not_configured',
      installed,
      message:
        'Indiquez votre dépôt GitHub (ex. monpseudo/xalam-pro) pour activer les mises à jour directes sur TV.',
      checkedAt,
    };
  }

  let remote: RemoteAppUpdateInfo | null = null;
  let lastError = '';

  // 1. Try local/published Xalam Pro backend endpoint
  try {
    const query = `/api/app-update/check?repo=${encodeURIComponent(safeRepo)}${
      options?.force ? '&force=1' : ''
    }`;
    const resp = await fetch(resolveCastApiUrl(query), { signal: AbortSignal.timeout(9000) });
    const data = (await resp.json()) as {
      ok?: boolean;
      remote?: RemoteAppUpdateInfo;
      error?: string;
    };
    if (resp.ok && data.ok && data.remote) {
      remote = data.remote;
    } else if (data?.error) {
      lastError = data.error;
    }
  } catch {
    // Offline standalone Capacitor APK without remote server — fall back to direct GitHub API
  }

  // 2. Standalone Capacitor APK fallback: query GitHub public API directly
  if (!remote && !lastError) {
    try {
      const ghResp = await fetch(`https://api.github.com/repos/${safeRepo}/releases/latest`, {
        signal: AbortSignal.timeout(9000),
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (ghResp.ok) {
        const releaseJson = (await ghResp.json()) as GithubReleaseApiResponse;
        let manifest: XalamUpdateManifestJson | null = null;
        const manifestAsset = releaseJson.assets?.find((a) =>
          /^xalam-update\.json$/i.test(a.name || '')
        );
        if (
          manifestAsset?.browser_download_url &&
          isSafeGithubApkUrl(manifestAsset.browser_download_url)
        ) {
          try {
            const mResp = await fetch(manifestAsset.browser_download_url, {
              signal: AbortSignal.timeout(6000),
            });
            if (mResp.ok) manifest = (await mResp.json()) as XalamUpdateManifestJson;
          } catch {
            // Optional manifest
          }
        }
        remote = parseGithubReleasePayload(safeRepo, releaseJson, manifest);
        if (!remote) {
          lastError = 'Aucun fichier Xalam-Pro-FireTV.apk trouvé dans la release GitHub.';
        }
      } else if (ghResp.status === 404) {
        lastError =
          'Aucune release GitHub trouvée pour ce dépôt. Publiez d’abord sur GitHub et attendez le build vert.';
      } else {
        lastError = `GitHub a répondu avec le code ${ghResp.status}.`;
      }
    } catch {
      lastError = 'Connexion impossible à GitHub. Vérifiez la connexion Internet de la TV.';
    }
  }

  if (!remote) {
    return {
      status: 'error',
      installed,
      message: lastError || 'Impossible de vérifier les mises à jour GitHub.',
      checkedAt,
    };
  }

  const hasUpdate = isRemoteVersionNewer(installed, remote);
  return {
    status: hasUpdate ? 'update_available' : 'up_to_date',
    installed,
    remote,
    message: hasUpdate
      ? `Nouvelle version v${remote.versionName} disponible sur GitHub.`
      : `Votre TV est à jour (v${installed.versionName}).`,
    checkedAt,
  };
}

export function openNativeTvTextInput(params: {
  label: string;
  currentValue: string;
  inputKind: string;
  onResult: (nextValue: string) => void;
  onCancel?: () => void;
}): boolean {
  const bridge = getBridge();
  if (!bridge?.openTvTextInput || typeof window === 'undefined') return false;

  window.__XALAM_NATIVE_INPUT_RESULT__ = (nextValue: string) => {
    delete window.__XALAM_NATIVE_INPUT_RESULT__;
    delete window.__XALAM_NATIVE_INPUT_CANCEL__;
    params.onResult(nextValue);
  };
  window.__XALAM_NATIVE_INPUT_CANCEL__ = () => {
    delete window.__XALAM_NATIVE_INPUT_RESULT__;
    delete window.__XALAM_NATIVE_INPUT_CANCEL__;
    params.onCancel?.();
  };

  try {
    const opened = Boolean(
      bridge.openTvTextInput(params.label, params.currentValue, params.inputKind)
    );
    if (!opened) {
      delete window.__XALAM_NATIVE_INPUT_RESULT__;
      delete window.__XALAM_NATIVE_INPUT_CANCEL__;
    }
    return opened;
  } catch {
    delete window.__XALAM_NATIVE_INPUT_RESULT__;
    delete window.__XALAM_NATIVE_INPUT_CANCEL__;
    return false;
  }
}

export function triggerNativeSoftKeyboardForElement(el: HTMLElement): boolean {
  const bridge = getBridge();
  if (!bridge?.showSoftKeyboard || typeof window === 'undefined') return false;
  try {
    const rect = el.getBoundingClientRect();
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const nx = Math.max(0.05, Math.min(0.95, (rect.left + rect.width / 2) / w));
    const ny = Math.max(0.05, Math.min(0.95, (rect.top + rect.height / 2) / h));
    return Boolean(bridge.showSoftKeyboard(nx, ny));
  } catch {
    return false;
  }
}

type NativeHttpResult = { status: number; body: string; error?: string };

/**
 * One HTTP request made by Android itself. It runs in the background so the remote keeps responding
 * while a large channel list downloads (older APKs only have the blocking version).
 */
export async function nativeXtreamHttp(
  method: 'GET' | 'POST',
  url: string,
  formBody: string,
  userAgent: string
): Promise<NativeHttpResult | null> {
  const bridge = getBridge();
  if (!bridge?.xtreamHttpGet) return null;
  try {
    let raw: string | undefined;
    if (bridge.xtreamHttpStart && bridge.xtreamHttpTake) {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      if (!bridge.xtreamHttpStart(id, method, url, formBody, userAgent)) return null;
      const deadline = Date.now() + 75000;
      while (!raw && Date.now() < deadline) {
        await new Promise((resolve) => window.setTimeout(resolve, 60));
        raw = bridge.xtreamHttpTake(id);
      }
      if (!raw) return { status: 0, body: '', error: 'Délai dépassé' };
    } else {
      raw = method === 'POST' ? bridge.xtreamHttpPost?.(url, formBody, userAgent) : bridge.xtreamHttpGet(url, userAgent);
    }
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<NativeHttpResult>;
    return {
      status: typeof parsed.status === 'number' ? parsed.status : 0,
      body: typeof parsed.body === 'string' ? parsed.body : '',
      error: parsed.error,
    };
  } catch {
    return null;
  }
}

export function setNativeImmersiveFullscreen(enabled: boolean): boolean {
  const bridge = getBridge();
  if (!bridge?.setImmersiveFullscreen) return false;
  try {
    return Boolean(bridge.setImmersiveFullscreen(enabled));
  } catch {
    return false;
  }
}

export function launchNativeExoPlayer(params: {
  url: string;
  title: string;
  bufferPreset: BufferPreset;
  preferredAudioLang: PreferredAudioLang;
  hardwareDecode: boolean;
  userAgentPreset?: XtreamUserAgentPreset;
}): { ok: boolean; message?: string } {
  const bridge = getBridge();
  if (!bridge?.openExoPlayer && !bridge?.openExoPlayerWithUa) {
    return {
      ok: false,
      message: 'Le lecteur matériel Media3/ExoPlayer est actif uniquement dans l’APK Fire TV / Android.',
    };
  }
  try {
    const ua = getPreferredXtreamUserAgent(params.url, params.userAgentPreset || 'auto');
    const launched = bridge.openExoPlayerWithUa
      ? bridge.openExoPlayerWithUa(
          params.url,
          params.title,
          params.bufferPreset,
          params.preferredAudioLang,
          params.hardwareDecode,
          ua
        )
      : Boolean(
          bridge.openExoPlayer?.(
            params.url,
            params.title,
            params.bufferPreset,
            params.preferredAudioLang,
            params.hardwareDecode
          )
        );
    return launched
      ? { ok: true }
      : { ok: false, message: 'Impossible de lancer le lecteur matériel ExoPlayer pour ce flux.' };
  } catch {
    return { ok: false, message: 'Erreur lors de l’ouverture du décodeur matériel ExoPlayer.' };
  }
}

export function launchExternalAndroidPlayer(url: string, title: string): { ok: boolean; message?: string } {
  const bridge = getBridge();
  if (!bridge?.openExternalPlayer) {
    return {
      ok: false,
      message: 'L’ouverture vers VLC / MX Player / Nova est disponible dans l’APK Fire TV / Android.',
    };
  }
  try {
    const launched = bridge.openExternalPlayer(url, title);
    return launched
      ? { ok: true }
      : { ok: false, message: 'Aucun lecteur vidéo externe (VLC, MX Player, Nova) détecté.' };
  } catch {
    return { ok: false, message: 'Impossible d’ouvrir le lecteur externe.' };
  }
}

export function startNativeDvr(params: {
  url: string;
  channelName: string;
  storageTarget: DvrStorageTarget;
  customPath: string;
  maxMinutes: number;
}): { ok: boolean; status?: NativeDvrStatus; message?: string } {
  const bridge = getBridge();
  if (!bridge?.startDvrRecording) {
    return {
      ok: false,
      message: 'L’enregistrement DVR natif (USB / NAS / stockage Fire TV) s’exécute dans l’APK Android.',
    };
  }
  try {
    const raw = bridge.startDvrRecording(
      params.url,
      params.channelName,
      params.storageTarget,
      params.customPath,
      params.maxMinutes
    );
    const parsed = JSON.parse(raw) as NativeDvrStatus & { ok?: boolean; message?: string };
    if (parsed.error || parsed.ok === false) {
      return { ok: false, message: parsed.error || parsed.message || 'Échec du démarrage DVR.' };
    }
    return { ok: true, status: parsed };
  } catch {
    return { ok: false, message: 'Impossible de démarrer le service DVR Android.' };
  }
}

export function stopNativeDvr(): { ok: boolean; status?: NativeDvrStatus; message?: string } {
  const bridge = getBridge();
  if (!bridge?.stopDvrRecording) return { ok: false };
  try {
    const raw = bridge.stopDvrRecording();
    const parsed = JSON.parse(raw) as NativeDvrStatus;
    return { ok: true, status: parsed };
  } catch {
    return { ok: false, message: 'Impossible d’arrêter le service DVR.' };
  }
}

export function getNativeDvrStatus(): NativeDvrStatus | null {
  const bridge = getBridge();
  if (!bridge?.getDvrStatusJson) return null;
  try {
    return JSON.parse(bridge.getDvrStatusJson()) as NativeDvrStatus;
  } catch {
    return null;
  }
}

export function listNativeDvrRecordings(): NativeDvrRecordingItem[] {
  const bridge = getBridge();
  if (!bridge?.listDvrRecordingsJson) return [];
  try {
    const parsed = JSON.parse(bridge.listDvrRecordingsJson());
    return Array.isArray(parsed) ? (parsed as NativeDvrRecordingItem[]) : [];
  } catch {
    return [];
  }
}

export function playNativeDvrRecording(filePath: string, title: string): boolean {
  const bridge = getBridge();
  if (!bridge?.playLocalRecording) return false;
  try {
    return Boolean(bridge.playLocalRecording(filePath, title));
  } catch {
    return false;
  }
}

export function deleteNativeDvrRecording(filePath: string): boolean {
  const bridge = getBridge();
  if (!bridge?.deleteRecording) return false;
  try {
    return Boolean(bridge.deleteRecording(filePath));
  } catch {
    return false;
  }
}

export function sanitizeDvrFilename(channelName: string, now = new Date()): string {
  const clean = channelName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 36) || 'XalamTV';
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(
    now.getHours()
  )}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return `XalamDVR_${clean}_${stamp}`;
}

export function formatDvrBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 Mo';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} Go`;
}

export function formatDvrDuration(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}
