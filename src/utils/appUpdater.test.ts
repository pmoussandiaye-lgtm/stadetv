import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareSemver,
  formatApkSizeMb,
  isRemoteVersionNewer,
  isSafeGithubApkUrl,
  normalizeGithubRepoInput,
  parseGithubReleasePayload,
} from './appUpdater';

test('normalizeGithubRepoInput accepts valid owner/repo and GitHub URLs while blocking unsafe inputs', () => {
  assert.equal(normalizeGithubRepoInput('moussa/xalam-pro'), 'moussa/xalam-pro');
  assert.equal(normalizeGithubRepoInput('https://github.com/moussa/xalam-pro.git'), 'moussa/xalam-pro');
  assert.equal(normalizeGithubRepoInput('https://github.com/moussa/xalam-pro/releases/latest'), 'moussa/xalam-pro');
  assert.equal(normalizeGithubRepoInput('github.com/team_1/Xalam.TV/'), 'team_1/Xalam.TV');

  assert.equal(normalizeGithubRepoInput(''), null);
  assert.equal(normalizeGithubRepoInput('only-one-segment'), null);
  assert.equal(normalizeGithubRepoInput('../etc/passwd'), null);
  assert.equal(normalizeGithubRepoInput('https://evil.example/owner/repo'), null);
  assert.equal(normalizeGithubRepoInput('owner/repo?foo=bar'), 'owner/repo');
});

test('isSafeGithubApkUrl enforces HTTPS and strict GitHub host allowlist', () => {
  assert.equal(
    isSafeGithubApkUrl('https://github.com/moussa/xalam-pro/releases/latest/download/Xalam-Pro-FireTV.apk'),
    true
  );
  assert.equal(
    isSafeGithubApkUrl('https://objects.githubusercontent.com/github-production-release-asset/xalam.apk'),
    true
  );
  assert.equal(
    isSafeGithubApkUrl('https://release-assets.githubusercontent.com/xalam.apk'),
    true
  );

  assert.equal(isSafeGithubApkUrl('http://github.com/moussa/xalam-pro/releases/latest/download/a.apk'), false);
  assert.equal(isSafeGithubApkUrl('https://evil.com/Xalam-Pro-FireTV.apk'), false);
  assert.equal(isSafeGithubApkUrl('javascript:alert(1)'), false);
  assert.equal(isSafeGithubApkUrl('file:///sdcard/app.apk'), false);
  assert.equal(isSafeGithubApkUrl('https://user:pass@github.com/a/b.apk'), false);
});

test('compareSemver and isRemoteVersionNewer accurately detect newer APK builds', () => {
  assert.equal(compareSemver('2.15.0', '2.4.0'), 1);
  assert.equal(compareSemver('v2.4.0', '2.4.0'), 0);
  assert.equal(compareSemver('2.3.9', '2.4.0'), -1);

  const installed = {
    appId: 'com.stadetv.pro',
    versionCode: 29976000,
    versionName: '2.10.0',
    builtAt: '2026-12-29T10:00:00Z',
  };

  const newerByCode = {
    repo: 'moussa/xalam-pro',
    versionCode: 29976900,
    versionName: '2.11.0',
    apkUrl: 'https://github.com/moussa/xalam-pro/releases/latest/download/Xalam-Pro-FireTV.apk',
    releaseUrl: 'https://github.com/moussa/xalam-pro/releases/tag/latest',
  };
  assert.equal(isRemoteVersionNewer(installed, newerByCode), true);

  const sameVersion = { ...newerByCode, versionCode: 29976000, versionName: '2.10.0' };
  assert.equal(isRemoteVersionNewer(installed, sameVersion), false);

  const olderByCode = { ...newerByCode, versionCode: 29975000, versionName: '2.9.0' };
  assert.equal(isRemoteVersionNewer(installed, olderByCode), false);

  // Legacy APK (versionCode = 1) vs new persistent-version build
  assert.equal(
    isRemoteVersionNewer(
      { appId: 'com.stadetv.pro', versionCode: 1, versionName: '1.0' },
      newerByCode
    ),
    true
  );
});

test('parseGithubReleasePayload merges release assets with xalam-update.json metadata safely', () => {
  const parsed = parseGithubReleasePayload(
    'moussa/xalam-pro',
    {
      tag_name: 'latest',
      html_url: 'https://github.com/moussa/xalam-pro/releases/tag/latest',
      published_at: '2026-12-30T14:00:00Z',
      assets: [
        {
          name: 'Xalam-Pro-FireTV.apk',
          browser_download_url:
            'https://github.com/moussa/xalam-pro/releases/download/latest/Xalam-Pro-FireTV.apk',
          size: 18_500_000,
          updated_at: '2026-12-30T14:05:00Z',
        },
      ],
    },
    {
      versionCode: 29976950,
      versionName: '2.14.0',
      sha256: 'a'.repeat(64),
      notes: 'Mise à jour directe sur TV sans désinstaller.',
    }
  );

  assert.ok(parsed);
  assert.equal(parsed.versionCode, 29976950);
  assert.equal(parsed.versionName, '2.14.0');
  assert.equal(parsed.sha256, 'a'.repeat(64));
  assert.equal(formatApkSizeMb(parsed.fileSizeBytes), '17.6 Mo');

  // Rejects releases with non-GitHub APK URLs
  const blocked = parseGithubReleasePayload(
    'moussa/xalam-pro',
    {
      tag_name: 'latest',
      assets: [
        {
          name: 'Xalam-Pro-FireTV.apk',
          browser_download_url: 'https://malicious.example/xalam.apk',
        },
      ],
    },
    null
  );
  assert.equal(blocked, null);
});
