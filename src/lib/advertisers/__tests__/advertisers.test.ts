import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type Anthropic from '@anthropic-ai/sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CAMPAIGN_CATEGORIES, type CampaignCategoryId, type ViralVideo } from '../../api-client';
import { listCampaigns } from '../../campaigns/store';
import { writeTeams } from '../../teams/store';

vi.mock('../../ai', () => ({ aiEnabled: vi.fn(() => false), generateText: vi.fn(async () => null) }));
import { generateText } from '../../ai';

import { campaignBody, campaignSummaries, createAdvertiserCampaign, dashboard, type TeamsReader } from '../campaigns';
import { getViralFeatures, parseAiFeatures, templateFeatures } from '../features';
import { alternativesOf, inferCategory, keepEdits, keywordProfile, learnBusiness, profileFromAi, updateProfile } from '../learner';
import { summarize, totals, type LedgerEntry } from '../ledger';
import { finalText, sourcesSeen, type CreateMessage } from '../research';
import { SEED_ADVERTISER, SEED_CAMPAIGN_IDS, SEED_LEDGER, SEED_PROFILE } from '../seed';
import { AdvertiserError, createAdvertiser, getAdvertiser, listAdvertisers, load, requireAdvertiser, tokenMatches } from '../store';

const DESCRIPTION = 'Brineleaf makes a meal-planning app for busy parents. It turns a weekly budget into five easy dinner recipes and a shopping list, unlike Mealsprout and Plateful.';
const saved = { data: process.env.WEFT_DATA_DIR, key: process.env.ANTHROPIC_API_KEY };
let dir = '';

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'weft-adv-'));
  process.env.WEFT_DATA_DIR = dir;
  delete process.env.ANTHROPIC_API_KEY;
  vi.mocked(generateText).mockReset();
  vi.mocked(generateText).mockResolvedValue(null);
});
afterEach(() => {
  if (saved.data === undefined) delete process.env.WEFT_DATA_DIR; else process.env.WEFT_DATA_DIR = saved.data;
  if (saved.key === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = saved.key;
  fs.rmSync(dir, { recursive: true, force: true });
});

function video(id: string, title: string, extra: Partial<ViralVideo> = {}): ViralVideo {
  return { id, platform: 'tiktok', url: `https://example.com/${id}`, title, nicheId: 3, firstSeenAt: '2026-12-01T00:00:00.000Z', source: 'sample', viralScore: 80, ...extra } as ViralVideo;
}

describe('accounts and tokens', () => {
  it('creates an adv: account with a random token stored only as a hash', async () => {
    const a = await createAdvertiser({ name: '  Brineleaf  ', website: 'brineleaf.example', email: 'someone@example.com' });
    expect(a.advertiserId).toMatch(/^adv:[0-9a-f]{16}$/);
    expect(a.token.length).toBeGreaterThanOrEqual(30);
    expect(a.advertiser).toMatchObject({ id: a.advertiserId, name: 'Brineleaf', website: 'https://brineleaf.example/', hasProfile: false });
    const raw = fs.readFileSync(path.join(dir, 'advertisers.json'), 'utf8');
    expect(raw).not.toContain(a.token);
    expect(raw).not.toContain('someone@example.com');
    const b = await createAdvertiser({ name: 'Other' });
    expect(b.advertiserId).not.toBe(a.advertiserId);
    expect(b.token).not.toBe(a.token);
  });

  it('checks tokens: right token passes, wrong/missing fails, unknown id 404, seed needs none', async () => {
    const a = await createAdvertiser({ name: 'Brineleaf' });
    expect(requireAdvertiser(a.advertiserId, a.token).id).toBe(a.advertiserId);
    for (const bad of [undefined, '', 'nope', `${a.token}x`, a.token.slice(1)]) {
      expect(() => requireAdvertiser(a.advertiserId, bad)).toThrow(expect.objectContaining({ status: 403 }));
    }
    expect(() => requireAdvertiser('adv:0000000000000000', a.token)).toThrow(expect.objectContaining({ status: 404 }));
    expect(requireAdvertiser(SEED_ADVERTISER.id, undefined)).toMatchObject({ id: 'adv:lanternfish', isSeed: true, hasProfile: true });
    expect(tokenMatches(a.token, 'not-a-hash')).toBe(false);
  });

  it('validates sign-up input', async () => {
    await expect(createAdvertiser({ name: 'x' })).rejects.toThrow(AdvertiserError);
    await expect(createAdvertiser({ name: 'y'.repeat(61) })).rejects.toThrow(/too long/);
    await expect(createAdvertiser({ name: 'Ok brand', website: 'javascript:alert(1)' })).rejects.toThrow(/http/);
    await expect(createAdvertiser([])).rejects.toThrow(AdvertiserError);
  });

  it('lists the seed first, never with tokens', async () => {
    await createAdvertiser({ name: 'Brineleaf' });
    const list = listAdvertisers();
    expect(list[0].id).toBe('adv:lanternfish');
    expect(list).toHaveLength(2);
    expect(JSON.stringify(list)).not.toMatch(/token/i);
  });
});

describe('business learner: keyword path', () => {
  it('infers category, keywords, audience and named alternatives without research', async () => {
    const a = await createAdvertiser({ name: 'Brineleaf' });
    const p = await learnBusiness(a.advertiserId, 'Brineleaf', { description: DESCRIPTION, productType: 'meal planning app' });
    expect(p).toMatchObject({ category: 'food', source: 'keywords', researched: false, sources: [], subNiche: 'meal planning app' });
    expect(p.valueProp).toMatch(/^Brineleaf makes a meal-planning app/);
    expect(p.audience).toMatch(/busy parents/);
    expect(p.alternatives).toEqual(expect.arrayContaining(['Mealsprout', 'Plateful']));
    expect(p.keywords.length).toBeGreaterThan(2);
    expect(p.researchNotes[0]).toMatch(/did not run/);
    expect(getAdvertiser(a.advertiserId)!.hasProfile).toBe(true);
  });

  it('reads business words the creator lists miss, and ignores "app" as a niche signal', () => {
    expect(inferCategory({ description: 'Loose-leaf tea subscriptions for a calmer morning routine.' }).category).toBe('food');
    expect(inferCategory({ description: 'A budgeting app that rounds purchases up into savings goals.' }).category).toBe('finance');
    expect(alternativesOf('Similar to Steepbox and Leafmail, but cheaper.')).toEqual(['Steepbox', 'Leafmail']);
  });

  it('never invents alternatives and flags an unknown niche', () => {
    expect(alternativesOf('We sell handmade candles.')).toEqual([]);
    const r = inferCategory({ description: 'We sell zzz qqq to vvv.' });
    expect(r.matched).toBe(false);
    const p = keywordProfile('adv:x1', 'X', { description: 'We sell zzz qqq to vvv for everyone.' });
    expect(p.researchNotes.join(' ')).toMatch(/could not tell/i);
  });

  it('rejects bad input', async () => {
    await expect(learnBusiness('adv:x1', 'X', { description: 'short' })).rejects.toThrow(/more about/);
    await expect(learnBusiness('adv:x1', 'X', { description: 'x'.repeat(2001) })).rejects.toThrow(/too long/);
    await expect(learnBusiness('adv:x1', 'X', { description: DESCRIPTION, links: Array(6).fill('https://a.example') })).rejects.toThrow(/At most 5/);
    await expect(learnBusiness('adv:x1', 'X', { description: DESCRIPTION, links: ['ftp://a.example'] })).rejects.toThrow(/http/);
  });

  it('keeps hand edits when the learner runs again', async () => {
    const a = await createAdvertiser({ name: 'Brineleaf' });
    await expect(updateProfile(a.advertiserId, { audience: 'Students' })).rejects.toThrow(expect.objectContaining({ status: 409 }));
    await learnBusiness(a.advertiserId, 'Brineleaf', { description: DESCRIPTION });
    const edited = await updateProfile(a.advertiserId, { category: 'finance', audience: 'Parents on a tight grocery budget', keywords: ['grocery budget'] });
    expect(edited.editedFields).toEqual(['category', 'audience', 'keywords']);
    expect(edited.researchNotes).toContain('Category set by you: Finance.');
    expect(edited.researchNotes.join(' ')).not.toMatch(/Niche inferred/);
    const again = await learnBusiness(a.advertiserId, 'Brineleaf', { description: `${DESCRIPTION} Also does lunchboxes.` });
    expect(again).toMatchObject({ category: 'finance', audience: 'Parents on a tight grocery budget', keywords: ['grocery budget'] });
    expect(again.valueProp).toMatch(/Brineleaf/);
    await expect(updateProfile(a.advertiserId, { category: 'nope' })).rejects.toThrow(/category/);
    await expect(updateProfile(a.advertiserId, { name: 'Hacked' })).rejects.toThrow(/Nothing to change/);
    expect(keepEdits(SEED_PROFILE, null)).toBe(SEED_PROFILE);
  });
});

describe('business learner: AI path (mocked SDK)', () => {
  const search = (urls: [string, string][]) => ({
    type: 'web_search_tool_result', tool_use_id: 'srv_1', caller: { type: 'direct' },
    content: urls.map(([url, title]) => ({ type: 'web_search_result', url, title, encrypted_content: 'x', page_age: null })),
  });
  const msg = (content: unknown[], stop = 'end_turn') => ({ id: 'm', type: 'message', role: 'assistant', model: 'm', content, stop_reason: stop, usage: {} }) as unknown as Anthropic.Message;
  const answer = (j: unknown) => ({ type: 'text', text: '```json\n' + JSON.stringify(j) + '\n```', citations: null });
  const good = {
    category: 'food', subNiche: 'family meal planning', audience: 'Busy parents', valueProp: 'Five dinners from one weekly budget.',
    keywords: ['Meal Planning', 'weekly budget'], alternatives: ['Mealsprout', 'Invented Rival'],
    researchNotes: ['Meal-planning content does well with parents.'],
    sources: [{ title: 'Meal planning trends', url: 'https://news.example/meal-trends' }, { title: 'Made up', url: 'https://invented.example/fake' }],
  };

  it('uses web search results, keeps only URLs it really saw, drops invented alternatives', async () => {
    const calls: Anthropic.MessageCreateParamsNonStreaming[] = [];
    const create: CreateMessage = async (params) => {
      calls.push(params);
      return msg([
        { type: 'server_tool_use', id: 'srv_1', name: 'web_search', input: { query: 'meal planning' } },
        search([['https://news.example/meal-trends', 'Meal planning trends']]),
        answer(good),
      ]);
    };
    const a = await createAdvertiser({ name: 'Brineleaf' });
    const p = await learnBusiness(a.advertiserId, 'Brineleaf', { description: DESCRIPTION }, { create });
    expect(calls[0].tools).toEqual([{ type: 'web_search_20260209', name: 'web_search', max_uses: 3 }]);
    expect(String(calls[0].messages[0].content)).toContain('<brand_description>');
    expect(p).toMatchObject({ source: 'ai', researched: true, category: 'food', subNiche: 'family meal planning' });
    expect(p.sources).toEqual([{ title: 'Meal planning trends', url: 'https://news.example/meal-trends' }]);
    expect(p.alternatives).toEqual(['Mealsprout']);
    expect(p.keywords).toEqual(['meal planning', 'weekly budget']);
  });

  it('continues a paused turn and collects sources from both responses', async () => {
    let n = 0;
    const create: CreateMessage = async (params) => {
      n++;
      if (n === 1) return msg([search([['https://a.example/one', 'One']])], 'pause_turn');
      expect(params.messages).toHaveLength(2);
      return msg([answer({ ...good, sources: [{ title: 'One', url: 'https://a.example/one' }] })]);
    };
    const p = await learnBusiness('adv:lanternfish', 'Lanternfish Games', { description: DESCRIPTION }, { create });
    expect(n).toBe(2);
    expect(p.sources.map((s) => s.url)).toEqual(['https://a.example/one']);
  });

  it('falls back to keywords on invalid JSON, refusal or errors', async () => {
    for (const create of [
      (async () => msg([{ type: 'text', text: 'Sorry, here is prose, not JSON.', citations: null }])) as CreateMessage,
      (async () => msg([], 'refusal')) as CreateMessage,
      (async () => { throw new Error('network'); }) as CreateMessage,
    ]) {
      const p = await learnBusiness('adv:lanternfish', 'Lanternfish Games', { description: DESCRIPTION }, { create });
      expect(p).toMatchObject({ source: 'keywords', researched: false, sources: [] });
      expect(p.researchNotes[0]).toMatch(/did not return a usable answer/);
    }
  });

  it('marks unverified research and fixes a bad category', () => {
    const p = profileFromAi('adv:x1', 'X', { description: DESCRIPTION }, JSON.stringify({ ...good, category: 'cooking', sources: [{ title: 't', url: 'https://nowhere.example' }] }), []);
    expect(p).toMatchObject({ category: 'food', researched: false, sources: [] });
    expect(p!.researchNotes[0]).toMatch(/No web sources/);
    expect(profileFromAi('adv:x1', 'X', { description: DESCRIPTION }, '{"broken":', [])).toBeNull();
  });

  it('reads search results and citations from SDK blocks', () => {
    const content = [
      search([['https://a.example/1', 'A']]),
      { type: 'text', text: 'final', citations: [{ type: 'web_search_result_location', url: 'https://b.example/2', title: 'B', cited_text: 'Mealsprout is popular', encrypted_index: 'x' }] },
    ] as unknown as Anthropic.ContentBlock[];
    expect(sourcesSeen(content).map((s) => s.url)).toEqual(['https://a.example/1', 'https://b.example/2']);
    expect(finalText(content)).toBe('final');
  });
});

describe('viral features', () => {
  const videos = [
    video('tiktok:v1', 'Sample: Rating every dinner I made (tiktok #1)', { sample: true }),
    video('tiktok:v2', 'Sample: The easiest way to start meal prep', { sample: true }),
  ];

  it('409s before the learner has run, then serves grounded templates', async () => {
    const a = await createAdvertiser({ name: 'Brineleaf' });
    await expect(getViralFeatures(a.advertiserId, { videos })).rejects.toMatchObject({ status: 409 });
    await learnBusiness(a.advertiserId, 'Brineleaf', { description: DESCRIPTION });
    const f = await getViralFeatures(a.advertiserId, { videos });
    expect(f.length).toBeGreaterThanOrEqual(3);
    for (const x of f) {
      expect(['small', 'medium', 'large']).toContain(x.effort);
      expect(x.exampleVideoIds.length).toBeGreaterThan(0);
      for (const id of x.exampleVideoIds) expect(videos.map((v) => v.id)).toContain(id);
      expect(x.whyItSpreads).toMatch(/sample/i);
      expect(x.whyItSpreads).not.toMatch(/Sample:/);
    }
    expect(f.find((x) => x.title.startsWith('Taste-test'))!.exampleVideoIds).toEqual(['tiktok:v1']);
    expect(Object.keys(load().features)).toEqual([a.advertiserId]);
  });

  it('says so when the tracker has no videos for the category', () => {
    for (const cat of CAMPAIGN_CATEGORIES.map((c) => c.id as CampaignCategoryId)) {
      const f = templateFeatures(cat, []);
      expect(f.length).toBeGreaterThanOrEqual(3);
      for (const x of f) {
        expect(x.exampleVideoIds).toEqual([]);
        expect(x.whyItSpreads).toMatch(/not tracked videos/);
      }
    }
    const real = templateFeatures('food', [video('tiktok:r1', 'Rating dinners', { sample: false, source: 'tiktok' as ViralVideo['source'] })]);
    expect(real[0].whyItSpreads).not.toMatch(/sample/i);
  });

  it('uses Claude when on, validates its JSON, drops unknown video ids and discloses sample data', async () => {
    const reply = { features: [
      { title: 'Dinner rating card', what: 'Rate each dinner.', whyItSpreads: 'Rating videos lead the niche.', campaignHook: 'Rate a week of dinners.', effort: 'small', exampleVideoIds: ['tiktok:v1', 'tiktok:fake'] },
      { title: 'Budget meal challenge', what: 'A $50 week.', whyItSpreads: 'Challenge formats spread.', campaignHook: 'Can you eat for $50?', effort: 'huge', exampleVideoIds: [] },
      { title: 'Shopping list share', what: 'Share a list.', whyItSpreads: 'Lists get saved.', campaignHook: 'My list for the week.', effort: 'medium', exampleVideoIds: ['tiktok:v2'] },
      { title: '', what: 'missing title' },
    ] };
    const f = parseAiFeatures(JSON.stringify(reply), 'food', videos)!;
    expect(f).toHaveLength(3);
    expect(f[0].exampleVideoIds).toEqual(['tiktok:v1']);
    expect(f[0].whyItSpreads).toMatch(/sample data, not real/);
    expect(f[1].effort).toBe('medium');
    expect(parseAiFeatures('not json', 'food', videos)).toBeNull();
    expect(parseAiFeatures(JSON.stringify({ features: reply.features.slice(0, 1) }), 'food', videos)).toBeNull();

    const a = await createAdvertiser({ name: 'Brineleaf' });
    await learnBusiness(a.advertiserId, 'Brineleaf', { description: DESCRIPTION });
    vi.mocked(generateText).mockResolvedValueOnce(JSON.stringify(reply));
    const viaAi = await getViralFeatures(a.advertiserId, { videos, useAi: true, regenerate: true });
    expect(viaAi.map((x) => x.title)).toEqual(['Dinner rating card', 'Budget meal challenge', 'Shopping list share']);
    expect(load().features[a.advertiserId].source).toBe('ai');
    // cached until regenerate; invalid AI reply on regenerate falls back to templates
    expect(await getViralFeatures(a.advertiserId, { videos, useAi: true })).toEqual(viaAi);
    vi.mocked(generateText).mockResolvedValueOnce('nope');
    const again = await getViralFeatures(a.advertiserId, { videos, useAi: true, regenerate: true });
    expect(load().features[a.advertiserId].source).toBe('templates');
    expect(again.length).toBe(5);
  });
});

describe('budget ledger', () => {
  const e = (kind: LedgerEntry['kind'], amountUsd: number, campaignId = 'c1'): LedgerEntry => ({ id: `${kind}${amountUsd}`, advertiserId: 'adv:x1', campaignId, kind, amountUsd, at: '' });
  it('adds commitments, allocations and releases per campaign', () => {
    const entries = [e('commit', 1000), e('commit', 500), e('allocate', 300.555), e('release', 100), e('commit', 99, 'c2'), e('allocate', -50), e('commit', NaN)];
    expect(summarize(entries, 'c1')).toEqual({ committedUsd: 1500, allocatedUsd: 200.56, remainingUsd: 1299.44 });
    expect(summarize(entries, 'c1', 250)).toEqual({ committedUsd: 1500, allocatedUsd: 450.56, remainingUsd: 1049.44 });
    expect(summarize(entries, 'c1', 5000)).toEqual({ committedUsd: 1500, allocatedUsd: 1500, remainingUsd: 0 });
    expect(summarize([e('commit', 10), e('release', 50)], 'c1')).toEqual({ committedUsd: 10, allocatedUsd: 0, remainingUsd: 10 });
    expect(summarize(entries, 'none')).toEqual({ committedUsd: 0, allocatedUsd: 0, remainingUsd: 0 });
    expect(totals([summarize(entries, 'c1'), summarize(entries, 'c2')])).toEqual({ committedUsd: 1599, allocatedUsd: 200.56, remainingUsd: 1398.44 });
  });
});

describe('brand campaigns and dashboard', () => {
  const body = {
    title: 'Five dinners, one budget', brief: 'Plan a week of family dinners with Brineleaf on a fixed budget and show the shopping trip.',
    category: 'food', platforms: ['tiktok', 'instagram'], budget: 2000, payoutModel: 'fixed_per_creator', fixedPerCreator: 250,
    teamSize: 'auto', deadline: '2027-03-01', minCreditScore: 620,
  };
  const noTeams: TeamsReader = { teams: async () => [], allocated: async () => 0, joined: () => 0 };

  it('creates a campaign on the board, records the budget, returns top 3 features', async () => {
    const a = await createAdvertiser({ name: 'Brineleaf' });
    const adv = getAdvertiser(a.advertiserId)!;
    const { campaign, viralFeatures } = await createAdvertiserCampaign(adv, { ...body, token: a.token }, new Date('2026-12-05T00:00:00Z'));
    expect(campaign).toMatchObject({
      advertiserId: a.advertiserId, brand: 'Brineleaf', status: 'active', spent: 0, budget: 2000, payoutModel: 'fixed_per_creator',
      fixedPerCreator: 250, teamSize: 'auto', minCreditScore: 620, reward: '$250 per creator', niche: 'creator_media',
    });
    expect(viralFeatures).toHaveLength(3);
    expect((await listCampaigns()).some((c) => c.id === campaign.id)).toBe(true);
    expect(load().ledger).toMatchObject([{ campaignId: campaign.id, kind: 'commit', amountUsd: 2000 }]);

    const [s] = await campaignSummaries(a.advertiserId, { ...noTeams, allocated: async () => 500, joined: () => 2 });
    expect(s).toMatchObject({ committedUsd: 2000, allocatedUsd: 500, remainingUsd: 1500, creatorsJoined: 2, teams: [] });
  });

  it('keeps the category (not just the shared creator_media niche) through storage and the board', async () => {
    const a = await createAdvertiser({ name: 'Brineleaf' });
    const adv = getAdvertiser(a.advertiserId)!;
    const now = new Date('2026-12-05T00:00:00Z');
    const food = (await createAdvertiserCampaign(adv, body, now)).campaign;
    const beauty = (await createAdvertiserCampaign(adv, { ...body, category: 'beauty' }, now)).campaign;
    expect(food).toMatchObject({ category: 'food', niche: 'creator_media' });
    expect(beauty).toMatchObject({ category: 'beauty', niche: 'creator_media' });
    const board = await listCampaigns();
    expect(board.find((c) => c.id === food.id)?.category).toBe('food');
    expect(board.find((c) => c.id === beauty.id)?.category).toBe('beauty');
  });

  it('shows the same promised amount on the dashboard and the board: each team holds its full payout', async () => {
    const a = await createAdvertiser({ name: 'Brineleaf' });
    const adv = getAdvertiser(a.advertiserId)!;
    const { campaign } = await createAdvertiserCampaign(adv, { ...body, teamSize: 3 }, new Date('2026-12-05T00:00:00Z'));
    const at = '2026-12-05T01:00:00.000Z';
    writeTeams([
      { id: 'team-a', campaignId: campaign.id, size: 3, roster: ['li:a', 'li:b', 'li:c'], joined: [{ person: 'li:a', at }, { person: 'li:b', at }, { person: 'li:c', at }], createdAt: at },
      { id: 'team-b', campaignId: campaign.id, size: 3, roster: ['li:d', 'li:e'], joined: [{ person: 'li:d', at }], createdAt: at },
    ]);
    const [s] = await campaignSummaries(a.advertiserId);
    expect(s).toMatchObject({ committedUsd: 2000, allocatedUsd: 1500, remainingUsd: 500, creatorsJoined: 4 });
    expect((await listCampaigns()).find((c) => c.id === campaign.id)).toMatchObject({ spent: 1500, creatorsJoined: 4 });
  });

  it('validates the brand campaign fields', async () => {
    const adv = (await createAdvertiser({ name: 'Brineleaf' })).advertiser;
    const now = new Date('2026-12-05T00:00:00Z');
    const bad: [Record<string, unknown>, RegExp][] = [
      [{ budget: undefined }, /total budget/],
      [{ budget: 20 }, /at least/],
      [{ platforms: [] }, /platform/],
      [{ payoutModel: undefined }, /payout model/],
      [{ payoutModel: 'per_view' }, /payout model/],
      [{ fixedPerCreator: undefined }, /fixed amount/],
      [{ fixedPerCreator: 5000 }, /more than the whole budget/],
      [{ payoutModel: 'per_1k_views', fixedPerCreator: undefined }, /rate per 1,000/],
      [{ teamSize: 6 }, /Team size/],
      [{ teamSize: 0 }, /Team size/],
      [{ teamSize: 2.5 }, /Team size/],
      [{ deadline: '2026-12-01' }, /future/],
      [{ deadline: 'soon' }, /date/],
      [{ minCreditScore: 299 }, /credit score/],
      [{ minCreditScore: 851 }, /credit score/],
      [{ spent: 10 }, /not a campaign field/],
      [{ advertiserId: 'adv:lanternfish' }, /not a campaign field/],
      [{ category: 'cooking' }, /category/],
    ];
    for (const [patch, re] of bad) {
      await expect(createAdvertiserCampaign(adv, { ...body, ...patch }, now), JSON.stringify(patch)).rejects.toThrow(re);
    }
    const ok = await createAdvertiserCampaign(adv, { ...body, payoutModel: 'per_1k_views', fixedPerCreator: undefined, ratePer1k: 2, teamSize: 3 }, now);
    expect(ok.campaign).toMatchObject({ payoutModel: 'per_1k_views', ratePer1k: 2, teamSize: 3, reward: '$2.00 per 1,000 views' });
    expect(campaignBody(adv, body)).toMatchObject({ brand: 'Brineleaf', status: 'active' });
  });

  it('dashboard shape for a new brand and the seed brand', async () => {
    const a = await createAdvertiser({ name: 'Brineleaf' });
    const d = await dashboard(getAdvertiser(a.advertiserId)!, noTeams);
    expect(d).toMatchObject({ advertiser: { id: a.advertiserId }, profile: null, campaigns: [] });
    expect(d.credit).toMatchObject({ subject: a.advertiserId, kind: 'advertiser' });
    expect(d.credit.score).toBeGreaterThanOrEqual(300);

    const seed = await dashboard(requireAdvertiser('adv:lanternfish', undefined), noTeams);
    expect(seed.profile).toEqual(SEED_PROFILE);
    expect(seed.campaigns.map((c) => c.campaign.id).sort()).toEqual([...SEED_CAMPAIGN_IDS].sort());
    const tide = seed.campaigns.find((c) => c.campaign.id === SEED_CAMPAIGN_IDS[0])!;
    expect(tide).toMatchObject({ committedUsd: 15000, allocatedUsd: 6100, remainingUsd: 8900 });
  });
});

describe('seed brand', () => {
  it('is fictional, consistent and valid', async () => {
    expect(SEED_ADVERTISER.id).toBe(SEED_PROFILE.advertiserId);
    expect(CAMPAIGN_CATEGORIES.map((c) => c.id)).toContain(SEED_PROFILE.category);
    expect(SEED_PROFILE.sources).toEqual([]);
    expect(SEED_PROFILE.researched).toBe(false);
    const text = JSON.stringify([SEED_ADVERTISER, SEED_PROFILE]);
    expect(text).not.toMatch(/https?:\/\//);
    expect(text).not.toMatch(/\b(nintendo|xbox|playstation|steam|sony|microsoft|apple|google|epic games|valve)\b/i);
    const seeds = (await listCampaigns()).filter((c) => c.advertiserId === SEED_ADVERTISER.id);
    expect(seeds.map((c) => c.id).sort()).toEqual([...SEED_CAMPAIGN_IDS].sort());
    for (const c of seeds) {
      expect(c).toMatchObject({ isSeed: true, brand: 'Lanternfish Games', payoutModel: 'per_1k_views', status: 'active' });
      const commit = SEED_LEDGER.find((e) => e.campaignId === c.id && e.kind === 'commit')!;
      const alloc = SEED_LEDGER.find((e) => e.campaignId === c.id && e.kind === 'allocate')!;
      expect(commit.amountUsd).toBe(c.budget);
      expect(alloc.amountUsd).toBe(c.spent);
    }
  });
});
