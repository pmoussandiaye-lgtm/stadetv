import type { PlaylistSource, SportsChannel, VodMovieItem, VodSeriesItem } from '../types/iptv';
import {
  buildXtreamLiveStreamUrl,
  classifyCountry,
  classifySport,
  classifyTvCategory,
  makeShortCode,
  pickBackdropKey,
} from './m3uParser';
import { buildXtreamVodStreamUrl } from './iptvFeatures';
import { sanitizeSafeMediaUrl } from './urlSecurity';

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

  const res = await fetch('/api/xtream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      serverUrl,
      username,
      password,
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Connexion Xtream Codes refusée.');
  }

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

  if (mappedChannels.length === 0 && mappedVodMovies.length === 0 && mappedSeries.length === 0) {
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
    channelCount: mappedChannels.length,
    addedAt: nowIso,
    lastSyncAt: nowIso,
    status: 'active',
  };

  return {
    source,
    channels: mappedChannels,
    vodPayload: {
      sourceId,
      movies: mappedVodMovies,
      series: mappedSeries,
      sessionCreds: creds,
    },
  };
}
