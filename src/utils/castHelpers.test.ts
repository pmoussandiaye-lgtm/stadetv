import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCastJoinUrl,
  buildCastWebSocketUrl,
  buildWatchWebSocketUrl,
  classifyCastMediaUrl,
  DEFAULT_XALAM_CLOUD_ORIGIN,
  formatCastClock,
  formatCastCodeDisplay,
  isStandaloneCapacitorOrigin,
  normalizeCastCode,
  parseCastQueryParams,
  resolveCastApiUrl,
  resolveXalamBackendOrigin,
} from './castHelpers';

test('normalizeCastCode and formatCastCodeDisplay sanitize 6-digit TV codes cleanly', () => {
  assert.equal(normalizeCastCode('482-917'), '482917');
  assert.equal(normalizeCastCode('XL 12 34 56 78'), '123456');
  assert.equal(formatCastCodeDisplay('482917'), '482 917');
  assert.equal(buildCastJoinUrl('https://xalam.app/', '482 917'), 'https://xalam.app/?cast=482917');
});

test('parseCastQueryParams extracts QR cast code and Android shared URLs', () => {
  const parsed = parseCastQueryParams('?cast=482917&shareUrl=https%3A%2F%2Fyoutu.be%2FdQw4w9WgXcQ&shareTitle=Match');
  assert.equal(parsed.castCode, '482917');
  assert.equal(parsed.sharedUrl, 'https://youtu.be/dQw4w9WgXcQ');
  assert.equal(parsed.sharedTitle, 'Match');

  const invalid = parseCastQueryParams('?cast=123');
  assert.equal(invalid.castCode, null);
});

test('classifyCastMediaUrl classifies YouTube, Vimeo, Dailymotion, Drive, HLS, NAS and blocks unsafe schemes', () => {
  const yt = classifyCastMediaUrl('https://youtu.be/dQw4w9WgXcQ?t=45');
  assert.equal(yt.valid, true);
  assert.equal(yt.mediaKind, 'embed');
  assert.equal(yt.providerLabel, 'YouTube');
  assert.ok(yt.normalizedUrl?.includes('youtube-nocookie.com/embed/dQw4w9WgXcQ'));
  assert.ok(yt.normalizedUrl?.includes('start=45'));

  const vimeo = classifyCastMediaUrl('https://vimeo.com/76979871');
  assert.equal(vimeo.valid, true);
  assert.equal(vimeo.mediaKind, 'embed');
  assert.equal(vimeo.providerLabel, 'Vimeo');

  const dm = classifyCastMediaUrl('https://www.dailymotion.com/video/x8abcde');
  assert.equal(dm.valid, true);
  assert.equal(dm.mediaKind, 'embed');
  assert.equal(dm.providerLabel, 'Dailymotion');

  const drive = classifyCastMediaUrl('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWx/view?usp=sharing');
  assert.equal(drive.valid, true);
  assert.equal(drive.mediaKind, 'embed');
  assert.equal(drive.providerLabel, 'Google Drive');

  const hls = classifyCastMediaUrl('https://live.example.com/sports/channel.m3u8');
  assert.equal(hls.valid, true);
  assert.equal(hls.mediaKind, 'hls');

  const nas = classifyCastMediaUrl('http://192.168.1.40:8096/films/dakar-2026.mp4');
  assert.equal(nas.valid, true);
  assert.equal(nas.mediaKind, 'video');
  assert.equal(nas.providerLabel, 'NAS / Réseau local');

  const localRelay = classifyCastMediaUrl('/api/cast/media/12345678-aaaa-bbbb-cccc-1234567890ab');
  assert.equal(localRelay.valid, true);
  assert.equal(localRelay.mediaKind, 'video');

  const unsafeJs = classifyCastMediaUrl('javascript:alert(1)');
  assert.equal(unsafeJs.valid, false);

  const unsafeFile = classifyCastMediaUrl('file:///sdcard/video.mp4');
  assert.equal(unsafeFile.valid, false);
});

test('formatCastClock and buildCastWebSocketUrl produce expected formats', () => {
  assert.equal(formatCastClock(75), '01:15');
  assert.equal(formatCastClock(3665), '1:01:05');
  assert.equal(
    buildCastWebSocketUrl({ protocol: 'https:', host: 'xalam.run.app' }),
    'wss://xalam.run.app/api/cast-ws'
  );
  assert.equal(
    buildCastWebSocketUrl({ protocol: 'http:', host: 'localhost:3000' }),
    'ws://localhost:3000/api/cast-ws'
  );
});

test('standalone Capacitor Fire TV origins route Cast, Watch Together, and API URLs to cloud backend', () => {
  assert.equal(isStandaloneCapacitorOrigin({ protocol: 'https:', host: 'localhost' }), true);
  assert.equal(isStandaloneCapacitorOrigin({ protocol: 'capacitor:', host: 'localhost' }), true);
  assert.equal(isStandaloneCapacitorOrigin({ protocol: 'http:', host: 'localhost:3000' }), false);
  assert.equal(isStandaloneCapacitorOrigin({ protocol: 'https:', host: 'xalam.run.app' }), false);

  assert.equal(
    resolveXalamBackendOrigin({ protocol: 'https:', host: 'localhost' }, ''),
    DEFAULT_XALAM_CLOUD_ORIGIN
  );
  assert.equal(
    buildCastWebSocketUrl({ protocol: 'https:', host: 'localhost' }, 'https://cast.xalam.tv/'),
    'wss://cast.xalam.tv/api/cast-ws'
  );
  assert.equal(
    buildWatchWebSocketUrl({ protocol: 'https:', host: 'localhost' }, 'https://cast.xalam.tv'),
    'wss://cast.xalam.tv/api/watch-ws'
  );
  assert.equal(
    resolveCastApiUrl('/api/cast/media/abc', { protocol: 'https:', host: 'localhost' }, 'https://cast.xalam.tv'),
    'https://cast.xalam.tv/api/cast/media/abc'
  );
  assert.equal(
    resolveCastApiUrl('/api/cast/media/abc', { protocol: 'http:', host: 'localhost:3000' }),
    'http://localhost:3000/api/cast/media/abc'
  );
});
