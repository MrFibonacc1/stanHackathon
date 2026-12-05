import { beforeAll, describe, expect, it } from 'vitest';
import { readViralEnv } from '../config';
import { getFeed, getNiches, getStatus, getVideoDetail, parseFeedQuery } from '../feed';
import { checkAdminAuth, hasJob, registerJob, registerRecheck, runJob } from '../jobs';
import { buildSampleStore, SAMPLE_URL_PREFIX } from '../sample';
import { upsertObservations } from '../ingest';
import { MemoryViralStore } from '../store';

const NOW = new Date('2026-12-05T12:00:00.000Z');
let store: MemoryViralStore;
beforeAll(async () => { store = await buildSampleStore(NOW); });

describe('sample data', () => {
  it('is ~300 clearly fake videos across 10 niches and 3 platforms with histories', async () => {
    const vs = await store.listVideos();
    expect(vs.length).toBe(300);
    for (const v of vs) {
      expect(v.sample).toBe(true);
      expect(v.source).toBe('sample');
      expect(v.url.startsWith(SAMPLE_URL_PREFIX)).toBe(true);
      expect(new URL(v.url).hostname).toBe('example.com');
      expect(v.title?.startsWith('Sample:')).toBe(true);
    }
    expect(new Set(vs.map((v) => v.nicheId)).size).toBe(10);
    expect(new Set(vs.map((v) => v.platform)).size).toBe(3);
    const snaps = await store.getSnapshotsFor(vs.map((v) => v.id));
    expect([...snaps.values()].every((s) => s.length >= 2)).toBe(true);
    const scores = new Set(vs.map((v) => v.viralScore));
    expect(scores.size).toBeGreaterThan(50);
    const viral = vs.filter((v) => v.isViral).length;
    expect(viral).toBeGreaterThan(10);
    expect(viral).toBeLessThan(100);
    expect(vs.filter((v) => v.platform === 'instagram').every((v) => v.latestViews === undefined)).toBe(true);
  });
  it('is deterministic for the same now', async () => {
    const again = await buildSampleStore(NOW);
    const a = (await store.listVideos()).sort((x, y) => x.id.localeCompare(y.id));
    const b = (await again.listVideos()).sort((x, y) => x.id.localeCompare(y.id));
    expect(b).toEqual(a);
  });
});

describe('feed', () => {
  it('defaults: score order, 30 per page, sampleData flag, creator joined', async () => {
    const f = await getFeed(store, {}, NOW);
    expect(f.videos.length).toBe(30);
    expect(f.total).toBe(300);
    expect(f.sampleData).toBe(true);
    for (let i = 1; i < f.videos.length; i++) expect(f.videos[i - 1].viralScore!).toBeGreaterThanOrEqual(f.videos[i].viralScore!);
    expect(f.videos[0].creator?.handle).toMatch(/^sample_/);
  });
  it('filters by platform, niche, country, window, shorts, viral', async () => {
    const yt = await getFeed(store, { platform: 'youtube', niche: 'tech', limit: 100 }, NOW);
    expect(yt.total).toBe(10);
    expect(yt.videos.every((v) => v.platform === 'youtube' && v.nicheId === 4)).toBe(true);
    const us = await getFeed(store, { country: 'US', limit: 100 }, NOW);
    expect(us.videos.every((v) => v.country === 'US')).toBe(true);
    const day = await getFeed(store, { window: '24h', limit: 100 }, NOW);
    expect(day.total).toBeGreaterThan(0);
    expect(day.total).toBeLessThan(300);
    expect(day.videos.every((v) => NOW.getTime() - Date.parse(v.publishedAt!) < 86_400_000)).toBe(true);
    const shorts = await getFeed(store, { shortsOnly: true, platform: 'youtube', limit: 100 }, NOW);
    expect(shorts.videos.every((v) => v.isShort)).toBe(true);
    expect(shorts.total).toBeLessThan(100);
    const viral = await getFeed(store, { viralOnly: true, limit: 100 }, NOW);
    expect(viral.videos.every((v) => v.isViral)).toBe(true);
    expect((await getFeed(store, { niche: 'nope' }, NOW)).total).toBe(0);
  });
  it('sorts and paginates', async () => {
    const vel = await getFeed(store, { sort: 'velocity', limit: 50 }, NOW);
    for (let i = 1; i < vel.videos.length; i++) expect(vel.videos[i - 1].velocityPerHour!).toBeGreaterThanOrEqual(vel.videos[i].velocityPerHour!);
    const newest = await getFeed(store, { sort: 'newest', limit: 50 }, NOW);
    for (let i = 1; i < newest.videos.length; i++) expect(newest.videos[i - 1].publishedAt! >= newest.videos[i].publishedAt!).toBe(true);
    const p1 = await getFeed(store, { limit: 10, offset: 0 }, NOW);
    const p2 = await getFeed(store, { limit: 10, offset: 10 }, NOW);
    expect(new Set([...p1.videos, ...p2.videos].map((v) => v.id)).size).toBe(20);
    expect((await getFeed(store, { limit: 1000 }, NOW)).videos.length).toBe(100);
  });
  it('parses query strings', () => {
    expect(parseFeedQuery(new URLSearchParams('platform=tiktok&niche=Food&country=jp&window=24h&shorts=1&viral=true&sort=velocity&limit=5&offset=10')))
      .toEqual({ platform: 'tiktok', niche: 'food', country: 'JP', window: '24h', shortsOnly: true, viralOnly: true, sort: 'velocity', limit: 5, offset: 10 });
    expect(parseFeedQuery(new URLSearchParams('platform=myspace&sort=x&limit=abc'))).toEqual({});
  });
  it('detail has snapshots, breakdown and niche', async () => {
    const [v] = (await getFeed(store, { platform: 'tiktok', niche: 'pets' }, NOW)).videos;
    const d = (await getVideoDetail(store, v.id, NOW))!;
    expect(d.video.id).toBe(v.id);
    expect(d.snapshots.length).toBeGreaterThan(1);
    expect(d.niche?.name).toBe('pets');
    expect(d.breakdown?.cohortSize).toBe(10);
    const b = d.breakdown!;
    expect(50 * b.velocityPercentile + 30 * b.outlierPercentile + 20 * b.engagementPercentile).toBeCloseTo(v.viralScore!, 0);
    expect(await getVideoDetail(store, 'youtube:missing', NOW)).toBeNull();
  });
  it('niches list all 10 with top videos', async () => {
    const ns = await getNiches(store, NOW);
    expect(ns.map((n) => n.name)).toHaveLength(10);
    expect(ns.every((n) => n.top.length === 5)).toBe(true);
  });
});

describe('status', () => {
  it('reports platforms, quota, budget, hashtags and runs without secrets', async () => {
    const st = await getStatus(store, readViralEnv({ YOUTUBE_API_KEY: 'k', ENABLE_INSTAGRAM: 'true' }), NOW);
    expect(st.sampleData).toBe(true);
    expect(st.platforms.youtube).toEqual({ enabled: true });
    expect(st.platforms.tiktok.enabled).toBe(false);
    expect(st.platforms.instagram.reason).toMatch(/IG_USER_ID/);
    expect(st.youtubeQuota).toEqual({ usedToday: 0, limit: 10_000, searchesToday: 0, searchLimit: 100 });
    expect(st.tiktokBudget).toEqual({ spentThisMonthUsd: 0, budgetUsd: 5 });
    expect(st.instagramHashtags).toEqual({ usedThisWeek: 0, limit: 30 });
    expect(JSON.stringify(st)).not.toContain('"k"');
  });
});

describe('jobs', () => {
  it('runJob writes a run row, rescoring touched videos; errors are recorded', async () => {
    const s = new MemoryViralStore();
    registerJob('test:ok', 'youtube', async (ctx) => {
      const { videoIds } = await upsertObservations(ctx.store, [{
        platform: 'youtube', platformId: 'x1', url: 'https://y.test/x1', source: 'yt_search', views: 10, publishedAt: '2026-12-05T11:00:00Z',
      }], ctx.now);
      return { items: 1, quotaUnits: 101, touchedVideoIds: videoIds };
    });
    registerJob('test:skip', 'tiktok', async () => ({ items: 0, status: 'skipped', reason: 'APIFY_TOKEN is not set.' }));
    registerJob('test:boom', 'instagram', async () => { throw new Error('kaput'); });
    const ok = await runJob('test:ok', { store: s, now: NOW, log: () => {} });
    expect(ok).toMatchObject({ status: 'ok', items: 1, quotaUnits: 101, platform: 'youtube', job: 'test:ok' });
    expect((await s.getVideo('youtube:x1'))!.viralScore).toBeDefined();
    expect(await runJob('test:skip', { store: s, now: NOW, log: () => {} })).toMatchObject({ status: 'skipped', error: 'APIFY_TOKEN is not set.' });
    expect(await runJob('test:boom', { store: s, now: NOW, log: () => {} })).toMatchObject({ status: 'error', error: 'kaput' });
    expect((await s.listRuns()).map((r) => r.job)).toEqual(['test:boom', 'test:skip', 'test:ok']);
    await expect(runJob('nope', { store: s })).rejects.toThrow(/Unknown job/);
  });
  it('ctx.fetch retries a failed call once', async () => {
    let calls = 0;
    const flaky = (async () => { calls++; return new Response('x', { status: calls === 1 ? 503 : 200 }); }) as typeof fetch;
    let status = 0;
    registerJob('test:fetch', 'all', async (ctx) => { status = (await ctx.fetch('https://api.test/')).status; return { items: 0 }; });
    await runJob('test:fetch', { store: new MemoryViralStore(), fetch: flaky, log: () => {} });
    expect(calls).toBe(2);
    expect(status).toBe(200);
  });
  it('recheck dispatches due videos to the platform re-check', async () => {
    const s = new MemoryViralStore();
    await upsertObservations(s, [{ platform: 'tiktok', platformId: 'r1', url: 'https://t.test/r1', source: 'tt_trends', views: 5, publishedAt: '2026-12-05T09:00:00Z' }], new Date('2026-12-05T10:00:00Z'));
    const seen: string[] = [];
    registerRecheck('tiktok', async (ctx, videos) => {
      seen.push(...videos.map((v) => v.id));
      const { videoIds } = await upsertObservations(ctx.store, videos.map((v) => ({ platform: 'tiktok', platformId: 'r1', url: v.url, source: v.source, views: 50 })), ctx.now);
      return { items: videos.length, touchedVideoIds: videoIds };
    });
    expect(hasJob('recheck') && hasJob('score')).toBe(true);
    const run = await runJob('recheck', { store: s, now: NOW, log: () => {} });
    expect(seen).toEqual(['tiktok:r1']);
    expect(run).toMatchObject({ status: 'ok', items: 1 });
    expect((await s.getVideo('tiktok:r1'))!.nextCheckAt! > NOW.toISOString()).toBe(true);
  });
  it('admin auth: 503 when unset, constant-time bearer compare', () => {
    expect(checkAdminAuth('Bearer secret', undefined)).toBe('unset');
    expect(checkAdminAuth('Bearer secret', 'secret')).toBe('ok');
    expect(checkAdminAuth('bearer  secret ', 'secret')).toBe('ok');
    expect(checkAdminAuth('Bearer secre', 'secret')).toBe('denied');
    expect(checkAdminAuth('Bearer secret2', 'secret')).toBe('denied');
    expect(checkAdminAuth('secret', 'secret')).toBe('denied');
    expect(checkAdminAuth(null, 'secret')).toBe('denied');
  });
});
