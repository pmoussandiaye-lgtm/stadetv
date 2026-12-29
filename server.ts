import express from 'express';
import dns from 'node:dns/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { isPrivateOrReservedIp, validateExternalHttpUrl } from './src/utils/urlSecurity.ts';
import type { LiveMatchScore, SportCategory } from './src/types/iptv.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MAX_M3U_BYTES = 5 * 1024 * 1024; // 5 MB cap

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

  // 2. Fetch external M3U playlist via SSRF-guarded server proxy
  app.get('/api/m3u', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    try {
      const safeUrl = await assertPublicDestination(rawUrl);
      const upstream = await fetch(safeUrl, {
        signal: AbortSignal.timeout(10000),
        headers: { 'User-Agent': 'StadeTVPro/1.0' },
        redirect: 'follow',
      });
      if (!upstream.ok) {
        return res.status(502).json({ error: `Le serveur distant a répondu HTTP ${upstream.status}.` });
      }
      const text = await readTextWithLimit(upstream, MAX_M3U_BYTES);
      res.json({ content: text, length: text.length });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Impossible de charger la playlist M3U.',
      });
    }
  });

  // 3. One-click import of free public worldwide channels by category or country from IPTV-Org (GitHub)
  const IPTV_ORG_CATALOGS: Record<string, { url: string; label: string }> = {
    sports: { url: 'https://iptv-org.github.io/iptv/categories/sports.m3u', label: 'IPTV-Org Sport (Mondial)' },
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

    if (!serverUrl || !username || !password) {
      return res.status(400).json({ error: 'Veuillez renseigner l’URL serveur, l’identifiant et le mot de passe Xtream.' });
    }

    const base = /^https?:\/\//i.test(serverUrl)
      ? serverUrl.replace(/\/+$/, '')
      : `http://${serverUrl.replace(/\/+$/, '')}`;

    try {
      const safeBase = await assertPublicDestination(base);
      const authUrl = `${safeBase}/player_api.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}`;
      const authRes = await fetch(authUrl, {
        signal: AbortSignal.timeout(9000),
        headers: { 'User-Agent': 'StadeTVPro/1.0' },
      });
      if (!authRes.ok) {
        return res.status(502).json({ error: `Échec de connexion au serveur Xtream (HTTP ${authRes.status}).` });
      }

      const authData = (await authRes.json()) as {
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

      const [catsRes, streamsRes, vodCatsRes, vodStreamsRes, seriesCatsRes, seriesRes] = await Promise.all([
        fetch(`${authUrl}&action=get_live_categories`, { signal: AbortSignal.timeout(9000) }).catch(() => null),
        fetch(`${authUrl}&action=get_live_streams`, { signal: AbortSignal.timeout(9000) }).catch(() => null),
        fetch(`${authUrl}&action=get_vod_categories`, { signal: AbortSignal.timeout(9000) }).catch(() => null),
        fetch(`${authUrl}&action=get_vod_streams`, { signal: AbortSignal.timeout(9000) }).catch(() => null),
        fetch(`${authUrl}&action=get_series_categories`, { signal: AbortSignal.timeout(9000) }).catch(() => null),
        fetch(`${authUrl}&action=get_series`, { signal: AbortSignal.timeout(9000) }).catch(() => null),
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

      const normalizedStreams = (Array.isArray(streams) ? streams : []).slice(0, 500).map((s) => ({
        streamId: s.stream_id,
        name: s.name || `Chaîne ${s.stream_id}`,
        icon: s.stream_icon || '',
        epgId: s.epg_channel_id || '',
        categoryName: categoryMap.get(String(s.category_id || '')) || 'Général',
        catchupDays: s.tv_archive ? Number(s.tv_archive_duration || 3) : 0,
      }));

      const normalizedVod = (Array.isArray(vodStreams) ? vodStreams : []).slice(0, 150).map((v) => ({
        streamId: v.stream_id,
        name: v.name || `Film ${v.stream_id}`,
        icon: v.stream_icon || '',
        rating: v.rating ? String(v.rating) : '',
        categoryName: vodCatMap.get(String(v.category_id || '')) || 'Films VOD',
        containerExtension: v.container_extension || 'mp4',
      }));

      const normalizedSeries = (Array.isArray(seriesList) ? seriesList : []).slice(0, 100).map((s) => ({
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

    if (!serverUrl || !username || !password || !Number.isFinite(seriesId)) {
      return res.status(400).json({ error: 'Paramètres Xtream Série incomplets.' });
    }

    const base = /^https?:\/\//i.test(serverUrl)
      ? serverUrl.replace(/\/+$/, '')
      : `http://${serverUrl.replace(/\/+$/, '')}`;

    try {
      const safeBase = await assertPublicDestination(base);
      const url = `${safeBase}/player_api.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}&action=get_series_info&series_id=${encodeURIComponent(String(seriesId))}`;
      const upstream = await fetch(url, {
        signal: AbortSignal.timeout(9000),
        headers: { 'User-Agent': 'StadeTVPro/1.0' },
      });
      if (!upstream.ok) {
        return res.status(502).json({ error: `Serveur Xtream indisponible (HTTP ${upstream.status}).` });
      }
      const data = (await upstream.json()) as {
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

    if (!serverUrl || !username || !password || streamIds.length === 0) {
      return res.status(400).json({ error: 'Paramètres du guide Xtream incomplets.' });
    }

    try {
      const safeBase = await assertPublicDestination(serverUrl.replace(/\/+$/, ''));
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
          const upstream = await fetch(url, {
            signal: AbortSignal.timeout(8000),
            headers: { 'User-Agent': 'StadeTVPro/1.0' },
          });
          if (!upstream.ok) return;
          const data = (await upstream.json()) as { epg_listings?: Array<Record<string, unknown>> };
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Xalam Pro server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
