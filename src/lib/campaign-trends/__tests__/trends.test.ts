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
beforeAll(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'weft-trends-')); process.env.WEFT_DATA_DIR = tmp; delete process.env.ANTHROPIC_API_KEY; delete process.env.OPENROUTER_API_KEY; });
afterAll(() => { process.env = { ...saved }; fs.rmSync(tmp, { recursive: true, force: true }); });

describe('search phrases', () => {
  it('keyword fallback: about the game type, never the brand name, plus the category search', async () => {
    const qs = keywordQueries(chameleon);
    console.log('fallback queries:', qs);
    expect(qs.length).toBeGreaterThanOrEqual(2);
    expect(qs.join(' ')).not.toMatch(/meccha|chameleon/);   // genre phrases never name the product
    expect(qs[0]).toMatch(/funny moments$/);
    const all = await campaignQueries(chameleon);
    expect(all.source).toBe('keywords');
    expect(all.queries[2]).toBe('meccha chameleon gameplay');   // plus one search for the product itself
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
      // the first is viral English, the second Hindi, then a low-view one
      return new Response(JSON.stringify({ items: ids.map((id, i) => ({
        id,
        snippet: i === 1
          ? { title: 'गाँव में लुका-छिपी', channelId: 'UCx', channelTitle: 'C', publishedAt: '2026-12-01T00:00:00Z' }
          : { title: i === 0 ? `Funny hide and seek game round ${id}` : `Real life hide and seek at school ${id}`, channelId: `UC${id}`, channelTitle: 'C', publishedAt: '2026-12-01T00:00:00Z', defaultAudioLanguage: 'en' },
        contentDetails: { duration: 'PT40S' },
        statistics: { viewCount: String(i === 0 ? 2_500_000 : i === 1 ? 900_000 : 3_000), likeCount: '10', commentCount: '1' },
        status: { madeForKids: false },
      })) }));
    }) as typeof fetch;
    const now = new Date('2026-12-05T12:00:00Z');
    const t = await runCampaignTrends({ ...chameleon, id: 'meccha-run-test' }, { fetch: fake, now });
    const searches = calls.filter((u) => u.pathname.endsWith('/search'));
    expect(searches.length).toBe(t.queries.length);
    expect(Object.fromEntries(searches[0].searchParams)).toMatchObject({ videoDuration: 'short', relevanceLanguage: 'en', order: 'viewCount', type: 'video', videoCategoryId: '20' });
    expect(Date.parse(searches[0].searchParams.get('publishedAfter')!)).toBe(now.getTime() - 180 * 86_400_000);
    expect(searches[2].searchParams.get('q')).toBe('meccha chameleon gameplay'); // the product's own videos
    expect(t.status).toBe('done');
    expect(t.searchesUsed).toBe(t.queries.length);
    const kept = await campaignVideos('meccha-run-test');
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.every((v) => (v.latestViews ?? 0) >= 100_000)).toBe(true);    // under 100K dropped, never relaxed
    expect(t.funnel!.found).toBeGreaterThan(t.funnel!.onTopic);
    expect(Object.values(t.matches ?? {}).every((m) => m.grade >= 2)).toBe(true);
    expect(t.matchSpec?.productType).toBeTruthy();
    expect(kept.some((v) => /लुका/.test(v.title ?? ''))).toBe(false);          // other languages dropped
    // runs once: a second call within a day makes no new searches
    const before = calls.length;
    await runCampaignTrends({ ...chameleon, id: 'meccha-run-test' }, { fetch: fake, now });
    expect(calls.length).toBe(before);
  });
});
