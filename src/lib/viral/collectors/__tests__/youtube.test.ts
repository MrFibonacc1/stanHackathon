import { describe, expect, it } from 'vitest';
import { runJob } from '../../jobs';
import { MemoryViralStore } from '../../store';
import { NICHES } from '../../niches';
import { parseIsoDuration } from '../util';
import { queryFor, YoutubeQuota, ytCharts, ytDiscover, ytRecheck, YT_BASE } from '../youtube';
import { fakeFetch, makeCtx, NOW, type Route } from './helpers';

const KEY = 'SECRET-YT-KEY-abc123';
const ENV = { YOUTUBE_API_KEY: KEY, YOUTUBE_REGIONS: 'US' };

// Fixtures shaped like YouTube Data API v3 responses.
function ytVideo(id: string, duration: string, channelId = 'UCchan1', extra: Record<string, unknown> = {}) {
  return {
    kind: 'youtube#video', id,
    snippet: { publishedAt: '2026-12-05T10:00:00Z', channelId, title: `Video ${id}`, channelTitle: 'Chan One', categoryId: '22',
      thumbnails: { default: { url: `https://i.ytimg.com/vi/${id}/default.jpg` }, high: { url: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` } }, ...extra },
    contentDetails: { duration },
    statistics: { viewCount: '120000', likeCount: '5000', commentCount: '300' },
  };
}
const channelsBody = (ids: string[]) => ({
  kind: 'youtube#channelListResponse',
  items: ids.map((id) => ({ kind: 'youtube#channel', id, snippet: { title: 'Chan One', customUrl: '@chanone' },
    statistics: { subscriberCount: '25000', hiddenSubscriberCount: false }, contentDetails: { relatedPlaylists: { uploads: 'UU' + id.slice(2) } } })),
});
const quotaError = { error: { code: 403, message: 'The request cannot be completed because you have exceeded your quota.', errors: [{ reason: 'quotaExceeded', domain: 'youtube.quota' }] } };

/** Standard router: search → 2 ids, videos → short + long, channels, uploads playlist. */
const route: Route = (u) => {
  const ep = u.pathname.split('/').pop();
  if (ep === 'search') return { body: { kind: 'youtube#searchListResponse', items: [{ id: { kind: 'youtube#video', videoId: 'aaa' } }, { id: { kind: 'youtube#video', videoId: 'bbb' } }, { id: { kind: 'youtube#channel', channelId: 'x' } }] } };
  if (ep === 'videos' && u.searchParams.get('chart') === 'mostPopular') return { body: { items: [ytVideo('chart1', 'PT3M30S', 'UCchan2', { categoryId: '10' })] } };
  if (ep === 'videos' && u.searchParams.get('part') === 'statistics') {
    return { body: { items: u.searchParams.get('id')!.split(',').map((id) => ({ id, statistics: { viewCount: '1000', likeCount: '10', commentCount: '1' } })) } };
  }
  if (ep === 'videos') return { body: { items: [ytVideo('aaa', 'PT45S'), ytVideo('bbb', 'PT10M2S')] } };
  if (ep === 'channels') return { body: channelsBody(u.searchParams.get('id')!.split(',')) };
  if (ep === 'playlistItems') return { body: { items: [{ contentDetails: { videoId: 'u1' } }, { contentDetails: { videoId: 'u2' } }, { contentDetails: { videoId: 'u3' } }] } };
  return undefined;
};

describe('parseIsoDuration', () => {
  it('parses common YouTube durations', () => {
    expect(parseIsoDuration('PT45S')).toBe(45);
    expect(parseIsoDuration('PT1M5S')).toBe(65);
    expect(parseIsoDuration('PT3M')).toBe(180);
    expect(parseIsoDuration('PT1H2M3S')).toBe(3723);
    expect(parseIsoDuration('P1DT2H')).toBe(93600);
    expect(parseIsoDuration('PT0S')).toBe(0);
    expect(parseIsoDuration('P0D')).toBe(0);
  });
  it('rejects garbage', () => {
    for (const s of ['', 'P', 'PT', '45', 'PT1X', undefined, null]) expect(parseIsoDuration(s as string)).toBeUndefined();
  });
});

describe('yt:discover', () => {
  it('skips without a key and makes no calls', async () => {
    const f = fakeFetch(route);
    const { ctx } = makeCtx({}, f.fn);
    const r = await ytDiscover(ctx);
    expect(r).toMatchObject({ status: 'skipped', items: 0 });
    expect(r.reason).toMatch(/YOUTUBE_API_KEY/);
    expect(f.calls).toHaveLength(0);
  });

  it('builds search → videos → channels requests and maps videos', async () => {
    const f = fakeFetch(route);
    const { ctx, store } = makeCtx(ENV, f.fn);
    const r = await ytDiscover(ctx);

    const searches = f.calls.filter((c) => c.url.pathname.endsWith('/search'));
    expect(searches).toHaveLength(NICHES.length); // one query per niche × 1 region
    const s = searches[0].url;
    expect(`${s.origin}${s.pathname}`).toBe(`${YT_BASE}/search`);
    expect(Object.fromEntries(s.searchParams)).toMatchObject({
      part: 'snippet', type: 'video', order: 'viewCount', regionCode: 'US', maxResults: '50', key: KEY,
      publishedAfter: new Date(NOW.getTime() - 48 * 3_600_000).toISOString(), q: queryFor(NICHES[0].youtubeQueries, NOW),
      videoDuration: 'short', relevanceLanguage: 'en',
    });
    const v = f.calls.find((c) => c.url.pathname.endsWith('/videos'))!.url;
    expect(v.searchParams.get('part')).toBe('snippet,statistics,contentDetails');
    expect(v.searchParams.get('id')).toBe('aaa,bbb'); // the channel result is ignored
    const ch = f.calls.filter((c) => c.url.pathname.endsWith('/channels'));
    expect(ch).toHaveLength(1); // cached across niches within the run

    const short = await store.getVideo('youtube:aaa');
    const long = await store.getVideo('youtube:bbb');
    expect(short).toMatchObject({ isShort: true, durationSec: 45, country: 'US', source: 'yt_search', url: 'https://www.youtube.com/watch?v=aaa', latestViews: 120000 });
    expect(short!.thumbnailUrl).toContain('hqdefault');
    expect(long).toMatchObject({ isShort: false, durationSec: 602 });
    const creator = await store.getCreator('youtube:UCchan1');
    expect(creator).toMatchObject({ followers: 25000, handle: 'chanone', medianViews: 1000 });
    expect(r.touchedVideoIds?.sort()).toEqual(['youtube:aaa', 'youtube:bbb']);

    // quota: searches use their own bucket (0 units); 10 videos + 1 channels + 1 median lookup (playlistItems + videos)
    expect(r.quotaUnits).toBe(10 + 1 + 2);
    expect(await store.getYoutubeUsage(NOW)).toMatchObject({ units: r.quotaUnits, searches: 10 });
  });

  it('refuses searches before passing the daily unit limit', async () => {
    const f = fakeFetch(route);
    const store = new MemoryViralStore();
    await store.recordYoutubeUsage(9_600, 0, NOW); // 400 left: less than the 500-unit reserve kept for charts and re-checks
    const { ctx } = makeCtx(ENV, f.fn, store);
    const r = await ytDiscover(ctx);
    const searches = f.calls.filter((c) => c.url.pathname.endsWith('/search'));
    expect(searches).toHaveLength(0);
    expect(r.reason).toMatch(/quota/i);
    expect((await store.getYoutubeUsage(NOW)).units).toBe(9_600);
  });

  it('refuses searches past 100 per day', async () => {
    const f = fakeFetch(route);
    const store = new MemoryViralStore();
    await store.recordYoutubeUsage(0, 98, NOW);
    const { ctx } = makeCtx(ENV, f.fn, store);
    await ytDiscover(ctx);
    expect(f.calls.filter((c) => c.url.pathname.endsWith('/search'))).toHaveLength(2);
    expect((await store.getYoutubeUsage(NOW)).searches).toBe(100);
  });

  it('quota tracker allows a call that lands exactly on the limit and refuses one past it', async () => {
    const store = new MemoryViralStore();
    await store.recordYoutubeUsage(9_999, 99, NOW);
    const q = new YoutubeQuota(store, NOW);
    expect(await q.allows('search')).toBe(true); // the 100th search
    expect(await q.allows('videos')).toBe(true); // the 10,000th unit
    await store.recordYoutubeUsage(1, 1, NOW);
    expect(await q.allows('search')).toBe(false);
    expect(await q.allows('videos')).toBe(false);
  });

  it('searches only the first region unless YOUTUBE_SEARCH_REGIONS says otherwise', async () => {
    const one = fakeFetch(route);
    await ytDiscover(makeCtx({ ...ENV, YOUTUBE_REGIONS: 'US,CA' }, one.fn).ctx);
    const regions = (f: typeof one) => [...new Set(f.calls.filter((c) => c.url.pathname.endsWith('/search')).map((c) => c.url.searchParams.get('regionCode')))];
    expect(regions(one)).toEqual(['US']);
    const two = fakeFetch(route);
    await ytDiscover(makeCtx({ ...ENV, YOUTUBE_REGIONS: 'US,CA', YOUTUBE_SEARCH_REGIONS: 'US,CA' }, two.fn).ctx);
    expect(regions(two)).toEqual(['US', 'CA']);
  });

  it('stops for the day on a 403 quotaExceeded', async () => {
    const f = fakeFetch((u) => (u.pathname.endsWith('/search') ? { status: 403, body: quotaError } : route(u)));
    const { ctx, store, logs } = makeCtx(ENV, f.fn);
    const r = await ytDiscover(ctx);
    expect(f.calls).toHaveLength(1);
    expect(r.reason).toMatch(/stopped for the day.*quotaExceeded/);
    expect((await store.getYoutubeUsage(NOW)).units).toBeGreaterThanOrEqual(10_000);
    // later jobs today make no calls
    const f2 = fakeFetch(route);
    const r2 = await ytCharts({ ...ctx, fetch: f2.fn });
    expect(f2.calls).toHaveLength(0);
    expect(r2.reason).toMatch(/quota/i);
    expect([...logs, r.reason, r2.reason].join('\n')).not.toContain(KEY);
  });
});

describe('yt:charts', () => {
  it('fetches mostPopular per region with source yt_chart', async () => {
    const f = fakeFetch(route);
    const { ctx, store } = makeCtx({ ...ENV, YOUTUBE_REGIONS: 'US,GB' }, f.fn);
    const r = await ytCharts(ctx);
    const charts = f.calls.filter((c) => c.url.searchParams.get('chart') === 'mostPopular');
    // per region: the overall chart, then the Music (10) and Gaming (20) charts
    expect(charts.map((c) => `${c.url.searchParams.get('regionCode')}:${c.url.searchParams.get('videoCategoryId') ?? 'all'}`))
      .toEqual(['US:all', 'US:10', 'US:20', 'GB:all', 'GB:10', 'GB:20']);
    expect(charts[0].url.searchParams.get('maxResults')).toBe('50');
    const v = await store.getVideo('youtube:chart1');
    expect(v).toMatchObject({ source: 'yt_chart', isShort: false, durationSec: 210, country: 'US' });
    expect(v!.nicheId).toBe(NICHES.find((n) => n.name === 'music')!.id);
    expect(r.items).toBe(1);
  });
  it('skips a category chart a country does not have and labels the ones it has', async () => {
    const notFound = { error: { code: 400, message: 'The requested video chart is not supported or is not available.', errors: [{ reason: 'videoChartNotFound' }] } };
    const f = fakeFetch((u) => {
      const cat = u.searchParams.get('videoCategoryId');
      if (u.searchParams.get('chart') && cat === '10') return { status: 400, body: notFound };
      if (u.searchParams.get('chart') && cat === '20') return { body: { items: [ytVideo('game1', 'PT40S', 'UCchan3', { categoryId: '22' })] } };
      return route(u);
    });
    const { ctx, store } = makeCtx(ENV, f.fn);
    const r = await ytCharts(ctx);
    expect(r.reason).toBeUndefined();
    expect((await store.getVideo('youtube:game1'))!.nicheId).toBe(NICHES.find((n) => n.name === 'gaming')!.id);
    expect(r.items).toBe(2);
  });
});

describe('youtube re-check', () => {
  it('batches due ids 50 per videos.list call', async () => {
    const f = fakeFetch(route);
    const { ctx, store } = makeCtx(ENV, f.fn);
    const due = Array.from({ length: 120 }, (_, i) => ({
      id: `youtube:v${i}`, platform: 'youtube' as const, url: `https://www.youtube.com/watch?v=v${i}`, source: 'yt_search' as const, firstSeenAt: NOW.toISOString(),
    }));
    await store.putVideos(due);
    const r = await ytRecheck(ctx, due);
    const calls = f.calls.filter((c) => c.url.pathname.endsWith('/videos'));
    expect(calls.map((c) => c.url.searchParams.get('id')!.split(',').length)).toEqual([50, 50, 20]);
    expect(calls[0].url.searchParams.get('part')).toBe('statistics');
    expect(r.quotaUnits).toBe(3);
    expect(r.items).toBe(120);
    expect((await store.getVideo('youtube:v7'))!.latestViews).toBe(1000);
  });
});

describe('through runJob', () => {
  it('registers the jobs and never leaks the key into run errors', async () => {
    const f = fakeFetch(() => ({ status: 400, body: { error: { code: 400, message: `API key not valid. key=${KEY}`, errors: [{ reason: 'badRequest' }] } } }));
    const logs: string[] = [];
    const store = new MemoryViralStore();
    const run = await runJob('yt:charts', { store, now: NOW, fetch: f.fn, env: makeCtx(ENV).env, log: (m) => logs.push(m) });
    expect(run.status).toBe('error');
    expect(run.error).toBeTruthy();
    expect([run.error, ...logs].join('\n')).not.toContain(KEY);
  });
  it('a 5xx is retried once by the job runner', async () => {
    let n = 0;
    const f = fakeFetch((u) => (u.searchParams.get('chart') && n++ === 0 ? { status: 503, body: { error: { message: 'backend' } } } : route(u)));
    const store = new MemoryViralStore();
    const run = await runJob('yt:charts', { store, now: NOW, fetch: f.fn, env: makeCtx(ENV).env, log: () => {} });
    expect(run.status).toBe('ok');
    expect(f.calls.filter((c) => c.url.searchParams.get('chart') && !c.url.searchParams.get('videoCategoryId'))).toHaveLength(2);
  });
});
