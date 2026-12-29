export type TvZone = 'nav' | 'mode' | 'groups' | 'channels' | 'player';

export type DpadDirection = 'up' | 'down' | 'left' | 'right';

export interface TvZoneCounts {
  nav: number;
  mode?: number;
  groups: number;
  channels: number;
  player: number;
}

export interface TvFocusTarget {
  zone: TvZone;
  index: number;
}

/**
 * Deterministic spatial D-pad router for the lightweight TV layout
 * (top nav bar, left mode switch + country/category strip + channel list, right player controls).
 * Prevents Android WebView spatial navigation from jumping erratically
 * or skipping channel rows.
 */
export function computeTvDpadTransition(
  current: TvFocusTarget,
  direction: DpadDirection,
  counts: TvZoneCounts,
  preferredChannelIndex = 0,
  preferredGroupIndex = 0
): TvFocusTarget {
  const clamp = (idx: number, len: number) =>
    len <= 0 ? 0 : Math.max(0, Math.min(len - 1, idx));

  const modeCount = counts.mode ?? 0;
  const safeChannelIdx = clamp(preferredChannelIndex, counts.channels);
  const safeGroupIdx = clamp(preferredGroupIndex, counts.groups);

  if (current.zone === 'channels') {
    if (direction === 'down') {
      return { zone: 'channels', index: clamp(current.index + 1, counts.channels) };
    }
    if (direction === 'up') {
      if (current.index > 0) {
        return { zone: 'channels', index: current.index - 1 };
      }
      if (counts.nav > 0) return { zone: 'nav', index: 0 };
      if (counts.groups > 0) return { zone: 'groups', index: safeGroupIdx };
      return current;
    }
    if (direction === 'right') {
      if (counts.player > 0) return { zone: 'player', index: 0 };
      return current;
    }
    if (direction === 'left') {
      if (counts.groups > 0) return { zone: 'groups', index: safeGroupIdx };
      if (modeCount > 0) return { zone: 'mode', index: 0 };
      return current;
    }
  }

  if (current.zone === 'groups') {
    if (direction === 'down') {
      return { zone: 'groups', index: clamp(current.index + 1, counts.groups) };
    }
    if (direction === 'up') {
      if (current.index > 0) {
        return { zone: 'groups', index: current.index - 1 };
      }
      if (modeCount > 0) return { zone: 'mode', index: 0 };
      if (counts.nav > 0) return { zone: 'nav', index: 0 };
      return current;
    }
    if (direction === 'right') {
      if (counts.channels > 0) return { zone: 'channels', index: safeChannelIdx };
      if (counts.player > 0) return { zone: 'player', index: 0 };
      return current;
    }
    if (direction === 'left') {
      return current;
    }
  }

  if (current.zone === 'mode') {
    if (direction === 'right') {
      if (current.index < modeCount - 1) {
        return { zone: 'mode', index: current.index + 1 };
      }
      if (counts.channels > 0) return { zone: 'channels', index: safeChannelIdx };
      if (counts.player > 0) return { zone: 'player', index: 0 };
      return current;
    }
    if (direction === 'left') {
      return { zone: 'mode', index: clamp(current.index - 1, modeCount) };
    }
    if (direction === 'down') {
      if (counts.groups > 0) return { zone: 'groups', index: safeGroupIdx };
      if (counts.channels > 0) return { zone: 'channels', index: safeChannelIdx };
      if (counts.player > 0) return { zone: 'player', index: 0 };
      return current;
    }
    if (direction === 'up') {
      if (counts.nav > 0) return { zone: 'nav', index: 0 };
      return current;
    }
  }

  if (current.zone === 'player') {
    if (direction === 'right') {
      return { zone: 'player', index: clamp(current.index + 1, counts.player) };
    }
    if (direction === 'left') {
      if (current.index > 0) {
        return { zone: 'player', index: current.index - 1 };
      }
      if (counts.channels > 0) return { zone: 'channels', index: safeChannelIdx };
      if (counts.groups > 0) return { zone: 'groups', index: safeGroupIdx };
      return current;
    }
    if (direction === 'up') {
      if (counts.nav > 0) return { zone: 'nav', index: 0 };
      return current;
    }
    if (direction === 'down') {
      return current;
    }
  }

  if (current.zone === 'nav') {
    if (direction === 'right') {
      return { zone: 'nav', index: clamp(current.index + 1, counts.nav) };
    }
    if (direction === 'left') {
      return { zone: 'nav', index: clamp(current.index - 1, counts.nav) };
    }
    if (direction === 'down') {
      if (modeCount > 0) return { zone: 'mode', index: 0 };
      if (counts.groups > 0) return { zone: 'groups', index: safeGroupIdx };
      if (counts.channels > 0) return { zone: 'channels', index: safeChannelIdx };
      if (counts.player > 0) return { zone: 'player', index: 0 };
      return current;
    }
    return current;
  }

  return current;
}

/**
 * Safely decodes Base64 UTF-8 strings from Xtream EPG endpoints.
 * Falls back to the raw trimmed string if a provider sends plain text
 * or malformed Base64 instead of throwing an exception.
 */
export function decodeBase64OrPlain(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';

  // Base64 strings only contain A-Z, a-z, 0-9, +, /, = and optional whitespace
  const compact = trimmed.replace(/\s+/g, '');
  if (compact.length >= 4 && /^[A-Za-z0-9+/]+={0,2}$/.test(compact) && compact.length % 4 !== 1) {
    try {
      const padded = compact.padEnd(Math.ceil(compact.length / 4) * 4, '=');
      const binary =
        typeof atob === 'function'
          ? atob(padded)
          : Buffer.from(padded, 'base64').toString('binary');
      const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
      const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes).trim();
      // Guard against accidental decoding of plain ASCII words (e.g. "News") into control bytes
      if (decoded && !/[\x00-\x08\x0E-\x1F]/.test(decoded)) {
        return decoded;
      }
    } catch {
      // Not valid UTF-8 Base64: return plain text below
    }
  }
  return trimmed;
}

/**
 * Detects Fire TV, Android TV, and Smart TV browsers so TV Mode activates automatically.
 */
export function detectTvDevice(userAgent: string): boolean {
  return /\b(AFT[A-Z0-9]+|AFTS|AFTM|AFTB|AFTT|AFTN|AFTKRT|AFTKA|AFTMM|AFTSS|Silk|FireTV|Android TV|GoogleTV|SmartTV|SMART-TV|Tizen|Web0S|BRAVIA|MiBOX|SHIELD)\b/i.test(
    userAgent || ''
  );
}
