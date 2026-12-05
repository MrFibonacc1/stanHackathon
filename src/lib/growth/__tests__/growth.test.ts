import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/server', async (orig) => ({ ...(await orig<typeof import('next/server')>()), connection: async () => {} }));
const ai = vi.hoisted(() => ({ generateText: vi.fn<(o: { system: string; prompt: string }) => Promise<string | null>>(async () => null) }));
vi.mock('../../ai', () => ({ generateText: ai.generateText, aiEnabled: () => false }));

import { NextRequest } from 'next/server';
import { POST as createRoute, GET as listRoute } from '@/app/api/growth/route';
import { GET as getRoute } from '@/app/api/growth/[id]/route';
import { POST as ideasRoute } from '@/app/api/growth/[id]/ideas/route';
import type { CampaignCategoryId, GrowthCampaign, GrowthMatch, ViralVideo } from '../../api-client';
import { buildIndex, getPath, type GraphIndex } from '../../graph';
import { NOW, upload } from '../../graph/__tests__/fixtures';
import { hopMap } from '../../graph/traverse';
import { MemoryViralStore } from '../../viral/store';
import { NICHES } from '../../viral/niches';
import { createGrowthCampaign, validateGrowthRequest } from '..';
import { cadenceLine, emptyHistory, generateIdeas, loadVideoPool, parseAiIdeas, templateIdeas, type IdeaContext, type VideoPool } from '../ideas';
import { buildGrowthIntro } from '../intro';
import { audienceFit, callName, findGrowthPartners, resolveCategory } from '../match';

const followers = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}_f${i}`);

/**
 * Viewer Vera (li:vera + ig vera.v), a comedy creator with 40 Instagram followers.
 *   Vera -li- Mia, Noor (uploaders, the mutual friends), Dana (Filmmaker), Sam (Accountant), Ava + Bo (uploader creators)
 *   Mia  -li- Pat, Quinn, Rae, Lou (creators, all different companies)
 *   Noor -li- Rio (Video Producer, an older link)
 *   Tess -li- Kit (Filmmaker): strangers, never reachable
 *   Ava has about Vera's audience (35 followers), Bo has 2.
 */
function web(niches: Map<string, CampaignCategoryId[]> = new Map([['li:vera', ['comedy', 'food']]])): GraphIndex {
  return buildIndex([
    upload({
      name: 'Vera Viewer', li: 'vera', ig: 'vera.v', headline: 'Comedy creator',
      positions: [{ company: 'Self', title: 'Content Creator' }],
      conns: [
        { slug: 'mia', name: 'Mia Mutual', company: 'Northwind', position: 'Product Manager', on: '2026-06-01' },
        { slug: 'noor', name: 'Noor Mutual', company: 'Globex', position: 'Recruiter', on: '2026-05-01' },
        { slug: 'dana', name: 'Dana Direct', company: 'Studio D', position: 'Filmmaker', on: '2024-01-01' },
        { slug: 'sam', name: 'Sam Sums', company: 'Ledgerly', position: 'Accountant', on: '2024-01-01' },
        { slug: 'ava', name: 'Ava Equal', company: 'Ava Media', position: 'Content Creator', on: '2025-01-01' },
        { slug: 'bo', name: 'Bo Small', company: 'Bo Media', position: 'Content Creator', on: '2025-01-01' },
      ],
      followers: followers('vera', 40),
    }),
    upload({ name: 'Ava Equal', li: 'ava', ig: 'ava.e', positions: [{ company: 'Ava Media', title: 'Content Creator' }],
      conns: [{ slug: 'vera', name: 'Vera Viewer', on: '2025-01-01' }], followers: followers('ava', 35) }),
    upload({ name: 'Bo Small', li: 'bo', ig: 'bo.s', positions: [{ company: 'Bo Media', title: 'Content Creator' }],
      conns: [{ slug: 'vera', name: 'Vera Viewer', on: '2025-01-01' }], followers: followers('bo', 2) }),
    upload({
      name: 'Mia Mutual', li: 'mia', positions: [{ company: 'Northwind', title: 'Product Manager' }],
      conns: [
        { slug: 'vera', name: 'Vera Viewer', on: '2026-06-01' },
        { slug: 'pat', name: 'Pat Partner', company: 'Pat Co', position: 'Content Creator', on: '2026-03-01' },
        { slug: 'quinn', name: 'Quinn Creator', company: 'Quinn Co', position: 'Filmmaker', on: '2026-03-01' },
        { slug: 'rae', name: 'Rae Reels', company: 'Rae Co', position: 'YouTuber', on: '2026-03-01' },
        { slug: 'lou', name: 'Lou Lens', company: 'Lou Co', position: 'Video Producer', on: '2026-03-01' },
      ],
    }),
    upload({
      name: 'Noor Mutual', li: 'noor', positions: [{ company: 'Globex', title: 'Recruiter' }],
      conns: [
        { slug: 'vera', name: 'Vera Viewer', on: '2026-05-01' },
        { slug: 'rio', name: 'Rio Partner', company: 'Rio Co', position: 'Video Producer', on: '2019-01-01' },
      ],
    }),
    upload({ name: 'Tess Stranger', li: 'tess', conns: [{ slug: 'kit', name: 'Kit Far', company: 'Faraway', position: 'Filmmaker' }] }),
  ], 1, NOW, { creatorNiches: niches });
}

function video(niche: string, i: number, extra: Partial<ViralVideo> = {}): ViralVideo {
  const n = NICHES.find((x) => x.name === niche)!;
  return {
    id: `youtube:t-${niche}-${i}`, platform: (['youtube', 'tiktok', 'instagram'] as const)[i % 3], url: `https://example.com/${niche}/${i}`,
    title: `Sample: The 10-second trick ${niche} (youtube #${i})`, nicheId: n.id, firstSeenAt: new Date(NOW - 3600_000).toISOString(),
    publishedAt: new Date(NOW - 7200_000).toISOString(), source: 'sample', viralScore: 95 - i * 5, sample: true, ...extra,
  } as ViralVideo;
}
async function viralStore(perNiche = 6): Promise<MemoryViralStore> {
  const store = new MemoryViralStore();
  await store.putVideos(NICHES.flatMap((n) => Array.from({ length: perNiche }, (_, i) => video(n.name, i))));
  return store;
}

describe('category resolution', () => {
  it('uses the given category, else the detected main niche, else the strongest field (refined by interests)', () => {
    const idx = web();
    expect(resolveCategory(idx, 'li:vera', 'tech')).toEqual({ category: 'tech', source: 'given' });
    expect(resolveCategory(idx, 'li:vera')).toEqual({ category: 'comedy', source: 'detected' });
    const plain = web(new Map());
    expect(resolveCategory(plain, 'li:vera')).toEqual({ category: 'comedy', source: 'field' }); // creator_media
    const withInterest = buildIndex([upload({ name: 'Fia Food', li: 'fia', positions: [{ company: 'X', title: 'Content Creator' }], niches: ['Food'] })], 1, NOW);
    expect(resolveCategory(withInterest, 'li:fia').category).toBe('food');
    const engineer = buildIndex([upload({ name: 'Eng Eer', li: 'eng', positions: [{ company: 'X', title: 'Software Engineer' }] })], 1, NOW);
    expect(resolveCategory(engineer, 'li:eng')).toEqual({ category: 'tech', source: 'field' });
  });
});

describe('partners', () => {
  it('are only people at hop 1 or 2, never the viewer, with engine-verified paths and real mutuals', () => {
    const idx = web();
    const partners = findGrowthPartners(idx, 'li:vera', 'comedy', 12);
    expect(partners.length).toBeGreaterThan(4);
    const dist = hopMap(idx, 'li:vera', 'social').dist;
    for (const p of partners) {
      expect(p.person.id).not.toBe('li:vera');
      expect([1, 2]).toContain(p.hop);
      expect(dist.get(p.person.id)).toBe(p.hop);
      expect(p.path.found).toBe(true);
      expect(p.path.hops).toBe(p.hop);
      expect(p.path.people[0].id).toBe('li:vera');
      expect(p.path.people.at(-1)!.id).toBe(p.person.id);
      expect(p.path.steps.every((s) => s.via !== 'attr')).toBe(true);
      if (p.hop === 2) {
        expect(p.mutual).toBeDefined();
        expect(p.path.people[1].id).toBe(p.mutual!.id);
        // The mutual really knows both sides.
        expect(getPath(idx, 'li:vera', p.mutual!.id, 'all').hops).toBe(1);
        expect(getPath(idx, p.mutual!.id, p.person.id, 'all').hops).toBe(1);
      } else {
        expect(p.mutual).toBeUndefined();
      }
      expect(p.reasons.length).toBeGreaterThan(0);
      expect(p.reasons.length).toBeLessThanOrEqual(3);
      expect(p.followersSeen.you).toBe(40);
    }
    const ids = partners.map((p) => p.person.id);
    expect(ids).not.toContain('li:kit');
    expect(ids).not.toContain('li:sam'); // an accountant does not fit comedy
  });

  it("reach 'new' keeps only people one friend away", () => {
    const partners = findGrowthPartners(web(), 'li:vera', 'comedy', 12, 'new');
    expect(partners.length).toBeGreaterThan(0);
    expect(partners.every((p) => p.hop === 2 && p.mutual)).toBe(true);
  });

  it('ranks a compatible partner with a similar audience above one with a tiny audience', () => {
    const idx = web();
    const ids = findGrowthPartners(idx, 'li:vera', 'comedy', 12).map((p) => p.person.id);
    expect(ids.indexOf('li:ava')).toBeGreaterThanOrEqual(0);
    expect(ids.indexOf('li:ava')).toBeLessThan(ids.indexOf('li:bo'));
    const vera = idx.people.get('li:vera')!;
    expect(audienceFit(idx, vera, idx.people.get('li:ava')!).fit).toBeGreaterThan(audienceFit(idx, vera, idx.people.get('li:bo')!).fit);
    // A detected comedy niche beats a field-only fit.
    const boosted = findGrowthPartners(web(new Map([['li:vera', ['comedy']], ['li:bo', ['comedy']]])), 'li:vera', 'comedy', 12);
    const plain = findGrowthPartners(idx, 'li:vera', 'comedy', 12);
    expect(boosted.find((p) => p.person.id === 'li:bo')!.score).toBeGreaterThan(plain.find((p) => p.person.id === 'li:bo')!.score);
  });

  it('diversifies so one mutual friend does not fill the list', () => {
    const partners = findGrowthPartners(web(), 'li:vera', 'comedy', 6, 'new');
    const viaMia = partners.filter((p) => p.mutual?.id === 'li:mia').length;
    expect(partners.some((p) => p.mutual?.id === 'li:noor')).toBe(true);
    expect(viaMia).toBeLessThan(partners.length);
  });

  it('returns nothing for an unknown viewer or category', () => {
    expect(findGrowthPartners(web(), 'li:nobody', 'comedy')).toEqual([]);
    expect(findGrowthPartners(web(), 'li:vera', 'nope' as CampaignCategoryId)).toEqual([]);
  });
});

describe('ideas', () => {
  const ctx: IdeaContext = { you: 'Vera', partner: 'Pat', category: 'comedy', partnerCategory: 'food', sharedNiches: ['comedy'], platforms: ['tiktok', 'instagram'] };
  let pool: VideoPool;
  beforeAll(async () => { pool = await loadVideoPool(await viralStore(), new Date(NOW)); });
  beforeEach(() => { ai.generateText.mockReset(); ai.generateText.mockResolvedValue(null); });

  it('templates give 2-3 complete ideas that cite only real tracker videos', async () => {
    const real = new Set((await (await viralStore()).listVideos()).map((v) => v.id));
    const ideas = templateIdeas(ctx, pool);
    expect(ideas.length).toBeGreaterThanOrEqual(2);
    expect(ideas.length).toBeLessThanOrEqual(3);
    expect(new Set(ideas.map((i) => i.format)).size).toBe(ideas.length);
    for (const i of ideas) {
      expect(i.title && i.hook && i.roles.you && i.roles.partner && i.whyItWorks).toBeTruthy();
      expect(i.inspirationVideoIds.length).toBeGreaterThan(0);
      for (const id of i.inspirationVideoIds) expect(real.has(id)).toBe(true);
      expect(['tiktok', 'instagram']).toContain(i.platform);
      expect(i.whyItWorks).toMatch(/sample data/); // never passed off as real
    }
    const niches = ideas.flatMap((i) => i.inspirationVideoIds).map((id) => id.split('-')[1]);
    expect(niches).toContain('comedy');
    expect(niches).toContain('food'); // the partner's niche: a crossover
  });

  it('timeframe and follower goal shape the plan without promising results', () => {
    const line = cadenceLine({ ...ctx, timeframeWeeks: 8, followerGoal: 10_000, followersSeen: 400 }, 1, 3);
    expect(line).toMatch(/week \d of 8/);
    expect(line).toMatch(/10,000-follower goal/);
    expect(line).toMatch(/not a promise/);
    expect(cadenceLine(ctx, 0, 3)).toBe('');
    const ideas = templateIdeas({ ...ctx, timeframeWeeks: 4 }, pool);
    expect(ideas.every((i) => /of 4/.test(i.whyItWorks))).toBe(true);
  });

  it('regeneration picks other videos and formats', async () => {
    const first = await generateIdeas(ctx, pool);
    const second = await generateIdeas(ctx, pool, first.history);
    const ids1 = new Set(first.ideas.flatMap((i) => i.inspirationVideoIds));
    expect(second.ideas.flatMap((i) => i.inspirationVideoIds).some((id) => ids1.has(id))).toBe(false);
    expect(second.ideas.map((i) => i.format)).not.toEqual(first.ideas.map((i) => i.format));
    expect(second.history.rounds).toBe(2);
  });

  it('uses valid AI JSON, dropping unknown video ids and fixing enums', async () => {
    const comedy = pool.get('comedy')!;
    ai.generateText.mockResolvedValue(JSON.stringify({ ideas: [
      { title: 'Roommate swap', hook: 'You take my roommate, I take yours.', format: 'skit', roles: { you: 'Writes it', partner: 'Plays the roommate' },
        whyItWorks: 'Built on a tracker skit pattern.', platform: 'tiktok', inspirationVideoIds: [comedy[0].id, 'youtube:made-up'] },
      { title: 'Blind taste test', hook: 'No labels, one winner.', format: 'not-a-format', roles: { you: 'Sets it up', partner: 'Tastes' },
        whyItWorks: 'Food crossover.', platform: 'myspace', inspirationVideoIds: [comedy[1].id] },
      { title: 'Ghost idea', hook: 'Hook here.', format: 'skit', roles: { you: 'a', partner: 'b c' }, whyItWorks: 'No real video.', inspirationVideoIds: ['youtube:fake'] },
      { title: 'Viral promise', hook: 'This got 2M views', format: 'review', roles: { you: 'Reviews', partner: 'Reviews' }, whyItWorks: 'It had 2M views.', inspirationVideoIds: [comedy[2].id] },
    ] }));
    const res = await generateIdeas(ctx, pool, emptyHistory(), true);
    expect(res.source).toBe('ai');
    expect(res.ideas).toHaveLength(2);
    expect(res.ideas[0].inspirationVideoIds).toEqual([comedy[0].id]);
    expect(res.ideas[1].format).toBe('other');
    expect(['tiktok', 'instagram']).toContain(res.ideas[1].platform);
    expect(ai.generateText.mock.calls[0][0].prompt).toContain(comedy[0].id);
  });

  it('falls back to templates on invalid AI JSON', async () => {
    ai.generateText.mockResolvedValue('Sure! Here are some ideas: 1. a skit');
    const res = await generateIdeas(ctx, pool, emptyHistory(), true);
    expect(res.source).toBe('template');
    expect(res.ideas.length).toBeGreaterThanOrEqual(2);
    expect(parseAiIdeas('{"ideas": "nope"}', pool.get('comedy')!, ctx)).toBeNull();
    expect(parseAiIdeas('```json\n{"ideas":[]}\n```', pool.get('comedy')!, ctx)).toBeNull();
  });
});

describe('intro drafts', () => {
  it('writes to the partner at hop 1 and to the mutual at hop 2, from real path facts', () => {
    const idx = web();
    const partners = findGrowthPartners(idx, 'li:vera', 'comedy', 12);
    const vera = { id: 'li:vera', name: 'Vera Viewer', isUploader: true };
    const direct = partners.find((p) => p.hop === 1)!;
    const viaFriend = partners.find((p) => p.hop === 2)!;
    const d = buildGrowthIntro({ viewer: vera, partner: direct.person, path: direct.path, category: 'comedy', timeframeWeeks: 4 });
    expect(d.startsWith(`Hi ${direct.person.name.split(' ')[0]},`)).toBe(true);
    expect(d).toMatch(/connected on LinkedIn since 20\d\d/);
    expect(d).toMatch(/next 4 weeks/);
    const m = buildGrowthIntro({ viewer: vera, partner: viaFriend.person, mutual: viaFriend.mutual, path: viaFriend.path, category: 'comedy' });
    expect(m.startsWith(`Hi ${viaFriend.mutual!.name.split(' ')[0]},`)).toBe(true);
    expect(m).toContain(viaFriend.person.name.split(' ')[0]);
    expect(m).toContain('forward');
  });
});

describe('validation', () => {
  it('rejects bad input with clear messages', () => {
    const ok = { viewer: 'li:lena-park-films' };
    expect(validateGrowthRequest(ok)).toMatchObject({ platforms: ['tiktok', 'instagram', 'youtube'], partnerLimit: 6, reach: 'any' });
    expect(() => validateGrowthRequest({})).toThrow(/viewer/);
    expect(() => validateGrowthRequest({ ...ok, category: 'cooking' })).toThrow(/category/);
    expect(() => validateGrowthRequest({ ...ok, goal: 'x'.repeat(201) })).toThrow(/too long/);
    expect(() => validateGrowthRequest({ ...ok, platforms: ['myspace'] })).toThrow(/platforms/);
    expect(() => validateGrowthRequest({ ...ok, platforms: 'tiktok' })).toThrow(/list/);
    for (const n of [0, 13, 2.5, '6']) expect(() => validateGrowthRequest({ ...ok, partnerLimit: n })).toThrow(/partnerLimit/);
    expect(() => validateGrowthRequest({ ...ok, reach: 'far' })).toThrow(/reach/);
    expect(() => validateGrowthRequest({ ...ok, timeframeWeeks: 3 })).toThrow(/timeframeWeeks/);
    expect(() => validateGrowthRequest({ ...ok, followerGoal: -5 })).toThrow(/followerGoal/);
    expect(validateGrowthRequest({ ...ok, reach: 'new', timeframeWeeks: 8, followerGoal: 5000, platforms: ['TikTok'] }))
      .toMatchObject({ reach: 'new', timeframeWeeks: 8, followerGoal: 5000, platforms: ['tiktok'] });
  });
});

// ---------------------------------------------------------------- service + routes on the seed personas

const LENA = 'li:lena-park-films';
const MAYA = 'li:maya-chen-to';
async function post(route: (r: Request, c: { params: Promise<{ id: string }> }) => Promise<Response>, url: string, body: unknown, id = '') {
  const res = await route(new Request(`http://x${url}`, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }), { params: Promise.resolve({ id }) });
  return { status: res.status, body: await res.json() };
}

describe('growth campaigns end to end', () => {
  let tmp: string;
  let viral: MemoryViralStore;
  beforeAll(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'weft-growth-'));
    process.env.WEFT_DATA_DIR = tmp;
    viral = await viralStore(8);
  });
  afterAll(() => {
    delete process.env.WEFT_DATA_DIR;
    fs.rmSync(tmp, { recursive: true, force: true });
  });
  beforeEach(() => { ai.generateText.mockReset(); ai.generateText.mockResolvedValue(null); });

  it('creates, persists, lists by owner and regenerates one partner', async () => {
    const lena = await createGrowthCampaign({ viewer: LENA, goal: 'grow on TikTok', timeframeWeeks: 4, followerGoal: 5000 }, { viral, now: new Date(NOW) });
    expect(lena.owner.id).toBe(LENA);
    expect(lena).toMatchObject({ reach: 'any', timeframeWeeks: 4, followerGoal: 5000, goal: 'grow on TikTok', source: 'template' });
    expect(lena.matches.length).toBeGreaterThan(0);
    expect(lena.matches.length).toBeLessThanOrEqual(6);
    const all = new Set((await viral.listVideos()).map((v) => v.id));
    for (const m of lena.matches) {
      expect(m.partner.id).not.toBe(LENA);
      expect([1, 2]).toContain(m.hop);
      expect(m.ideas.length).toBeGreaterThanOrEqual(2);
      for (const i of m.ideas) for (const id of i.inspirationVideoIds) expect(all.has(id)).toBe(true);
      expect(m.introDraft.length).toBeGreaterThan(40);
      expect(m.followersSeen?.you).toBeGreaterThan(0);
    }
    // Partners in the same niche still get different videos and formats.
    expect(new Set(lena.matches.map((m) => m.ideas[0].inspirationVideoIds[0])).size).toBeGreaterThan(1);
    expect(new Set(lena.matches.map((m) => m.ideas[0].format)).size).toBeGreaterThan(1);
    const maya = await createGrowthCampaign({ viewer: MAYA, reach: 'new', partnerLimit: 3 }, { viral, now: new Date(NOW) });
    expect(maya.matches.length).toBeGreaterThan(0);
    expect(maya.matches.every((m) => m.hop === 2 && m.mutual)).toBe(true);
    expect(maya.reach).toBe('new');

    const listed = await listRoute(new NextRequest(`http://x/api/growth?viewer=${LENA}`));
    const list = (await listed.json()) as GrowthCampaign[];
    expect(list.map((c) => c.id)).toEqual([lena.id]);
    const one = await getRoute(new Request('http://x'), { params: Promise.resolve({ id: maya.id }) });
    expect(((await one.json()) as GrowthCampaign).owner.id).toBe(MAYA);
    expect((await getRoute(new Request('http://x'), { params: Promise.resolve({ id: 'g_missing1' }) })).status).toBe(404);

    const target = lena.matches[0];
    const res = await post(ideasRoute, `/api/growth/${lena.id}/ideas`, { viewer: LENA, partner: target.partner.id }, lena.id);
    expect(res.status).toBe(200);
    const fresh = res.body as GrowthMatch;
    expect(fresh.partner.id).toBe(target.partner.id);
    expect(fresh.ideas.map((i) => i.id)).not.toEqual(target.ideas.map((i) => i.id));
    const before = new Set(target.ideas.flatMap((i) => i.inspirationVideoIds));
    expect(fresh.ideas.flatMap((i) => i.inspirationVideoIds).some((id) => before.has(id))).toBe(false);
    const stored = (await (await getRoute(new Request('http://x'), { params: Promise.resolve({ id: lena.id }) })).json()) as GrowthCampaign;
    expect(stored.matches[0].ideas.map((i) => i.id)).toEqual(fresh.ideas.map((i) => i.id));
    expect(JSON.stringify(stored)).not.toContain('history');

    // Only the owner, only a real partner.
    expect((await post(ideasRoute, '/x', { viewer: MAYA, partner: target.partner.id }, lena.id)).status).toBe(403);
    expect((await post(ideasRoute, '/x', { viewer: LENA, partner: 'li:nobody-here' }, lena.id)).status).toBe(404);
    expect((await post(ideasRoute, '/x', { viewer: LENA, partner: target.partner.id }, 'g_missing1')).status).toBe(404);
  });

  it('keeps both partners\' new ideas when two regenerations run at once', async () => {
    const lena = await createGrowthCampaign({ viewer: LENA }, { viral, now: new Date(NOW) });
    expect(lena.matches.length).toBeGreaterThan(1);
    const [a, b] = lena.matches;
    const [ra, rb] = await Promise.all([
      post(ideasRoute, '/x', { viewer: LENA, partner: a.partner.id }, lena.id),
      post(ideasRoute, '/x', { viewer: LENA, partner: b.partner.id }, lena.id),
    ]);
    const stored = (await (await getRoute(new Request('http://x'), { params: Promise.resolve({ id: lena.id }) })).json()) as GrowthCampaign;
    expect(stored.matches[0].ideas.map((i) => i.id)).toEqual((ra.body as GrowthMatch).ideas.map((i) => i.id));
    expect(stored.matches[1].ideas.map((i) => i.id)).toEqual((rb.body as GrowthMatch).ideas.map((i) => i.id));
  });

  it('routes validate input and membership', async () => {
    expect((await post(createRoute, '/api/growth', '{bad')).status).toBe(400);
    expect((await post(createRoute, '/api/growth', { viewer: LENA, category: 'cooking' })).status).toBe(400);
    expect((await post(createRoute, '/api/growth', { viewer: LENA, partnerLimit: 50 })).status).toBe(400);
    expect((await post(createRoute, '/api/growth', { viewer: 'li:not-a-member' })).status).toBe(403);
    const empty = await listRoute(new NextRequest('http://x/api/growth?viewer=li:not-a-member'));
    expect(await empty.json()).toEqual([]);
  });
});

describe('idea framing', () => {
  it('never pins a second niche on a partner whose niche is unknown', async () => {
    const pool = await loadVideoPool(await viralStore(), new Date(NOW));
    for (let rounds = 0; rounds < 4; rounds++) {
      const ideas = templateIdeas({ you: 'Vera', partner: 'Gus', category: 'comedy', sharedNiches: ['comedy'], platforms: ['tiktok'] }, pool, { ...emptyHistory(), rounds });
      for (const i of ideas) {
        const text = `${i.title} ${i.hook} ${i.roles.you} ${i.roles.partner} ${i.whyItWorks}`;
        expect(text).not.toMatch(/comedy meets comedy|comedy and comedy|Gus's (pets|food|gaming|music)/);
        expect(text).not.toMatch(/gets (pets|food|gaming|music) from Gus/);
      }
    }
  });
});

describe('names in reasons', () => {
  /** Vera and Pat both follow (and are followed by) hal.ig, an Instagram-only account with no display name. */
  const handleWeb = (withNamedMutual: boolean) => buildIndex([
    upload({
      name: 'Vera Viewer', li: 'vera', ig: 'vera.v',
      conns: withNamedMutual ? [{ slug: 'mia', name: 'Mia Mutual', company: 'Northwind', position: 'Product Manager', on: '2026-06-01' }] : [],
      followers: ['hal.ig'], following: ['hal.ig'], igSignals: { 'hal.ig': { dmSent: 30, dmReceived: 30, lastDmAt: '2026-11-20' } },
    }),
    upload({
      name: 'Pat Partner', li: 'pat', ig: 'pat.p', positions: [{ company: 'Pat Co', title: 'Content Creator' }],
      conns: withNamedMutual ? [{ slug: 'mia', name: 'Mia Mutual', on: '2026-03-01' }] : [],
      followers: ['hal.ig'], following: ['hal.ig'], igSignals: { 'hal.ig': { dmSent: 30, dmReceived: 30, lastDmAt: '2026-11-20' } },
    }),
  ], 1, NOW, { creatorNiches: new Map([['li:vera', ['comedy']], ['li:pat', ['comedy']]]) });

  it('names a mutual friend with a display name over one known only by a handle', () => {
    const pat = findGrowthPartners(handleWeb(true), 'li:vera', 'comedy', 12).find((p) => p.person.id === 'li:pat')!;
    expect(pat.hop).toBe(2);
    expect(pat.mutual?.id).toBe('li:mia');
    expect(pat.reasons.join(' ')).toContain('Mia knows you both');
    expect(pat.reasons.join(' ')).not.toContain('hal.ig');
    const intro = buildGrowthIntro({ viewer: { id: 'li:vera', name: 'Vera Viewer', isUploader: true }, partner: pat.person, mutual: pat.mutual, path: pat.path, category: 'comedy' });
    expect(intro.startsWith('Hi Mia,')).toBe(true);
  });

  it('falls back to the @handle only when no display name exists', () => {
    const pat = findGrowthPartners(handleWeb(false), 'li:vera', 'comedy', 12).find((p) => p.person.id === 'li:pat')!;
    expect(pat.mutual?.id).toBe('ig:hal.ig');
    expect(pat.reasons.join(' ')).toContain('@hal.ig knows you both');
    expect(callName({ id: 'ig:hal.ig', name: 'hal.ig' })).toBe('@hal.ig');
    expect(callName({ id: 'ig:hal.ig', name: 'Hal Lee' })).toBe('Hal');
    expect(callName({ id: 'li:pat', name: 'Pat Partner' })).toBe('Pat');
  });
});
