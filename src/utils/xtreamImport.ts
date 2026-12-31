import { Capacitor, CapacitorHttp } from '@capacitor/core';
import type { PlaylistSource, SportsChannel, VodMovieItem, VodSeriesItem } from '../types/iptv';
import {
  buildXtreamLiveStreamUrl,
  classifyCountry,
  classifySport,
  classifyTvCategory,
  makeShortCode,
  normalizeXtreamBaseUrl,
  parseM3uPlaylist,
  pickBackdropKey,
} from './m3uParser';
import { buildXtreamVodStreamUrl, deduplicateChannels } from './iptvFeatures';
import { sanitizeSafeMediaUrl } from './urlSecurity';
import { decodeBase64OrPlain } from './tvNavigation';
import { PRO_SETTINGS_STORAGE_KEY } from './proSettings';
import {
  buildXtreamM3uFallbackUrls,
  buildXtreamPanelApiUrl,
  executeWithXtreamAnti403,
  type XtreamUserAgentPreset,
} from './xtreamClient';
import { nativeXtreamHttpGet, nativeXtreamHttpPost } from './nativeAndroidBridge';
import { resolveCastApiUrl } from './castHelpers';

/** True inside the Fire TV / Android app, where requests can leave from the user's own network. */
export function isNativeApp(): boolean {
  if (typeof window !== 'undefined' && Boolean(window.XalamAndroidNative?.xtreamHttpGet)) {
    return true;
  }
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('CapacitorHttp');
}

function readStoredXtreamUaPreset(): XtreamUserAgentPreset {
  if (typeof localStorage === 'undefined') return 'auto';
  try {
    const raw = localStorage.getItem(PRO_SETTINGS_STORAGE_KEY);
    if (!raw) return 'auto';
    const parsed = JSON.parse(raw) as { xtreamUserAgent?: unknown };
    const v = parsed?.xtreamUserAgent;
    if (v === 'smarters' || v === 'tivimate' || v === 'vlc' || v === 'chrome' || v === 'auto') {
      return v;
    }
  } catch {
    // Ignore storage read errors
  }
  return 'auto';
}

type XtreamAction = 'connect' | 'series-info' | 'epg';
type XtreamRequestBody = {
  serverUrl: string;
  username: string;
  password: string;
  seriesId?: number;
  streamIds?: string[];
  userAgentPreset?: XtreamUserAgentPreset;
};
type Row = Record<string, any>;

function parseJsonSafe(raw: unknown): any {
  if (typeof raw !== 'string') return raw;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

function extractPanelApiStreams(panelData: any): Row[] {
  const raw = panelData?.available_channels;
  if (!raw || typeof raw !== 'object') return [];
  const entries = Array.isArray(raw) ? raw : Object.values(raw);
  return entries
    .filter((item): item is Row => Boolean(item && typeof item === 'object'))
    .slice(0, 1500)
    .map((s) => ({
      streamId: Number(s.stream_id || s.num || 0),
      name: String(s.name || `Chaîne ${s.stream_id || ''}`).trim(),
      icon: String(s.stream_icon || ''),
      epgId: String(s.epg_channel_id || ''),
      categoryName: String(s.category_name || 'Général'),
      catchupDays: s.tv_archive ? Number(s.tv_archive_duration || 3) : 0,
    }))
    .filter((s) => s.streamId > 0);
}

/** Same answers as the /api/xtream routes, fetched directly from the provider on Fire TV / Android. */
export async function xtreamDirect(action: XtreamAction, body: XtreamRequestBody): Promise<any> {
  const baseUrl = normalizeXtreamBaseUrl(body.serverUrl);
  const endpointUrl = `${baseUrl}/player_api.php`;
  const uaPreset = body.userAgentPreset || readStoredXtreamUaPreset();
  const cleanUser = body.username.trim();
  let preferPost = false;

  const sendHttp = async (
    method: 'GET' | 'POST',
    targetUrl: string,
    headers: Record<string, string>,
    formParams?: Record<string, string>
  ): Promise<{ status: number; data: unknown }> => {
    const formBody = formParams ? new URLSearchParams(formParams).toString() : '';

    // 1. Prefer native Android Java HttpURLConnection bridge (supports gzip, redirects, exact IPTV User-Agent)
    if (method === 'POST') {
      const nativeRes = nativeXtreamHttpPost(targetUrl, formBody, headers['User-Agent']);
      if (nativeRes && nativeRes.status > 0) {
        return { status: nativeRes.status, data: parseJsonSafe(nativeRes.body) ?? nativeRes.body };
      }
    } else {
      const nativeRes = nativeXtreamHttpGet(targetUrl, headers['User-Agent']);
      if (nativeRes && nativeRes.status > 0) {
        return { status: nativeRes.status, data: parseJsonSafe(nativeRes.body) ?? nativeRes.body };
      }
    }

    // 2. CapacitorHttp fallback with explicit IPTV User-Agent headers
    if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('CapacitorHttp')) {
      if (method === 'POST') {
        const capRes = await CapacitorHttp.post({
          url: targetUrl,
          headers: { ...headers, 'Content-Type': 'application/x-www-form-urlencoded' },
          data: formBody,
          responseType: 'text',
          connectTimeout: 12000,
          readTimeout: 45000,
        });
        return { status: capRes.status, data: parseJsonSafe(capRes.data) ?? capRes.data };
      }
      const capRes = await CapacitorHttp.get({
        url: targetUrl,
        headers,
        responseType: 'text',
        connectTimeout: 12000,
        readTimeout: 45000,
      });
      return { status: capRes.status, data: parseJsonSafe(capRes.data) ?? capRes.data };
    }

    // 3. Direct browser fetch fallback (if CORS permitted by provider)
    const webRes = await fetch(targetUrl, {
      method,
      signal: AbortSignal.timeout(12000),
      headers:
        method === 'POST'
          ? { Accept: '*/*', 'Content-Type': 'application/x-www-form-urlencoded' }
          : { Accept: '*/*' },
      body: method === 'POST' ? formBody : undefined,
    });
    const text = await webRes.text().catch(() => '');
    return { status: webRes.status, data: parseJsonSafe(text) ?? text };
  };

  const callRaw = async (
    params: Record<string, string> = {},
    method: 'GET' | 'POST' = preferPost ? 'POST' : 'GET'
  ): Promise<{ status: number; data: any }> => {
    const allParams: Record<string, string> = {
      username: cleanUser,
      password: body.password,
      ...params,
    };
    const qs = new URLSearchParams(allParams).toString();
    const targetUrl = method === 'POST' ? endpointUrl : `${endpointUrl}?${qs}`;

    const { response } = await executeWithXtreamAnti403(
      targetUrl,
      (u, headers) => sendHttp(method, u, headers, method === 'POST' ? allParams : undefined),
      uaPreset
    );
    return { status: response.status, data: parseJsonSafe(response.data) ?? response.data };
  };

  const call = async (params: Record<string, string> = {}): Promise<any> => {
    const res = await callRaw(params);
    if (res.status === 401) {
      throw new Error(
        'Identifiants Xtream refusés (HTTP 401). Vérifiez l’identifiant, le mot de passe et la validité de votre abonnement.'
      );
    }
    if (res.status === 403) {
      throw new Error(
        'Votre fournisseur bloque l’accès (HTTP 403) malgré les profils IPTV (Smarters, TiviMate, VLC, XCIPTV).'
      );
    }
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`Le serveur Xtream a répondu par une erreur (HTTP ${res.status}).`);
    }
    return parseJsonSafe(res.data);
  };

  const rows = async (params: Record<string, string>): Promise<Row[]> => {
    const data = await call(params).catch(() => []);
    return Array.isArray(data) ? data : [];
  };

  if (action === 'series-info') {
    const data = await call({ action: 'get_series_info', series_id: String(body.seriesId) });
    const episodes = Object.entries((data?.episodes || {}) as Record<string, Row[]>).flatMap(([season, eps]) =>
      (Array.isArray(eps) ? eps : []).map((ep) => ({
        id: String(ep.id),
        seasonNumber: Number.parseInt(season, 10) || 1,
        episodeNumber: Number(ep.episode_num || 1),
        title: ep.title || `Épisode ${ep.episode_num || 1}`,
        durationMinutes: ep.info?.duration_secs ? Math.max(1, Math.round(ep.info.duration_secs / 60)) : 45,
        containerExtension: ep.container_extension || 'mp4',
        synopsis: ep.info?.plot || undefined,
      }))
    );
    return { episodes: episodes.slice(0, 300) };
  }

  if (action === 'epg') {
    const decode = (v: unknown) => decodeBase64OrPlain(v);
    const listings: Record<string, Row[]> = {};
    const ids = (body.streamIds || []).slice(0, 24);
    for (let i = 0; i < ids.length; i += 4) {
      await Promise.all(
        ids.slice(i, i + 4).map(async (id) => {
          listings[id] = [];
          try {
            const data = await call({ action: 'get_short_epg', stream_id: id, limit: '12' });
            listings[id] = ((data?.epg_listings || []) as Row[]).map((e) => ({
              title: decode(e.title),
              description: decode(e.description),
              startMs: Number(e.start_timestamp || 0) * 1000,
              endMs: Number(e.stop_timestamp || 0) * 1000,
            }));
          } catch {
            // This channel simply has no guide
          }
        })
      );
    }
    return { listings };
  }

  // Strategy 1: GET /player_api.php with anti-403 UA rotation
  let authRes = await callRaw({}, 'GET');

  // Strategy 2: POST /player_api.php (some WAFs block credentials in GET query strings)
  if (
    authRes.status === 403 ||
    authRes.status === 406 ||
    authRes.status === 451 ||
    (authRes.status >= 200 && authRes.status < 300 && !authRes.data?.user_info)
  ) {
    const postRes = await callRaw({}, 'POST');
    if (postRes.status >= 200 && postRes.status < 300 && postRes.data?.user_info) {
      preferPost = true;
      authRes = postRes;
    }
  }

  // Strategy 3: GET /panel_api.php (legacy / modified Xtream panels)
  if (
    authRes.status === 403 ||
    authRes.status === 406 ||
    authRes.status === 451 ||
    authRes.status === 404 ||
    !authRes.data?.user_info
  ) {
    const panelUrl = buildXtreamPanelApiUrl(baseUrl, cleanUser, body.password);
    const { response: panelRes } = await executeWithXtreamAnti403(
      panelUrl,
      (u, headers) => sendHttp('GET', u, headers),
      uaPreset
    );
    const panelJson = parseJsonSafe(panelRes.data);
    if (panelRes.status >= 200 && panelRes.status < 300 && panelJson?.user_info) {
      if (Number(panelJson.user_info.auth) === 0) {
        throw new Error('Identifiants Xtream Codes refusés par le serveur.');
      }
      const panelStreams = extractPanelApiStreams(panelJson);
      if (panelStreams.length > 0) {
        return {
          serverStatus: panelJson.user_info.status || 'Active',
          expDate: panelJson.user_info.exp_date || null,
          maxConnections: panelJson.user_info.max_connections
            ? String(panelJson.user_info.max_connections)
            : null,
          streams: panelStreams,
          vodStreams: [],
          series: [],
        };
      }
    }
  }

  // Strategy 4: GET /get.php M3U fallback (passes even when player_api.php returns HTTP 403!)
  if (authRes.status === 403 || authRes.status === 406 || authRes.status === 451 || authRes.status === 404) {
    const m3uUrls = buildXtreamM3uFallbackUrls(baseUrl, cleanUser, body.password);
    for (const m3uUrl of m3uUrls) {
      const { response: m3uRes } = await executeWithXtreamAnti403(
        m3uUrl,
        (u, headers) => sendHttp('GET', u, headers),
        uaPreset
      );
      const rawText = typeof m3uRes.data === 'string' ? m3uRes.data : '';
      if (
        m3uRes.status >= 200 &&
        m3uRes.status < 300 &&
        (rawText.includes('#EXTM3U') || rawText.includes('#EXTINF'))
      ) {
        return {
          serverStatus: 'Active (M3U)',
          expDate: null,
          maxConnections: null,
          m3uContent: rawText,
          streams: [],
          vodStreams: [],
          series: [],
        };
      }
    }
  }

  if (authRes.status === 401) {
    throw new Error(
      'Identifiants Xtream refusés (HTTP 401). Vérifiez l’identifiant, le mot de passe et la validité de votre abonnement.'
    );
  }
  if (authRes.status === 403) {
    throw new Error(
      'Votre fournisseur bloque l’accès (HTTP 403) sur player_api.php et get.php malgré les profils Smarters / TiviMate / VLC / XCIPTV.'
    );
  }
  if (authRes.status < 200 || authRes.status >= 300) {
    throw new Error(`Le serveur Xtream a répondu par une erreur (HTTP ${authRes.status}).`);
  }

  const auth = authRes.data;
  if (!auth?.user_info || Number(auth.user_info.auth) === 0) {
    throw new Error('Identifiants Xtream Codes refusés par le serveur.');
  }

  // Films and series are read one category at a time: full libraries are too heavy for a Fire TV
  const byCategory = async (catAction: string, listAction: string, max: number) => {
    const cats = await rows({ action: catAction });
    const out: Row[] = [];
    for (const cat of cats.slice(0, 12)) {
      if (out.length >= max) break;
      const list = await rows({ action: listAction, category_id: String(cat.category_id) });
      out.push(...list.map((r) => ({ ...r, categoryName: cat.category_name })));
    }
    return out.slice(0, max);
  };
  const liveCats = new Map(
    (await rows({ action: 'get_live_categories' })).map((c) => [String(c.category_id), c.category_name])
  );
  const live = await rows({ action: 'get_live_streams' });
  const vod = await byCategory('get_vod_categories', 'get_vod_streams', 150);
  const series = await byCategory('get_series_categories', 'get_series', 100);

  return {
    serverStatus: auth.user_info.status || 'Active',
    expDate: auth.user_info.exp_date || null,
    maxConnections: auth.user_info.max_connections ? String(auth.user_info.max_connections) : null,
    streams: live.slice(0, 1500).map((s) => ({
      streamId: s.stream_id,
      name: s.name || `Chaîne ${s.stream_id}`,
      icon: s.stream_icon || '',
      epgId: s.epg_channel_id || '',
      categoryName: liveCats.get(String(s.category_id || '')) || 'Général',
      catchupDays: s.tv_archive ? Number(s.tv_archive_duration || 3) : 0,
    })),
    vodStreams: vod.map((v) => ({
      streamId: v.stream_id,
      name: v.name || `Film ${v.stream_id}`,
      icon: v.stream_icon || '',
      rating: v.rating ? String(v.rating) : '',
      categoryName: v.categoryName || 'Films VOD',
      containerExtension: v.container_extension || 'mp4',
    })),
    series: series.map((s) => ({
      seriesId: s.series_id,
      name: s.name || `Série ${s.series_id}`,
      cover: s.cover || '',
      plot: s.plot || '',
      rating: s.rating ? String(s.rating) : '',
      releaseDate: s.releaseDate || '',
      categoryName: s.categoryName || 'Séries VOD',
    })),
  };
}

/** Direct to the provider in the Fire TV / Android app (with cloud fallback on 403), through the server in a browser. */
export async function xtreamRequest(action: XtreamAction, body: XtreamRequestBody): Promise<any> {
  const uaPreset = body.userAgentPreset || readStoredXtreamUaPreset();
  const apiPath = action === 'connect' ? '/api/xtream' : `/api/xtream/${action}`;

  if (isNativeApp()) {
    try {
      return await xtreamDirect(action, { ...body, userAgentPreset: uaPreset });
    } catch (directErr) {
      const msg = directErr instanceof Error ? directErr.message : '';
      // Strategy 5: If Fire TV Java TLS fingerprint gets HTTP 403 from Cloudflare/WAF, try our cloud server relay
      if (msg.includes('HTTP 403')) {
        try {
          const cloudRes = await fetch(resolveCastApiUrl(apiPath), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...body, userAgentPreset: uaPreset }),
            signal: AbortSignal.timeout(18000),
          });
          const cloudData = await cloudRes.json().catch(() => null);
          if (cloudRes.ok && cloudData) return cloudData;
        } catch {
          // Keep original direct error below
        }
      }
      throw directErr;
    }
  }

  const res = await fetch(apiPath, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, userAgentPreset: uaPreset }),
  });
  const data = await res.json();
  if (!res.ok) {
    const message = String(data.error || 'Connexion Xtream Codes refusée.');
    if (message.includes('HTTP 403')) {
      try {
        return await xtreamDirect(action, { ...body, userAgentPreset: uaPreset });
      } catch {
        throw new Error(
          'Votre fournisseur bloque le serveur web cloud (HTTP 403). Installez la nouvelle version APK Xalam Pro sur votre Fire TV pour vous connecter directement depuis votre Wi-Fi.'
        );
      }
    }
    throw new Error(message);
  }
  return data;
}

export interface XtreamVodImportPayload {
  sourceId: string;
  movies: VodMovieItem[];
  series: VodSeriesItem[];
  sessionCreds: { serverUrl: string; username: string; password: string };
}

export interface XtreamConnectInput {
  name?: string;
  serverUrl: string;
  username: string;
  password: string;
  existingSourceId?: string;
}

export interface XtreamConnectResult {
  source: PlaylistSource;
  channels: SportsChannel[];
  vodPayload: XtreamVodImportPayload;
}

export async function connectXtreamAccount(input: XtreamConnectInput): Promise<XtreamConnectResult> {
  const serverUrl = input.serverUrl.trim();
  const username = input.username.trim();
  const password = input.password;

  if (!serverUrl || !username || !password.trim()) {
    throw new Error('Tous les champs Xtream Codes (Serveur, Identifiant, Mot de passe) sont requis.');
  }

  const data = await xtreamRequest('connect', { serverUrl, username, password });

  const sourceId = input.existingSourceId || `xtream-${Date.now()}`;
  const label = input.name?.trim() || `Xtream (${username})`;
  const creds = { serverUrl, username, password };

  const mappedChannels: SportsChannel[] =
    typeof data.m3uContent === 'string' && data.m3uContent.trim().length > 0
      ? parseM3uPlaylist(data.m3uContent, { sourceId, sourceName: label, maxChannels: 2000 })
      : (data.streams || []).map(
          (
            s: {
              streamId: number;
              name: string;
              icon?: string;
              epgId?: string;
              categoryName?: string;
              catchupDays?: number;
            },
            idx: number
          ) => {
            const groupTitle = s.categoryName?.trim() || undefined;
            const probe = `${s.name} ${groupTitle || ''}`;
            const category = classifyTvCategory(probe);
            const sport = category === 'Sport' ? classifySport(probe) : undefined;
            const { country, code } = classifyCountry(probe);
            return {
              id: `${sourceId}-${s.streamId || idx}`,
              name: s.name,
              shortCode: makeShortCode(s.name),
              country,
              countryCode: code,
              category,
              sport,
              streamUrl: buildXtreamLiveStreamUrl(creds, s.streamId, 'm3u8'),
              logoUrl: sanitizeSafeMediaUrl(s.icon),
              backdropKey: pickBackdropKey(category, sport),
              quality: /4K|UHD/i.test(s.name) ? '4K' : /1080|FHD/i.test(s.name) ? '1080p' : 'HD',
              language: 'Multi',
              isFreePublic: false,
              catchupDays: s.catchupDays || 0,
              tvgId: s.epgId || undefined,
              groupTitle,
              sourceId,
              sourceName: label,
              status: 'untested',
              description: `${groupTitle || category} — Connecté via Xtream Codes`,
            };
          }
        );
  const dedupedChannels = deduplicateChannels(mappedChannels);

  const mappedVodMovies: VodMovieItem[] = (data.vodStreams || []).map(
    (
      v: {
        streamId: number;
        name: string;
        icon?: string;
        rating?: string;
        categoryName?: string;
        containerExtension?: string;
      },
      idx: number
    ) => ({
      id: `${sourceId}-vod-${v.streamId || idx}`,
      title: v.name,
      categoryName: v.categoryName || 'Films VOD',
      durationMinutes: 95,
      rating: v.rating || undefined,
      quality: /4K|UHD/i.test(v.name) ? '4K' : /1080|FHD/i.test(v.name) ? '1080p' : 'HD',
      language: 'Multi',
      synopsis: `${v.categoryName || 'Film VOD'} — Importé depuis ${label}`,
      streamUrl: buildXtreamVodStreamUrl(creds, v.streamId, v.containerExtension || 'mp4'),
      posterUrl: sanitizeSafeMediaUrl(v.icon),
      backdropKey: 'motorsport',
      sourceId,
      sourceName: label,
    })
  );

  const mappedSeries: VodSeriesItem[] = (data.series || []).map(
    (
      s: {
        seriesId: number;
        name: string;
        cover?: string;
        plot?: string;
        rating?: string;
        releaseDate?: string;
        categoryName?: string;
      },
      idx: number
    ) => ({
      id: `${sourceId}-series-${s.seriesId || idx}`,
      seriesId: s.seriesId,
      title: s.name,
      categoryName: s.categoryName || 'Séries VOD',
      year: s.releaseDate ? String(s.releaseDate).slice(0, 4) : undefined,
      rating: s.rating || undefined,
      language: 'Multi',
      synopsis: s.plot || `${s.categoryName || 'Série VOD'} — Importée depuis ${label}`,
      posterUrl: sanitizeSafeMediaUrl(s.cover),
      backdropKey: 'tennis',
      sourceId,
      sourceName: label,
      episodes: [],
      xtreamSourceId: sourceId,
    })
  );

  if (dedupedChannels.length === 0 && mappedVodMovies.length === 0 && mappedSeries.length === 0) {
    throw new Error('Connexion réussie, mais aucun flux direct ou VOD trouvé sur ce compte Xtream.');
  }

  const nowIso = new Date().toISOString();
  const source: PlaylistSource = {
    id: sourceId,
    name: label,
    type: 'xtream',
    xtreamServer: serverUrl,
    xtreamUsername: username,
    xtreamStatus: typeof data.serverStatus === 'string' ? data.serverStatus : 'Active',
    xtreamExpDate: data.expDate ?? null,
    xtreamMaxConnections: data.maxConnections ?? null,
    xtreamVodCount: mappedVodMovies.length,
    xtreamSeriesCount: mappedSeries.length,
    channelCount: dedupedChannels.length,
    addedAt: nowIso,
    lastSyncAt: nowIso,
    status: 'active',
  };

  return {
    source,
    channels: dedupedChannels,
    vodPayload: {
      sourceId,
      movies: mappedVodMovies,
      series: mappedSeries,
      sessionCreds: creds,
    },
  };
}
