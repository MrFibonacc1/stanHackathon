import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseVideoUrl, refreshTracked, trackedFor, trackVideo, untrackVideo } from '../index';
import { creatorDashboard } from '../../dashboard';

let tmp: string;
const saved = process.env.YOUTUBE_API_KEY;
let views = 1000;
let calls = 0;
const fakeFetch = (async (input: RequestInfo | URL) => {
  calls++;
  const u = new URL(String(input));
  expect(u.pathname).toBe('/youtube/v3/videos');
  const ids = u.searchParams.get('id')!.split(',');
  return new Response(JSON.stringify({ items: ids.filter((id) => id !== 'gone0000000').map((id) => ({
    id, snippet: { title: `Video ${id}`, channelId: 'UCabc', channelTitle: 'Lena Films', publishedAt: '2026-12-04T10:00:00Z', thumbnails: { high: { url: 'https://i.ytimg.com/x.jpg' } } },
    statistics: { viewCount: String(views), likeCount: '50', commentCount: '5' },
  })) }), { status: 200 });
}) as typeof fetch;

beforeAll(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'weft-track-')); process.env.WEFT_DATA_DIR = tmp; process.env.YOUTUBE_API_KEY = 'test-key'; process.env.WEFT_DEMO_DATA = 'off'; });
afterAll(() => { delete process.env.WEFT_DATA_DIR; delete process.env.WEFT_DEMO_DATA; process.env.YOUTUBE_API_KEY = saved; fs.rmSync(tmp, { recursive: true, force: true }); });

describe('video links', () => {
  it('reads YouTube links in every common shape', () => {
    for (const u of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10', 'https://youtu.be/dQw4w9WgXcQ', 'https://youtube.com/shorts/dQw4w9WgXcQ', 'https://m.youtube.com/watch?v=dQw4w9WgXcQ']) {
      expect(parseVideoUrl(u)).toMatchObject({ platform: 'youtube', videoId: 'dQw4w9WgXcQ' });
    }
    expect(parseVideoUrl('https://www.tiktok.com/@a/video/7234567890123456789')?.platform).toBe('tiktok');
    expect(parseVideoUrl('https://www.instagram.com/reel/Cabc123xyz/')?.platform).toBe('instagram');
    expect(parseVideoUrl('https://example.com/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(parseVideoUrl('not a link')).toBeNull();
  });
});

describe('errors reach the client with their status', () => {
  it('a TikTok link answers 501 coming soon, not a 500', async () => {
    const { failFrom } = await import('../../store/http');
    const err = await trackVideo({ viewer: 'li:lena-park-films', url: 'https://www.tiktok.com/@a/video/7234567890123456789' }).catch((e) => e);
    const res = failFrom(err);
    expect(res.status).toBe(501);
    expect((await res.json()).error).toMatch(/coming soon/);
  });
});

describe('tracking', () => {
  it('adds a video, reads its views, and refreshes with a new snapshot', async () => {
    const v = await trackVideo({ viewer: 'li:lena-park-films', url: 'https://youtu.be/AAAAAAAAAAA' }, { fetch: fakeFetch });
    expect(v).toMatchObject({ platform: 'youtube', views: 1000, verified: false, status: 'tracking' });
    expect(v.snapshots).toHaveLength(1);
    views = 2500;
    const r = await refreshTracked({ personId: 'li:lena-park-films', fetch: fakeFetch });
    expect(r.refreshed).toBe(1);
    const [again] = trackedFor('li:lena-park-films', null);
    expect(again.views).toBe(2500);
    expect(again.snapshots).toHaveLength(2);
    // a second manual refresh within 10 minutes makes no call
    const before = calls;
    await refreshTracked({ personId: 'li:lena-park-films', fetch: fakeFetch });
    expect(calls).toBe(before);
  });
  it('the dashboard counts tracked views', async () => {
    const d = await creatorDashboard('li:lena-park-films', null);
    expect(d.tracked.count).toBe(1);
    expect(d.tracked.views).toBe(2500);
  });
  it('refuses unsupported platforms, bad links, missing videos and non-members', async () => {
    await expect(trackVideo({ viewer: 'li:lena-park-films', url: 'https://www.tiktok.com/@a/video/7234567890123456789' }, { fetch: fakeFetch })).rejects.toThrow(/coming soon/);
    await expect(trackVideo({ viewer: 'li:lena-park-films', url: 'https://example.com' }, { fetch: fakeFetch })).rejects.toThrow(/YouTube video link/);
    await expect(trackVideo({ viewer: 'li:lena-park-films', url: 'https://youtu.be/gone0000000' }, { fetch: fakeFetch })).rejects.toThrow(/not found/);
    await expect(trackVideo({ viewer: 'li:nobody-zz', url: 'https://youtu.be/AAAAAAAAAAA' }, { fetch: fakeFetch })).rejects.toThrow(/Upload your data/);
  });
  it('removes a tracked video', async () => {
    const [v] = trackedFor('li:lena-park-films', null);
    expect((await untrackVideo({ viewer: 'li:lena-park-films', id: v.id })).removed).toBe(true);
    expect(trackedFor('li:lena-park-films', null)).toHaveLength(0);
  });
});
