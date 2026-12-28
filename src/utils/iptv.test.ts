import test from 'node:test';
import assert from 'node:assert/strict';
import { validateExternalHttpUrl, isPrivateOrReservedIp } from './urlSecurity';
import {
  parseM3uPlaylist,
  buildXtreamLiveStreamUrl,
  buildXtreamCatchupUrl,
  classifySport,
  classifyTvCategory,
  classifyCountry,
} from './m3uParser';
import { computeProgramMetrics, getCurrentProgramForChannel, mapXtreamListings, parseXtreamLiveUrl } from './epgEngine';
import {
  buildXtreamSeriesEpisodeUrl,
  buildXtreamVodStreamUrl,
  computeBackNavigationAction,
  extractChannelGroups,
  formatXtreamExpiration,
  hashParentalPin,
  isChannelParentallyLocked,
  isScopeParentallyLocked,
  isValidFourDigitPin,
  pushRecentChannelId,
  resolveChannelByZapDigits,
  resolveInitialWelcomeVisible,
  selectCatalogChannels,
  selectCatalogVod,
  verifyParentalPin,
} from './iptvFeatures';
import type { ParentalConfig, PlaylistSource, SportsChannel, VodMovieItem, VodSeriesItem } from '../types/iptv';

test('URL security blocks loopback, private IPs, metadata endpoints, and non-HTTP schemes', () => {
  assert.equal(validateExternalHttpUrl('https://iptv-org.github.io/iptv/categories/sports.m3u').valid, true);
  assert.equal(validateExternalHttpUrl('http://localhost:3000/secret').valid, false);
  assert.equal(validateExternalHttpUrl('http://127.0.0.1/admin').valid, false);
  assert.equal(validateExternalHttpUrl('http://169.254.169.254/latest/meta-data/').valid, false);
  assert.equal(validateExternalHttpUrl('http://192.168.1.50/playlist.m3u').valid, false);
  assert.equal(validateExternalHttpUrl('http://10.0.0.5/stream.m3u8').valid, false);
  assert.equal(validateExternalHttpUrl('javascript:alert(1)').valid, false);
  assert.equal(validateExternalHttpUrl('file:///etc/passwd').valid, false);
  assert.equal(isPrivateOrReservedIp('172.20.0.1'), true);
  assert.equal(isPrivateOrReservedIp('8.8.8.8'), false);
});

test('M3U parser classifies all TV categories (Sport, Actualités, Cinéma, Documentaires, Musique, Jeunesse)', () => {
  const sample = `#EXTM3U
#EXTINF:-1 tvg-id="France24.fr" tvg-country="FR" group-title="News",France 24 HD
https://stream.example.org/f24/index.m3u8
#EXTINF:-1 tvg-id="AMC.us" tvg-country="US" group-title="Movies",AMC Thrillers 1080p
https://stream.example.org/amc/index.m3u8
#EXTINF:-1 tvg-id="nba.us" tvg-country="US" group-title="Basketball",NBA Fast HD
https://stream.example.org/nba/index.m3u8
#EXTINF:-1 group-title="Malicious",Bad Link
javascript:alert(1)
`;

  const allChannels = parseM3uPlaylist(sample, {
    sourceId: 'custom-1',
    sourceName: 'Test M3U',
    sportsOnly: false,
  });
  assert.equal(allChannels.length, 3);
  assert.equal(allChannels[0].category, 'Actualités');
  assert.equal(allChannels[0].country, 'France');
  assert.equal(allChannels[1].category, 'Cinéma & Séries');
  assert.equal(allChannels[1].quality, '1080p');
  assert.equal(allChannels[2].category, 'Sport');
  assert.equal(allChannels[2].sport, 'Basketball');

  const sportsOnly = parseM3uPlaylist(sample, {
    sourceId: 'custom-2',
    sourceName: 'Sports Only',
    sportsOnly: true,
  });
  assert.equal(sportsOnly.length, 1);
  assert.equal(sportsOnly[0].category, 'Sport');
});

test('Xtream Codes URL builders construct live HLS, timeshift, VOD movie, and series episode URLs cleanly', () => {
  const creds = { serverUrl: 'tv.myprovider.example:8080/', username: 'sport user', password: 'pw#1' };
  const liveUrl = buildXtreamLiveStreamUrl(creds, 421, 'm3u8');
  assert.equal(liveUrl, 'http://tv.myprovider.example:8080/live/sport%20user/pw%231/421.m3u8');

  const start = new Date(Date.UTC(2026, 11, 28, 19, 45, 0));
  const catchupUrl = buildXtreamCatchupUrl(creds, 421, start, 120);
  assert.equal(catchupUrl, 'http://tv.myprovider.example:8080/timeshift/sport%20user/pw%231/120/2026-12-28:19-45/421.m3u8');

  const vodUrl = buildXtreamVodStreamUrl(creds, 8821, 'mp4');
  assert.equal(vodUrl, 'http://tv.myprovider.example:8080/movie/sport%20user/pw%231/8821.mp4');

  const epUrl = buildXtreamSeriesEpisodeUrl(creds, 9910, '.mkv');
  assert.equal(epUrl, 'http://tv.myprovider.example:8080/series/sport%20user/pw%231/9910.mkv');
});

test('Category, sport and country classifiers handle multilingual broadcast labels', () => {
  assert.equal(classifyTvCategory('DW Documentary'), 'Documentaires');
  assert.equal(classifyTvCategory('Deluxe Music HD'), 'Musique');
  assert.equal(classifyTvCategory('BabyFirst Kids'), 'Jeunesse');
  assert.equal(classifySport('Real Madrid TV HD'), 'Football');
  assert.equal(classifySport('Formula 1 Paddock Live'), 'Sports Mécaniques');
  assert.equal(classifySport('SuperTennis Italia'), 'Tennis');
  assert.equal(classifyCountry('Arryadia TNT', 'MA').country, 'Maroc');
  assert.equal(classifyCountry('France 24 Français').country, 'France');
  assert.equal(classifyCountry('A2i TV Sénégal', 'SN').country, 'Sénégal');
  assert.equal(classifyCountry('GMS TV Dakar').country, 'Sénégal');
  assert.equal(classifyCountry('CRTV News', 'CM').country, 'Cameroun');
  assert.equal(classifyCountry('Ivoire Channel', 'CI').country, 'Côte d’Ivoire');
});

test('EPG engine maps real Xtream listings and computes live progress', () => {
  const now = new Date('2026-12-28T15:30:00.000Z');
  const ch: SportsChannel = {
    id: 'ch-news',
    name: 'France 24 Français',
    shortCode: 'F24',
    country: 'France',
    countryCode: 'FR',
    category: 'Actualités',
    streamUrl: 'https://live.france24.com/hls/live/2037179/F24_FR_HI_HLS/master_5000.m3u8',
    backdropKey: 'motorsport',
    quality: '1080p',
    language: 'Français',
    isFreePublic: true,
    catchupDays: 7,
    sourceId: 'builtin',
    sourceName: 'Catalogue Mondial Vérifié',
    status: 'verified',
    description: 'Info internationale',
  };

  const ref = parseXtreamLiveUrl('http://tv.example.com:8080/live/us%40er/p%2Fw/42.m3u8');
  assert.deepEqual(ref, { serverUrl: 'http://tv.example.com:8080', username: 'us@er', password: 'p/w', streamId: '42' });
  assert.equal(parseXtreamLiveUrl(ch.streamUrl), null);

  const t = now.getTime();
  const epg = mapXtreamListings(ch, [
    { title: 'Journal', description: '', startMs: t - 600000, endMs: t + 600000 },
    { title: '', description: 'sans titre', startMs: t, endMs: t + 1000 },
  ]);
  assert.equal(epg.length, 1);
  const current = getCurrentProgramForChannel(epg, 'ch-news', now);
  assert.ok(current, 'Expected an active live program at the current timestamp');
  const metrics = computeProgramMetrics(current!, now);
  assert.equal(metrics.status, 'live');
  assert.ok(metrics.progressPercent >= 0 && metrics.progressPercent <= 100);
});

test('Numeric zapping resolves channel numbers and recent watch history deduplicates & caps cleanly', () => {
  const mk = (id: string, number: number): SportsChannel => ({
    id,
    number,
    name: `Channel ${number}`,
    shortCode: `CH${number}`,
    country: 'Sénégal',
    countryCode: 'SN',
    category: 'Sport',
    streamUrl: 'https://example.org/stream.m3u8',
    backdropKey: 'football',
    quality: '1080p',
    language: 'Français',
    isFreePublic: true,
    catchupDays: 0,
    sourceId: 'builtin',
    sourceName: 'Catalogue',
    status: 'verified',
    description: 'Test',
  });

  const list = [mk('a', 1), mk('b', 40), mk('c', 103)];
  assert.equal(resolveChannelByZapDigits(list, '40')?.id, 'b');
  assert.equal(resolveChannelByZapDigits(list, '040')?.id, 'b');
  assert.equal(resolveChannelByZapDigits(list, '999'), null);
  assert.equal(resolveChannelByZapDigits(list, ''), null);

  let recent: string[] = [];
  for (let i = 1; i <= 12; i += 1) {
    recent = pushRecentChannelId(recent, `ch-${i}`, 10);
  }
  assert.equal(recent.length, 10);
  assert.equal(recent[0], 'ch-12');
  recent = pushRecentChannelId(recent, 'ch-5', 10);
  assert.equal(recent.length, 10);
  assert.equal(recent[0], 'ch-5');
  assert.equal(recent.filter((x) => x === 'ch-5').length, 1);
});

test('Parental PIN hashing, verification, and channel/scope locking enforce 4-digit SHA-256 protection', async () => {
  assert.equal(isValidFourDigitPin('1234'), true);
  assert.equal(isValidFourDigitPin('123'), false);
  assert.equal(isValidFourDigitPin('abcd'), false);

  const hash = await hashParentalPin('2580');
  assert.equal(hash.length, 64);
  assert.notEqual(hash, '2580');
  assert.equal(await verifyParentalPin('2580', hash), true);
  assert.equal(await verifyParentalPin('0000', hash), false);

  const config: ParentalConfig = {
    enabled: true,
    pinHash: hash,
    lockedCategories: ['Cinéma & Séries', 'VOD', 'Sources M3U'],
    lockedChannelIds: ['special-ch'],
  };

  assert.equal(isChannelParentallyLocked({ id: 'c1', category: 'Cinéma & Séries' }, config, false), true);
  assert.equal(isChannelParentallyLocked({ id: 'special-ch', category: 'Sport' }, config, false), true);
  assert.equal(isChannelParentallyLocked({ id: 'c2', category: 'Sport' }, config, false), false);
  assert.equal(isChannelParentallyLocked({ id: 'c1', category: 'Cinéma & Séries' }, config, true), false);

  assert.equal(isScopeParentallyLocked('VOD', config, false), true);
  assert.equal(isScopeParentallyLocked('Sources M3U', config, false), true);
  assert.equal(isScopeParentallyLocked('VOD', config, true), false);
});

test('Catalog mode filtering isolates strictly Xtream channels and VOD in xtream_only mode', () => {
  const mkChannel = (id: string, sourceId: string): SportsChannel => ({
    id,
    name: `Ch ${id}`,
    shortCode: id.toUpperCase(),
    country: 'Sénégal',
    countryCode: 'SN',
    category: 'Sport',
    streamUrl: 'https://example.org/live.m3u8',
    backdropKey: 'football',
    quality: '1080p',
    language: 'Français',
    isFreePublic: sourceId === 'builtin',
    catchupDays: 0,
    sourceId,
    sourceName: sourceId,
    status: 'verified',
    description: 'Test',
  });

  const sources: PlaylistSource[] = [
    {
      id: 'builtin',
      name: 'Catalogue',
      type: 'builtin',
      channelCount: 2,
      addedAt: '2026-01-01T00:00:00.000Z',
      lastSyncAt: '2026-01-01T00:00:00.000Z',
      status: 'active',
    },
    {
      id: 'xtream-1',
      name: 'Mon Xtream',
      type: 'xtream',
      channelCount: 2,
      addedAt: '2026-01-01T00:00:00.000Z',
      lastSyncAt: '2026-01-01T00:00:00.000Z',
      status: 'active',
    },
    {
      id: 'm3u-1',
      name: 'Autre M3U',
      type: 'm3u-url',
      channelCount: 1,
      addedAt: '2026-01-01T00:00:00.000Z',
      lastSyncAt: '2026-01-01T00:00:00.000Z',
      status: 'active',
    },
  ];

  const builtin = [mkChannel('b1', 'builtin'), mkChannel('b2', 'builtin')];
  const custom = [
    mkChannel('x1', 'xtream-1'),
    mkChannel('x2', 'xtream-1'),
    mkChannel('m1', 'm3u-1'),
  ];

  const allMode = selectCatalogChannels(builtin, custom, sources, 'all', null);
  assert.equal(allMode.length, 5);
  assert.deepEqual(
    allMode.map((c) => c.number),
    [1, 2, 3, 4, 5]
  );

  const xtreamOnly = selectCatalogChannels(builtin, custom, sources, 'xtream_only', 'xtream-1');
  assert.equal(xtreamOnly.length, 2);
  assert.deepEqual(
    xtreamOnly.map((c) => c.id),
    ['x1', 'x2']
  );
  assert.deepEqual(
    xtreamOnly.map((c) => c.number),
    [1, 2]
  );

  const xtreamAny = selectCatalogChannels(builtin, custom, sources, 'xtream_only', null);
  assert.equal(xtreamAny.length, 2);
  assert.equal(xtreamAny.some((c) => c.sourceId === 'builtin' || c.sourceId === 'm3u-1'), false);

  const bMovies: VodMovieItem[] = [
    {
      id: 'bm-1',
      title: 'Film Gratuit',
      categoryName: 'Action',
      durationMinutes: 90,
      quality: 'HD',
      language: 'FR',
      synopsis: 'Test',
      streamUrl: 'https://example.org/bm1.mp4',
      backdropKey: 'motorsport',
      sourceId: 'builtin',
      sourceName: 'App',
    },
  ];
  const xMovies: VodMovieItem[] = [
    {
      id: 'xm-1',
      title: 'Film Xtream',
      categoryName: 'Cinéma',
      durationMinutes: 110,
      quality: '1080p',
      language: 'FR',
      synopsis: 'Test',
      streamUrl: 'https://example.org/xm1.mp4',
      backdropKey: 'motorsport',
      sourceId: 'xtream-1',
      sourceName: 'Mon Xtream',
    },
  ];
  const bSeries: VodSeriesItem[] = [
    {
      id: 'bs-1',
      title: 'Série Gratuite',
      categoryName: 'Doc',
      language: 'FR',
      synopsis: 'Test',
      backdropKey: 'tennis',
      sourceId: 'builtin',
      sourceName: 'App',
      episodes: [],
    },
  ];
  const xSeries: VodSeriesItem[] = [];

  const vodAll = selectCatalogVod(bMovies, bSeries, xMovies, xSeries, 'all', null);
  assert.equal(vodAll.movies.length, 2);
  assert.equal(vodAll.series.length, 1);

  const vodXtream = selectCatalogVod(bMovies, bSeries, xMovies, xSeries, 'xtream_only', 'xtream-1');
  assert.equal(vodXtream.movies.length, 1);
  assert.equal(vodXtream.movies[0].id, 'xm-1');
  assert.equal(vodXtream.series.length, 0);
});

test('Xtream expiration formatting, bouquet extraction, auto-launch, and Fire TV Back priority work deterministically', () => {
  const now = Date.UTC(2026, 11, 28, 12, 0, 0);
  const in30Days = Math.floor((now + 30 * 86400 * 1000) / 1000);
  const in3Days = Math.floor((now + 3 * 86400 * 1000) / 1000);
  const past5Days = Math.floor((now - 5 * 86400 * 1000) / 1000);

  assert.equal(formatXtreamExpiration(null, now).state, 'unlimited');
  assert.equal(formatXtreamExpiration(in30Days, now).state, 'ok');
  assert.equal(formatXtreamExpiration(in3Days, now).state, 'expiring');
  assert.equal(formatXtreamExpiration(past5Days, now).state, 'expired');

  const groups = extractChannelGroups([
    { groupTitle: 'FR | SPORT' },
    { groupTitle: 'AF | SÉNÉGAL' },
    { groupTitle: 'FR | SPORT' },
    { groupTitle: undefined },
  ]);
  assert.deepEqual(groups, ['AF | SÉNÉGAL', 'FR | SPORT']);

  assert.equal(resolveInitialWelcomeVisible(true, 'ask', false), false);
  assert.equal(resolveInitialWelcomeVisible(false, 'ask', true), true);
  assert.equal(resolveInitialWelcomeVisible(false, 'all', false), false);
  assert.equal(resolveInitialWelcomeVisible(false, 'xtream_only', true), false);
  assert.equal(resolveInitialWelcomeVisible(false, 'xtream_only', false), true);

  assert.equal(
    computeBackNavigationAction({
      showWelcomeScreen: false,
      hasZapDigits: true,
      isFullscreen: true,
      hasOpenModal: true,
      hasActiveReplay: true,
      section: 'vod',
    }),
    'clear_zap'
  );
  assert.equal(
    computeBackNavigationAction({
      showWelcomeScreen: false,
      hasZapDigits: false,
      isFullscreen: false,
      hasOpenModal: false,
      hasActiveReplay: false,
      section: 'vod',
    }),
    'go_live'
  );
  assert.equal(
    computeBackNavigationAction({
      showWelcomeScreen: false,
      hasZapDigits: false,
      isFullscreen: false,
      hasOpenModal: false,
      hasActiveReplay: false,
      section: 'live',
    }),
    'open_welcome'
  );
  assert.equal(
    computeBackNavigationAction({
      showWelcomeScreen: true,
      hasZapDigits: false,
      isFullscreen: false,
      hasOpenModal: false,
      hasActiveReplay: false,
      section: 'live',
    }),
    'none'
  );
});



