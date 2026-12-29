/** Shared rules for "Regarder ensemble" (used by the browser and by server.ts). */

export type WatchMediaKind = 'hls' | 'video' | 'embed';

export interface WatchMedia {
  url: string;
  title: string;
  kind: WatchMediaKind;
}

const EMBED_HOSTS = new Set([
  'www.youtube-nocookie.com',
  'player.vimeo.com',
  'geo.dailymotion.com',
  'drive.google.com',
]);

const ROOM_ID = /^[a-f0-9]{32}$/;
const ROOM_FILE = /^\/api\/watch\/rooms\/[a-f0-9]{32}\/file\/[a-f0-9-]{36}$/;

/** Explains why a video cannot be shared with someone else, or returns null when it can. */
export function watchBlockReason(url: string, kind: WatchMediaKind = 'video'): string | null {
  if (ROOM_FILE.test(url)) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return 'Lien vidéo invalide.';
  }
  const params = [...u.searchParams.keys()].map((k) => k.toLowerCase());
  const looksLikeAccount =
    Boolean(u.username || u.password) ||
    params.some((k) => k === 'username' || k === 'password') ||
    /^\/(live|movie|series)\/[^/]+\/[^/]+\/\d+(\.\w+)?$/i.test(u.pathname) ||
    /^\/timeshift\//i.test(u.pathname) ||
    (/^\/[^/]+\/[^/]+\/\d+(\.\w+)?$/.test(u.pathname) && !u.hostname.endsWith('.cloudfront.net'));
  if (looksLikeAccount) {
    return 'Ce lien contient les identifiants d’un abonnement : il ne peut pas être partagé.';
  }
  if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(u.hostname) || u.hostname.endsWith('.local')) {
    return 'Cette vidéo est sur votre réseau local : l’autre personne ne pourrait pas l’ouvrir.';
  }
  if (u.protocol !== 'https:') {
    return 'Ce flux n’est pas sécurisé (http) : il ne s’ouvrirait pas chez l’autre personne.';
  }
  if (kind === 'embed' && !EMBED_HOSTS.has(u.hostname)) return 'Ce lecteur externe n’est pas pris en charge.';
  return null;
}

/** Accepts a full invitation link or the bare room id. */
export function parseWatchRoomId(input: string): string | null {
  const text = input.trim();
  const candidate = (/[?&]watch=([a-f0-9]{32})/i.exec(text)?.[1] || text).toLowerCase();
  return ROOM_ID.test(candidate) ? candidate : null;
}
