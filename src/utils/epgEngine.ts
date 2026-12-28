import type { EpgProgram, SportsChannel } from '../types/iptv';

export interface EpgTimelineMetrics {
  status: 'past' | 'live' | 'upcoming';
  progressPercent: number;
  remainingMinutes: number;
}

export function computeProgramMetrics(program: EpgProgram, now: Date = new Date()): EpgTimelineMetrics {
  const startMs = new Date(program.startIso).getTime();
  const endMs = new Date(program.endIso).getTime();
  const nowMs = now.getTime();

  if (nowMs < startMs) {
    return {
      status: 'upcoming',
      progressPercent: 0,
      remainingMinutes: Math.max(0, Math.round((endMs - startMs) / 60000)),
    };
  }

  if (nowMs >= endMs) {
    return {
      status: 'past',
      progressPercent: 100,
      remainingMinutes: 0,
    };
  }

  const total = Math.max(1, endMs - startMs);
  const elapsed = nowMs - startMs;
  return {
    status: 'live',
    progressPercent: Math.min(100, Math.max(0, Math.round((elapsed / total) * 100))),
    remainingMinutes: Math.max(1, Math.round((endMs - nowMs) / 60000)),
  };
}

export function formatHourMinute(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--:--';
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

export interface XtreamLiveRef {
  serverUrl: string;
  username: string;
  password: string;
  streamId: string;
}

/** Extracts the Xtream account and stream id from a /live/user/pass/id URL. */
export function parseXtreamLiveUrl(rawUrl: string): XtreamLiveRef | null {
  const m = /^(https?:\/\/[^/]+(?:\/[^/]+)*?)\/live\/([^/]+)\/([^/]+)\/(\d+)\.(?:m3u8|ts)$/i.exec(rawUrl);
  if (!m) return null;
  try {
    return {
      serverUrl: m[1],
      username: decodeURIComponent(m[2]),
      password: decodeURIComponent(m[3]),
      streamId: m[4],
    };
  } catch {
    return null;
  }
}

export interface XtreamEpgListing {
  title: string;
  description: string;
  startMs: number;
  endMs: number;
}

export function mapXtreamListings(ch: SportsChannel, listings: XtreamEpgListing[]): EpgProgram[] {
  return listings
    .filter((l) => l.title && l.startMs > 0 && l.endMs > l.startMs)
    .map((l) => ({
      id: `epg-${ch.id}-${l.startMs}`,
      channelId: ch.id,
      title: l.title,
      competition: ch.groupTitle || ch.country,
      category: ch.category,
      sport: ch.sport,
      description: l.description,
      startIso: new Date(l.startMs).toISOString(),
      endIso: new Date(l.endMs).toISOString(),
      isLiveEvent: false,
      hasReplay: false,
    }));
}

/** Loads the real programme guide published by the user's own Xtream provider. */
export async function loadXtreamEpg(channels: SportsChannel[]): Promise<Record<string, EpgProgram[]>> {
  const groups = new Map<string, { ref: XtreamLiveRef; items: Array<{ ch: SportsChannel; streamId: string }> }>();
  for (const ch of channels) {
    const ref = parseXtreamLiveUrl(ch.streamUrl);
    if (!ref) continue;
    const key = JSON.stringify([ref.serverUrl, ref.username, ref.password]);
    const group = groups.get(key) || { ref, items: [] };
    group.items.push({ ch, streamId: ref.streamId });
    groups.set(key, group);
  }

  const result: Record<string, EpgProgram[]> = {};
  for (const { ref, items } of groups.values()) {
    const res = await fetch('/api/xtream/epg', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        serverUrl: ref.serverUrl,
        username: ref.username,
        password: ref.password,
        streamIds: items.map((i) => i.streamId),
      }),
    });
    if (!res.ok) throw new Error('Guide TV indisponible.');
    const data = (await res.json()) as { listings?: Record<string, XtreamEpgListing[]> };
    for (const { ch, streamId } of items) {
      result[ch.id] = mapXtreamListings(ch, data.listings?.[streamId] || []);
    }
  }
  return result;
}

export function getCurrentProgramForChannel(
  programs: EpgProgram[],
  channelId: string,
  now: Date = new Date()
): EpgProgram | undefined {
  const nowMs = now.getTime();
  return programs.find(
    (p) =>
      p.channelId === channelId &&
      new Date(p.startIso).getTime() <= nowMs &&
      new Date(p.endIso).getTime() > nowMs
  );
}

export function getNextProgramForChannel(
  programs: EpgProgram[],
  channelId: string,
  now: Date = new Date()
): EpgProgram | undefined {
  const nowMs = now.getTime();
  return programs
    .filter((p) => p.channelId === channelId && new Date(p.startIso).getTime() > nowMs)
    .sort((a, b) => new Date(a.startIso).getTime() - new Date(b.startIso).getTime())[0];
}
