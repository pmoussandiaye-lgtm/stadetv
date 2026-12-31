import express from 'express';
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import { createServer as createViteServer } from 'vite';
import { isPrivateOrReservedIp, validateExternalHttpUrl } from './src/utils/urlSecurity.ts';
import {
  isSafeGithubApkUrl,
  normalizeGithubRepoInput,
  parseGithubReleasePayload,
  type GithubReleaseApiResponse,
  type RemoteAppUpdateInfo,
  type XalamUpdateManifestJson,
} from './src/utils/appUpdater.ts';
import { registerWatchRooms } from './src/server/watchRooms.ts';
import { registerCastStreams } from './src/server/castStreams.ts';
import type { LiveMatchScore, SportCategory } from './src/types/iptv.ts';
import { normalizeXtreamBaseUrl } from './src/utils/m3uParser.ts';
import {
  buildXtreamHeaders,
  buildXtreamM3uFallbackUrls,
  buildXtreamPanelApiUrl,
  executeWithXtreamAnti403,
  type XtreamUserAgentPreset,
} from './src/utils/xtreamClient.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MAX_M3U_BYTES = 5 * 1024 * 1024; // 5 MB cap
const MAX_CAST_UPLOAD_BYTES = 30 * 1024 * 1024; // 30 MB cap: the published server refuses larger requests
const CAST_ROOM_TTL_MS = 60 * 60 * 1000; // 60 min idle room cleanup

interface CastMediaState {
  id: string;
  mode: 'url' | 'webrtc' | 'upload';
  url?: string;
  title: string;
  subtitle?: string;
  poster?: string;
  mediaKind: 'hls' | 'video' | 'embed' | 'webrtc';
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  isMuted: boolean;
  volume: number;
  updatedAt: number;
}

interface CastUploadedFile {
  mediaId: string;
  roomCode: string;
  filePath: string;
  filename: string;
  contentType: string;
  size: number;
  createdAt: number;
}

interface CastRoom {
  code: string;
  tvSocket: WebSocket | null;
  /** Secret known only to the TV that opened the room, required to take it back */
  tvToken: string;
  tvName: string;
  phones: Map<string, { socket: WebSocket; name: string }>;
  activeMedia: CastMediaState | null;
  uploadedMediaIds: Set<string>;
  lastActivityAt: number;
}

const castRooms = new Map<string, CastRoom>();
const castUploadedFiles = new Map<string, CastUploadedFile>();
let castStreams: ReturnType<typeof registerCastStreams> | null = null;

/** Phones never need the media address, which can carry IPTV credentials. */
function publicMedia(media: CastMediaState | null): CastMediaState | null {
  return media ? { ...media, url: undefined } : null;
}

// Wrong TV codes per address, so nobody can try them all
const castFailures = new Map<string, { count: number; resetAt: number }>();
function castFailureCount(ip: string, add = 0): number {
  const now = Date.now();
  if (castFailures.size > 5000) castFailures.clear();
  const entry = castFailures.get(ip);
  const current = entry && entry.resetAt > now ? entry : { count: 0, resetAt: now + 10 * 60 * 1000 };
  current.count += add;
  castFailures.set(ip, current);
  return current.count;
}

function safeSendWs(socket: WebSocket | null | undefined, payload: Record<string, unknown>): void {
  if (!socket || socket.readyState !== WebSocket.OPEN) return;
  try {
    socket.send(JSON.stringify(payload));
  } catch {
    // Socket closed mid-flight
  }
}

function generateCastRoomCode(): string {
  for (let i = 0; i < 30; i += 1) {
    const code = String(crypto.randomInt(100000, 1000000));
    if (!castRooms.has(code)) return code;
  }
  return String(Date.now()).slice(-6);
}

function cleanupUploadedMediaFile(mediaId: string): void {
  const entry = castUploadedFiles.get(mediaId);
  if (!entry) return;
  castUploadedFiles.delete(mediaId);
  fs.promises.unlink(entry.filePath).catch(() => {});
}

function cleanupCastRoom(code: string): void {
  const room = castRooms.get(code);
  if (!room) return;
  for (const mediaId of room.uploadedMediaIds) {
    cleanupUploadedMediaFile(mediaId);
  }
  room.uploadedMediaIds.clear();
  castStreams?.closeRoom(code);
  castRooms.delete(code);
}

function broadcastRoomPresence(room: CastRoom): void {
  const phoneCount = room.phones.size;
  const tvOnline = Boolean(room.tvSocket && room.tvSocket.readyState === WebSocket.OPEN);
  const payload = {
    type: 'room:presence',
    code: room.code,
    tvOnline,
    tvName: room.tvName,
    phoneCount,
  };
  safeSendWs(room.tvSocket, payload);
  for (const { socket } of room.phones.values()) {
    safeSendWs(socket, payload);
  }
}

setInterval(() => {
  const now = Date.now();
  for (const [code, room] of castRooms.entries()) {
    const tvAlive = Boolean(room.tvSocket && room.tvSocket.readyState === WebSocket.OPEN);
    if (!tvAlive && room.phones.size === 0 && now - room.lastActivityAt > 5 * 60 * 1000) {
      cleanupCastRoom(code);
    } else if (now - room.lastActivityAt > CAST_ROOM_TTL_MS) {
      cleanupCastRoom(code);
    }
  }
}, 5 * 60 * 1000).unref();

/**
 * Resolves DNS to verify the target hostname does not resolve to a private,
 * loopback, or cloud metadata address (prevents DNS rebinding SSRF).
 */
async function assertPublicDestination(rawUrl: string): Promise<string> {
  const check = validateExternalHttpUrl(rawUrl);
  if (!check.valid || !check.normalizedUrl) {
    throw new Error(check.reason || 'URL externe invalide.');
  }

  const parsed = new URL(check.normalizedUrl);
  const host = parsed.hostname.replace(/^\[|\]$/g, '');

  try {
    const records = await dns.lookup(host, { all: true });
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        throw new Error('Destination réseau privée bloquée par sécurité.');
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('bloquée')) {
      throw err;
    }
    // Let fetch handle unreachable hostnames cleanly with a friendly error
  }

  return check.normalizedUrl;
}

async function readTextWithLimit(response: Response, limitBytes: number): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) {
    return await response.text();
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > limitBytes) {
        reader.cancel().catch(() => {});
        break;
      }
      chunks.push(value);
    }
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8').decode(merged);
}

interface EspnEndpoint {
  url: string;
  sport: Exclude<SportCategory, 'Tous'>;
  league: string;
  country: string;
  channelId: string;
  channelName: string;
}

const ESPN_SCORE_ENDPOINTS: EspnEndpoint[] = [
  {
    url: 'https://site.api.espn.com/apis/site/v2/sports/soccer/fra.1/scoreboard',
    sport: 'Football',
    league: 'Ligue 1',
    country: 'France',
    channelId: 'cbs-golazo-us',
    channelName: 'CBS Sports Golazo Network',
  },
  {
    url: 'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard',
    sport: 'Football',
    league: 'Premier League',
    country: 'Royaume-Uni',
    channelId: 'cbs-golazo-us',
    channelName: 'CBS Sports Golazo Network',
  },
  {
    url: 'https://site.api.espn.com/apis/site/v2/sports/soccer/esp.1/scoreboard',
    sport: 'Football',
    league: 'LaLiga',
    country: 'Espagne',
    channelId: 'real-madrid-tv-es',
    channelName: 'Real Madrid TV HD',
  },
  {
    url: 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard',
    sport: 'Basketball',
    league: 'NBA',
    country: 'États-Unis',
    channelId: 'draftkings-us',
    channelName: 'DraftKings Sports Network',
  },
];

async function fetchRealEspnScores(): Promise<LiveMatchScore[]> {
  const results = await Promise.allSettled(
    ESPN_SCORE_ENDPOINTS.map(async (ep) => {
      const res = await fetch(ep.url, {
        signal: AbortSignal.timeout(4500),
        headers: { Accept: 'application/json', 'User-Agent': 'StadeTVPro/1.0' },
      });
      if (!res.ok) return [] as LiveMatchScore[];
      const data = (await res.json()) as {
        events?: Array<{
          id?: string;
          date?: string;
          status?: {
            type?: { state?: string; shortDetail?: string };
          };
          competitions?: Array<{
            venue?: { fullName?: string };
            competitors?: Array<{
              homeAway?: string;
              score?: string;
              team?: { shortDisplayName?: string; displayName?: string };
            }>;
          }>;
        }>;
      };

      const mapped: LiveMatchScore[] = [];
      for (const ev of (data.events || []).slice(0, 6)) {
        const comp = ev.competitions?.[0];
        const home = comp?.competitors?.find((c) => c.homeAway === 'home');
        const away = comp?.competitors?.find((c) => c.homeAway === 'away');
        if (!home || !away) continue;

        const rawState = ev.status?.type?.state || 'pre';
        const status: LiveMatchScore['status'] =
          rawState === 'in' ? 'live' : rawState === 'post' ? 'finished' : 'upcoming';

        const rawDetail = ev.status?.type?.shortDetail || '';
        let localizedClock = rawDetail;
        if (!rawDetail || /^scheduled$/i.test(rawDetail)) {
          const dt = ev.date ? new Date(ev.date) : null;
          localizedClock =
            dt && !Number.isNaN(dt.getTime())
              ? `À venir · ${dt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
              : 'À venir';
        } else if (/^(ft|final)$/i.test(rawDetail)) {
          localizedClock = 'Terminé';
        } else if (/^(ht|halftime)$/i.test(rawDetail)) {
          localizedClock = 'Mi-temps';
        }

        mapped.push({
          id: `espn-${ep.league.toLowerCase().replace(/\s+/g, '')}-${ev.id || Math.random()}`,
          sport: ep.sport,
          league: ep.league,
          country: ep.country,
          homeTeam: home.team?.shortDisplayName || home.team?.displayName || 'Domicile',
          awayTeam: away.team?.shortDisplayName || away.team?.displayName || 'Extérieur',
          homeScore: status === 'upcoming' ? '-' : home.score || '0',
          awayScore: status === 'upcoming' ? '-' : away.score || '0',
          status,
          clock: localizedClock,
          startTimeIso: ev.date || new Date().toISOString(),
          channelId: ep.channelId,
          channelName: ep.channelName,
          venue: comp?.venue?.fullName,
          isRealApiData: true,
        });
      }
      return mapped;
    })
  );

  const collected: LiveMatchScore[] = [];
  for (const r of results) {
    if (r.status === 'fulfilled') {
      collected.push(...r.value);
    }
  }
  return collected;
}

async function startServer() {
  const app = express();

  // Allow standalone Fire TV / Android Capacitor APK origins to reach /api/* (Cast upload, Watch Together, Xtream fallback)
  const ALLOWED_NATIVE_ORIGINS = new Set([
    'https://localhost',
    'http://localhost',
    'capacitor://localhost',
    'ionic://localhost',
  ]);
  app.use('/api', (req, res, next) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin.toLowerCase() : '';
    if (origin && ALLOWED_NATIVE_ORIGINS.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, X-File-Name, X-Cast-Client, X-Watch-Host, Range'
      );
      if (req.method === 'OPTIONS') {
        return res.status(204).end();
      }
    }
    next();
  });

  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'Xalam Pro' });
  });

  // 1. Verify stream health & latency (real HTTP check)
  app.post('/api/verify-stream', async (req, res) => {
    const url = typeof req.body?.url === 'string' ? req.body.url : '';
    try {
      const safeUrl = await assertPublicDestination(url);
      const started = Date.now();
      const response = await fetch(safeUrl, {
        method: 'GET',
        signal: AbortSignal.timeout(6500),
        headers: {
          'User-Agent': 'StadeTVPro-Verifier/1.0',
          Range: 'bytes=0-1024',
        },
        redirect: 'follow',
      });
      const latencyMs = Date.now() - started;
      const contentType = response.headers.get('content-type') || '';
      const isOk = response.ok || response.status === 206;

      // Cancel body download immediately to stay lightweight
      response.body?.cancel().catch(() => {});

      res.json({
        reachable: isOk,
        httpStatus: response.status,
        latencyMs,
        contentType,
        checkedAt: new Date().toISOString(),
      });
    } catch (err) {
      res.status(200).json({
        reachable: false,
        httpStatus: 0,
        latencyMs: 0,
        error: err instanceof Error ? err.message : 'Flux inaccessible',
        checkedAt: new Date().toISOString(),
      });
    }
  });

  const parseUaPreset = (value: unknown): XtreamUserAgentPreset =>
    value === 'smarters' || value === 'tivimate' || value === 'vlc' || value === 'chrome' || value === 'auto'
      ? value
      : 'auto';

  // 2. Fetch external M3U playlist via SSRF-guarded server proxy with anti-403 IPTV User-Agent rotation
  app.get('/api/m3u', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const uaPreset = parseUaPreset(req.query.uaPreset);
    try {
      const safeUrl = await assertPublicDestination(rawUrl);
      const { response } = await executeWithXtreamAnti403(
        safeUrl,
        async (targetUrl, headers) => {
          const validatedTarget = await assertPublicDestination(targetUrl);
          const upstream = await fetch(validatedTarget, {
            signal: AbortSignal.timeout(10000),
            headers,
            redirect: 'follow',
          });
          if (!upstream.ok) {
            upstream.body?.cancel().catch(() => {});
            return { status: upstream.status, data: null };
          }
          const text = await readTextWithLimit(upstream, MAX_M3U_BYTES);
          return { status: upstream.status, data: text };
        },
        uaPreset
      );
      if (response.status < 200 || response.status >= 300 || typeof response.data !== 'string') {
        return res.status(502).json({ error: `Le serveur distant a répondu HTTP ${response.status}.` });
      }
      res.json({ content: response.data, length: response.data.length });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Impossible de charger la playlist M3U.',
      });
    }
  });

  // 3. One-click import of free public worldwide channels by category or country from IPTV-Org (GitHub)
  const IPTV_ORG_CATALOGS: Record<string, { url: string; label: string }> = {
    sports: { url: 'https://iptv-org.github.io/iptv/categories/sports.m3u', label: 'IPTV-Org Sport (Mondial)' },
    fra: { url: 'https://iptv-org.github.io/iptv/languages/fra.m3u', label: 'IPTV-Org Francophone (GitHub)' },
    religious: { url: 'https://iptv-org.github.io/iptv/categories/religious.m3u', label: 'IPTV-Org Religion' },
    news: { url: 'https://iptv-org.github.io/iptv/categories/news.m3u', label: 'IPTV-Org Actualités' },
    movies: { url: 'https://iptv-org.github.io/iptv/categories/movies.m3u', label: 'IPTV-Org Cinéma & Séries' },
    documentary: { url: 'https://iptv-org.github.io/iptv/categories/documentary.m3u', label: 'IPTV-Org Documentaires' },
    entertainment: { url: 'https://iptv-org.github.io/iptv/categories/entertainment.m3u', label: 'IPTV-Org Divertissement' },
    music: { url: 'https://iptv-org.github.io/iptv/categories/music.m3u', label: 'IPTV-Org Musique' },
    kids: { url: 'https://iptv-org.github.io/iptv/categories/kids.m3u', label: 'IPTV-Org Jeunesse' },
    sn: { url: 'https://iptv-org.github.io/iptv/countries/sn.m3u', label: 'IPTV-Org Sénégal' },
    fr: { url: 'https://iptv-org.github.io/iptv/countries/fr.m3u', label: 'IPTV-Org France' },
    ci: { url: 'https://iptv-org.github.io/iptv/countries/ci.m3u', label: 'IPTV-Org Côte d’Ivoire' },
    cm: { url: 'https://iptv-org.github.io/iptv/countries/cm.m3u', label: 'IPTV-Org Cameroun' },
    ma: { url: 'https://iptv-org.github.io/iptv/countries/ma.m3u', label: 'IPTV-Org Maroc' },
    tn: { url: 'https://iptv-org.github.io/iptv/countries/tn.m3u', label: 'IPTV-Org Tunisie' },
    dz: { url: 'https://iptv-org.github.io/iptv/countries/dz.m3u', label: 'IPTV-Org Algérie' },
    cd: { url: 'https://iptv-org.github.io/iptv/countries/cd.m3u', label: 'IPTV-Org RD Congo' },
    be: { url: 'https://iptv-org.github.io/iptv/countries/be.m3u', label: 'IPTV-Org Belgique' },
    ch: { url: 'https://iptv-org.github.io/iptv/countries/ch.m3u', label: 'IPTV-Org Suisse' },
    ca: { url: 'https://iptv-org.github.io/iptv/countries/ca.m3u', label: 'IPTV-Org Canada' },
    es: { url: 'https://iptv-org.github.io/iptv/countries/es.m3u', label: 'IPTV-Org Espagne' },
    it: { url: 'https://iptv-org.github.io/iptv/countries/it.m3u', label: 'IPTV-Org Italie' },
    de: { url: 'https://iptv-org.github.io/iptv/countries/de.m3u', label: 'IPTV-Org Allemagne' },
    us: { url: 'https://iptv-org.github.io/iptv/countries/us.m3u', label: 'IPTV-Org États-Unis' },
    br: { url: 'https://iptv-org.github.io/iptv/countries/br.m3u', label: 'IPTV-Org Brésil' },
    qa: { url: 'https://iptv-org.github.io/iptv/countries/qa.m3u', label: 'IPTV-Org Qatar' },
    ae: { url: 'https://iptv-org.github.io/iptv/countries/ae.m3u', label: 'IPTV-Org Émirats' },
    tr: { url: 'https://iptv-org.github.io/iptv/countries/tr.m3u', label: 'IPTV-Org Turquie' },
    kr: { url: 'https://iptv-org.github.io/iptv/countries/kr.m3u', label: 'IPTV-Org Corée du Sud' },
  };

  let iptvOrgBundleCache: {
    expiresAt: number;
    cachedAt: string;
    packs: Array<{ key: string; label: string; content: string }>;
  } | null = null;

  app.get('/api/iptv-org-bundle', async (_req, res) => {
    const now = Date.now();
    if (iptvOrgBundleCache && iptvOrgBundleCache.expiresAt > now) {
      return res.json({
        packs: iptvOrgBundleCache.packs,
        cachedAt: iptvOrgBundleCache.cachedAt,
      });
    }

    const keys: string[] = ['sn', 'sports', 'fra'];
    const results = await Promise.all(
      keys.map(async (key): Promise<{ key: string; label: string; content: string } | null> => {
        const entry = IPTV_ORG_CATALOGS[key];
        try {
          const upstream = await fetch(entry.url, {
            signal: AbortSignal.timeout(10000),
            headers: { 'User-Agent': 'StadeTVPro/1.0' },
          });
          if (!upstream.ok) return null;
          const content = await readTextWithLimit(upstream, MAX_M3U_BYTES);
          return { key, label: entry.label, content };
        } catch {
          return null;
        }
      })
    );

    const packs = results.filter(
      (item): item is { key: string; label: string; content: string } => item !== null && item.content.length > 0
    );

    if (packs.length === 0) {
      return res.status(502).json({ error: 'Listes IPTV-Org GitHub temporairement indisponibles.' });
    }

    const cachedAt = new Date().toISOString();
    iptvOrgBundleCache = {
      expiresAt: now + 30 * 60 * 1000,
      cachedAt,
      packs,
    };

    res.json({ packs, cachedAt });
  });

  app.get('/api/iptv-org-sports', async (req, res) => {
    const rawCat = typeof req.query.category === 'string' ? req.query.category.toLowerCase() : 'sports';
    const entry = IPTV_ORG_CATALOGS[rawCat] || IPTV_ORG_CATALOGS.sports;
    try {
      const upstream = await fetch(entry.url, {
        signal: AbortSignal.timeout(10000),
        headers: { 'User-Agent': 'StadeTVPro/1.0' },
      });
      if (!upstream.ok) {
        return res.status(502).json({ error: `Source IPTV-Org indisponible (${upstream.status}).` });
      }
      const text = await readTextWithLimit(upstream, MAX_M3U_BYTES);
      res.json({ content: text, source: entry.label, categoryKey: rawCat });
    } catch {
      res.status(502).json({ error: 'Impossible de joindre le catalogue IPTV-Org pour le moment.' });
    }
  });

  // 4. Xtream Codes API proxy (player_api.php) — credentials validated and never logged
  app.post('/api/xtream', async (req, res) => {
    const serverUrl = typeof req.body?.serverUrl === 'string' ? req.body.serverUrl.trim() : '';
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const uaPreset = parseUaPreset(req.body?.userAgentPreset);

    if (!serverUrl || !username || !password) {
      return res.status(400).json({ error: 'Veuillez renseigner l’URL serveur, l’identifiant et le mot de passe Xtream.' });
    }

    const base = normalizeXtreamBaseUrl(serverUrl);

    try {
      const safeBase = await assertPublicDestination(base);
      const authUrl = `${safeBase}/player_api.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}`;

      let { response: authRes, usedUserAgent, usedUrl } = await executeWithXtreamAnti403(
        authUrl,
        async (targetUrl, headers) => {
          const validatedTarget = await assertPublicDestination(targetUrl);
          const upstream = await fetch(validatedTarget, {
            signal: AbortSignal.timeout(10000),
            headers,
            redirect: 'follow',
          });
          if (!upstream.ok) {
            upstream.body?.cancel().catch(() => {});
            return { status: upstream.status, data: null };
          }
          const json = await upstream.json().catch(() => null);
          return { status: upstream.status, data: json };
        },
        uaPreset
      );

      // Strategy 2: POST /player_api.php if GET returns 403/406/451
      if (authRes.status === 403 || authRes.status === 406 || authRes.status === 451) {
        const postEndpoint = `${safeBase}/player_api.php`;
        const formBody = new URLSearchParams({ username, password }).toString();
        const postAttempt = await executeWithXtreamAnti403(
          postEndpoint,
          async (targetUrl, headers) => {
            const validatedTarget = await assertPublicDestination(targetUrl);
            const upstream = await fetch(validatedTarget, {
              method: 'POST',
              signal: AbortSignal.timeout(10000),
              headers: { ...headers, 'Content-Type': 'application/x-www-form-urlencoded' },
              body: formBody,
              redirect: 'follow',
            });
            if (!upstream.ok) {
              upstream.body?.cancel().catch(() => {});
              return { status: upstream.status, data: null };
            }
            const json = await upstream.json().catch(() => null);
            return { status: upstream.status, data: json };
          },
          uaPreset
        );
        if (postAttempt.response.status >= 200 && postAttempt.response.status < 300 && (postAttempt.response.data as { user_info?: unknown })?.user_info) {
          authRes = postAttempt.response;
          usedUserAgent = postAttempt.usedUserAgent;
        }
      }

      // Strategy 3: GET /panel_api.php fallback
      if (authRes.status === 403 || authRes.status === 406 || authRes.status === 451 || authRes.status === 404) {
        const panelUrl = buildXtreamPanelApiUrl(safeBase, username, password);
        const panelAttempt = await executeWithXtreamAnti403(
          panelUrl,
          async (targetUrl, headers) => {
            const validatedTarget = await assertPublicDestination(targetUrl);
            const upstream = await fetch(validatedTarget, {
              signal: AbortSignal.timeout(10000),
              headers,
              redirect: 'follow',
            });
            if (!upstream.ok) {
              upstream.body?.cancel().catch(() => {});
              return { status: upstream.status, data: null };
            }
            const json = await upstream.json().catch(() => null);
            return { status: upstream.status, data: json };
          },
          uaPreset
        );
        const panelData = panelAttempt.response.data as {
          user_info?: { auth?: number | string; status?: string; exp_date?: string; max_connections?: string | number };
          available_channels?: Record<string, Record<string, unknown>> | Array<Record<string, unknown>>;
        } | null;
        if (panelAttempt.response.status >= 200 && panelAttempt.response.status < 300 && panelData?.user_info) {
          if (Number(panelData.user_info.auth) === 0) {
            return res.status(401).json({ error: 'Identifiants Xtream Codes refusés par le serveur.' });
          }
          const rawChannels = panelData.available_channels
            ? Array.isArray(panelData.available_channels)
              ? panelData.available_channels
              : Object.values(panelData.available_channels)
            : [];
          const normalizedPanelStreams = rawChannels
            .slice(0, 500)
            .map((s) => ({
              streamId: Number(s.stream_id || s.num || 0),
              name: String(s.name || `Chaîne ${s.stream_id || ''}`),
              icon: String(s.stream_icon || ''),
              epgId: String(s.epg_channel_id || ''),
              categoryName: String(s.category_name || 'Général'),
              catchupDays: s.tv_archive ? Number(s.tv_archive_duration || 3) : 0,
            }))
            .filter((s) => s.streamId > 0);
          if (normalizedPanelStreams.length > 0) {
            return res.json({
              serverStatus: panelData.user_info.status || 'Active',
              expDate: panelData.user_info.exp_date || null,
              maxConnections: panelData.user_info.max_connections ? String(panelData.user_info.max_connections) : null,
              streams: normalizedPanelStreams,
              vodStreams: [],
              series: [],
            });
          }
        }
      }

      // Strategy 4: GET /get.php M3U fallback (succeeds on panels blocking player_api.php with 403)
      if (authRes.status === 403 || authRes.status === 406 || authRes.status === 451 || authRes.status === 404) {
        const m3uUrls = buildXtreamM3uFallbackUrls(safeBase, username, password);
        for (const m3uUrl of m3uUrls) {
          const m3uAttempt = await executeWithXtreamAnti403(
            m3uUrl,
            async (targetUrl, headers) => {
              const validatedTarget = await assertPublicDestination(targetUrl);
              const upstream = await fetch(validatedTarget, {
                signal: AbortSignal.timeout(12000),
                headers,
                redirect: 'follow',
              });
              if (!upstream.ok) {
                upstream.body?.cancel().catch(() => {});
                return { status: upstream.status, data: null };
              }
              const text = await readTextWithLimit(upstream, MAX_M3U_BYTES).catch(() => '');
              return { status: upstream.status, data: text };
            },
            uaPreset
          );
          const rawM3u = typeof m3uAttempt.response.data === 'string' ? m3uAttempt.response.data : '';
          if (
            m3uAttempt.response.status >= 200 &&
            m3uAttempt.response.status < 300 &&
            (rawM3u.includes('#EXTM3U') || rawM3u.includes('#EXTINF'))
          ) {
            return res.json({
              serverStatus: 'Active (M3U)',
              expDate: null,
              maxConnections: null,
              m3uContent: rawM3u,
              streams: [],
              vodStreams: [],
              series: [],
            });
          }
        }
      }

      if (authRes.status === 401) {
        return res.status(401).json({ error: 'Identifiants Xtream Codes refusés par le serveur (HTTP 401).' });
      }
      if (authRes.status < 200 || authRes.status >= 300) {
        return res.status(502).json({ error: `Échec de connexion au serveur Xtream (HTTP ${authRes.status}).` });
      }

      const authData = authRes.data as {
        user_info?: {
          auth?: number | string;
          status?: string;
          exp_date?: string;
          max_connections?: string | number;
          active_cons?: string | number;
        };
      };
      if (!authData?.user_info || Number(authData.user_info.auth) === 0) {
        return res.status(401).json({ error: 'Identifiants Xtream Codes refusés par le serveur.' });
      }

      const workingAuthUrl = usedUrl || authUrl;
      const workingHeaders = buildXtreamHeaders(usedUserAgent);

      const fetchAction = (action: string) =>
        fetch(`${workingAuthUrl}&action=${action}`, {
          signal: AbortSignal.timeout(12000),
          headers: workingHeaders,
          redirect: 'follow',
        }).catch(() => null);

      const [catsRes, streamsRes, vodCatsRes, vodStreamsRes, seriesCatsRes, seriesRes] = await Promise.all([
        fetchAction('get_live_categories'),
        fetchAction('get_live_streams'),
        fetchAction('get_vod_categories'),
        fetchAction('get_vod_streams'),
        fetchAction('get_series_categories'),
        fetchAction('get_series'),
      ]);

      const categories =
        catsRes && catsRes.ok
          ? ((await catsRes.json().catch(() => [])) as Array<{ category_id: string; category_name: string }>)
          : [];
      const streams =
        streamsRes && streamsRes.ok
          ? ((await streamsRes.json().catch(() => [])) as Array<{
              stream_id: number;
              name: string;
              stream_icon?: string;
              epg_channel_id?: string;
              category_id?: string;
              tv_archive?: number;
              tv_archive_duration?: number;
            }>)
          : [];

      const vodCategories =
        vodCatsRes && vodCatsRes.ok
          ? ((await vodCatsRes.json().catch(() => [])) as Array<{ category_id: string; category_name: string }>)
          : [];
      const vodStreams =
        vodStreamsRes && vodStreamsRes.ok
          ? ((await vodStreamsRes.json().catch(() => [])) as Array<{
              stream_id: number;
              name: string;
              stream_icon?: string;
              rating?: string | number;
              category_id?: string;
              container_extension?: string;
              added?: string;
            }>)
          : [];

      const seriesCategories =
        seriesCatsRes && seriesCatsRes.ok
          ? ((await seriesCatsRes.json().catch(() => [])) as Array<{ category_id: string; category_name: string }>)
          : [];
      const seriesList =
        seriesRes && seriesRes.ok
          ? ((await seriesRes.json().catch(() => [])) as Array<{
              series_id: number;
              name: string;
              cover?: string;
              plot?: string;
              rating?: string | number;
              releaseDate?: string;
              category_id?: string;
            }>)
          : [];

      const categoryMap = new Map(
        (Array.isArray(categories) ? categories : []).map((c) => [String(c.category_id), c.category_name])
      );
      const vodCatMap = new Map(
        (Array.isArray(vodCategories) ? vodCategories : []).map((c) => [String(c.category_id), c.category_name])
      );
      const seriesCatMap = new Map(
        (Array.isArray(seriesCategories) ? seriesCategories : []).map((c) => [String(c.category_id), c.category_name])
      );

      const normalizedStreams = (Array.isArray(streams) ? streams : []).slice(0, 6000).map((s) => ({
        streamId: s.stream_id,
        name: s.name || `Chaîne ${s.stream_id}`,
        icon: s.stream_icon || '',
        epgId: s.epg_channel_id || '',
        categoryName: categoryMap.get(String(s.category_id || '')) || 'Général',
        catchupDays: s.tv_archive ? Number(s.tv_archive_duration || 3) : 0,
      }));

      const normalizedVod = (Array.isArray(vodStreams) ? vodStreams : []).slice(0, 600).map((v) => ({
        streamId: v.stream_id,
        name: v.name || `Film ${v.stream_id}`,
        icon: v.stream_icon || '',
        rating: v.rating ? String(v.rating) : '',
        categoryName: vodCatMap.get(String(v.category_id || '')) || 'Films VOD',
        containerExtension: v.container_extension || 'mp4',
      }));

      const normalizedSeries = (Array.isArray(seriesList) ? seriesList : []).slice(0, 400).map((s) => ({
        seriesId: s.series_id,
        name: s.name || `Série ${s.series_id}`,
        cover: s.cover || '',
        plot: s.plot || '',
        rating: s.rating ? String(s.rating) : '',
        releaseDate: s.releaseDate || '',
        categoryName: seriesCatMap.get(String(s.category_id || '')) || 'Séries VOD',
      }));

      res.json({
        serverStatus: authData.user_info.status || 'Active',
        expDate: authData.user_info.exp_date || null,
        maxConnections: authData.user_info.max_connections ? String(authData.user_info.max_connections) : null,
        activeCons: authData.user_info.active_cons ? String(authData.user_info.active_cons) : null,
        totalStreams: normalizedStreams.length,
        streams: normalizedStreams,
        vodStreams: normalizedVod,
        series: normalizedSeries,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Erreur de connexion au serveur Xtream Codes.',
      });
    }
  });

  // 4b. Xtream Codes Series Episodes lookup (SSRF-guarded, never logs credentials)
  app.post('/api/xtream/series-info', async (req, res) => {
    const serverUrl = typeof req.body?.serverUrl === 'string' ? req.body.serverUrl.trim() : '';
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const seriesId = Number(req.body?.seriesId);
    const uaPreset = parseUaPreset(req.body?.userAgentPreset);

    if (!serverUrl || !username || !password || !Number.isFinite(seriesId)) {
      return res.status(400).json({ error: 'Paramètres Xtream Série incomplets.' });
    }

    const base = normalizeXtreamBaseUrl(serverUrl);

    try {
      const safeBase = await assertPublicDestination(base);
      const url = `${safeBase}/player_api.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}&action=get_series_info&series_id=${encodeURIComponent(String(seriesId))}`;
      const { response: upstream } = await executeWithXtreamAnti403(
        url,
        async (targetUrl, headers) => {
          const validatedTarget = await assertPublicDestination(targetUrl);
          const resp = await fetch(validatedTarget, {
            signal: AbortSignal.timeout(10000),
            headers,
            redirect: 'follow',
          });
          if (!resp.ok) {
            resp.body?.cancel().catch(() => {});
            return { status: resp.status, data: null };
          }
          return { status: resp.status, data: await resp.json().catch(() => null) };
        },
        uaPreset
      );
      if (upstream.status < 200 || upstream.status >= 300) {
        return res.status(502).json({ error: `Serveur Xtream indisponible (HTTP ${upstream.status}).` });
      }
      const data = upstream.data as {
        episodes?: Record<
          string,
          Array<{
            id: string | number;
            episode_num?: number | string;
            title?: string;
            container_extension?: string;
            info?: { duration_secs?: number; plot?: string };
          }>
        >;
      };

      const flatEpisodes: Array<{
        id: string;
        seasonNumber: number;
        episodeNumber: number;
        title: string;
        durationMinutes: number;
        containerExtension: string;
        synopsis?: string;
      }> = [];

      if (data?.episodes && typeof data.episodes === 'object') {
        for (const [seasonKey, eps] of Object.entries(data.episodes)) {
          const seasonNum = Number.parseInt(seasonKey, 10) || 1;
          if (!Array.isArray(eps)) continue;
          for (const ep of eps) {
            flatEpisodes.push({
              id: String(ep.id),
              seasonNumber: seasonNum,
              episodeNumber: Number(ep.episode_num || 1),
              title: ep.title || `Épisode ${ep.episode_num || 1}`,
              durationMinutes: ep.info?.duration_secs ? Math.max(1, Math.round(ep.info.duration_secs / 60)) : 45,
              containerExtension: ep.container_extension || 'mp4',
              synopsis: ep.info?.plot || undefined,
            });
          }
        }
      }

      res.json({ episodes: flatEpisodes.slice(0, 150) });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Impossible de charger les épisodes de la série.',
      });
    }
  });

  // 4c. Real programme guide from the user's Xtream provider (never logs credentials)
  app.post('/api/xtream/epg', async (req, res) => {
    const serverUrl = typeof req.body?.serverUrl === 'string' ? req.body.serverUrl.trim() : '';
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const rawIds: unknown[] = Array.isArray(req.body?.streamIds) ? req.body.streamIds : [];
    const streamIds = rawIds.map(String).filter((id) => /^\d{1,12}$/.test(id)).slice(0, 24);
    const uaPreset = parseUaPreset(req.body?.userAgentPreset);

    if (!serverUrl || !username || !password || streamIds.length === 0) {
      return res.status(400).json({ error: 'Paramètres du guide Xtream incomplets.' });
    }

    try {
      const safeBase = await assertPublicDestination(normalizeXtreamBaseUrl(serverUrl));
      const decode = (v: unknown) => {
        if (typeof v !== 'string') return '';
        const trimmed = v.trim();
        if (!trimmed) return '';
        const compact = trimmed.replace(/\s+/g, '');
        if (compact.length >= 4 && /^[A-Za-z0-9+/]+={0,2}$/.test(compact) && compact.length % 4 !== 1) {
          try {
            const decoded = Buffer.from(compact, 'base64').toString('utf8').trim();
            if (decoded && !/[\x00-\x08\x0E-\x1F\uFFFD]/.test(decoded)) return decoded;
          } catch {
            // Fall back to plain string
          }
        }
        return trimmed;
      };
      const listings: Record<string, Array<{ title: string; description: string; startMs: number; endMs: number }>> = {};

      const loadOne = async (id: string) => {
        listings[id] = [];
        try {
          const url = `${safeBase}/player_api.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}&action=get_short_epg&stream_id=${id}&limit=12`;
          const { response: upstream } = await executeWithXtreamAnti403(
            url,
            async (targetUrl, headers) => {
              const validatedTarget = await assertPublicDestination(targetUrl);
              const resp = await fetch(validatedTarget, {
                signal: AbortSignal.timeout(8000),
                headers,
                redirect: 'follow',
              });
              if (!resp.ok) {
                resp.body?.cancel().catch(() => {});
                return { status: resp.status, data: null };
              }
              return { status: resp.status, data: await resp.json().catch(() => null) };
            },
            uaPreset
          );
          if (upstream.status < 200 || upstream.status >= 300) return;
          const data = upstream.data as { epg_listings?: Array<Record<string, unknown>> };
          if (!Array.isArray(data?.epg_listings)) return;
          listings[id] = data.epg_listings.map((e) => ({
            title: decode(e.title),
            description: decode(e.description),
            startMs: Number(e.start_timestamp || 0) * 1000,
            endMs: Number(e.stop_timestamp || 0) * 1000,
          }));
        } catch {
          // This channel simply has no guide
        }
      };

      for (let i = 0; i < streamIds.length; i += 6) {
        await Promise.all(streamIds.slice(i, i + 6).map(loadOne));
      }
      res.json({ listings });
    } catch {
      res.status(400).json({ error: 'Guide Xtream indisponible.' });
    }
  });

  // 5. Real-time sports scores (ESPN public APIs only, never simulated)
  app.get('/api/live-scores', async (_req, res) => {
    try {
      const liveData = await fetchRealEspnScores();
      const order = { live: 0, upcoming: 1, finished: 2 };
      const matches = [...liveData].sort((a, b) => order[a.status] - order[b.status]);

      res.json({
        updatedAt: new Date().toISOString(),
        source: 'direct-api',
        matches,
      });
    } catch {
      res.status(502).json({ error: 'Scores momentanement indisponibles.' });
    }
  });

  // 5b. GitHub Releases OTA update check (strict GitHub-only allowlist, 2 min cache)
  const appUpdateCache = new Map<
    string,
    { expiresAt: number; payload: { ok: true; remote: RemoteAppUpdateInfo; checkedAt: string } }
  >();

  app.get('/api/app-update/check', async (req, res) => {
    const rawRepo = typeof req.query.repo === 'string' ? req.query.repo : '';
    const safeRepo = normalizeGithubRepoInput(rawRepo);
    if (!safeRepo) {
      return res.status(400).json({
        ok: false,
        error: 'Dépôt GitHub invalide. Utilisez le format utilisateur/depot (ex. monpseudo/xalam-pro).',
      });
    }

    const forceRefresh = req.query.force === '1';
    const cached = appUpdateCache.get(safeRepo);
    if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
      return res.json(cached.payload);
    }

    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'XalamPro-TV-Updater/2.0',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    const ghToken = process.env.GITHUB_TOKEN?.trim();
    if (ghToken) {
      headers.Authorization = `Bearer ${ghToken}`;
    }

    try {
      const releaseResp = await fetch(
        `https://api.github.com/repos/${safeRepo}/releases/latest`,
        {
          signal: AbortSignal.timeout(8000),
          headers,
        }
      );

      if (releaseResp.status === 404) {
        return res.status(404).json({
          ok: false,
          error:
            'Aucune release APK publiée pour ce dépôt GitHub. Vérifiez le nom du dépôt et que le workflow GitHub Actions s’est terminé avec succès.',
        });
      }
      if (!releaseResp.ok) {
        return res.status(502).json({
          ok: false,
          error: `GitHub a répondu avec le statut HTTP ${releaseResp.status}. Réessayez dans quelques instants.`,
        });
      }

      const releaseData = (await releaseResp.json()) as GithubReleaseApiResponse;

      // Try to read companion xalam-update.json asset if present
      let manifestData: XalamUpdateManifestJson | null = null;
      const manifestAsset = Array.isArray(releaseData.assets)
        ? releaseData.assets.find((a) => /^xalam-update\.json$/i.test(a.name || ''))
        : undefined;
      if (
        manifestAsset?.browser_download_url &&
        isSafeGithubApkUrl(manifestAsset.browser_download_url)
      ) {
        try {
          const manifestResp = await fetch(manifestAsset.browser_download_url, {
            signal: AbortSignal.timeout(6000),
            headers: {
              Accept: 'application/json',
              'User-Agent': 'XalamPro-TV-Updater/2.0',
            },
          });
          if (manifestResp.ok) {
            manifestData = (await manifestResp.json()) as XalamUpdateManifestJson;
          }
        } catch {
          // Optional manifest failed — fall back to GitHub release asset metadata
        }
      }

      const remote = parseGithubReleasePayload(safeRepo, releaseData, manifestData);
      if (!remote) {
        return res.status(404).json({
          ok: false,
          error:
            'Aucun fichier APK (Xalam-Pro-FireTV.apk) trouvé dans la dernière release GitHub.',
        });
      }

      const payload = {
        ok: true as const,
        remote,
        checkedAt: new Date().toISOString(),
      };
      if (appUpdateCache.size > 100) appUpdateCache.clear();
      appUpdateCache.set(safeRepo, { expiresAt: Date.now() + 2 * 60 * 1000, payload });
      return res.json(payload);
    } catch {
      return res.status(502).json({
        ok: false,
        error: 'Impossible de joindre GitHub pour vérifier les mises à jour.',
      });
    }
  });

  // 6. Xalam Cast: Check room status, stream local phone videos via HTTP 206 Range relay
  app.post('/api/cast/rooms/:code/upload', (req, res) => {
    const code = String(req.params.code || '').replace(/\D/g, '').slice(0, 6);
    const room = castRooms.get(code);
    if (!room || !room.tvSocket || room.tvSocket.readyState !== WebSocket.OPEN) {
      return res.status(404).json({ error: 'Aucune TV connectée sur ce code Xalam Cast.' });
    }
    if (!room.phones.has(String(req.headers['x-cast-client'] || ''))) {
      return res.status(403).json({ error: 'Reconnectez votre téléphone à la TV avant d’envoyer une vidéo.' });
    }

    const rawType = String(req.headers['content-type'] || 'video/mp4').split(';')[0].trim().toLowerCase();
    const contentType =
      rawType.startsWith('video/') || rawType === 'application/octet-stream' ? rawType : 'video/mp4';

    const rawNameHeader = typeof req.headers['x-file-name'] === 'string' ? req.headers['x-file-name'] : 'video.mp4';
    let decodedName = 'video.mp4';
    try {
      decodedName = decodeURIComponent(rawNameHeader);
    } catch {
      decodedName = rawNameHeader;
    }
    const safeFilename = decodedName.replace(/[^\w.\- ()\u00C0-\u024F]/g, '').slice(0, 120) || 'video.mp4';

    const contentLengthHeader = Number(req.headers['content-length'] || 0);
    if (Number.isFinite(contentLengthHeader) && contentLengthHeader > MAX_CAST_UPLOAD_BYTES) {
      return res.status(413).json({
        error: 'Fichier trop volumineux pour le relais HTTP (max 30 Mo). Utilisez le mode Direct Wi-Fi P2P (taille illimitée).',
      });
    }

    const mediaId = crypto.randomUUID();
    const filePath = path.join(os.tmpdir(), `xalam-cast-${mediaId}.bin`);
    const writeStream = fs.createWriteStream(filePath);
    let writtenBytes = 0;
    let aborted = false;

    req.on('data', (chunk: Buffer) => {
      if (aborted) return;
      writtenBytes += chunk.byteLength;
      if (writtenBytes > MAX_CAST_UPLOAD_BYTES) {
        aborted = true;
        writeStream.destroy();
        fs.promises.unlink(filePath).catch(() => {});
        if (!res.headersSent) {
          res.status(413).json({
            error: 'Fichier dépassant la limite de 30 Mo. Utilisez le mode Direct Wi-Fi P2P.',
          });
        }
        req.destroy();
        return;
      }
      if (!writeStream.write(chunk)) {
        req.pause();
        writeStream.once('drain', () => req.resume());
      }
    });

    req.on('end', () => {
      if (aborted) return;
      writeStream.end(() => {
        if (writtenBytes === 0) {
          fs.promises.unlink(filePath).catch(() => {});
          if (!res.headersSent) {
            res.status(400).json({ error: 'Fichier vidéo vide.' });
          }
          return;
        }
        // Keep only the 2 most recent uploaded files per room to stay lean on disk
        if (room.uploadedMediaIds.size >= 2) {
          const oldest = room.uploadedMediaIds.values().next().value;
          if (oldest) {
            room.uploadedMediaIds.delete(oldest);
            cleanupUploadedMediaFile(oldest);
          }
        }
        const entry: CastUploadedFile = {
          mediaId,
          roomCode: code,
          filePath,
          filename: safeFilename,
          contentType,
          size: writtenBytes,
          createdAt: Date.now(),
        };
        castUploadedFiles.set(mediaId, entry);
        room.uploadedMediaIds.add(mediaId);
        room.lastActivityAt = Date.now();
        if (!res.headersSent) {
          res.json({
            mediaId,
            streamUrl: `/api/cast/media/${mediaId}`,
            filename: safeFilename,
            contentType,
            size: writtenBytes,
          });
        }
      });
    });

    req.on('error', () => {
      aborted = true;
      writeStream.destroy();
      fs.promises.unlink(filePath).catch(() => {});
      if (!res.headersSent) {
        res.status(500).json({ error: 'Erreur pendant le transfert de la vidéo.' });
      }
    });
  });

  app.get('/api/cast/media/:mediaId', (req, res) => {
    const mediaId = String(req.params.mediaId || '');
    if (!/^[a-f0-9-]{8,64}$/i.test(mediaId)) {
      return res.status(400).end();
    }
    const entry = castUploadedFiles.get(mediaId);
    if (!entry || !fs.existsSync(entry.filePath)) {
      return res.status(404).json({ error: 'Média cast expiré ou introuvable.' });
    }

    const totalSize = entry.size;
    const rangeHeader = req.headers.range;
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', entry.contentType);
    res.setHeader('Cache-Control', 'no-store');

    if (rangeHeader) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
      if (!match) {
        res.status(416).setHeader('Content-Range', `bytes */${totalSize}`).end();
        return;
      }
      const start = match[1] ? Number.parseInt(match[1], 10) : 0;
      const requestedEnd = match[2] ? Number.parseInt(match[2], 10) : totalSize - 1;
      const end = Math.min(requestedEnd, totalSize - 1);
      if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= totalSize) {
        res.status(416).setHeader('Content-Range', `bytes */${totalSize}`).end();
        return;
      }
      const chunkSize = end - start + 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
      res.setHeader('Content-Length', String(chunkSize));
      const stream = fs.createReadStream(entry.filePath, { start, end });
      stream.on('error', () => res.end());
      stream.pipe(res);
      return;
    }

    res.status(200);
    res.setHeader('Content-Length', String(totalSize));
    const stream = fs.createReadStream(entry.filePath);
    stream.on('error', () => res.end());
    stream.pipe(res);
  });

  // Phone videos played on the TV, piece by piece (/api/cast/stream)
  castStreams = registerCastStreams(app);

  // Watch together rooms (/api/watch-ws)
  const watchRooms = registerWatchRooms(app);

  // Mount Vite dev middleware or serve production static bundle
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      plugins: [
        {
          name: 'disable-hmr-client-ws',
          transform(code, id) {
            if (id.includes('vite/dist/client/client.mjs')) {
              return code.replace(
                'const createWebSocketModuleRunnerTransport = (options) => {',
                'const createWebSocketModuleRunnerTransport = () => { return { async connect() {}, async disconnect() {}, send() {} };'
              );
            }
            return null;
          },
        },
      ],
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  // Real-time WebSocket signaling & remote control server for Xalam Cast (/api/cast-ws)
  const server = http.createServer(app);
  const castWss = new WebSocketServer({ noServer: true, maxPayload: 512 * 1024 });

  server.on('upgrade', (request, socket, head) => {
    const urlPath = (request.url || '').split('?')[0];
    if (urlPath === '/api/cast-ws') {
      castWss.handleUpgrade(request, socket, head, (ws) => {
        castWss.emit('connection', ws, request);
      });
    } else if (!watchRooms.handleUpgrade(request, socket, head)) {
      socket.destroy();
    }
  });

  castWss.on('connection', (ws, request) => {
    const ip = String(request.headers['x-forwarded-for'] || request.socket.remoteAddress || '')
      .split(',')
      .pop()!
      .trim();
    let joinedCode: string | null = null;
    let clientRole: 'tv' | 'phone' | null = null;
    const clientId = crypto.randomUUID().slice(0, 12);

    ws.on('message', (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(rawData)) as Record<string, unknown>;
      } catch {
        return;
      }

      let type = typeof msg.type === 'string' ? msg.type : '';
      if (type === 'ping') {
        safeSendWs(ws, { type: 'pong', ts: Date.now() });
        return;
      }

      if (type === 'tv:register') {
        const requested = typeof msg.code === 'string' ? msg.code.replace(/\D/g, '').slice(0, 6) : '';
        const tvName =
          typeof msg.tvName === 'string' && msg.tvName.trim()
            ? msg.tvName.trim().slice(0, 60)
            : 'Ma TV Xalam Pro';

        const existing = castRooms.get(requested);
        const mayUse = requested.length === 6 && (!existing || existing.tvToken === msg.tvToken);
        const code = mayUse ? requested : generateCastRoomCode();
        let room = castRooms.get(code);
        if (!room) {
          room = {
            code,
            tvSocket: ws,
            tvToken: crypto.randomUUID(),
            tvName,
            phones: new Map(),
            activeMedia: null,
            uploadedMediaIds: new Set(),
            lastActivityAt: Date.now(),
          };
          castRooms.set(code, room);
        } else {
          room.tvSocket = ws;
          room.tvName = tvName;
          room.lastActivityAt = Date.now();
        }

        joinedCode = code;
        clientRole = 'tv';
        safeSendWs(ws, {
          type: 'room:ready',
          code,
          tvToken: room.tvToken,
          tvName: room.tvName,
          phoneCount: room.phones.size,
          activeMedia: room.activeMedia,
        });
        broadcastRoomPresence(room);
        return;
      }

      if (type === 'phone:join') {
        const code = typeof msg.code === 'string' ? msg.code.replace(/\D/g, '').slice(0, 6) : '';
        const phoneName =
          typeof msg.phoneName === 'string' && msg.phoneName.trim()
            ? msg.phoneName.trim().slice(0, 60)
            : 'Téléphone';
        if (castFailureCount(ip) >= 40) {
          safeSendWs(ws, { type: 'room:error', message: 'Trop de codes erronés. Réessayez dans 10 minutes.' });
          return;
        }
        const room = castRooms.get(code);
        if (!room || !room.tvSocket || room.tvSocket.readyState !== WebSocket.OPEN) {
          castFailureCount(ip, 1);
          safeSendWs(ws, {
            type: 'room:error',
            message: 'Code introuvable. Ouvrez « Cast TV » sur la TV et vérifiez les 6 chiffres.',
          });
          return;
        }

        // Detach from any previous room cleanly
        if (joinedCode && joinedCode !== code) {
          const prev = castRooms.get(joinedCode);
          if (prev) {
            prev.phones.delete(clientId);
            broadcastRoomPresence(prev);
          }
        }

        joinedCode = code;
        clientRole = 'phone';
        room.phones.set(clientId, { socket: ws, name: phoneName });
        room.lastActivityAt = Date.now();

        safeSendWs(ws, {
          type: 'room:joined',
          code: room.code,
          clientId,
          tvName: room.tvName,
          tvOnline: true,
          phoneCount: room.phones.size,
          activeMedia: publicMedia(room.activeMedia),
        });
        broadcastRoomPresence(room);
        return;
      }

      if (!joinedCode) return;
      const room = castRooms.get(joinedCode);
      if (!room) return;
      room.lastActivityAt = Date.now();

      if (type === 'stream:resume' && clientRole === 'phone') {
        castStreams?.resume(joinedCode, clientId, ws, msg.streamId, msg.key);
        return;
      }

      // A phone file becomes an address the TV can read, then follows the usual path
      if (type === 'stream:offer' && clientRole === 'phone') {
        const url = castStreams?.open(joinedCode, clientId, ws, msg);
        if (!url) {
          safeSendWs(ws, { type: 'room:error', message: 'Cette vidéo ne peut pas être envoyée.' });
          return;
        }
        type = 'cast:load';
        msg.media = { mode: 'upload', mediaKind: 'video', url, title: msg.title, subtitle: 'Vidéo du téléphone' };
      } else if ((type === 'cast:load' || (type === 'cast:command' && msg.command === 'stop')) && clientRole === 'phone') {
        castStreams?.closeRoom(joinedCode);
      }

      if (type === 'cast:load' && clientRole === 'phone') {
        const rawMedia = (msg.media && typeof msg.media === 'object' ? msg.media : {}) as Record<string, unknown>;
        const mode =
          rawMedia.mode === 'webrtc' || rawMedia.mode === 'upload' ? rawMedia.mode : 'url';
        const mediaKind =
          rawMedia.mediaKind === 'hls' ||
          rawMedia.mediaKind === 'embed' ||
          rawMedia.mediaKind === 'webrtc'
            ? rawMedia.mediaKind
            : 'video';
        const url = typeof rawMedia.url === 'string' ? rawMedia.url.trim().slice(0, 2000) : undefined;
        if (mode !== 'webrtc' && (!url || (!/^https?:\/\//i.test(url) && !url.startsWith('/api/cast/media/') && !url.startsWith('/api/cast/stream/')))) {
          safeSendWs(ws, { type: 'room:error', message: 'Lien vidéo invalide.' });
          return;
        }

        const nextMedia: CastMediaState = {
          id: crypto.randomUUID().slice(0, 12),
          mode,
          url,
          title:
            typeof rawMedia.title === 'string' && rawMedia.title.trim()
              ? rawMedia.title.trim().slice(0, 160)
              : 'Vidéo envoyée depuis le téléphone',
          subtitle:
            typeof rawMedia.subtitle === 'string' ? rawMedia.subtitle.trim().slice(0, 160) : undefined,
          poster:
            typeof rawMedia.poster === 'string' && /^https?:\/\//i.test(rawMedia.poster.trim())
              ? rawMedia.poster.trim().slice(0, 800)
              : undefined,
          mediaKind,
          currentTime:
            typeof rawMedia.currentTime === 'number' && Number.isFinite(rawMedia.currentTime)
              ? Math.max(0, rawMedia.currentTime)
              : 0,
          duration:
            typeof rawMedia.duration === 'number' && Number.isFinite(rawMedia.duration)
              ? Math.max(0, rawMedia.duration)
              : 0,
          isPlaying: true,
          isMuted: false,
          volume: 0.9,
          updatedAt: Date.now(),
        };

        room.activeMedia = nextMedia;
        safeSendWs(room.tvSocket, { type: 'cast:load', media: nextMedia, fromClientId: clientId });
        for (const { socket } of room.phones.values()) {
          safeSendWs(socket, { type: 'cast:media_updated', media: publicMedia(nextMedia) });
        }
        return;
      }

      if (type === 'cast:command' && clientRole === 'phone') {
        const command = typeof msg.command === 'string' ? msg.command : '';
        const allowed = new Set([
          'play',
          'pause',
          'toggle',
          'seek',
          'seekBy',
          'volume',
          'mute',
          'stop',
          'fullscreen',
        ]);
        if (!allowed.has(command)) return;
        if (command === 'stop') {
          room.activeMedia = null;
        }
        safeSendWs(room.tvSocket, {
          type: 'cast:command',
          command,
          value: msg.value,
          fromClientId: clientId,
        });
        if (command === 'stop') {
          for (const { socket } of room.phones.values()) {
            safeSendWs(socket, { type: 'cast:media_updated', media: null });
          }
        }
        return;
      }

      if (type === 'tv:state' && clientRole === 'tv') {
        const rawState = (msg.state && typeof msg.state === 'object' ? msg.state : {}) as Record<string, unknown>;
        if (room.activeMedia) {
          if (typeof rawState.isPlaying === 'boolean') room.activeMedia.isPlaying = rawState.isPlaying;
          if (typeof rawState.currentTime === 'number' && Number.isFinite(rawState.currentTime)) {
            room.activeMedia.currentTime = Math.max(0, rawState.currentTime);
          }
          if (typeof rawState.duration === 'number' && Number.isFinite(rawState.duration)) {
            room.activeMedia.duration = Math.max(0, rawState.duration);
          }
          if (typeof rawState.volume === 'number' && Number.isFinite(rawState.volume)) {
            room.activeMedia.volume = Math.min(1, Math.max(0, rawState.volume));
          }
          if (typeof rawState.isMuted === 'boolean') room.activeMedia.isMuted = rawState.isMuted;
          room.activeMedia.updatedAt = Date.now();
        }
        if (rawState.stopped === true) {
          castStreams?.closeRoom(joinedCode);
          room.activeMedia = null;
        }
        for (const { socket } of room.phones.values()) {
          safeSendWs(socket, {
            type: 'tv:state',
            state: rawState,
            activeMedia: publicMedia(room.activeMedia),
          });
        }
        return;
      }

      if (type === 'webrtc:signal') {
        const signal = msg.signal;
        if (!signal || typeof signal !== 'object') return;
        if (clientRole === 'phone') {
          safeSendWs(room.tvSocket, {
            type: 'webrtc:signal',
            fromClientId: clientId,
            signal,
          });
        } else if (clientRole === 'tv') {
          const targetId = typeof msg.targetClientId === 'string' ? msg.targetClientId : '';
          const target = targetId ? room.phones.get(targetId) : room.phones.values().next().value;
          safeSendWs(target?.socket, {
            type: 'webrtc:signal',
            fromClientId: 'tv',
            signal,
          });
        }
      }
    });

    ws.on('close', () => {
      if (!joinedCode) return;
      const room = castRooms.get(joinedCode);
      if (!room) return;
      if (clientRole === 'tv' && room.tvSocket === ws) {
        room.tvSocket = null;
        room.lastActivityAt = Date.now();
        broadcastRoomPresence(room);
      } else if (clientRole === 'phone') {
        room.phones.delete(clientId);
        room.lastActivityAt = Date.now();
        broadcastRoomPresence(room);
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Xalam Pro server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
