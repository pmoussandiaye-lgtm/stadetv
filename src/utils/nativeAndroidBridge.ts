import type { BufferPreset, DvrStorageTarget, PreferredAudioLang } from './proSettings';

export interface NativeAndroidCapabilities {
  isApk: boolean;
  exoPlayer: boolean;
  hardwareDecode: boolean;
  dvrInternal: boolean;
  dvrUsb: boolean;
  dvrNas: boolean;
  externalPlayer: boolean;
  androidApi: number;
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
}

declare global {
  interface Window {
    XalamAndroidNative?: XalamAndroidNativeInterface;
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
      androidApi: typeof parsed.androidApi === 'number' ? parsed.androidApi : 30,
      usbPaths: Array.isArray(parsed.usbPaths)
        ? parsed.usbPaths.filter((p): p is string => typeof p === 'string' && p.length > 0)
        : [],
    };
  } catch {
    return { ...WEB_FALLBACK_CAPABILITIES };
  }
}

export function launchNativeExoPlayer(params: {
  url: string;
  title: string;
  bufferPreset: BufferPreset;
  preferredAudioLang: PreferredAudioLang;
  hardwareDecode: boolean;
}): { ok: boolean; message?: string } {
  const bridge = getBridge();
  if (!bridge?.openExoPlayer) {
    return {
      ok: false,
      message: 'Le lecteur matériel Media3/ExoPlayer est actif uniquement dans l’APK Fire TV / Android.',
    };
  }
  try {
    const launched = bridge.openExoPlayer(
      params.url,
      params.title,
      params.bufferPreset,
      params.preferredAudioLang,
      params.hardwareDecode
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
