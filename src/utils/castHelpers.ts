export type CastMediaKind = 'hls' | 'video' | 'embed' | 'webrtc';

export interface CastMediaPayload {
  id?: string;
  mode: 'url' | 'webrtc' | 'upload';
  url?: string;
  title: string;
  subtitle?: string;
  poster?: string;
  mediaKind: CastMediaKind;
  currentTime: number;
  duration: number;
  isPlaying?: boolean;
  isMuted?: boolean;
  volume?: number;
  updatedAt?: number;
}

export interface ClassifiedCastUrl {
  valid: boolean;
  normalizedUrl?: string;
  mediaKind?: Exclude<CastMediaKind, 'webrtc'>;
  providerLabel?: string;
  suggestedTitle?: string;
  reason?: string;
}

export function normalizeCastCode(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 6);
}

export function formatCastCodeDisplay(code: string): string {
  const digits = normalizeCastCode(code);
  if (digits.length !== 6) return digits;
  return `${digits.slice(0, 3)} ${digits.slice(3)}`;
}

export function buildCastJoinUrl(origin: string, code: string): string {
  const cleanCode = normalizeCastCode(code);
  const cleanOrigin = origin.replace(/\/+$/, '');
  if (!cleanCode) return cleanOrigin;
  return `${cleanOrigin}/?cast=${encodeURIComponent(cleanCode)}`;
}

export function parseCastQueryParams(search: string): {
  castCode: string | null;
  sharedUrl: string | null;
  sharedTitle: string | null;
} {
  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  const rawCode = params.get('cast') || '';
  const castCode = normalizeCastCode(rawCode);
  const rawShareUrl = (params.get('shareUrl') || params.get('url') || '').trim();
  const rawShareTitle = (params.get('shareTitle') || params.get('title') || '').trim();

  return {
    castCode: castCode.length === 6 ? castCode : null,
    sharedUrl: rawShareUrl || null,
    sharedTitle: rawShareTitle || null,
  };
}

export function formatCastClock(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '00:00';
  const secs = Math.floor(totalSeconds);
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function extractYouTubeVideoId(url: URL): string | null {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (host === 'youtu.be') {
    const id = url.pathname.replace(/^\/+/, '').split('/')[0];
    return id && /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? id : null;
  }
  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
    const vParam = url.searchParams.get('v');
    if (vParam && /^[a-zA-Z0-9_-]{6,20}$/.test(vParam)) return vParam;
    const pathMatch = /^\/(?:embed|shorts|live)\/([a-zA-Z0-9_-]{6,20})/.exec(url.pathname);
    if (pathMatch) return pathMatch[1];
  }
  return null;
}

export function classifyCastMediaUrl(rawInput: string): ClassifiedCastUrl {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { valid: false, reason: 'Collez un lien vidéo (YouTube, M3U8, MP4, NAS, Google Drive…).' };
  }

  if (trimmed.startsWith('/api/cast/media/')) {
    return {
      valid: true,
      normalizedUrl: trimmed,
      mediaKind: 'video',
      providerLabel: 'Vidéo locale',
    };
  }

  const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return { valid: false, reason: 'Lien vidéo invalide. Vérifiez l’adresse saisie.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      valid: false,
      reason: 'Seuls les liens HTTP et HTTPS sont autorisés sur la TV.',
    };
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const pathname = parsed.pathname;

  const ytId = extractYouTubeVideoId(parsed);
  if (ytId) {
    const startSec = parsed.searchParams.get('t') || parsed.searchParams.get('start') || '';
    const numericStart = Number.parseInt(startSec.replace(/[^\d]/g, ''), 10);
    const startQuery = Number.isFinite(numericStart) && numericStart > 0 ? `&start=${numericStart}` : '';
    return {
      valid: true,
      normalizedUrl: `https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1&rel=0&playsinline=1${startQuery}`,
      mediaKind: 'embed',
      providerLabel: 'YouTube',
      suggestedTitle: `YouTube · ${ytId}`,
    };
  }

  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const vimeoMatch = /\/(?:video\/)?(\d{5,15})/.exec(pathname);
    if (vimeoMatch) {
      return {
        valid: true,
        normalizedUrl: `https://player.vimeo.com/video/${vimeoMatch[1]}?autoplay=1`,
        mediaKind: 'embed',
        providerLabel: 'Vimeo',
        suggestedTitle: `Vimeo · ${vimeoMatch[1]}`,
      };
    }
  }

  if (host === 'dailymotion.com' || host === 'dai.ly' || host === 'geo.dailymotion.com') {
    const dmMatch =
      host === 'dai.ly'
        ? /^\/([a-zA-Z0-9]{5,12})/.exec(pathname)
        : /\/video\/([a-zA-Z0-9]{5,12})/.exec(pathname);
    if (dmMatch) {
      return {
        valid: true,
        normalizedUrl: `https://geo.dailymotion.com/player.html?video=${dmMatch[1]}`,
        mediaKind: 'embed',
        providerLabel: 'Dailymotion',
        suggestedTitle: `Dailymotion · ${dmMatch[1]}`,
      };
    }
  }

  if (host === 'drive.google.com') {
    const driveMatch = /\/file\/d\/([a-zA-Z0-9_-]{10,60})/.exec(pathname);
    if (driveMatch) {
      return {
        valid: true,
        normalizedUrl: `https://drive.google.com/file/d/${driveMatch[1]}/preview`,
        mediaKind: 'embed',
        providerLabel: 'Google Drive',
        suggestedTitle: 'Vidéo Google Drive',
      };
    }
  }

  if (/\.m3u8(\?|$)/i.test(parsed.pathname + parsed.search) || /\/hls\//i.test(parsed.pathname)) {
    const fileLabel = decodeURIComponent(pathname.split('/').pop() || '').replace(/\.m3u8$/i, '');
    return {
      valid: true,
      normalizedUrl: parsed.toString(),
      mediaKind: 'hls',
      providerLabel: 'Flux HLS Direct',
      suggestedTitle: fileLabel || host,
    };
  }

  const cleanFileName = decodeURIComponent(pathname.split('/').pop() || '').replace(/\.[^.]{2,5}$/, '');
  return {
    valid: true,
    normalizedUrl: parsed.toString(),
    mediaKind: 'video',
    providerLabel: /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host) ? 'NAS / Réseau local' : 'Vidéo directe',
    suggestedTitle: cleanFileName || host,
  };
}

export const DEFAULT_XALAM_CLOUD_ORIGIN =
  'https://ais-pre-tmlazywbzbbg7gn26uxkrh-663313020307.us-east1.run.app';

export interface SimpleLocationLike {
  protocol: string;
  host: string;
  hostname?: string;
  port?: string;
}

function readConfiguredBackendOrigin(envOverride?: string): string {
  const raw =
    envOverride !== undefined
      ? envOverride
      : typeof import.meta !== 'undefined' &&
          (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_BACKEND_URL
        ? (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_BACKEND_URL || ''
        : '';
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (trimmed && /^https?:\/\//i.test(trimmed)) return trimmed;
  return DEFAULT_XALAM_CLOUD_ORIGIN;
}

export function isStandaloneCapacitorOrigin(locationObj?: SimpleLocationLike): boolean {
  const loc =
    locationObj ||
    (typeof window !== 'undefined'
      ? {
          protocol: window.location.protocol,
          host: window.location.host,
          hostname: window.location.hostname,
          port: window.location.port,
        }
      : { protocol: 'http:', host: 'localhost:3000', hostname: 'localhost', port: '3000' });

  const proto = (loc.protocol || '').toLowerCase();
  if (proto === 'capacitor:' || proto === 'ionic:' || proto === 'file:') return true;

  const hostLower = (loc.host || '').toLowerCase();
  const hostname = (loc.hostname || hostLower.split(':')[0] || '').toLowerCase();
  const port = loc.port !== undefined ? loc.port : hostLower.includes(':') ? hostLower.split(':')[1] : '';

  // Capacitor Android WebView serves bundled assets on https://localhost (or http://localhost) with NO port.
  // Local dev runs on http://localhost:3000 (explicit port), so it stays local.
  if ((hostname === 'localhost' || hostname === '127.0.0.1') && !port) {
    return true;
  }
  return false;
}

export function resolveXalamBackendOrigin(
  locationObj?: SimpleLocationLike,
  envOverride?: string
): string {
  const loc =
    locationObj ||
    (typeof window !== 'undefined'
      ? {
          protocol: window.location.protocol,
          host: window.location.host,
          hostname: window.location.hostname,
          port: window.location.port,
        }
      : { protocol: 'http:', host: 'localhost:3000', hostname: 'localhost', port: '3000' });

  if (isStandaloneCapacitorOrigin(loc)) {
    return readConfiguredBackendOrigin(envOverride);
  }
  return `${loc.protocol}//${loc.host}`.replace(/\/+$/, '');
}

export function resolveCastApiUrl(
  pathOrUrl: string,
  locationObj?: SimpleLocationLike,
  envOverride?: string
): string {
  const trimmed = pathOrUrl.trim();
  if (!trimmed) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const cleanPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  const origin = resolveXalamBackendOrigin(locationObj, envOverride);
  return `${origin}${cleanPath}`;
}

export function buildCastWebSocketUrl(
  locationObj?: SimpleLocationLike,
  envOverride?: string
): string {
  const backendOrigin = resolveXalamBackendOrigin(locationObj, envOverride);
  const parsed = new URL(backendOrigin);
  const wsProtocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${wsProtocol}//${parsed.host}/api/cast-ws`;
}

export function buildWatchWebSocketUrl(
  locationObj?: SimpleLocationLike,
  envOverride?: string
): string {
  const backendOrigin = resolveXalamBackendOrigin(locationObj, envOverride);
  const parsed = new URL(backendOrigin);
  const wsProtocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${wsProtocol}//${parsed.host}/api/watch-ws`;
}

export function canCaptureVideoStream(videoEl?: HTMLVideoElement | null): boolean {
  if (typeof window === 'undefined' || typeof RTCPeerConnection === 'undefined') return false;
  const proto = videoEl || (typeof HTMLVideoElement !== 'undefined' ? HTMLVideoElement.prototype : null);
  if (!proto) return false;
  const candidate = proto as HTMLVideoElement & {
    captureStream?: () => MediaStream;
    mozCaptureStream?: () => MediaStream;
  };
  return typeof candidate.captureStream === 'function' || typeof candidate.mozCaptureStream === 'function';
}
