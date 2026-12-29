export type AspectMode = 'contain' | 'cover' | 'fill';

export const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2] as const;
export const SLEEP_TIMER_OPTIONS = [0, 15, 30, 60, 90] as const;

export interface SeekableWindow {
  start: number;
  end: number;
}

/**
 * Computes a clamped seek target for both finite VOD/Replay streams
 * and live HLS DVR/timeshift buffers. Returns null when the stream is unseekable.
 */
export function computeSeekTarget(
  currentTime: number,
  deltaSeconds: number,
  duration: number,
  seekableWindow?: SeekableWindow | null
): number | null {
  const safeCurrent = Number.isFinite(currentTime) && currentTime >= 0 ? currentTime : 0;

  if (Number.isFinite(duration) && duration > 0) {
    return Math.max(0, Math.min(duration, safeCurrent + deltaSeconds));
  }

  if (
    seekableWindow &&
    Number.isFinite(seekableWindow.start) &&
    Number.isFinite(seekableWindow.end) &&
    seekableWindow.end > seekableWindow.start
  ) {
    return Math.max(
      seekableWindow.start,
      Math.min(seekableWindow.end, safeCurrent + deltaSeconds)
    );
  }

  return null;
}

export function cycleAspectMode(current: AspectMode): AspectMode {
  if (current === 'contain') return 'cover';
  if (current === 'cover') return 'fill';
  return 'contain';
}

export function formatAspectLabel(mode: AspectMode): string {
  if (mode === 'cover') return 'ZOOM';
  if (mode === 'fill') return 'FULL';
  return '16:9';
}

export function cyclePlaybackRate(current: number): number {
  const idx = PLAYBACK_RATES.findIndex((r) => Math.abs(r - current) < 0.01);
  if (idx < 0) return 1;
  return PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length];
}

export function cycleSleepTimer(currentMinutes: number): number {
  const idx = SLEEP_TIMER_OPTIONS.findIndex((m) => m === currentMinutes);
  if (idx < 0) return 15;
  return SLEEP_TIMER_OPTIONS[(idx + 1) % SLEEP_TIMER_OPTIONS.length];
}

export function cycleQualityLevel(
  currentLevel: number,
  levels: Array<{ index: number; label: string }>
): number {
  if (levels.length === 0) return -1;
  if (currentLevel < 0) return levels[0].index;
  const pos = levels.findIndex((l) => l.index === currentLevel);
  if (pos < 0 || pos === levels.length - 1) return -1;
  return levels[pos + 1].index;
}

export function formatPlayerTime(secs: number): string {
  if (!Number.isFinite(secs) || secs < 0) return '00:00';
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = Math.floor(secs % 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}
