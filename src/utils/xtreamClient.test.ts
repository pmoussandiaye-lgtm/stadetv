import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_XTREAM_USER_AGENT,
  XTREAM_UA_PRESETS,
  buildProtocolFallbackUrls,
  executeWithXtreamAnti403,
  getPreferredXtreamUserAgent,
} from './xtreamClient';
import { normalizeXtreamBaseUrl } from './m3uParser';

test('normalizeXtreamBaseUrl cleans player_api.php, get.php, /c/ and trailing slashes cleanly', () => {
  assert.equal(normalizeXtreamBaseUrl('http://tv.example.com:8080/'), 'http://tv.example.com:8080');
  assert.equal(
    normalizeXtreamBaseUrl('http://tv.example.com:8080/player_api.php?username=a&password=b'),
    'http://tv.example.com:8080'
  );
  assert.equal(
    normalizeXtreamBaseUrl('https://tv.example.com/get.php?username=a&password=b&type=m3u_plus'),
    'https://tv.example.com'
  );
  assert.equal(normalizeXtreamBaseUrl('tv.example.com:2095/c/'), 'http://tv.example.com:2095');
  assert.equal(normalizeXtreamBaseUrl('  tv.example.com:8080  '), 'http://tv.example.com:8080');
});

test('executeWithXtreamAnti403 rotates User-Agent on HTTP 403 and remembers working UA for host', async () => {
  const seenUas: string[] = [];
  const url = 'http://strict-panel.example:8080/player_api.php?username=u&password=p';

  const result = await executeWithXtreamAnti403(url, async (_targetUrl, headers) => {
    seenUas.push(headers['User-Agent']);
    // Simulate panel blocking IPTVSmartersPro (403) and accepting TiviMate (200)
    if (headers['User-Agent'] === XTREAM_UA_PRESETS.tivimate.userAgent) {
      return { status: 200, data: { user_info: { auth: 1 } } };
    }
    return { status: 403, data: 'Forbidden' };
  });

  assert.equal(result.response.status, 200);
  assert.equal(result.usedUserAgent, XTREAM_UA_PRESETS.tivimate.userAgent);
  assert.deepEqual(seenUas, [
    DEFAULT_XTREAM_USER_AGENT,
    XTREAM_UA_PRESETS.tivimate.userAgent,
  ]);

  // Subsequent lookup remembers TiviMate for that host immediately
  assert.equal(getPreferredXtreamUserAgent(url, 'auto'), XTREAM_UA_PRESETS.tivimate.userAgent);
});

test('executeWithXtreamAnti403 stops immediately on HTTP 401 without useless retries', async () => {
  let attempts = 0;
  const result = await executeWithXtreamAnti403(
    'http://auth-panel.example:8080/player_api.php',
    async () => {
      attempts += 1;
      return { status: 401, data: { error: 'bad password' } };
    }
  );
  assert.equal(result.response.status, 401);
  assert.equal(attempts, 1);
});

test('buildProtocolFallbackUrls tries https fallback only for default HTTP port 80', () => {
  assert.deepEqual(buildProtocolFallbackUrls('http://panel.example/player_api.php'), [
    'http://panel.example/player_api.php',
    'https://panel.example/player_api.php',
  ]);
  assert.deepEqual(buildProtocolFallbackUrls('http://panel.example:8080/player_api.php'), [
    'http://panel.example:8080/player_api.php',
  ]);
});
