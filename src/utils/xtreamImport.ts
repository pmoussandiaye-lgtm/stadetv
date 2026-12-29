import { Capacitor, CapacitorHttp } from '@capacitor/core';
import type { PlaylistSource, SportsChannel, VodMovieItem, VodSeriesItem } from '../types/iptv';
import {
  buildXtreamLiveStreamUrl,
  classifyCountry,
  classifySport,
  classifyTvCategory,
  makeShortCode,
  normalizeXtreamBaseUrl,
  pickBackdropKey,
} from './m3uParser';
import { buildXtreamVodStreamUrl, deduplicateChannels } from './iptvFeatures';
import { sanitizeSafeMediaUrl } from './urlSecurity';
import { decodeBase64OrPlain } from './tvNavigation';

/** True inside the Fire TV / Android app, where requests can leave from the user's own network. */
export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('CapacitorHttp');
}

type XtreamAction = 'connect' | 'series-info' | 'epg';
type XtreamRequestBody = {
  serverUrl: string;
  username: string;
  password: string;
  seriesId?: number;
  streamIds?: string[];
};
type Row = Record<string, any>;

/** Same answers as the /api/xtream routes, fetched directly from the provider. */
export async function xtreamDirect(action: XtreamAction, body: XtreamRequestBody): Promise<any> {
  const url = `${normalizeXtreamBaseUrl(body.serverUrl)}/player_api.php`;
  const call = async (params: Record<string, string> = {}): Promise<any> => {
    const res = await CapacitorHttp.get({
      url,
      params: { username: body.username.trim(), password: body.password, ...params },
      responseType: 'json',
      connectTimeout: 12000,
      readTimeout: 45000,
    });
    if (res.status === 401 || res.status === 403) {
      throw new Error(`Votre fournisseur refuse ce code (HTTP ${res.status}). Vérifiez l’identifiant, le mot de passe et l’abonnement.`);
    }
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`Le serveur Xtream a répondu par une erreur (HTTP ${res.status}).`);
    }
    return typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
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

  const auth = await call();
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

/** Direct to the provider in the Fire TV / Android app, through the web server in a browser. */
export async function xtreamRequest(action: XtreamAction, body: XtreamRequestBody): Promise<any> {
  if (isNativeApp()) return xtreamDirect(action, body);
  const res = await fetch(action === 'connect' ? '/api/xtream' : `/api/xtream/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) {
    const message = String(data.error || 'Connexion Xtream Codes refusée.');
    throw new Error(
      message.includes('HTTP 403')
        ? 'Votre fournisseur bloque la version web de Xalam Pro. Utilisez l’application Fire TV / Android, qui s’y connecte directement.'
        : message
    );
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

  const mappedChannels: SportsChannel[] = (data.streams || []).map(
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
