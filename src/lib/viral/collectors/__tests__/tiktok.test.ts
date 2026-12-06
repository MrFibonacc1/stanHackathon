import { afterEach, describe, expect, it } from 'vitest';
import type { CollectorRun } from '../../../api-client';
import { runJob } from '../../jobs';
import { MemoryViralStore } from '../../store';
import { searchTikTok, setApifyClientFactory, tiktokVideoFile, ttHashtags, ttRecheck, ttTrends, type ApifyLike } from '../tiktok';
import { readViralEnv } from '../../config';
import { mapTikTokItem } from '../tiktok-map';
import { makeCtx, NOW } from './helpers';

const TOKEN = 'apify_api_SECRETTOKEN123';
// The tests' arithmetic uses $0.001 a result (the real default is higher).
const ENV = { APIFY_TOKEN: TOKEN, TIKTOK_PRICE_PER_RESULT_USD: '0.001' };

interface Call { actorId: string; input: Record<string, unknown>; options: Record<string, unknown> }
function fakeApify(items: (input: Record<string, unknown>) => unknown[], usd: number | undefined = 0.01, fail = 0) {
  const calls: Call[] = [];
  const datasets = new Map<string, unknown[]>();
  let failures = fail;
  const client: ApifyLike = {
    actor: (actorId) => ({
      call: async (input = {}, options = {}) => {
        calls.push({ actorId, input, options: options as Record<string, unknown> });
        if (failures-- > 0) throw new Error(`Apify API error (token ${TOKEN})`);
        const id = `ds${calls.length}`;
        datasets.set(id, items(input));
        return { id: `run${calls.length}`, status: 'SUCCEEDED', defaultDatasetId: id, usageTotalUsd: usd };
      },
    }),
    dataset: (id) => ({ listItems: async (opts) => ({ items: (datasets.get(id) ?? []).slice(0, opts?.limit ?? Infinity) }) }),
  };
  const tokens: string[] = [];
  setApifyClientFactory((t) => { tokens.push(t); return client; });
  return { calls, tokens };
}
afterEach(() => setApifyClientFactory());

// Shapes from common actors.
const clockworks = {
  id: '7300000000000000001', text: 'Leg day #fitness #gymtok', createTimeISO: '2026-12-04T12:00:00.000Z',
  webVideoUrl: 'https://www.tiktok.com/@liftqueen/video/7300000000000000001',
  authorMeta: { id: '6800000000000000001', name: 'liftqueen', nickName: 'Lift Queen', fans: 120000 },
  videoMeta: { duration: 21, coverUrl: 'https://p16-sign.tiktokcdn.com/cover1.jpg' },
  playCount: 1500000, diggCount: 210000, commentCount: 1800, shareCount: 9000, searchHashtag: { name: 'fitness', views: 1 },
};
const apidojo = {
  aweme_id: '7300000000000000002', desc: 'so good', create_time: 1764936000,
  share_url: 'https://www.tiktok.com/@chef.k/video/7300000000000000002?is_from_webapp=1',
  author: { uid: '555', unique_id: 'chef.k', nickname: 'Chef K', follower_count: 900 },
  statistics: { play_count: '45,000', digg_count: 3000, comment_count: 12, share_count: 4 },
  video: { cover: 'https://p16.tiktokcdn.com/c2.jpg', duration: 15 },
};
const urlOnly = { url: 'https://www.tiktok.com/@petz/video/7300000000000000003', views: 10, likes: 2, comments: 1, shares: 0, author: 'petz', createTime: 1764936000000 };
const trendsShape = { item_id: '7300000000000000004', author: { username: 'jp_dancer' }, video_url: 'https://www.tiktok.com/@jp_dancer/video/7300000000000000004', plays: 99, hearts: 9, country_code: 'jp', industry: 'Comedy' };

describe('mapTikTokItem', () => {
  it('maps field-name variants', () => {
    expect(mapTikTokItem(clockworks)).toMatchObject({
      platformId: '7300000000000000001', url: clockworks.webVideoUrl, views: 1500000, likes: 210000, comments: 1800, shares: 9000,
      publishedAt: '2026-12-04T12:00:00.000Z', thumbnailUrl: 'https://p16-sign.tiktokcdn.com/cover1.jpg', durationSec: 21,
      creator: { platformId: '6800000000000000001', handle: 'liftqueen', displayName: 'Lift Queen', followers: 120000 },
    });
    expect(mapTikTokItem(apidojo)).toMatchObject({
      platformId: '7300000000000000002', views: 45000, likes: 3000, comments: 12, shares: 4, thumbnailUrl: 'https://p16.tiktokcdn.com/c2.jpg',
      publishedAt: new Date(1764936000 * 1000).toISOString(), creator: { platformId: '555', handle: 'chef.k', followers: 900 },
    });
    expect(mapTikTokItem(urlOnly)).toMatchObject({ platformId: '7300000000000000003', views: 10, likes: 2, creator: { handle: 'petz' }, publishedAt: new Date(1764936000000).toISOString() });
    expect(mapTikTokItem(trendsShape)).toMatchObject({ platformId: '7300000000000000004', views: 99, likes: 9, country: 'JP' });
    expect(mapTikTokItem({ aweme_info: apidojo })?.platformId).toBe('7300000000000000002');
  });
  it('builds a URL from id + handle and drops items without id or URL', () => {
    expect(mapTikTokItem({ id: '42', authorMeta: { name: 'x' } })?.url).toBe('https://www.tiktok.com/@x/video/42');
    expect(mapTikTokItem({ id: '42' })).toBeUndefined();
    expect(mapTikTokItem({ url: 'https://www.tiktok.com/tag/fitness' })).toBeUndefined();
    expect(mapTikTokItem({ hashtag_name: 'fyp', video_views: 1e9 })).toBeUndefined();
    expect(mapTikTokItem(null)).toBeUndefined();
    expect(mapTikTokItem('x')).toBeUndefined();
  });
});

describe('tt jobs', () => {
  it('skip without APIFY_TOKEN and never create a client', async () => {
    const f = fakeApify(() => []);
    const { ctx } = makeCtx({});
    for (const r of [await ttTrends(ctx), await ttHashtags(ctx), await ttRecheck(ctx, [])]) {
      expect(r).toMatchObject({ status: 'skipped', reason: 'APIFY_TOKEN is not set.' });
    }
    expect(f.tokens).toHaveLength(0);
  });

  it('tt:trends calls the trends actor per country with limits and records cost', async () => {
    const f = fakeApify(() => [clockworks, trendsShape, { junk: true }], 0.02);
    const { ctx, store } = makeCtx(ENV);
    const r = await ttTrends(ctx);
    expect(f.tokens[0]).toBe(TOKEN);
    expect(f.calls.map((c) => c.actorId)).toEqual(Array(5).fill('data_xplorer/tiktok-trends'));
    expect(f.calls.map((c) => c.input.country)).toEqual(['US', 'JP', 'VN', 'TH', 'ID']);
    expect(f.calls[0].input).toMatchObject({ period: '7' });
    expect(f.calls[0].input.contentTags).toContain('Fitness');
    expect(f.calls[0].options).toMatchObject({ maxItems: 50, maxTotalChargeUsd: 0.5 }); // Apify's minimum cap; maxItems bounds the charge
    expect(r.costUsd).toBeCloseTo(0.1);
    expect(r.items).toBe(2);
    const v = await store.getVideo('tiktok:7300000000000000001');
    expect(v).toMatchObject({ source: 'tt_trends', isShort: true, country: 'US', latestViews: 1500000 });
    expect(v!.nicheId).toBe(2); // fitness, from searchHashtag
    expect((await store.getVideo('tiktok:7300000000000000004'))!.country).toBe('JP'); // item country wins
  });

  it('tt:hashtags sends every niche hashtag with ~15 per niche', async () => {
    const f = fakeApify(() => [clockworks, apidojo]);
    const actor = 'someone/tiktok-hashtag';
    const { ctx, store } = makeCtx({ ...ENV, APIFY_TIKTOK_HASHTAG_ACTOR: actor });
    const r = await ttHashtags(ctx);
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0].actorId).toBe(actor);
    expect(f.calls[0].input.hashtags).toContain('gymtok');
    expect(f.calls[0].input.resultsPerPage).toBe(8);
    expect(f.calls[0].options.maxItems).toBe(20 * 8);
    expect(r.touchedVideoIds).toHaveLength(2);
    expect((await store.getVideo('tiktok:7300000000000000002'))!.source).toBe('tt_hashtag');
  });

  it('skips when month-to-date spend + estimate would pass the budget', async () => {
    const f = fakeApify(() => [clockworks]);
    const store = new MemoryViralStore();
    const run = await store.startRun('tiktok', 'tt:trends', NOW);
    await store.finishRun({ ...run, status: 'ok', costUsd: 4.97 } as CollectorRun);
    const { ctx } = makeCtx({ ...ENV, TIKTOK_MONTHLY_BUDGET_USD: '5' }, undefined, store);
    const r = await ttTrends(ctx); // 50 × $0.001 = $0.05 > $0.03 left
    expect(r.status).toBe('skipped');
    expect(r.reason).toMatch(/budget/);
    expect(f.calls).toHaveLength(0);
  });

  it('stops mid-run once the budget is used up and reports the actual cost', async () => {
    const f = fakeApify(() => [clockworks], 0.05);
    const { ctx } = makeCtx({ ...ENV, TIKTOK_MONTHLY_BUDGET_USD: '0.12' });
    const r = await ttTrends(ctx);
    expect(f.calls).toHaveLength(2); // $0.05 + $0.05 spent, a third estimate ($0.05) would pass $0.12
    expect(r.costUsd).toBeCloseTo(0.1);
    expect(r.status).toBe('ok');
    expect(r.reason).toMatch(/budget/);
  });

  it('retries a failed actor call once and keeps the token out of errors and logs', async () => {
    const f = fakeApify(() => [clockworks], 0.01, 1);
    const { ctx, logs } = makeCtx(ENV);
    const r = await ttHashtags(ctx);
    expect(f.calls).toHaveLength(2);
    expect(r.items).toBe(1);
    expect(logs.join('\n')).toMatch(/retrying once/);
    expect(logs.join('\n')).not.toContain(TOKEN);

    const f2 = fakeApify(() => [], 0.01, 5);
    const logs2: string[] = [];
    const store = new MemoryViralStore();
    const run = await runJob('tt:hashtags', { store, now: NOW, env: makeCtx(ENV).env, log: (m) => logs2.push(m) });
    expect(f2.calls).toHaveLength(2);
    expect(run.error).toMatch(/Apify .* failed/);
    expect(run.costUsd).toBeGreaterThan(0); // a failed run's possible charge still counts toward the budget
    expect([run.error, ...logs2].join('\n')).not.toContain(TOKEN);
  });

  it('re-check passes due URLs to the URL actor and updates stats', async () => {
    const f = fakeApify(() => [{ ...clockworks, playCount: 2_000_000 }]);
    const { ctx, store } = makeCtx(ENV);
    const due = [
      { id: 'tiktok:7300000000000000001', platform: 'tiktok' as const, url: clockworks.webVideoUrl, source: 'tt_hashtag' as const, firstSeenAt: NOW.toISOString() },
      { id: 'tiktok:7300000000000000009', platform: 'tiktok' as const, url: 'https://www.tiktok.com/@gone/video/7300000000000000009', source: 'tt_trends' as const, firstSeenAt: NOW.toISOString() },
    ];
    await store.putVideos(due);
    const r = await ttRecheck(ctx, due);
    expect(f.calls[0].actorId).toBe('clockworks/tiktok-video-scraper');
    expect(f.calls[0].input.postURLs).toEqual(due.map((d) => d.url));
    expect(f.calls[0].options.maxItems).toBe(2);
    expect(r.touchedVideoIds).toEqual(['tiktok:7300000000000000001']);
    expect((await store.getVideo('tiktok:7300000000000000001'))).toMatchObject({ latestViews: 2_000_000, source: 'tt_hashtag' });
  });
});

describe('TikTok cost of an unfinished run', () => {
  it('counts the charge cap when the actor is still running after the wait (usage so far is not final)', async () => {
    const client: ApifyLike = {
      actor: () => ({ call: async () => ({ id: 'r1', status: 'RUNNING', defaultDatasetId: 'd1', usageTotalUsd: 0.0001 }) }),
      dataset: () => ({ listItems: async () => ({ items: [] }) }),
    };
    setApifyClientFactory(() => client);
    const { ctx } = makeCtx({ ...ENV, TIKTOK_TRENDS_COUNTRIES: 'US' });
    const r = await ttTrends(ctx);
    expect(r.costUsd).toBeCloseTo(50 * 0.001, 6); // TRENDS_PER_COUNTRY x default price, the maxTotalChargeUsd cap
  });
});

describe('TikTok keyword search (campaigns)', () => {
  const item = (id: string, query: string, views: number, lang = 'en') => ({
    id, text: `clip ${id}`, textLanguage: lang, createTimeISO: '2026-12-01T00:00:00.000Z', playCount: views,
    webVideoUrl: `https://www.tiktok.com/@maker${id}/video/${id}`, authorMeta: { id: `a${id}`, name: `maker${id}` }, searchQuery: query,
  });
  it('skips without APIFY_TOKEN', async () => {
    const r = await searchTikTok(['prop hunt funny moments'], { env: readViralEnv({}), store: new MemoryViralStore(), now: NOW });
    expect(r.status).toBe('skipped');
    expect(r.reason).toMatch(/APIFY_TOKEN/);
  });
  it('runs each country, keeps English videos, groups them by phrase (best first) and records the spend', async () => {
    const f = fakeApify((input) => input.proxyCountryCode === 'US'
      ? [item('111', 'prop hunt', 500_000), item('112', 'prop hunt', 900_000), item('113', 'hide and seek', 200_000, 'ja')]
      : [item('112', 'prop hunt', 900_000), item('114', 'hide and seek', 300_000)], 0.02);
    const store = new MemoryViralStore();
    const r = await searchTikTok(['prop hunt', 'hide and seek'], { env: readViralEnv({ ...ENV, TIKTOK_SEARCH_COUNTRIES: 'US,CA' }), store, now: NOW, perQuery: 5 });
    expect(f.calls.map((c) => c.input.proxyCountryCode)).toEqual(['US', 'CA']);
    expect(f.calls[0]).toMatchObject({ actorId: 'clockworks/tiktok-scraper', input: { searchQueries: ['prop hunt', 'hide and seek'], resultsPerPage: 5, searchSection: '/video' }, options: { maxItems: 10 } });
    expect(r.perQuery).toEqual([
      { query: 'prop hunt', videoIds: ['tiktok:112', 'tiktok:111'] },
      { query: 'hide and seek', videoIds: ['tiktok:114'] },
    ]);
    expect(r.costUsd).toBeCloseTo(0.04);
    expect(await store.getVideo('tiktok:113')).toBeNull();
    expect(await store.getVideo('tiktok:112')).toMatchObject({ source: 'tt_search', latestViews: 900_000 });
    expect(await store.getTiktokSpendThisMonth(NOW)).toBeCloseTo(0.04);
    expect((await store.listRuns()).some((x) => x.job === 'tt:search')).toBe(true);
  });
  it('stops before passing the monthly budget', async () => {
    const f = fakeApify(() => [item('1', 'q', 1)]);
    const r = await searchTikTok(['q'], { env: readViralEnv({ ...ENV, TIKTOK_MONTHLY_BUDGET_USD: '0.001' }), store: new MemoryViralStore(), now: NOW, perQuery: 10 });
    expect(f.calls).toHaveLength(0);
    expect(r.status).toBe('skipped');
    expect(r.reason).toMatch(/budget/);
  });
  it('downloads one video for the analyzer and returns its file link', async () => {
    const f = fakeApify(() => [{ id: '9', mediaUrls: ['https://api.apify.com/v2/key-value-stores/s/records/9.mp4'] }], 0.004);
    const link = await tiktokVideoFile('https://www.tiktok.com/@a/video/9', { env: readViralEnv(ENV), store: new MemoryViralStore(), now: NOW });
    expect(link).toBe('https://api.apify.com/v2/key-value-stores/s/records/9.mp4');
    expect(f.calls[0].input).toMatchObject({ postURLs: ['https://www.tiktok.com/@a/video/9'], shouldDownloadVideos: true });
  });
});
