import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { rescore, upsertObservations, type Observation } from '../ingest';
import { getViralStore, JsonViralStore, MemoryViralStore, pacificDay } from '../store';

const NOW = new Date('2026-12-05T12:00:00.000Z');
const at = (h: number) => new Date(NOW.getTime() + h * 3_600_000);
const obs = (over: Partial<Observation> = {}): Observation => ({
  platform: 'youtube', platformId: 'abcDEF123', url: 'https://www.youtube.com/shorts/abcDEF123', source: 'yt_search',
  title: 'Hello', publishedAt: at(-2).toISOString(), durationSec: 40, nicheName: 'tech', country: 'us',
  views: 1000, likes: 50, comments: 5,
  creator: { platformId: 'UC1', handle: '@one', followers: 2000 },
  ...over,
});

let dir: string;
const prevDir = process.env.WEFT_DATA_DIR;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'weft-viral-')); process.env.WEFT_DATA_DIR = dir; });
afterEach(() => {
  if (prevDir === undefined) delete process.env.WEFT_DATA_DIR; else process.env.WEFT_DATA_DIR = prevDir;
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('ingest', () => {
  it('upserts video and creator, appends snapshots, merges creators', async () => {
    const s = new MemoryViralStore();
    const r1 = await upsertObservations(s, [obs()], NOW);
    expect(r1.videoIds).toEqual(['youtube:abcDEF123']);
    const v1 = (await s.getVideo('youtube:abcDEF123'))!;
    expect(v1).toMatchObject({ nicheId: 4, country: 'US', isShort: true, latestViews: 1000, creatorId: 'youtube:UC1', firstSeenAt: NOW.toISOString() });
    expect(v1.nextCheckAt).toBe(at(1).toISOString());   // 2 h old -> hourly

    await upsertObservations(s, [obs({ views: 3000, likes: undefined, title: undefined, creator: { platformId: 'UC1', displayName: 'One' } })], at(1));
    const v2 = (await s.getVideo('youtube:abcDEF123'))!;
    expect(v2).toMatchObject({ title: 'Hello', latestViews: 3000, latestLikes: 50, firstSeenAt: NOW.toISOString() });
    const snaps = await s.getSnapshots(v2.id);
    expect(snaps.map((x) => x.views)).toEqual([1000, 3000]);
    expect(snaps[1].likes).toBeUndefined();
    expect(await s.getCreator('youtube:UC1')).toMatchObject({ handle: '@one', displayName: 'One', followers: 2000 });
  });
  it('skips invalid observations and dedupes within a batch', async () => {
    const s = new MemoryViralStore();
    const r = await upsertObservations(s, [obs({ url: 'javascript:alert(1)' }), obs({ platformId: '' }), obs({ views: 1 }), obs({ views: 2 })], NOW);
    expect(r.videoIds).toEqual(['youtube:abcDEF123']);
    expect((await s.getSnapshots('youtube:abcDEF123')).map((x) => x.views)).toEqual([2]);
  });
  it('long YouTube videos are not shorts; TikTok defaults to short', async () => {
    const s = new MemoryViralStore();
    await upsertObservations(s, [obs({ durationSec: 600 }), obs({ platform: 'tiktok', platformId: '7', url: 'https://www.tiktok.com/@a/video/7', durationSec: undefined, source: 'tt_hashtag' })], NOW);
    expect((await s.getVideo('youtube:abcDEF123'))!.isShort).toBe(false);
    expect((await s.getVideo('tiktok:7'))!.isShort).toBe(true);
  });
  it('rescore writes scores within platform + niche only', async () => {
    const s = new MemoryViralStore();
    const many: Observation[] = [];
    for (let i = 0; i < 12; i++) many.push(obs({ platformId: `y${i}`, url: `https://y.test/${i}`, views: 100_000 * (i + 1), creator: { platformId: 'UC1', handle: '@one', followers: 5_000_000 } }));
    many.push(obs({ platform: 'tiktok', platformId: 't1', url: 'https://t.test/1', views: 5, source: 'tt_hashtag' }));
    const { videoIds } = await upsertObservations(s, many, NOW);
    await rescore(s, { videoIds }, NOW);
    const tt = (await s.getVideo('tiktok:t1'))!;
    expect(tt.viralScore).toBeDefined();
    // alone in its cohort: mid percentiles, not dragged down by the YouTube videos
    expect(tt.viralScore).toBe(50);
    const top = (await s.getVideo('youtube:y11'))!;
    expect(top.isViral).toBe(true);
    expect((await s.getVideo('youtube:y0'))!.isViral).toBe(false);
  });
});

describe('JsonViralStore', () => {
  it('persists to <WEFT_DATA_DIR>/viral and reloads in a new instance', async () => {
    const s = getViralStore();
    await upsertObservations(s, [obs()], NOW);
    await s.recordYoutubeUsage(101, 1, NOW);
    expect(fs.existsSync(path.join(dir, 'viral', 'videos.json'))).toBe(true);
    const fresh = new JsonViralStore(path.join(dir, 'viral'));
    expect((await fresh.getVideo('youtube:abcDEF123'))?.latestViews).toBe(1000);
    expect((await fresh.getSnapshots('youtube:abcDEF123')).length).toBe(1);
    expect(await fresh.getYoutubeUsage(NOW)).toMatchObject({ units: 101, searches: 1 });
    expect(fs.readdirSync(path.join(dir, 'viral')).some((f) => f.endsWith('.tmp'))).toBe(false);
  });
});

describe('ledgers', () => {
  it('YouTube usage resets at Pacific midnight', async () => {
    const s = new MemoryViralStore();
    const beforeMidnight = new Date('2026-12-05T07:59:00.000Z'); // 23:59 PST
    const afterMidnight = new Date('2026-12-05T08:01:00.000Z');
    expect(pacificDay(beforeMidnight)).toBe('2026-12-04');
    await s.recordYoutubeUsage(100, 1, beforeMidnight);
    await s.recordYoutubeUsage(1, 0, beforeMidnight);
    expect(await s.getYoutubeUsage(beforeMidnight)).toMatchObject({ units: 101, searches: 1 });
    expect(await s.getYoutubeUsage(afterMidnight)).toMatchObject({ units: 0, searches: 0, day: '2026-12-05' });
  });
  it('TikTok month-to-date spend sums this month\'s tiktok runs', async () => {
    const s = new MemoryViralStore();
    const last = await s.startRun('tiktok', 'tt:trends', new Date('2026-11-30T10:00:00Z'));
    await s.finishRun({ ...last, costUsd: 2, status: 'ok' });
    const a = await s.startRun('tiktok', 'tt:trends', new Date('2026-12-01T10:00:00Z'));
    await s.finishRun({ ...a, costUsd: 0.5, status: 'ok' });
    const y = await s.startRun('youtube', 'yt:discover', new Date('2026-12-02T10:00:00Z'));
    await s.finishRun({ ...y, costUsd: 9, status: 'ok' });
    expect(await s.getTiktokSpendThisMonth(NOW)).toBe(0.5);
  });
  it('Instagram hashtags: unique per rolling 7 days, id cached', async () => {
    const s = new MemoryViralStore();
    await s.recordIgHashtag('#Fitness', '123', new Date('2026-11-27T13:00:00Z'));
    await s.recordIgHashtag('food', undefined, new Date('2026-12-04T12:00:00Z'));
    await s.recordIgHashtag('fitness', undefined, new Date('2026-12-04T12:00:00Z'));
    expect(await s.getIgHashtag('FITNESS')).toMatchObject({ hashtagId: '123', firstQueriedAt: '2026-11-27T13:00:00.000Z' });
    expect(await s.countIgHashtagsLast7Days(NOW)).toBe(1);   // fitness's window started 8 days ago
    await s.recordIgHashtag('fitness', undefined, NOW);       // expired window restarts
    expect(await s.countIgHashtagsLast7Days(NOW)).toBe(2);
  });
  it('videosDueForCheck: platform only, due only, most overdue first, no sample, limited', async () => {
    const s = new MemoryViralStore();
    await upsertObservations(s, [obs({ platformId: 'a', url: 'https://y.test/a' })], at(-3));
    await upsertObservations(s, [obs({ platformId: 'b', url: 'https://y.test/b' })], at(-2));
    await upsertObservations(s, [obs({ platformId: 'c', url: 'https://y.test/c' })], NOW);
    await upsertObservations(s, [obs({ platformId: 's', url: 'https://example.com/s', source: 'sample' })], at(-3));
    expect((await s.videosDueForCheck('youtube', NOW, 10)).map((v) => v.id)).toEqual(['youtube:a', 'youtube:b']);
    expect((await s.videosDueForCheck('youtube', NOW, 1)).map((v) => v.id)).toEqual(['youtube:a']);
    expect(await s.videosDueForCheck('tiktok', NOW, 10)).toEqual([]);
  });
});

describe('tiktok spend across jobs', () => {
  it('counts TikTok spend recorded inside the multi-platform recheck job', async () => {
    const { mkdtempSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const { JsonViralStore } = await import('../store');
    const store = new JsonViralStore(mkdtempSync(join(tmpdir(), 'viral-spend-')));
    const now = new Date('2026-12-05T12:00:00Z');
    const a = await store.startRun('tiktok', 'tt:hashtags', now);
    await store.finishRun({ ...a, status: 'ok', costUsd: 1.5, costByPlatform: { tiktok: 1.5 }, finishedAt: now.toISOString() });
    const b = await store.startRun('all', 'recheck', now);
    await store.finishRun({ ...b, status: 'ok', costUsd: 0.7, costByPlatform: { tiktok: 0.5, youtube: 0.2 }, finishedAt: now.toISOString() });
    const c = await store.startRun('youtube', 'yt:discover', now);
    await store.finishRun({ ...c, status: 'ok', costUsd: 3, finishedAt: now.toISOString() });
    expect(await store.getTiktokSpendThisMonth(now)).toBeCloseTo(2.0);
  });
});

describe('JsonViralStore across processes', () => {
  it('does not drop another process\'s write to a file it did not touch', async () => {
    let clock = Date.parse('2026-12-05T12:00:00.000Z');
    const realNow = Date.now;
    Date.now = () => clock;
    try {
      const b = new JsonViralStore(path.join(dir, 'viral'));                // e.g. the server
      const a = new JsonViralStore(path.join(dir, 'viral'));                // e.g. the CLI
      await a.appendSnapshots([{ videoId: 'youtube:x', capturedAt: NOW.toISOString(), views: 1 }]);
      // b writes a different file before its reload check is due
      await b.putVideos([{ id: 'youtube:y', platform: 'youtube', url: 'https://youtu.be/y', source: 'yt_search', firstSeenAt: NOW.toISOString() } as never]);
      clock += 2000;
      await b.appendSnapshots([{ videoId: 'youtube:y', capturedAt: NOW.toISOString(), views: 2 }]);
      const fresh = new JsonViralStore(path.join(dir, 'viral'));
      expect((await fresh.getSnapshots('youtube:x')).map((s) => s.views)).toEqual([1]);
      expect((await fresh.getSnapshots('youtube:y')).map((s) => s.views)).toEqual([2]);
      expect(await fresh.getVideo('youtube:y')).not.toBeNull();
    } finally {
      Date.now = realNow;
    }
  });
});
