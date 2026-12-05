import { createHmac } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/server', async (orig) => ({ ...(await orig<typeof import('next/server')>()), connection: async () => {} }));
const ai = vi.hoisted(() => ({ generateText: vi.fn<(o: { system: string; prompt: string }) => Promise<string | null>>(async () => null) }));
vi.mock('../../ai', () => ({ generateText: ai.generateText, aiEnabled: () => false }));

import { Nango } from '@nangohq/node';
import { POST as analyzeRoute } from '@/app/api/creator/analyze/route';
import { GET as connectionsRoute } from '@/app/api/creator/connections/route';
import { POST as connectRoute } from '@/app/api/creator/connect-session/route';
import { POST as correctRoute } from '@/app/api/creator/niche/correct/route';
import { GET as nicheRoute } from '@/app/api/creator/niche/route';
import { POST as webhookRoute } from '@/app/api/creator/webhook/route';
import { NextRequest } from 'next/server';
import type { Campaign, CampaignCategoryId, CreatorPost, NicheProfile, PostTag } from '../../api-client';
import { buildIndex } from '../../graph';
import { NOW, upload } from '../../graph/__tests__/fixtures';
import { viewerFit } from '../../campaigns/match';
import { getStore } from '../../store';
import { aggregate, postWeights, summaryFor } from '../aggregate';
import { readInstagramExportPosts } from '../instagram-export';
import { setNangoForTests, type ProxyClient, type ProxyRequest } from '../nango';
import {
  mapInstagramMedia, mapInstagramMe, mapTikTokUser, mapTikTokVideos, mapYouTubeChannel, mapYouTubePlaylistItems, mapYouTubeTitles,
  mapYouTubeVideos, readPlatform,
} from '../platforms';
import { sanitizePost } from '../posts';
import { readCreatorNiches } from '../store';
import { keywordTag, parseAiTags, tagPosts } from '../tagger';

const LENA = 'li:lena-park-films';
const fixture = (name: string): unknown => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', `${name}.json`), 'utf8'));
const post = (id: string, caption: string, extra: Partial<CreatorPost> = {}): CreatorPost =>
  sanitizePost({ id, platform: 'tiktok', caption, ...extra })!;

/** 12 posts: comedy skits (big) mixed with Toronto food (smaller). */
const LENA_POSTS = [
  { caption: 'POV: your roommate eats your leftovers 😂 #comedy #skit', views: 250000 },
  { caption: 'when the prof says the exam is open book #funny #studentlife', views: 180000 },
  { caption: 'POV: group project with that one guy #comedy', views: 120000 },
  { caption: 'skit: my mom finding my receipts 😂 #skits', views: 95000 },
  { caption: 'when your roommate says "one episode" #relatable #funny', views: 88000 },
  { caption: 'POV: first day at uni #comedy #pov', views: 70000 },
  { caption: 'parody of every barista ever #comedy', views: 64000 },
  { caption: 'best ramen in Toronto?? rating 5 spots #foodtok #toronto', views: 40000 },
  { caption: 'Toronto brunch spots ranked #torontofood #brunch', views: 22000 },
  { caption: 'trying the viral patty from Kensington #foodie #toronto', views: 15000 },
  { caption: 'dumplings under $10 in Chinatown Toronto #foodtok', views: 9000 },
  { caption: 'skit night with the crew lol #comedy', views: 5000 },
].map((p, i) => ({ id: `tiktok:lena-${i}`, platform: 'tiktok', ...p }));

async function call(route: (r: Request) => Promise<Response>, url: string, body: unknown, headers: Record<string, string> = {}) {
  const res = await route(new Request(`http://x${url}`, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers }));
  return { status: res.status, body: await res.json() };
}
async function get(route: (r: NextRequest) => Promise<Response>, url: string) {
  const res = await route(new NextRequest(`http://x${url}`));
  return { status: res.status, body: await res.json() };
}

let tmp: string;
let member: { id: string; token: string };
beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'weft-creator-'));
  process.env.WEFT_DATA_DIR = tmp;
  const res = await getStore().saveUpload({
    version: 1, uploader: { name: 'Casey Creator', linkedin: 'casey-creator-zz' },
    consent: { acceptedAt: '2026-12-05T10:00:00.000Z', shareContactsInWeb: true },
    linkedin: { connections: [{ slug: 'lena-park-films', firstName: 'Lena', lastName: 'Park' }], positions: [], education: [], skills: [] },
    stats: { rowsSeen: 1, rowsDropped: 0 },
  });
  member = { id: res.uploaderId, token: res.deleteToken };
});
beforeEach(() => {
  fs.rmSync(path.join(tmp, 'creators'), { recursive: true, force: true });
  ai.generateText.mockReset();
  ai.generateText.mockResolvedValue(null);
  setNangoForTests(undefined);
  delete process.env.NANGO_SECRET_KEY;
  delete process.env.NANGO_WEBHOOK_SECRET;
});
afterEach(() => setNangoForTests(undefined));
afterAll(() => {
  delete process.env.WEFT_DATA_DIR;
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('keyword tagger', () => {
  it('tags comedy skits and Toronto food with sub-niche, format and tone', () => {
    const skit = keywordTag(post('tiktok:1', 'POV: when the prof says the exam is open book 😂 #comedy #studentlife'))!;
    expect(skit).toMatchObject({ niche: 'comedy', format: 'skit', tone: 'funny', subNiche: 'student life skits' });
    const food = keywordTag(post('tiktok:2', 'best ramen in Toronto, rating 5 spots #foodtok'))!;
    expect(food).toMatchObject({ niche: 'food', format: 'review', subNiche: 'Toronto food spots' });
    expect(food.confidence).toBeGreaterThan(0);
    expect(food.confidence).toBeLessThanOrEqual(1);
  });
  it('leaves posts without any signal untagged', () => {
    expect(keywordTag(post('tiktok:3', 'hello there'))).toBeNull();
  });
});

describe('AI tagger', () => {
  const posts = [post('tiktok:a', 'roommate skit 😂 #comedy'), post('tiktok:b', 'ramen in toronto #foodtok'), post('tiktok:c', 'gym day #fitness')];

  it('uses valid JSON and validates every field', async () => {
    ai.generateText.mockResolvedValueOnce('```json\n' + JSON.stringify({ tags: [
      { postId: 'tiktok:a', niche: 'comedy', subNiche: 'roommate skits that are far too long for the forty char limit', format: 'skit', tone: 'funny', confidence: 0.9 },
      { postId: 'tiktok:b', niche: 'food', subNiche: 'Toronto ramen', format: 'mukbang', tone: 'hungry', confidence: 7 },
      { postId: 'tiktok:c', niche: 'fitness', subNiche: 'gym', format: 'vlog', tone: 'inspiring', confidence: 0.7 },
    ] }) + '\n```');
    const { tags, source } = await tagPosts(posts, {}, true);
    expect(source).toBe('ai');
    const [a, b] = tags;
    expect(a.subNiche.length).toBeLessThanOrEqual(40);
    expect(b).toMatchObject({ niche: 'food', format: 'other', confidence: 1 });
    expect(['funny', 'informative', 'inspiring', 'calm', 'dramatic', 'edgy', 'wholesome']).toContain(b.tone);
  });

  it('falls back to keywords on invalid JSON', async () => {
    ai.generateText.mockResolvedValueOnce('Sure! Here are the tags: comedy, food');
    const { tags, source } = await tagPosts(posts, {}, true);
    expect(source).toBe('keywords');
    expect(tags.map((t) => t.niche)).toEqual(['comedy', 'food', 'fitness']);
  });

  it('fills skipped and unknown-niche posts from keywords on partial JSON', async () => {
    ai.generateText.mockResolvedValueOnce(JSON.stringify([
      { postId: 'tiktok:a', niche: 'comedy', subNiche: 'roommate skits', format: 'skit', tone: 'funny', confidence: 0.8 },
      { postId: 'tiktok:b', niche: 'cooking', subNiche: 'x', format: 'review', tone: 'calm' },
      { postId: 'tiktok:zzz', niche: 'tech' },
    ]));
    const { tags, source } = await tagPosts(posts, {}, true);
    expect(source).toBe('ai');
    expect(tags.find((t) => t.postId === 'tiktok:a')!.subNiche).toBe('roommate skits');
    expect(tags.find((t) => t.postId === 'tiktok:b')!.niche).toBe('food');
    expect(tags.find((t) => t.postId === 'tiktok:c')!.niche).toBe('fitness');
    expect(tags.some((t) => t.postId === 'tiktok:zzz')).toBe(false);
  });

  it('includes past corrections as examples and applies per-post corrections', async () => {
    ai.generateText.mockResolvedValueOnce(null);
    const corrections = [{ postId: 'tiktok:b', text: 'ramen in toronto', niche: 'travel' as const, subNiche: 'Toronto lifestyle', at: 'x' }];
    const { tags } = await tagPosts(posts, { corrections }, true);
    expect(ai.generateText.mock.calls[0][0].prompt).toContain('Toronto lifestyle');
    expect(tags.find((t) => t.postId === 'tiktok:b')).toMatchObject({ niche: 'travel', subNiche: 'Toronto lifestyle', confidence: 1 });
  });

  it('parseAiTags ignores garbage', () => {
    expect(parseAiTags(null, posts).size).toBe(0);
    expect(parseAiTags('{"tags": "nope"}', posts).size).toBe(0);
  });
});

describe('aggregation', () => {
  const tag = (postId: string, niche: PostTag['niche'], subNiche: string, format: PostTag['format'] = 'skit', tone: PostTag['tone'] = 'funny'): PostTag =>
    ({ postId, niche, subNiche, format, tone, confidence: 0.8 });

  it('weights by performance rank within each platform', () => {
    const w = postWeights([post('tiktok:1', 'a', { views: 10 }), post('tiktok:2', 'b', { views: 1000 }), post('tiktok:3', 'c', { views: 100 }),
      sanitizePost({ id: 'x', platform: 'instagram', caption: 'solo', likes: 5 })!]);
    expect(w.get('tiktok:1')).toBe(0.5);
    expect(w.get('tiktok:3')).toBe(0.75);
    expect(w.get('tiktok:2')).toBe(1);
    expect(w.get('instagram:x')).toBe(1);
  });

  it('computes shares, main, secondary over 15%, examples, formats, tones and summary', () => {
    const posts = [
      post('t:1', 'a', { views: 900 }), post('t:2', 'b', { views: 800 }), post('t:3', 'c', { views: 700 }), post('t:4', 'd', { views: 600 }),
      post('t:5', 'e', { views: 500 }), post('t:6', 'f', { views: 400 }), post('t:7', 'g', { views: 50 }), post('t:8', 'h', { views: 10 }),
    ];
    const tags = [
      tag('t:1', 'comedy', 'student life skits'), tag('t:2', 'comedy', 'student life skits'), tag('t:3', 'comedy', 'roommate skits'),
      tag('t:4', 'comedy', 'student life skits'), tag('t:5', 'food', 'Toronto food spots', 'review', 'informative'),
      tag('t:6', 'food', 'Toronto food spots', 'review', 'informative'), tag('t:7', 'fitness', 'gym'), tag('t:8', 'music', 'covers'),
    ];
    const p = aggregate({ personId: 'li:x', posts, tags, source: 'keywords' })!;
    const total = [p.main, ...p.secondary].reduce((s, x) => s + x.share, 0);
    expect(p.main).toMatchObject({ niche: 'comedy', label: 'Comedy', subNiche: 'student life skits' });
    expect(p.main.examples.map((e) => e.id)).toEqual(['t:1', 't:2', 't:3']);
    expect(p.secondary.map((s) => s.niche)).toEqual(['food']);
    expect(p.secondary[0].share).toBeGreaterThan(0.15);
    expect(total).toBeLessThanOrEqual(1.001);
    // Weighted: comedy holds the top 4 posts, so it is above its plain 50% post count.
    expect(p.main.share).toBeGreaterThan(0.5);
    expect(p.formats[0].format).toBe('skit');
    expect(p.formats.reduce((s, f) => s + f.share, 0)).toBeCloseTo(1, 2);
    expect(p.tones.reduce((s, f) => s + f.share, 0)).toBeCloseTo(1, 2);
    expect(p.summary).toBe(`Comedy → student life skits (${Math.round(p.main.share * 100)}%), Toronto food spots (${Math.round(p.secondary[0].share * 100)}%)`);
    expect(p).toMatchObject({ postsAnalyzed: 8, platforms: ['tiktok'], corrected: false, source: 'keywords' });
  });

  it('summary format', () => {
    const s = (niche: 'comedy' | 'travel', label: string, share: number, subNiche?: string) => ({ niche, label, share, subNiche, examples: [] });
    expect(summaryFor(s('comedy', 'Comedy', 0.72, 'student life skits'), [s('travel', 'Travel', 0.18, 'Toronto lifestyle')]))
      .toBe('Comedy → student life skits (72%), Toronto lifestyle (18%)');
    expect(summaryFor(s('comedy', 'Comedy', 1), [])).toBe('Comedy → comedy (100%)');
  });

  it('a main override wins and is marked corrected', () => {
    const posts = [post('t:1', 'a', { views: 9 }), post('t:2', 'b', { views: 1 })];
    const p = aggregate({ personId: 'li:x', posts, tags: [tag('t:1', 'comedy', 'skits'), tag('t:2', 'food', 'eats')], source: 'keywords', mainOverride: { niche: 'food', subNiche: 'Toronto eats' } })!;
    expect(p.main).toMatchObject({ niche: 'food', subNiche: 'Toronto eats' });
    expect(p.secondary.map((s) => s.niche)).toEqual(['comedy']);
    expect(p.corrected).toBe(true);
  });

  it('returns null without tags', () => {
    expect(aggregate({ personId: 'li:x', posts: [post('t:1', 'a')], tags: [], source: 'keywords' })).toBeNull();
  });
});

describe('platform mapping (fixtures, no network)', () => {
  it('TikTok', () => {
    expect(mapTikTokUser(fixture('tiktok-user')).bio).toContain('Toronto');
    const { posts, hasMore } = mapTikTokVideos(fixture('tiktok-videos'));
    expect(hasMore).toBe(false);
    expect(posts).toHaveLength(2);
    expect(posts[0]).toMatchObject({ id: 'tiktok:7301', url: 'https://www.tiktok.com/@lena/video/7301', views: 250000, likes: 30000, comments: 400, shares: 900, hashtags: ['comedy', 'roommates'] });
    expect(posts[0].publishedAt).toBe(new Date(1764000000 * 1000).toISOString());
    expect(posts[1]).toMatchObject({ id: 'tiktok:7302', views: 1200 });
    expect(posts[1].likes).toBeUndefined();
  });
  it('YouTube', () => {
    expect(mapYouTubeChannel(fixture('youtube-channel'))).toEqual({ bio: 'Sketch comedy from Toronto', uploadsPlaylist: 'UU1' });
    expect(mapYouTubePlaylistItems(fixture('youtube-playlist'))).toEqual(['v1', 'v2']);
    const videos = mapYouTubeVideos(fixture('youtube-videos'));
    expect(videos[0]).toMatchObject({ id: 'youtube:v1', views: 54000, likes: 3000, comments: 120, coverUrl: 'https://i.ytimg.com/h.jpg', hashtags: ['comedy', 'studentlife'] });
    expect(videos[1]).toMatchObject({ id: 'youtube:v2', title: 'Gym fails compilation' });
    expect(mapYouTubeTitles(fixture('youtube-subs'))).toEqual(['Smosh', 'Babish Culinary Universe']);
  });
  it('Instagram', () => {
    expect(mapInstagramMe(fixture('instagram-me')).bio).toBe('comedy + eats');
    const media = mapInstagramMedia(fixture('instagram-media'));
    expect(media).toHaveLength(2);
    expect(media[0]).toMatchObject({ id: 'instagram:1801', url: 'https://www.instagram.com/p/AAA/', likes: 900, comments: 30, coverUrl: 'https://scontent.cdninstagram.com/a.jpg' });
    expect(media[1].coverUrl).toBe('https://scontent.cdninstagram.com/t.jpg');
  });
  it('readPlatform calls the official endpoints through the proxy', async () => {
    const calls: string[] = [];
    const client: ProxyClient = {
      async get<T>(c: ProxyRequest) {
        calls.push(`GET ${c.endpoint}${c.params?.myRating ? '?like' : ''}`);
        const map: Record<string, string> = { '/youtube/v3/channels': 'youtube-channel', '/youtube/v3/playlistItems': 'youtube-playlist', '/youtube/v3/subscriptions': 'youtube-subs' };
        const name = c.endpoint === '/youtube/v3/videos' ? (c.params?.myRating ? 'youtube-subs' : 'youtube-videos') : map[c.endpoint];
        return { data: fixture(name) as T };
      },
      async post<T>() { throw new Error('unused'); return { data: null as T }; },
    };
    const read = await readPlatform(client, 'youtube', 'conn-1');
    expect(calls).toEqual(['GET /youtube/v3/channels', 'GET /youtube/v3/playlistItems', 'GET /youtube/v3/videos', 'GET /youtube/v3/subscriptions', 'GET /youtube/v3/videos?like']);
    expect(read.posts).toHaveLength(2);
    expect(read.interests).toContain('Smosh');
  });
  it('Instagram export posts', () => {
    const text = JSON.stringify([
      { media: [{ uri: 'media/posts/202611/abc.jpg', creation_timestamp: 1764000000, title: 'Toronto brunch Ã© #brunch' }] },
      { media: [{ uri: 'media/posts/202611/def.jpg', creation_timestamp: 1764000100, title: '' }] },
    ]);
    const posts = readInstagramExportPosts(text);
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ platform: 'instagram', caption: 'Toronto brunch é #brunch', hashtags: ['brunch'] });
    expect(readInstagramExportPosts(JSON.stringify({ ig_reels_media: [{ media: [{ uri: 'r.mp4', creation_timestamp: 1, title: 'skit #comedy' }] }] }), 'reel')).toHaveLength(1);
  });
});

describe('routes', () => {
  it('analyze, niche, correction (seed persona needs no token)', async () => {
    const res = await call(analyzeRoute, '/api/creator/analyze', { uploader: LENA, posts: LENA_POSTS, bio: 'Toronto \u0007comedy' });
    expect(res.status).toBe(200);
    const profile = res.body as NicheProfile;
    expect(profile.main.niche).toBe('comedy');
    expect(profile.secondary.map((s) => s.niche)).toContain('food');
    expect(profile.main.examples.length).toBeLessThanOrEqual(3);
    expect(profile.source).toBe('keywords');

    const pub = await get(nicheRoute, `/api/creator/niche?person=${LENA}`);
    expect(pub.body.summary).toBe(profile.summary);
    expect((await get(nicheRoute, '/api/creator/niche?person=li:nobody-zz')).body).toBeNull();

    // main override, then a per-post fix: the override survives
    const main = await call(correctRoute, '/api/creator/niche/correct', { uploader: LENA, correction: { main: { niche: 'food', subNiche: 'Toronto eats' } } });
    expect(main.body).toMatchObject({ main: { niche: 'food', subNiche: 'Toronto eats' }, corrected: true });
    const fix = await call(correctRoute, '/api/creator/niche/correct', { uploader: LENA, correction: { postId: 'tiktok:lena-11', niche: 'music', subNiche: 'open mic' } });
    expect(fix.status).toBe(200);
    expect(fix.body.main.niche).toBe('food');

    // corrections persist and feed the next analysis
    const again = await call(analyzeRoute, '/api/creator/analyze', { uploader: LENA, posts: LENA_POSTS });
    expect(again.body.main.niche).toBe('food');
    expect(again.body.corrected).toBe(true);

    // the index picks up the detected niches as interest hubs (the store re-checks files every 500 ms)
    await new Promise((r) => setTimeout(r, 600));
    const idx = await getStore().getIndex();
    expect(idx.creatorNiches?.get(LENA)?.[0]).toBe('food');
    expect([...(idx.interestSources.get(LENA)?.keys() ?? [])].some((h) => h.includes('food'))).toBe(true);
    expect(readCreatorNiches().get(LENA)).toContain('comedy');

    expect((await call(correctRoute, '/api/creator/niche/correct', { uploader: LENA, correction: { postId: 'tiktok:nope', niche: 'food' } })).status).toBe(404);
    expect((await call(correctRoute, '/api/creator/niche/correct', { uploader: LENA, correction: { main: { niche: 'cooking' } } })).status).toBe(400);
  });

  it('checks the delete token for real members', async () => {
    const body = { uploader: member.id, posts: LENA_POSTS.slice(0, 3) };
    expect((await call(analyzeRoute, '/api/creator/analyze', body)).status).toBe(403);
    expect((await call(analyzeRoute, '/api/creator/analyze', { ...body, token: 'wrong' })).status).toBe(403);
    expect((await call(analyzeRoute, '/api/creator/analyze', { ...body, token: member.token })).status).toBe(200);
    expect((await get(connectionsRoute, `/api/creator/connections?uploader=${member.id}`)).status).toBe(403);
    expect((await call(correctRoute, '/api/creator/niche/correct', { uploader: member.id, correction: { main: { niche: 'food' } } })).status).toBe(403);
    expect((await call(analyzeRoute, '/api/creator/analyze', { uploader: 'li:nobody-zz', posts: LENA_POSTS })).status).toBe(403);
  });

  it('without Nango: unavailable connections, 503 connect-session and webhook, analyze with pasted posts still works', async () => {
    const conns = await get(connectionsRoute, `/api/creator/connections?uploader=${LENA}`);
    expect(conns.body.available).toBe(false);
    expect(conns.body.platforms).toHaveLength(3);
    expect(conns.body.platforms.every((p: { connected: boolean; reason?: string }) => !p.connected && p.reason)).toBe(true);
    expect((await call(connectRoute, '/api/creator/connect-session', { uploader: LENA, platform: 'tiktok' })).status).toBe(503);
    expect((await call(analyzeRoute, '/api/creator/analyze', { uploader: LENA })).status).toBe(503);
    expect((await call(analyzeRoute, '/api/creator/analyze', { uploader: LENA, posts: LENA_POSTS })).status).toBe(200);
    expect((await call(webhookRoute, '/api/creator/webhook', '{}')).status).toBe(503);
  });

  it('webhook rejects bad signatures and records a signed connection', async () => {
    process.env.NANGO_SECRET_KEY = 'test-secret';
    process.env.NANGO_WEBHOOK_SECRET = 'hook-secret';
    setNangoForTests(new Nango({ apiKey: 'test-secret', webhookSigningKey: 'hook-secret', host: 'http://127.0.0.1:9' }));
    const payload = JSON.stringify({ type: 'auth', operation: 'creation', success: true, connectionId: 'conn-xyz', providerConfigKey: 'tiktok', provider: 'tiktok', environment: 'dev', authMode: 'OAUTH2', endUser: { endUserId: LENA } });
    expect((await call(webhookRoute, '/api/creator/webhook', payload)).status).toBe(401);
    expect((await call(webhookRoute, '/api/creator/webhook', payload, { 'x-nango-hmac-sha256': 'f'.repeat(64) })).status).toBe(401);
    const sig = createHmac('sha256', 'hook-secret').update(payload).digest('hex');
    const ok = await call(webhookRoute, '/api/creator/webhook', payload, { 'x-nango-hmac-sha256': sig });
    expect(ok).toMatchObject({ status: 200, body: { recorded: true } });
    const conns = await get(connectionsRoute, `/api/creator/connections?uploader=${LENA}`);
    expect(conns.body.available).toBe(true);
    expect(conns.body.platforms.find((p: { platform: string }) => p.platform === 'tiktok').connected).toBe(true);
  });
});

describe('use elsewhere', () => {
  it('detected niches become interest hubs and lift campaign fit', () => {
    const uploads = [upload({ name: 'Vera Viewer', li: 'vera', positions: [{ company: 'Acme', title: 'Software Engineer' }] })];
    const campaign: Campaign = {
      id: 'c', title: 't', brand: 'b', brief: 'x', niche: 'creator_media', category: 'comedy', reward: '$1', introBonus: '+$1', createdAt: '2026-12-01T00:00:00.000Z',
    };
    const plain = buildIndex(uploads, 1, NOW);
    const withNiche = buildIndex(uploads, 1, NOW, { creatorNiches: new Map<string, CampaignCategoryId[]>([['li:vera', ['comedy', 'food']]]) });
    expect([...(plain.interestSources.get('li:vera')?.keys() ?? [])]).toHaveLength(0);
    expect(withNiche.interestSources.get('li:vera')?.size).toBe(2);
    expect(withNiche.interestSources.get('li:vera')?.values().next().value).toEqual(['niche']);
    const before = viewerFit(plain, 'li:vera', campaign);
    const after = viewerFit(withNiche, 'li:vera', campaign);
    expect(after.score).toBeGreaterThan(before.score);
    expect(after.reasons[0]).toBe('Your posts are mostly Comedy');
  });
});
