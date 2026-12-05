import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Campaign } from '../../api-client';
import { campaignQueries, campaignVideos, keywordQueries, runCampaignTrends, validQueries } from '../index';

const chameleon: Campaign = {
  id: 'meccha-chameleon-hide-test', title: 'Hide in plain sight with your friends', brand: 'Meccha Chameleon',
  brief: 'Meccha Chameleon is an indie multiplayer hide and seek game: paint yourself to blend into the map while friends hunt you. Film a funny round with your friends.',
  niche: 'creator_media', category: 'gaming', reward: '$3 per 1,000 views', introBonus: 'bonus', createdAt: '2026-12-05T00:00:00Z',
};
const saved = { ...process.env };
let tmp: string;
beforeAll(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'weft-trends-')); process.env.WEFT_DATA_DIR = tmp; delete process.env.ANTHROPIC_API_KEY; });
afterAll(() => { process.env = { ...saved }; fs.rmSync(tmp, { recursive: true, force: true }); });

describe('search phrases', () => {
  it('keyword fallback: about the game type, never the brand name, plus the category search', async () => {
    const qs = keywordQueries(chameleon);
    console.log('fallback queries:', qs);
    expect(qs.length).toBeGreaterThanOrEqual(2);
    expect(qs.join(' ')).not.toMatch(/meccha|chameleon/);
    expect(qs[0]).toMatch(/funny moments$/);
    expect((await campaignQueries(chameleon)).source).toBe('keywords');
  });
  it('AI phrases are cleaned: no brand words, links or hashtags', () => {
    expect(validQueries(['hide and seek multiplayer game funny', 'meccha chameleon gameplay', '#prop hunt', 'prop hunt funny moments', 'x'], 'Meccha Chameleon'))
      .toEqual(['hide and seek multiplayer game funny', 'prop hunt funny moments']);
  });
});

describe('running the searches', () => {
  it('skips cleanly without a YouTube key and says why', async () => {
    delete process.env.YOUTUBE_API_KEY;
    const t = await runCampaignTrends(chameleon);
    expect(t.status).toBe('skipped');
    expect(t.queries.length).toBeGreaterThanOrEqual(2);
  });
  it('searches short English videos from the last 30 days for each phrase and links them to the campaign', async () => {
    process.env.YOUTUBE_API_KEY = 'test-key';
    const calls: URL[] = [];
    const fake = (async (input: RequestInfo | URL) => {
      const u = new URL(String(input)); calls.push(u);
      if (u.pathname.endsWith('/search')) {
        const q = u.searchParams.get('q')!.replace(/\W+/g, '').slice(0, 6);
        return new Response(JSON.stringify({ items: [1, 2].map((i) => ({ id: { videoId: `${q}${i}`.padEnd(11, 'x').slice(0, 11) } })) }));
      }
      const ids = u.searchParams.get('id')!.split(',');
      return new Response(JSON.stringify({ items: ids.map((id, i) => ({ id, snippet: { title: `T ${id}`, channelId: 'UCx', channelTitle: 'C', publishedAt: '2026-12-01T00:00:00Z' }, contentDetails: { duration: 'PT40S' }, statistics: { viewCount: String(1000 * (i + 1)), likeCount: '10', commentCount: '1' } })) }));
    }) as typeof fetch;
    const now = new Date('2026-12-05T12:00:00Z');
    const t = await runCampaignTrends({ ...chameleon, id: 'meccha-run-test' }, { fetch: fake, now });
    const searches = calls.filter((u) => u.pathname.endsWith('/search'));
    expect(searches.length).toBe(t.queries.length);
    expect(Object.fromEntries(searches[0].searchParams)).toMatchObject({ videoDuration: 'short', relevanceLanguage: 'en', order: 'viewCount', type: 'video' });
    expect(Date.parse(searches[0].searchParams.get('publishedAfter')!)).toBe(now.getTime() - 30 * 86_400_000);
    expect(t.status).toBe('done');
    expect(t.searchesUsed).toBe(t.queries.length);
    expect((await campaignVideos('meccha-run-test')).length).toBeGreaterThan(0);
    // runs once: a second call within a day makes no new searches
    const before = calls.length;
    await runCampaignTrends({ ...chameleon, id: 'meccha-run-test' }, { fetch: fake, now });
    expect(calls.length).toBe(before);
  });
});
