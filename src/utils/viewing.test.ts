import test from 'node:test';
import assert from 'node:assert/strict';
import type { SeriesEpisode, SportsChannel, VodSeriesItem } from '../types/iptv';
import { episodeToReplay, isKidsVodCategory, pickGuideCandidates, profileKey, saveWatched, startWatching, topChannels, withoutPresetFavorites } from './viewing';

const series = { id: 's1', title: 'Ma série', categoryName: 'Séries', language: 'FR', synopsis: '', backdropKey: 'tennis', sourceId: 'x', sourceName: 'x', episodes: [] } as VodSeriesItem;
const ep = (s: number, e: number): SeriesEpisode => ({ id: `${s}-${e}`, seasonNumber: s, episodeNumber: e, title: `T${e}`, durationMinutes: 40, streamUrl: 'https://x/y.mp4' });
const eps = [ep(2, 1), ep(1, 2), ep(1, 1)];

test('episodes follow each other across seasons', () => {
  const { meta } = episodeToReplay(series, eps, eps[2]);
  assert.deepEqual(meta.next.map((n) => n.id), ['vod-ep-s1-1-2', 'vod-ep-s1-2-1']);
});

test('a finished episode gives its place to the next, the last one leaves the list', () => {
  const { item, meta } = episodeToReplay(series, eps, eps[2]);
  let list = saveWatched(startWatching([], item, meta), item.id, 600, 2400);
  assert.equal(list[0].seconds, 600);
  list = saveWatched(list, item.id, 2390, 2400);
  assert.equal(list[0].item.id, 'vod-ep-s1-1-2');
  assert.equal(list[0].seconds, 0);
  list = saveWatched(list, 'vod-ep-s1-1-2', 2400, 2400);
  list = saveWatched(list, 'vod-ep-s1-2-1', 2400, 2400);
  assert.equal(list.length, 0);
});

test('one entry per series, position kept when the same episode restarts', () => {
  const a = episodeToReplay(series, eps, eps[2]);
  const b = episodeToReplay(series, eps, eps[1]);
  let list = saveWatched(startWatching([], a.item, a.meta), a.item.id, 300, 2400);
  assert.equal(startWatching(list, a.item, a.meta)[0].seconds, 300);
  list = startWatching(list, b.item, b.meta);
  assert.equal(list.length, 1);
  assert.equal(list[0].item.id, b.item.id);
});

test('most watched channels come first and vanished ones are ignored', () => {
  const ch = ['a', 'b', 'c'].map((id) => ({ id, category: 'Sport' }) as SportsChannel);
  assert.deepEqual(topChannels({ b: 50, gone: 90, a: 3 }, ['c', 'a'], ch).map((c) => c.id), ['b', 'a', 'c']);
  assert.equal(pickGuideCandidates([ch[2]], ch)[0].id, 'c');
});

test('preset favourites go away, starred channels stay', () => {
  const preset = ['cbs-golazo-us', 'a2i-tv-sn', 'gms-tv-sn', 'africa24-sport-fr', 'france24-fr', 'cine-action-pluto-fr', 'real-madrid-tv-es'];
  const clean = (channelIds: string[]) => withoutPresetFavorites([{ id: 'default', name: 'x', channelIds }])[0].channelIds;
  assert.deepEqual(clean(['mine', ...preset]), ['mine']);
  assert.deepEqual(clean(['france24-fr', 'mine']), ['france24-fr', 'mine']);
});

test('kids categories and profile keys', () => {
  for (const ok of ['FR | ENFANTS', 'Jeunesse & Famille', 'Dessins Animés', 'KIDS']) assert.ok(isKidsVodCategory(ok), ok);
  for (const no of ['Action', 'Animation Adultes', 'Famille +18', 'Kids Horror', 'Kidnapping']) assert.ok(!isKidsVodCategory(no), no);
  assert.equal(profileKey('k', 'main'), 'k');
  assert.notEqual(profileKey('k', 'p1'), 'k');
});
