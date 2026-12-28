import type { ParentalConfig, ParentalLockTarget, SportsChannel } from '../types/iptv.ts';

const PIN_SALT = 'stadetv-pro-parental-v1:';

export function resolveChannelByZapDigits(
  channels: SportsChannel[],
  digits: string
): SportsChannel | null {
  const cleaned = digits.replace(/\D/g, '');
  if (!cleaned) return null;
  const num = Number.parseInt(cleaned, 10);
  if (!Number.isFinite(num) || num <= 0) return null;
  return channels.find((c, idx) => (c.number ?? idx + 1) === num) || null;
}

export function pushRecentChannelId(
  currentIds: string[],
  channelId: string,
  maxItems = 10
): string[] {
  if (!channelId) return currentIds;
  const filtered = currentIds.filter((id) => id !== channelId);
  return [channelId, ...filtered].slice(0, Math.max(1, maxItems));
}

export function isValidFourDigitPin(pin: string): boolean {
  return /^\d{4}$/.test(pin);
}

export async function hashParentalPin(pin: string): Promise<string> {
  if (!isValidFourDigitPin(pin)) {
    throw new Error('Le code PIN doit contenir exactement 4 chiffres.');
  }
  const data = new TextEncoder().encode(`${PIN_SALT}${pin}`);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function verifyParentalPin(pin: string, expectedHash: string): Promise<boolean> {
  if (!isValidFourDigitPin(pin) || !expectedHash) return false;
  const computed = await hashParentalPin(pin);
  if (computed.length !== expectedHash.length) return false;
  let diff = 0;
  for (let i = 0; i < computed.length; i += 1) {
    diff |= computed.charCodeAt(i) ^ expectedHash.charCodeAt(i);
  }
  return diff === 0;
}

export function isChannelParentallyLocked(
  channel: Pick<SportsChannel, 'id' | 'category'>,
  config: ParentalConfig,
  sessionUnlocked: boolean
): boolean {
  if (!config.enabled || !config.pinHash || sessionUnlocked) return false;
  if (config.lockedChannelIds.includes(channel.id)) return true;
  return config.lockedCategories.includes(channel.category);
}

export function isScopeParentallyLocked(
  scope: ParentalLockTarget,
  config: ParentalConfig,
  sessionUnlocked: boolean
): boolean {
  if (!config.enabled || !config.pinHash || sessionUnlocked) return false;
  return config.lockedCategories.includes(scope);
}

export function buildXtreamVodStreamUrl(
  creds: { serverUrl: string; username: string; password: string },
  streamId: number | string,
  containerExtension = 'mp4'
): string {
  const base = creds.serverUrl.trim().replace(/\/+$/, '');
  const normalizedBase = /^https?:\/\//i.test(base) ? base : `http://${base}`;
  const ext = (containerExtension || 'mp4').replace(/^\.+/, '');
  return `${normalizedBase}/movie/${encodeURIComponent(creds.username)}/${encodeURIComponent(creds.password)}/${encodeURIComponent(String(streamId))}.${encodeURIComponent(ext)}`;
}

export function buildXtreamSeriesEpisodeUrl(
  creds: { serverUrl: string; username: string; password: string },
  episodeId: number | string,
  containerExtension = 'mp4'
): string {
  const base = creds.serverUrl.trim().replace(/\/+$/, '');
  const normalizedBase = /^https?:\/\//i.test(base) ? base : `http://${base}`;
  const ext = (containerExtension || 'mp4').replace(/^\.+/, '');
  return `${normalizedBase}/series/${encodeURIComponent(creds.username)}/${encodeURIComponent(creds.password)}/${encodeURIComponent(String(episodeId))}.${encodeURIComponent(ext)}`;
}
