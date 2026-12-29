import test from 'node:test';
import assert from 'node:assert/strict';
import type { EpgProgram, MatchAlert, SportsChannel } from '../types/iptv';
import {
  DEFAULT_PRO_SETTINGS,
  applyEpgOffsetToPrograms,
  buildXalamBackupPayload,
  filterHiddenChannels,
  findDueProgramReminders,
  getHlsBufferConfig,
  normalizeProSettings,
  parseXalamBackupJson,
  pickInitialQualityLevel,
  pickPreferredAudioTrack,
} from './proSettings';
import { DEFAULT_WATERMARK_CONFIG } from './channelBranding';

test('getHlsBufferConfig maps fast, balanced, and stable presets accurately', () => {
  const fastLive = getHlsBufferConfig('fast', false);
  assert.equal(fastLive.lowLatencyMode, true);
  assert.equal(fastLive.maxBufferLength, 10);

  const fastReplay = getHlsBufferConfig('fast', true);
  assert.equal(fastReplay.lowLatencyMode, false);

  const stable = getHlsBufferConfig('stable', false);
  assert.equal(stable.lowLatencyMode, false);
  assert.equal(stable.maxBufferLength, 55);
  assert.equal(stable.liveSyncDurationCount, 5);
});

test('pickInitialQualityLevel and pickPreferredAudioTrack select expected stream defaults', () => {
  const levels = [
    { index: 0, height: 360 },
    { index: 1, height: 720 },
    { index: 2, height: 1080 },
    { index: 3, height: 2160 },
  ];
  assert.equal(pickInitialQualityLevel(levels, 'auto'), -1);
  assert.equal(pickInitialQualityLevel(levels, '720'), 1);
  assert.equal(pickInitialQualityLevel(levels, '1080'), 2);
  assert.equal(pickInitialQualityLevel(levels, '480'), 0);

  const tracks = [
    { id: 0, label: 'English Stereo', lang: 'en' },
    { id: 1, label: 'Français (Dolby)', lang: 'fra' },
    { id: 2, label: 'Arabic', lang: 'ar' },
  ];
  assert.equal(pickPreferredAudioTrack(tracks, 'auto'), null);
  assert.equal(pickPreferredAudioTrack(tracks, 'fr'), 1);
  assert.equal(pickPreferredAudioTrack(tracks, 'ar'), 2);
  assert.equal(pickPreferredAudioTrack(tracks, 'en'), 0);
});

test('applyEpgOffsetToPrograms shifts timestamps cleanly and findDueProgramReminders triggers within lead window', () => {
  const progs: EpgProgram[] = [
    {
      id: 'p1',
      channelId: 'ch1',
      title: 'Match',
      competition: 'Ligue 1',
      sport: 'Football',
      category: 'Sport',
      startIso: '2026-12-29T18:00:00.000Z',
      endIso: '2026-12-29T20:00:00.000Z',
      description: 'Live',
      isLiveEvent: true,
      hasReplay: false,
    },
  ];
  const shifted = applyEpgOffsetToPrograms(progs, -2);
  assert.equal(shifted[0].startIso, '2026-12-29T16:00:00.000Z');
  assert.equal(shifted[0].endIso, '2026-12-29T18:00:00.000Z');
  assert.equal(progs[0].startIso, '2026-12-29T18:00:00.000Z');

  const alerts: MatchAlert[] = [
    {
      id: 'a1',
      targetId: 'p1',
      kind: 'epg',
      title: 'Match',
      subtitle: 'Canal+ Foot',
      startTimeIso: '2026-12-29T18:00:00.000Z',
      channelId: 'ch1',
      createdAt: '2026-12-29T17:00:00.000Z',
    },
    {
      id: 'a2',
      targetId: 'p2',
      kind: 'epg',
      title: 'Later',
      subtitle: 'beIN 1',
      startTimeIso: '2026-12-29T21:00:00.000Z',
      channelId: 'ch2',
      createdAt: '2026-12-29T17:00:00.000Z',
    },
  ];

  const nowMs = new Date('2026-12-29T17:56:00.000Z').getTime();
  const due = findDueProgramReminders(alerts, nowMs, new Set(), 5);
  assert.deepEqual(
    due.map((a) => a.id),
    ['a1']
  );

  const dueAfterFired = findDueProgramReminders(alerts, nowMs, new Set(['a1']), 5);
  assert.equal(dueAfterFired.length, 0);
});

test('filterHiddenChannels hides selected countries/groups and backup JSON round-trips cleanly', () => {
  const ch = (id: string, country: string, groupTitle?: string): SportsChannel => ({
    id,
    name: id,
    shortCode: 'TV',
    country,
    countryCode: 'FR',
    category: 'Sport',
    groupTitle,
    streamUrl: `https://example.org/${id}.m3u8`,
    backdropKey: 'football',
    quality: '1080p',
    language: 'Français',
    isFreePublic: true,
    catchupDays: 0,
    sourceId: 'builtin',
    sourceName: 'Test',
    status: 'verified',
    description: '',
  });

  const filtered = filterHiddenChannels(
    [ch('c1', 'France', 'VIP'), ch('c2', 'Allemagne', 'DE'), ch('c3', 'Sénégal', 'SN')],
    { hiddenCountries: ['Allemagne'], hiddenGroups: ['VIP'] }
  );
  assert.deepEqual(
    filtered.map((c) => c.id),
    ['c3']
  );

  const backup = buildXalamBackupPayload({
    settings: normalizeProSettings({
      bufferPreset: 'stable',
      epgOffsetHours: 1.5,
      hiddenCountries: ['Allemagne'],
      showStreamStatsOsd: true,
    }),
    watermark: DEFAULT_WATERMARK_CONFIG,
    parental: { enabled: false, pinHash: '', lockedCategories: [], lockedChannelIds: [] },
    favoriteFolders: [],
    sources: [],
    customChannels: [],
    recentChannelIds: ['c3'],
    alerts: [],
  });

  const parsed = parseXalamBackupJson(JSON.stringify(backup));
  assert.equal(parsed.valid, true);
  assert.equal(parsed.payload?.settings.bufferPreset, 'stable');
  assert.equal(parsed.payload?.settings.epgOffsetHours, 1.5);
  assert.deepEqual(parsed.payload?.settings.hiddenCountries, ['Allemagne']);

  const bad = parseXalamBackupJson('{"not":"xalam"}');
  assert.equal(bad.valid, false);
  assert.equal(normalizeProSettings(null).bufferPreset, DEFAULT_PRO_SETTINGS.bufferPreset);
});

test('themePreset, APK hardware decoder, DVR storage settings, and bridge formatters normalize safely', async () => {
  const {
    formatDvrBytes,
    formatDvrDuration,
    getNativeCapabilities,
    sanitizeDvrFilename,
  } = await import('./nativeAndroidBridge');

  const normalized = normalizeProSettings({
    themePreset: 'cinema',
    decoderMode: 'apk_exoplayer',
    hardwareDecode: true,
    dvrStorageTarget: 'usb',
    dvrCustomPath: '  /storage/USB0/DVR  ',
    dvrMaxMinutes: 999,
  });
  assert.equal(normalized.themePreset, 'cinema');
  assert.equal(normalized.decoderMode, 'apk_exoplayer');
  assert.equal(normalized.dvrStorageTarget, 'usb');
  assert.equal(normalized.dvrCustomPath, '/storage/USB0/DVR');
  assert.equal(normalized.dvrMaxMinutes, 360);

  const fallback = normalizeProSettings({
    themePreset: 'invalid_palette',
    decoderMode: 'unknown',
    dvrStorageTarget: 'floppy',
    dvrMaxMinutes: 2,
  });
  assert.equal(fallback.themePreset, 'obsidian');
  assert.equal(fallback.decoderMode, 'web_hls');
  assert.equal(fallback.dvrStorageTarget, 'internal');
  assert.equal(fallback.dvrMaxMinutes, 15);

  const caps = getNativeCapabilities();
  assert.equal(caps.isApk, false);
  assert.equal(formatDvrBytes(0), '0 Mo');
  assert.equal(formatDvrBytes(5 * 1024 * 1024), '5.0 Mo');
  assert.equal(formatDvrBytes(2.5 * 1024 * 1024 * 1024), '2.50 Go');
  assert.equal(formatDvrDuration(65), '01:05');
  assert.equal(formatDvrDuration(3661), '01:01:01');
  const fname = sanitizeDvrFilename('Canal+ Foot (FR) Édition!', new Date(2026, 11, 29, 20, 5, 9));
  assert.equal(fname, 'XalamDVR_Canal_Foot_FR_Edition_20261229_200509');
});

test('promoApps provides Semetrique, Olio, Ovalko defaults and blocks unsafe promo URLs', async () => {
  const {
    DEFAULT_PROMO_SHOWCASE,
    getPromoMonogram,
    isSafePromoUrl,
    normalizePromoShowcase,
  } = await import('./promoApps');

  assert.deepEqual(
    DEFAULT_PROMO_SHOWCASE.apps.map((a) => a.name),
    ['Semetrique', 'Olio', 'Ovalko']
  );
  assert.equal(getPromoMonogram('Semetrique'), 'SE');
  assert.equal(getPromoMonogram('Olio Pro'), 'OP');
  assert.equal(isSafePromoUrl('https://semetrique.com'), true);
  assert.equal(isSafePromoUrl('javascript:alert(1)'), false);

  const normalized = normalizePromoShowcase({
    enabled: true,
    sectionTitle: 'Mes Applications',
    apps: [
      { id: 'semetrique', name: 'Semetrique', url: 'https://semetrique.app', accentColor: '#2563EB', enabled: true },
      { id: 'bad', name: 'Evil', url: 'javascript:void(0)', accentColor: 'not-a-hex', enabled: true },
    ],
  });
  assert.equal(normalized.apps[0].url, 'https://semetrique.app');
  assert.equal(normalized.apps[1].url, '');
  assert.match(normalized.apps[1].accentColor, /^#[0-9a-fA-F]{6}$/);
});


