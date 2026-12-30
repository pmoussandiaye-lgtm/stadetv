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
  buildChannelDedupeKey,
  buildXtreamSeriesEpisodeUrl,
  buildXtreamVodStreamUrl,
  computeBackNavigationAction,
  deduplicateChannels,
  extractChannelCountries,
  extractChannelGroups,
  filterChannelsForTv,
  formatXtreamExpiration,
  hashParentalPin,
  isChannelParentallyLocked,
  isScopeParentallyLocked,
  isValidFourDigitPin,
  parseXtreamUrlCredentials,
  pushRecentChannelId,
  resolveChannelByZapDigits,
  resolveInitialWelcomeVisible,
  selectCatalogChannels,
  selectCatalogVod,
  sortChannelsByCountry,
  verifyParentalPin,
} from './iptvFeatures';
import { computeTvDpadTransition, decodeBase64OrPlain, detectTvDevice } from './tvNavigation';
import {
  computeSeekTarget,
  cycleAspectMode,
  cyclePlaybackRate,
  cycleQualityLevel,
  cycleSleepTimer,
  formatAspectLabel,
  formatPlayerTime,
} from './playerControls';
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
  assert.equal(classifyTvCategory('Saudi Quran TV (La Mecque)'), 'Islamique');
  assert.equal(classifyTvCategory('Saudi Sunnah TV (Médine)'), 'Islamique');
  assert.equal(classifyTvCategory('Ahlou Sunnah TV'), 'Islamique');
  assert.equal(classifyTvCategory('Iqraa Quran'), 'Islamique');
  assert.equal(classifySport('Real Madrid TV HD'), 'Football');
  assert.equal(classifySport('Formula 1 Paddock Live'), 'Sports Mécaniques');
  assert.equal(classifySport('SuperTennis Italia'), 'Tennis');
  assert.equal(classifyCountry('Arryadia TNT', 'MA').country, 'Maroc');
  assert.equal(classifyCountry('France 24 Français').country, 'France');
  assert.equal(classifyCountry('A2i TV Sénégal', 'SN').country, 'Sénégal');
  assert.equal(classifyCountry('GMS TV Dakar').country, 'Sénégal');
  assert.equal(classifyCountry('CRTV News', 'CM').country, 'Cameroun');
  assert.equal(classifyCountry('Ivoire Channel', 'CI').country, 'Côte d’Ivoire');
  assert.equal(classifyCountry('Saudi Quran TV (La Mecque)', 'SA').country, 'Arabie Saoudite');
  assert.equal(classifyCountry('Bahrain Quran TV', 'BH').country, 'Bahreïn');
  assert.equal(classifyCountry('Huda TV', 'EG').country, 'Égypte');
  assert.equal(classifyCountry('Madani Channel English', 'PK').country, 'Pakistan');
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
    streamUrl: `https://example.org/${id}.m3u8`,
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

test('Fire TV D-pad router steps 1-by-1 without skipping channels, decodes Base64/plain EPG safely, and detects TV UAs', () => {
  const counts = { nav: 7, groups: 5, channels: 10, player: 5 };

  // Channel list stepping never skips a row
  assert.deepEqual(
    computeTvDpadTransition({ zone: 'channels', index: 0 }, 'down', counts, 0),
    { zone: 'channels', index: 1 }
  );
  assert.deepEqual(
    computeTvDpadTransition({ zone: 'channels', index: 1 }, 'down', counts, 1),
    { zone: 'channels', index: 2 }
  );
  assert.deepEqual(
    computeTvDpadTransition({ zone: 'channels', index: 9 }, 'down', counts, 9),
    { zone: 'channels', index: 9 }
  );
  assert.deepEqual(
    computeTvDpadTransition({ zone: 'channels', index: 2 }, 'up', counts, 2),
    { zone: 'channels', index: 1 }
  );

  // Up from first channel -> nav; Left from any channel -> active group
  assert.deepEqual(
    computeTvDpadTransition({ zone: 'channels', index: 0 }, 'up', counts, 0),
    { zone: 'nav', index: 0 }
  );
  assert.deepEqual(
    computeTvDpadTransition({ zone: 'channels', index: 2 }, 'left', counts, 2),
    { zone: 'groups', index: 0 }
  );

  // Vertical groups column stepping (Up/Down inside countries/categories, Right -> channels)
  assert.deepEqual(
    computeTvDpadTransition({ zone: 'groups', index: 0 }, 'down', counts, 3),
    { zone: 'groups', index: 1 }
  );
  assert.deepEqual(
    computeTvDpadTransition({ zone: 'groups', index: 2 }, 'up', counts, 3),
    { zone: 'groups', index: 1 }
  );
  assert.deepEqual(
    computeTvDpadTransition({ zone: 'groups', index: 0 }, 'up', counts, 3),
    { zone: 'nav', index: 0 }
  );
  assert.deepEqual(
    computeTvDpadTransition({ zone: 'groups', index: 1 }, 'right', counts, 4),
    { zone: 'channels', index: 4 }
  );

  // Right from channel -> player dock; Left from player dock 0 -> returns to active channel
  assert.deepEqual(
    computeTvDpadTransition({ zone: 'channels', index: 4 }, 'right', counts, 4),
    { zone: 'player', index: 0 }
  );
  assert.deepEqual(
    computeTvDpadTransition({ zone: 'player', index: 0 }, 'right', counts, 4),
    { zone: 'player', index: 1 }
  );
  assert.deepEqual(
    computeTvDpadTransition({ zone: 'player', index: 1 }, 'left', counts, 4),
    { zone: 'player', index: 0 }
  );
  assert.deepEqual(
    computeTvDpadTransition({ zone: 'player', index: 0 }, 'left', counts, 4),
    { zone: 'channels', index: 4 }
  );

  // Down from nav -> groups
  assert.deepEqual(
    computeTvDpadTransition({ zone: 'nav', index: 2 }, 'down', counts, 4),
    { zone: 'groups', index: 0 }
  );

  // Safe Base64-or-plain UTF-8 EPG decoding
  assert.equal(decodeBase64OrPlain(Buffer.from('Journal de 20h', 'utf8').toString('base64')), 'Journal de 20h');
  assert.equal(decodeBase64OrPlain(Buffer.from('Édition Spéciale Sénégal', 'utf8').toString('base64')), 'Édition Spéciale Sénégal');
  assert.equal(decodeBase64OrPlain('Match en direct : PSG vs OM'), 'Match en direct : PSG vs OM');
  assert.equal(decodeBase64OrPlain('News'), 'News');
  assert.equal(decodeBase64OrPlain('%%%invalid-base64%%%'), '%%%invalid-base64%%%');
  assert.equal(decodeBase64OrPlain(null), '');

  // TV device detection
  assert.equal(detectTvDevice('Mozilla/5.0 (Linux; Android 9; AFTMM Build/NS6296) AppleWebKit/537.36'), true);
  assert.equal(detectTvDevice('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Silk/120.2'), true);
  assert.equal(detectTvDevice('Mozilla/5.0 (Linux; Android 11; SHIELD Android TV)'), true);
  assert.equal(detectTvDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0.0.0'), false);
});

test('Country sorting, country aggregation, TV filtering, and mode-zone D-pad navigation work deterministically', () => {
  const mk = (id: string, name: string, country: string, countryCode: string, category: SportsChannel['category'], number: number): SportsChannel => ({
    id,
    number,
    name,
    shortCode: id.slice(0, 3).toUpperCase(),
    country,
    countryCode,
    category,
    streamUrl: `https://example.org/${id}.m3u8`,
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

  const sample = [
    mk('int-1', 'Rally TV', 'International', 'INT', 'Sport', 1),
    mk('sn-2', 'Seneweb TV', 'Sénégal', 'SN', 'Actualités', 2),
    mk('fr-1', 'BFM TV', 'France', 'FR', 'Actualités', 3),
    mk('sn-1', 'A2i TV', 'Sénégal', 'SN', 'Divertissement', 4),
    mk('ca-1', 'ICI RDI', 'Canada', 'CA', 'Actualités', 5),
  ];

  // Countries sorted alphabetically in French with International always last
  const countries = extractChannelCountries(sample);
  assert.deepEqual(
    countries.map((c) => `${c.country}:${c.count}`),
    ['Canada:1', 'France:1', 'Sénégal:2', 'International:1']
  );

  // Channels sorted by country then by name within each country
  const sorted = sortChannelsByCountry(sample);
  assert.deepEqual(
    sorted.map((c) => c.id),
    ['ca-1', 'fr-1', 'sn-1', 'sn-2', 'int-1']
  );

  // Filter strictly by country in country browse mode
  const senegalOnly = filterChannelsForTv(sample, {
    browseMode: 'country',
    selectedCountry: 'Sénégal',
    selectedCategory: 'Tous',
    selectedGroup: 'Tous',
    hasProviderGroups: false,
  });
  assert.deepEqual(
    senegalOnly.map((c) => c.id),
    ['sn-1', 'sn-2']
  );

  // Category mode keeps results sorted by country
  const newsOnly = filterChannelsForTv(sample, {
    browseMode: 'category',
    selectedCountry: 'Sénégal',
    selectedCategory: 'Actualités',
    selectedGroup: 'Tous',
    hasProviderGroups: false,
  });
  assert.deepEqual(
    newsOnly.map((c) => c.id),
    ['ca-1', 'fr-1', 'sn-2']
  );

  // Vertical 3-column D-pad routing with mode zone and active country index preserved
  const countsWithMode = { nav: 6, mode: 2, groups: 8, channels: 10, player: 5 };
  assert.deepEqual(
    computeTvDpadTransition({ zone: 'nav', index: 0 }, 'down', countsWithMode, 2, 3),
    { zone: 'mode', index: 0 }
  );
  assert.deepEqual(
    computeTvDpadTransition({ zone: 'mode', index: 0 }, 'right', countsWithMode, 2, 3),
    { zone: 'mode', index: 1 }
  );
  assert.deepEqual(
    computeTvDpadTransition({ zone: 'mode', index: 1 }, 'right', countsWithMode, 2, 3),
    { zone: 'channels', index: 2 }
  );
  assert.deepEqual(
    computeTvDpadTransition({ zone: 'mode', index: 1 }, 'down', countsWithMode, 2, 3),
    { zone: 'groups', index: 3 }
  );
  assert.deepEqual(
    computeTvDpadTransition({ zone: 'groups', index: 0 }, 'up', countsWithMode, 2, 3),
    { zone: 'mode', index: 0 }
  );
  assert.deepEqual(
    computeTvDpadTransition({ zone: 'groups', index: 3 }, 'down', countsWithMode, 2, 3),
    { zone: 'groups', index: 4 }
  );
  assert.deepEqual(
    computeTvDpadTransition({ zone: 'groups', index: 3 }, 'right', countsWithMode, 2, 3),
    { zone: 'channels', index: 2 }
  );
  assert.deepEqual(
    computeTvDpadTransition({ zone: 'channels', index: 5 }, 'left', countsWithMode, 5, 3),
    { zone: 'groups', index: 3 }
  );
});

test('Player control helpers handle VOD & live DVR seek clamping, speed, aspect, quality, sleep timer, and timecodes', () => {
  // Finite VOD seek clamping
  assert.equal(computeSeekTarget(30, 15, 120), 45);
  assert.equal(computeSeekTarget(115, 15, 120), 120);
  assert.equal(computeSeekTarget(5, -15, 120), 0);

  // Live HLS seekable DVR window (duration = Infinity)
  assert.equal(computeSeekTarget(50, -15, Number.POSITIVE_INFINITY, { start: 10, end: 60 }), 35);
  assert.equal(computeSeekTarget(12, -15, Number.POSITIVE_INFINITY, { start: 10, end: 60 }), 10);
  assert.equal(computeSeekTarget(55, 15, Number.POSITIVE_INFINITY, { start: 10, end: 60 }), 60);
  assert.equal(computeSeekTarget(55, 15, Number.POSITIVE_INFINITY, null), null);

  // Aspect mode cycling
  assert.equal(cycleAspectMode('contain'), 'cover');
  assert.equal(cycleAspectMode('cover'), 'fill');
  assert.equal(cycleAspectMode('fill'), 'contain');
  assert.equal(formatAspectLabel('contain'), '16:9');
  assert.equal(formatAspectLabel('cover'), 'ZOOM');
  assert.equal(formatAspectLabel('fill'), 'FULL');

  // Speed cycling
  assert.equal(cyclePlaybackRate(1), 1.25);
  assert.equal(cyclePlaybackRate(1.25), 1.5);
  assert.equal(cyclePlaybackRate(2), 0.75);
  assert.equal(cyclePlaybackRate(0.75), 1);

  // Sleep timer cycling
  assert.equal(cycleSleepTimer(0), 15);
  assert.equal(cycleSleepTimer(15), 30);
  assert.equal(cycleSleepTimer(90), 0);

  // Quality level cycling
  const levels = [
    { index: 0, label: '720p' },
    { index: 1, label: '1080p' },
  ];
  assert.equal(cycleQualityLevel(-1, levels), 0);
  assert.equal(cycleQualityLevel(0, levels), 1);
  assert.equal(cycleQualityLevel(1, levels), -1);
  assert.equal(cycleQualityLevel(-1, []), -1);

  // Timecode formatting
  assert.equal(formatPlayerTime(65), '01:05');
  assert.equal(formatPlayerTime(3665), '1:01:05');
  assert.equal(formatPlayerTime(-5), '00:00');
});

test('Channel deduplication collapses French quality/prefix/backup duplicates while preserving distinct channels', () => {
  assert.equal(buildChannelDedupeKey('FR| TF1 4K', 'France'), 'tf1::france');
  assert.equal(buildChannelDedupeKey('|FR| VIP - TF1 FHD', 'France'), 'tf1::france');
  assert.equal(buildChannelDedupeKey('TF1 HD (Backup 2)', 'France'), 'tf1::france');
  assert.equal(buildChannelDedupeKey('France 24 Français', 'France'), 'france 24::france');
  assert.equal(buildChannelDedupeKey('FR - France 24 (1080p)', 'France'), 'france 24::france');
  assert.equal(buildChannelDedupeKey('FR| BFMTV FHD', 'France'), 'bfm tv::france');
  assert.equal(buildChannelDedupeKey('BFM TV', 'France'), 'bfm tv::france');
  assert.equal(buildChannelDedupeKey('BFM Business', 'France'), 'bfm business::france');
  assert.equal(buildChannelDedupeKey('France 2 FHD', 'France'), 'france 2::france');
  assert.equal(buildChannelDedupeKey('France 3 FHD', 'France'), 'france 3::france');
  assert.equal(buildChannelDedupeKey('FR| CANAL+ FHD', 'France'), 'canal+::france');
  assert.equal(buildChannelDedupeKey('FR| Canal Plus SD', 'France'), 'canal+::france');
  assert.equal(buildChannelDedupeKey('FR| CANAL+ FOOT HD', 'France'), 'canal+ foot::france');
  assert.equal(buildChannelDedupeKey('beIN Sports 1 HD', 'France'), 'bein sports 1::france');
  assert.equal(buildChannelDedupeKey('beIN Sports 2 HD', 'France'), 'bein sports 2::france');

  const mk = (
    id: string,
    name: string,
    country: string,
    quality: SportsChannel['quality'],
    streamUrl: string,
    sourceId = 'xtream-1'
  ): SportsChannel => ({
    id,
    name,
    shortCode: 'TV',
    country,
    countryCode: country === 'France' ? 'FR' : 'PT',
    category: 'Divertissement',
    streamUrl,
    backdropKey: 'football',
    quality,
    language: 'Français',
    isFreePublic: false,
    catchupDays: 0,
    sourceId,
    sourceName: 'Test',
    status: sourceId === 'builtin' ? 'verified' : 'untested',
    description: '',
  });

  const input: SportsChannel[] = [
    mk('tf1-sd', 'FR| TF1 SD', 'France', 'HD', 'https://srv/1.m3u8'),
    mk('tf1-4k', 'FR| TF1 4K', 'France', '4K', 'https://srv/2.m3u8'),
    mk('tf1-bkp', 'FR| TF1 FHD BACKUP', 'France', '1080p', 'https://srv/3.m3u8'),
    mk('f2-hd', 'FR| France 2 HD', 'France', '720p', 'https://srv/4.m3u8'),
    mk('f3-hd', 'FR| France 3 HD', 'France', '720p', 'https://srv/5.m3u8'),
    mk('bfm-imp', 'FR| BFMTV (720p)', 'France', '720p', 'https://srv/6.m3u8', 'iptv-org-fr'),
    mk('bfm-builtin', 'BFM TV', 'France', 'HD', 'https://official/bfm.m3u8', 'builtin'),
    mk('bfm-biz', 'BFM Business', 'France', 'HD', 'https://official/bfmbiz.m3u8', 'builtin'),
    mk('eur-fr', 'Euronews Français', 'France', '720p', 'https://official/eur-fr.m3u8', 'builtin'),
    mk('eur-pt', 'Euronews Português', 'Portugal', '720p', 'https://official/eur-pt.m3u8', 'builtin'),
  ];

  const deduped = deduplicateChannels(input);
  assert.equal(deduped.length, 7);
  assert.equal(deduped[0].id, 'tf1-4k');
  assert.equal(deduped.some((c) => c.id === 'f2-hd'), true);
  assert.equal(deduped.some((c) => c.id === 'f3-hd'), true);
  assert.equal(deduped.some((c) => c.id === 'bfm-builtin'), true);
  assert.equal(deduped.some((c) => c.id === 'bfm-imp'), false);
  assert.equal(deduped.some((c) => c.id === 'bfm-biz'), true);
  assert.equal(deduped.some((c) => c.id === 'eur-fr'), true);
  assert.equal(deduped.some((c) => c.id === 'eur-pt'), true);

  // IPTV-Org @SD/@HD tvgId & cross-country International duplicates collapse cleanly
  const iptvOrgInput: SportsChannel[] = [
    { ...mk('2m-sd', '2M Monde (360p)', 'Maroc', 'HD', 'https://srv/2m-sd.m3u8', 'iptv-org-fra'), tvgId: '2MMonde.ma@SD' },
    { ...mk('2m-hd', '2M Monde HD (540p)', 'Maroc', '1080p', 'https://srv/2m-hd.m3u8', 'iptv-org-fra'), tvgId: '2MMonde.ma@HD' },
    { ...mk('2m-p1', '2M Monde +1 (1080p)', 'Maroc', '1080p', 'https://srv/2m-p1.m3u8', 'iptv-org-fra'), tvgId: '2MMonde.ma@Plus1' },
    { ...mk('golazo-builtin', 'CBS Sports Golazo Network', 'États-Unis', '1080p', 'https://official/golazo.m3u8', 'builtin'), tvgId: 'CBSSportsGolazoNetwork.us' },
    { ...mk('golazo-int', 'CBS Sports Golazo Network (720p)', 'International', '720p', 'https://mirror/golazo.m3u8', 'iptv-org-sports'), tvgId: 'CBSSportsGolazoNetwork.us@SD' },
  ];
  const dedupedIptvOrg = deduplicateChannels(iptvOrgInput);
  assert.equal(dedupedIptvOrg.length, 3);
  assert.equal(dedupedIptvOrg.some((c) => c.id === '2m-hd'), true);
  assert.equal(dedupedIptvOrg.some((c) => c.id === '2m-sd'), false);
  assert.equal(dedupedIptvOrg.some((c) => c.id === '2m-p1'), true);
  assert.equal(dedupedIptvOrg.some((c) => c.id === 'golazo-builtin'), true);
  assert.equal(dedupedIptvOrg.some((c) => c.id === 'golazo-int'), false);

  // Spacing variants (TV5 Monde Info vs TV5Monde Info) and Pluto TV tags collapse cleanly,
  // while distinct "+" channels (EbS vs EbS+) stay separate.
  const spacingInput: SportsChannel[] = [
    mk('tv5-a', 'TV5 Monde Info', 'France', '1080p', 'https://srv/tv5a.m3u8', 'builtin'),
    mk('tv5-b', 'TV5Monde Info', 'France', '720p', 'https://srv/tv5b.m3u8', 'iptv-org-fra'),
    mk('cw-a', 'Ciné Western France', 'France', '1080p', 'https://srv/cwa.m3u8', 'builtin'),
    mk('cw-b', 'Cine Western by Pluto TV', 'France', '720p', 'https://srv/cwb.m3u8', 'iptv-org-fra'),
    mk('ebs-1', 'EbS', 'Belgique', '1080p', 'https://srv/ebs1.m3u8', 'iptv-org-fra'),
    mk('ebs-2', 'EbS+', 'Belgique', '1080p', 'https://srv/ebs2.m3u8', 'iptv-org-fra'),
  ];
  const dedupedSpacing = deduplicateChannels(spacingInput);
  assert.equal(dedupedSpacing.length, 4);
  assert.equal(dedupedSpacing.some((c) => c.id === 'tv5-a'), true);
  assert.equal(dedupedSpacing.some((c) => c.id === 'cw-a'), true);
  assert.equal(dedupedSpacing.some((c) => c.id === 'ebs-1'), true);
  assert.equal(dedupedSpacing.some((c) => c.id === 'ebs-2'), true);

  // Authoritative ISO country from tvg-id prevents RTS 1 (CH) landing in Sénégal or Canal+ SK landing in France
  const isoM3u = `#EXTM3U
#EXTINF:-1 tvg-id="RTS1.ch@SD" group-title="General",RTS 1 (Switzerland)
https://example.com/rts1-ch.m3u8
#EXTINF:-1 tvg-id="CanalPlusSport2.sk@SD" group-title="Sports",Canal+ Sport 2 SK
https://example.com/canal-sk.m3u8
#EXTINF:-1 tvg-id="5Gold.il@SD" group-title="Sports",5Gold (1080p)
https://example.com/5gold.m3u8`;
  const isoParsed = parseM3uPlaylist(isoM3u, { sourceId: 'iptv-org-test', sourceName: 'Test' });
  assert.equal(isoParsed.find((c) => c.name.includes('RTS 1'))?.country, 'Suisse');
  assert.equal(isoParsed.find((c) => c.name.includes('Canal+ Sport 2'))?.country, 'Slovaquie');
  assert.equal(isoParsed.find((c) => c.name.includes('5Gold'))?.country, 'Israël');
});

test('Live TV search filters accent-insensitively across catalog and parseXtreamUrlCredentials extracts host/user/pass', () => {
  const sample: SportsChannel[] = [
    {
      id: 'bfm-tv',
      number: 101,
      name: 'BFM TV',
      shortCode: 'BFM',
      country: 'France',
      countryCode: 'FR',
      category: 'Actualités',
      streamUrl: 'https://srv/bfm.m3u8',
      backdropKey: 'football',
      quality: 'HD',
      language: 'Français',
      isFreePublic: true,
      catchupDays: 0,
      sourceId: 'builtin',
      sourceName: 'Catalogue',
      status: 'verified',
      description: '',
    },
    {
      id: 'a2i-sn',
      number: 40,
      name: 'A2i TV Sénégal',
      shortCode: 'A2I',
      country: 'Sénégal',
      countryCode: 'SN',
      category: 'Divertissement',
      streamUrl: 'https://srv/a2i.m3u8',
      backdropKey: 'football',
      quality: '1080p',
      language: 'Français',
      isFreePublic: true,
      catchupDays: 0,
      sourceId: 'builtin',
      sourceName: 'Catalogue',
      status: 'verified',
      description: '',
    },
    {
      id: 'quran-sa',
      number: 144,
      name: 'Saudi Quran TV (La Mecque)',
      shortCode: 'QRN',
      country: 'Arabie Saoudite',
      countryCode: 'SA',
      category: 'Islamique',
      streamUrl: 'https://srv/quran.m3u8',
      backdropKey: 'football',
      quality: '1080p',
      language: 'Arabe',
      isFreePublic: true,
      catchupDays: 0,
      sourceId: 'builtin',
      sourceName: 'Catalogue',
      status: 'verified',
      description: '',
    },
  ];

  // Searching ignores the selected country tab and matches accents + multi-tokens
  const bySenegalNoAccent = filterChannelsForTv(sample, {
    browseMode: 'country',
    selectedCountry: 'France',
    selectedCategory: 'Tous',
    selectedGroup: 'Tous',
    hasProviderGroups: false,
    searchQuery: 'senegal',
  });
  assert.deepEqual(
    bySenegalNoAccent.map((c) => c.id),
    ['a2i-sn']
  );

  const byMultiToken = filterChannelsForTv(sample, {
    browseMode: 'country',
    selectedCountry: 'France',
    selectedCategory: 'Tous',
    selectedGroup: 'Tous',
    hasProviderGroups: false,
    searchQuery: 'quran mecque',
  });
  assert.deepEqual(
    byMultiToken.map((c) => c.id),
    ['quran-sa']
  );

  // Xtream M3U URL credential extraction
  const parsedM3u = parseXtreamUrlCredentials(
    'http://iptv.xalam-host.example:8080/get.php?username=moussa42&password=Secret99!&type=m3u_plus&output=ts'
  );
  assert.deepEqual(parsedM3u, {
    serverUrl: 'http://iptv.xalam-host.example:8080',
    username: 'moussa42',
    password: 'Secret99!',
  });

  const parsedApi = parseXtreamUrlCredentials(
    'https://portal.example.org/player_api.php?username=user1&password=pw1'
  );
  assert.deepEqual(parsedApi, {
    serverUrl: 'https://portal.example.org',
    username: 'user1',
    password: 'pw1',
  });

  assert.equal(parseXtreamUrlCredentials('http://portal.example.org:8080'), null);
  assert.equal(parseXtreamUrlCredentials('not a url'), null);
});

test('iptv-org regional feed tags (@FR, @France) override parent TLD while @SD/@HD stay ignored', () => {
  assert.deepEqual(
    classifyCountry('Cine 666 by Pluto TV', undefined, undefined, 'Cine666byPlutoTV.de@FR'),
    { country: 'France', code: 'FR' }
  );
  assert.deepEqual(
    classifyCountry('Pluto TV Action', undefined, undefined, 'PlutoTVAction.us@France'),
    { country: 'France', code: 'FR' }
  );
  // @SD must NEVER resolve to Sudan (SD) — must fall back to .ch (Switzerland)
  assert.deepEqual(
    classifyCountry('RTS 1', undefined, undefined, 'RTS1.ch@SD'),
    { country: 'Suisse', code: 'CH' }
  );
});
