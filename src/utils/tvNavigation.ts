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

/** A phone or tablet: it has a touch screen and is not a TV. */
export function isHandheldDevice(nav: Pick<Navigator, 'userAgent' | 'maxTouchPoints'> = navigator): boolean {
  return nav.maxTouchPoints > 0 && !detectTvDevice(nav.userAgent);
}

export interface SpatialRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface SpatialCandidate<T = string> {
  id: T;
  rect: SpatialRect;
}

/**
 * Deterministic 2D spatial focus solver for TV D-Pad navigation inside modals,
 * WelcomeScreen, and non-live screens. Prioritizes aligned neighbors on the
 * requested axis while still allowing reaching off-column controls (e.g. top-right
 * or bottom-right "Fermer" buttons) without dead ends.
 */
export function findNextSpatialCandidate<T = string>(
  current: SpatialRect,
  candidates: SpatialCandidate<T>[],
  direction: DpadDirection
): T | null {
  const curW = Math.max(1, current.right - current.left);
  const curH = Math.max(1, current.bottom - current.top);
  const curCx = (current.left + current.right) / 2;
  const curCy = (current.top + current.bottom) / 2;

  const isHorizontal = direction === 'left' || direction === 'right';

  let bestAlignedId: T | null = null;
  let bestAlignedScore = Number.POSITIVE_INFINITY;
  let bestFallbackId: T | null = null;
  let bestFallbackScore = Number.POSITIVE_INFINITY;

  for (const cand of candidates) {
    const r = cand.rect;
    const candW = r.right - r.left;
    const candH = r.bottom - r.top;
    if (candW <= 0 || candH <= 0) continue;

    const candCx = (r.left + r.right) / 2;
    const candCy = (r.top + r.bottom) / 2;

    if (direction === 'down') {
      const cyDelta = candCy - curCy;
      if (cyDelta <= 2) continue;
      if (r.top < current.bottom - 4 && cyDelta < Math.min(curH, candH) * 0.45) continue;
    } else if (direction === 'up') {
      const cyDelta = curCy - candCy;
      if (cyDelta <= 2) continue;
      if (r.bottom > current.top + 4 && cyDelta < Math.min(curH, candH) * 0.45) continue;
    } else if (direction === 'right') {
      const cxDelta = candCx - curCx;
      if (cxDelta <= 2) continue;
      if (r.left < current.right - 4 && cxDelta < Math.min(curW, candW) * 0.45) continue;
    } else if (direction === 'left') {
      const cxDelta = curCx - candCx;
      if (cxDelta <= 2) continue;
      if (r.right > current.left + 4 && cxDelta < Math.min(curW, candW) * 0.45) continue;
    }

    const edgeGap =
      direction === 'down'
        ? Math.max(0, r.top - current.bottom)
        : direction === 'up'
          ? Math.max(0, current.top - r.bottom)
          : direction === 'right'
            ? Math.max(0, r.left - current.right)
            : Math.max(0, current.left - r.right);

    const centerPrimary =
      direction === 'down'
        ? candCy - curCy
        : direction === 'up'
          ? curCy - candCy
          : direction === 'right'
            ? candCx - curCx
            : curCx - candCx;

    const overlap = isHorizontal
      ? Math.min(current.bottom, r.bottom) - Math.max(current.top, r.top)
      : Math.min(current.right, r.right) - Math.max(current.left, r.left);

    const perpGap =
      overlap > 0
        ? 0
        : isHorizontal
          ? Math.max(current.top - r.bottom, r.top - current.bottom)
          : Math.max(current.left - r.right, r.left - current.right);

    const centerPerp = isHorizontal ? Math.abs(candCy - curCy) : Math.abs(candCx - curCx);

    if (isHorizontal) {
      const bandTolerance = Math.max(curH, candH) * 0.65;
      const inSameBand = overlap > 0 || perpGap <= bandTolerance;
      const score = edgeGap * 1.15 + centerPrimary * 0.25 + perpGap * 2.8 + centerPerp * 0.15;

      if (inSameBand) {
        if (score < bestAlignedScore) {
          bestAlignedScore = score;
          bestAlignedId = cand.id;
        }
      } else if (
        (direction === 'right' && r.left >= current.right - 4) ||
        (direction === 'left' && r.right <= current.left + 4)
      ) {
        const crossColumnScore = perpGap * 1.5 + edgeGap * 1.0 + centerPerp * 0.1;
        if (crossColumnScore < bestFallbackScore) {
          bestFallbackScore = crossColumnScore;
          bestFallbackId = cand.id;
        }
      }
    } else {
      // Vertical navigation: consider all candidates below/above so off-column controls
      // (like top-right/bottom-right "Fermer" buttons) remain reachable, while favoring
      // directly overlapping column items on the closest row.
      const score = edgeGap * 1.2 + centerPrimary * 0.35 + perpGap * 2.1 + centerPerp * 0.08;
      if (score < bestAlignedScore) {
        bestAlignedScore = score;
        bestAlignedId = cand.id;
      }
    }
  }

  return bestAlignedId ?? bestFallbackId;
}

/**
 * Resolves a DOM KeyboardEvent's `key` and legacy `keyCode` into a D-pad direction.
 * Covers standard browsers (ArrowUp..ArrowRight), legacy Smart TV / Silk / Tizen / WebOS
 * browsers ("Up".."Right", keyCodes 37..40), and raw Android TV D-pad keyCodes (19..22).
 */
export function resolveTvKeyDirection(key: string, keyCode?: number): DpadDirection | null {
  switch (key) {
    case 'ArrowUp':
    case 'Up':
      return 'up';
    case 'ArrowDown':
    case 'Down':
      return 'down';
    case 'ArrowLeft':
    case 'Left':
      return 'left';
    case 'ArrowRight':
    case 'Right':
      return 'right';
    default:
      break;
  }

  if (keyCode === 38 || keyCode === 19) return 'up';
  if (keyCode === 40 || keyCode === 20) return 'down';
  if (keyCode === 37 || keyCode === 21) return 'left';
  if (keyCode === 39 || keyCode === 22) return 'right';
  return null;
}

/**
 * Detects Fire TV, Android TV, and Smart TV remote center OK / Select key events
 * (excluding standard keyboard Enter which browsers already handle on buttons natively).
 */
export function isTvSelectKey(key: string, keyCode?: number): boolean {
  if (key === 'Select' || key === 'OK' || key === 'Accept' || key === 'Execute') {
    return true;
  }
  if (keyCode === 23 || keyCode === 66 || keyCode === 160) {
    return true;
  }
  if (key === 'Unidentified' && keyCode === 13) {
    return true;
  }
  return false;
}

