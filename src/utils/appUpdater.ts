/**
 * Pure GitHub Releases OTA update logic for Xalam Pro (Fire TV / Android TV & Web).
 * Handles repo validation, strict GitHub HTTPS allowlisting, version comparison,
 * and release payload parsing cleanly without DOM side effects.
 */

export interface InstalledAppVersion {
  appId: string;
  versionCode: number;
  versionName: string;
  builtAt?: string;
  githubRepo?: string;
}

export interface RemoteAppUpdateInfo {
  repo: string;
  versionCode: number;
  versionName: string;
  apkUrl: string;
  releaseUrl: string;
  sha256?: string;
  fileSizeBytes?: number;
  publishedAt?: string;
  notes?: string;
  tagName?: string;
}

export interface AppUpdateCheckResult {
  status: 'update_available' | 'up_to_date' | 'not_configured' | 'error';
  installed: InstalledAppVersion;
  remote?: RemoteAppUpdateInfo;
  message?: string;
  checkedAt: string;
}

export interface NativeApkUpdateStatus {
  state:
    | 'idle'
    | 'downloading'
    | 'verifying'
    | 'permission_required'
    | 'installing'
    | 'error';
  progress: number; // 0..100
  bytesDownloaded: number;
  totalBytes: number;
  versionName?: string;
  error?: string;
}

const GITHUB_REPO_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,38}\/[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/;

const ALLOWED_GITHUB_APK_HOSTS = new Set([
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com',
]);

/**
 * Returns the compile-time app version injected by Vite / GitHub Actions.
 * Inside the Android APK, native `getAppVersionJson()` overrides this with exact PackageInfo.
 */
export function getBuildTimeAppVersion(): InstalledAppVersion {
  const env =
    typeof import.meta !== 'undefined' && (import.meta as { env?: Record<string, string | undefined> }).env
      ? (import.meta as { env: Record<string, string | undefined> }).env
      : {};
  const rawCode = Number(env.VITE_APP_VERSION_CODE || 1);
  const versionCode = Number.isFinite(rawCode) && rawCode > 0 ? Math.floor(rawCode) : 1;
  const versionName = (env.VITE_APP_VERSION_NAME || '2.0.0').trim() || '2.0.0';
  const builtAt = env.VITE_APK_BUILD_DATE?.trim() || undefined;
  const githubRepo = normalizeGithubRepoInput(env.VITE_GITHUB_REPO || '') || undefined;

  return {
    appId: 'com.stadetv.pro',
    versionCode,
    versionName,
    builtAt,
    githubRepo,
  };
}

/**
 * Normalizes user input ("owner/repo", "https://github.com/owner/repo", "github.com/owner/repo.git")
 * into a strict "owner/repo" string, or returns null if invalid/unsafe.
 */
export function normalizeGithubRepoInput(raw: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  let cleaned = raw.trim();
  if (!cleaned) return null;

  // Strip full GitHub URL prefix if pasted
  cleaned = cleaned.replace(/^https?:\/\/(www\.)?github\.com\//i, '');
  cleaned = cleaned.replace(/^github\.com\//i, '');
  // Strip trailing slashes, .git, /releases, /actions, query, hash
  cleaned = cleaned.split(/[?#]/)[0] || '';
  cleaned = cleaned.replace(/\.git$/i, '');
  cleaned = cleaned.replace(/^\/+|\/+$/g, '');

  const parts = cleaned.split('/').filter(Boolean);
  if (parts.length < 2) return null;
  const candidate = `${parts[0]}/${parts[1]}`;

  if (candidate.includes('..')) return null;
  if (!GITHUB_REPO_PATTERN.test(candidate)) return null;
  return candidate;
}

/**
 * Strictly validates that an APK download URL uses HTTPS and points to an allowlisted GitHub host.
 */
export function isSafeGithubApkUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_GITHUB_APK_HOSTS.has(host)) return false;
    if (parsed.username || parsed.password) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * Compares dotted semver strings (e.g. "2.15.0" vs "2.4.0").
 * Returns > 0 if remote > installed, 0 if equal, < 0 if remote < installed.
 */
export function compareSemver(remoteVersion: string, installedVersion: string): number {
  const parse = (v: string): number[] =>
    v
      .trim()
      .replace(/^v/i, '')
      .split(/[^0-9]+/)
      .filter(Boolean)
      .slice(0, 4)
      .map((n) => Number.parseInt(n, 10) || 0);

  const a = parse(remoteVersion);
  const b = parse(installedVersion);
  const len = Math.max(a.length, b.length, 3);
  for (let i = 0; i < len; i += 1) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av !== bv) return av > bv ? 1 : -1;
  }
  return 0;
}

/**
 * Determines whether the remote GitHub release is newer than the installed APK/build.
 */
export function isRemoteVersionNewer(
  installed: InstalledAppVersion,
  remote: RemoteAppUpdateInfo
): boolean {
  // Primary authoritative check: Android integer versionCode
  if (remote.versionCode > 0 && installed.versionCode > 0) {
    if (remote.versionCode > installed.versionCode) return true;
    if (remote.versionCode < installed.versionCode) return false;
    // If equal versionCode (e.g. both 1 on legacy builds), compare semver or build timestamps
  }

  const semverDiff = compareSemver(remote.versionName, installed.versionName);
  if (semverDiff > 0) return true;
  if (semverDiff < 0) return false;

  if (remote.publishedAt && installed.builtAt) {
    const remoteMs = Date.parse(remote.publishedAt);
    const localMs = Date.parse(installed.builtAt);
    if (Number.isFinite(remoteMs) && Number.isFinite(localMs)) {
      // Require at least 2 minutes newer to avoid same-build clock skew
      return remoteMs - localMs > 120_000;
    }
  }

  return false;
}

export interface GithubReleaseApiAsset {
  name?: string;
  browser_download_url?: string;
  size?: number;
  updated_at?: string;
}

export interface GithubReleaseApiResponse {
  tag_name?: string;
  name?: string;
  html_url?: string;
  published_at?: string;
  body?: string;
  assets?: GithubReleaseApiAsset[];
}

export interface XalamUpdateManifestJson {
  appId?: string;
  versionCode?: number;
  versionName?: string;
  sha256?: string;
  apkUrl?: string;
  releaseUrl?: string;
  publishedAt?: string;
  notes?: string;
  fileSizeBytes?: number;
}

/**
 * Builds a clean RemoteAppUpdateInfo from GitHub's /releases/latest response + optional xalam-update.json manifest.
 */
export function parseGithubReleasePayload(
  repo: string,
  release: GithubReleaseApiResponse,
  manifest?: XalamUpdateManifestJson | null
): RemoteAppUpdateInfo | null {
  const safeRepo = normalizeGithubRepoInput(repo);
  if (!safeRepo) return null;

  const assets = Array.isArray(release.assets) ? release.assets : [];
  const apkAsset =
    assets.find((a) => /^xalam-pro-firetv\.apk$/i.test(a.name || '')) ||
    assets.find((a) => /\.apk$/i.test(a.name || ''));

  const candidateApkUrl =
    (manifest?.apkUrl && isSafeGithubApkUrl(manifest.apkUrl) ? manifest.apkUrl : null) ||
    (apkAsset?.browser_download_url && isSafeGithubApkUrl(apkAsset.browser_download_url)
      ? apkAsset.browser_download_url
      : null);

  if (!candidateApkUrl) return null;

  const versionCode =
    typeof manifest?.versionCode === 'number' && Number.isFinite(manifest.versionCode) && manifest.versionCode > 0
      ? Math.floor(manifest.versionCode)
      : 0;

  const versionName =
    (typeof manifest?.versionName === 'string' && manifest.versionName.trim()) ||
    (typeof release.tag_name === 'string' && release.tag_name !== 'latest' ? release.tag_name.trim() : '') ||
    (typeof release.name === 'string' && release.name.match(/v?\d+\.\d+(?:\.\d+)?/i)?.[0]) ||
    '2.0.0';

  const sha256 =
    typeof manifest?.sha256 === 'string' && /^[a-f0-9]{64}$/i.test(manifest.sha256.trim())
      ? manifest.sha256.trim().toLowerCase()
      : undefined;

  const publishedAt =
    (typeof manifest?.publishedAt === 'string' && manifest.publishedAt.trim()) ||
    apkAsset?.updated_at ||
    release.published_at ||
    undefined;

  const notes =
    (typeof manifest?.notes === 'string' && manifest.notes.trim()) ||
    (typeof release.body === 'string' && release.body.trim().slice(0, 600)) ||
    'Nouvelle version Xalam Pro disponible sur GitHub.';

  const releaseUrl =
    (manifest?.releaseUrl && isSafeGithubApkUrl(manifest.releaseUrl) ? manifest.releaseUrl : null) ||
    (release.html_url && isSafeGithubApkUrl(release.html_url)
      ? release.html_url
      : `https://github.com/${safeRepo}/releases/latest`);

  return {
    repo: safeRepo,
    versionCode,
    versionName: versionName.replace(/^v/i, ''),
    apkUrl: candidateApkUrl,
    releaseUrl,
    sha256,
    fileSizeBytes: manifest?.fileSizeBytes || apkAsset?.size || undefined,
    publishedAt,
    notes,
    tagName: release.tag_name,
  };
}

export function formatApkSizeMb(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '';
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}
