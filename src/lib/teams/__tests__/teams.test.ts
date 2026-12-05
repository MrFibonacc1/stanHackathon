// Team matching: size (given and 'auto'), selection over a small web, even split, first-timer bonus,
// minimum credit score, and joins persisted in a temp data dir against the real seed personas.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/server', async (orig) => ({ ...(await orig<typeof import('next/server')>()), connection: async () => {} }));
const campaigns = vi.hoisted(() => ({ byId: new Map<string, unknown>() }));
vi.mock('@/lib/campaigns/store', async (orig) => ({
  ...(await orig<typeof import('@/lib/campaigns/store')>()),
  getCampaign: async (id: string) => campaigns.byId.get(id) ?? null,
}));

import { NextRequest } from 'next/server';
import { GET as teamRoute } from '@/app/api/campaigns/[id]/team/route';
import { POST as joinRoute } from '@/app/api/campaigns/[id]/team/join/route';
import { POST as uploadRoute } from '@/app/api/upload/route';
import type { Campaign, CampaignTeam, UploadResult } from '../../api-client';
import { buildIndex, type GraphIndex } from '../../graph';
import { NOW, upload } from '../../graph/__tests__/fixtures';
import { hopMap } from '../../graph/traverse';
import { getStore } from '../../store';
import { neutralCredit, type CreditSource } from '../credit';
import {
  allocatedUsd, decideTeamSize, evenParts, evenSplit, firstTimerTerms, hasCampaignHistory, joinTeam, multiPersonCues, teamView, teamsForCampaign,
} from '..';
import { oneTeamPerPerson, readTeams, teamsFile, type TeamRecord } from '../store';
import { promisedUsd } from '../split';
import { reachPhrase } from '../select';
import type { GrowthPartner } from '../../growth/match';

const LENA = 'li:lena-park-films';
const MAYA = 'li:maya-chen-to';
const ZOE = 'li:zoe-tremblay-uw';
const DANIEL = 'li:daniel-okafor';

function campaign(extra: Partial<Campaign> = {}): Campaign {
  return {
    id: 'test-campaign', title: 'Test campaign', brand: 'Testbrand', brief: 'Make a short video about the product, in your own words.',
    niche: 'creator_media', category: 'comedy', reward: '$100 per video', introBonus: '+$10', createdAt: '2026-12-01T00:00:00.000Z',
    ...extra,
  };
}

/**
 * Viewer Vera (comedy creator).
 *   Vera -li- Ava, Bo, Cy (creators she knows), Mia (mutual friend), Sam (accountant, not a fit)
 *   Ava -li- Cy (so they know each other); Mia -li- Pat, Quinn (creators one friend away); Ava -li- Pat
 *   Tess -li- Kit (Filmmaker): strangers with no path to Vera, never picked.
 */
function web(): GraphIndex {
  return buildIndex([
    upload({
      name: 'Vera Viewer', li: 'vera', positions: [{ company: 'Self', title: 'Content Creator' }],
      conns: [
        { slug: 'ava', name: 'Ava Able', company: 'Ava Media', position: 'Content Creator', on: '2025-01-01' },
        { slug: 'bo', name: 'Bo Bright', company: 'Bo Media', position: 'Content Creator', on: '2025-01-01' },
        { slug: 'cy', name: 'Cy Clips', company: 'Cy Media', position: 'Content Creator', on: '2025-01-01' },
        { slug: 'mia', name: 'Mia Mutual', company: 'Northwind', position: 'Product Manager', on: '2026-06-01' },
        { slug: 'sam', name: 'Sam Sums', company: 'Ledgerly', position: 'Accountant', on: '2024-01-01' },
      ],
    }),
    upload({ name: 'Ava Able', li: 'ava', positions: [{ company: 'Ava Media', title: 'Content Creator' }],
      conns: [{ slug: 'vera', name: 'Vera Viewer', on: '2025-01-01' }, { slug: 'pat', name: 'Pat Partner', company: 'Pat Co', position: 'Content Creator', on: '2025-01-01' }] }),
    upload({ name: 'Cy Clips', li: 'cy', positions: [{ company: 'Cy Media', title: 'Content Creator' }],
      conns: [{ slug: 'vera', name: 'Vera Viewer', on: '2025-01-01' }, { slug: 'ava', name: 'Ava Able', on: '2025-01-01' }] }),
    upload({ name: 'Bo Bright', li: 'bo', positions: [{ company: 'Bo Media', title: 'Content Creator' }], conns: [{ slug: 'vera', name: 'Vera Viewer', on: '2025-01-01' }] }),
    upload({
      name: 'Mia Mutual', li: 'mia', positions: [{ company: 'Northwind', title: 'Product Manager' }],
      conns: [
        { slug: 'vera', name: 'Vera Viewer', on: '2026-06-01' },
        { slug: 'pat', name: 'Pat Partner', company: 'Pat Co', position: 'Content Creator', on: '2026-03-01' },
        { slug: 'quinn', name: 'Quinn Creator', company: 'Quinn Co', position: 'Filmmaker', on: '2026-03-01' },
      ],
    }),
    upload({ name: 'Tess Stranger', li: 'tess', conns: [{ slug: 'kit', name: 'Kit Far', company: 'Faraway', position: 'Filmmaker' }] }),
  ], 1, NOW, { creatorNiches: new Map([['li:vera', ['comedy']], ['li:ava', ['comedy']], ['li:bo', ['comedy']], ['li:pat', ['comedy']], ['li:cy', ['comedy']]]) });
}

const titles = (xs: string[]) => xs.map((title) => ({ title, sample: false }));

let tmp: string;
beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'weft-teams-'));
  process.env.WEFT_DATA_DIR = tmp;
});
beforeEach(() => {
  fs.rmSync(teamsFile(), { force: true });
  campaigns.byId.clear();
});
afterAll(() => {
  delete process.env.WEFT_DATA_DIR;
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('team size', () => {
  it('uses teamSize, defaulting to 1 and clamping to 1..5', () => {
    expect(decideTeamSize(campaign())).toEqual({ size: 1, auto: false });
    expect(decideTeamSize(campaign({ teamSize: 3 }))).toEqual({ size: 3, auto: false });
    expect(decideTeamSize(campaign({ teamSize: 9 })).size).toBe(5);
    expect(decideTeamSize(campaign({ teamSize: 0 })).size).toBe(1);
  });

  it("'auto' reads the brief and reference notes", () => {
    const pair = decideTeamSize(campaign({ teamSize: 'auto', brief: 'Film a duet with a friend who has never tried the product.' }));
    expect(pair.size).toBe(2);
    expect(pair.auto).toBe(true);
    expect(pair.trendReason).toMatch(/duets/);
    const trio = decideTeamSize(campaign({ teamSize: 'auto', brief: 'A short ad.', referenceNotes: 'Three friends race to finish first.' }));
    expect(trio.size).toBe(3);
    expect(trio.trendReason).toMatch(/three people/);
  });

  it("'auto' follows the niche's trending titles when the brief is silent", () => {
    const solo = campaign({ teamSize: 'auto', brief: 'Show the product in a short video.' });
    const multi = titles(['Duet with my sister', 'Me vs my roommate', 'Morning routine', 'Two-person skit', 'Room tour', 'Unboxing']);
    const d = decideTeamSize(solo, multi, 'Comedy');
    expect(d.size).toBe(2);
    expect(d.trendReason).toMatch(/3 of the top 6 trending Comedy videos/);
    const quiet = decideTeamSize(solo, titles(['Room tour', 'Unboxing', 'Morning routine', 'Haul', 'Duet tonight']), 'Comedy');
    expect(quiet.size).toBe(1);
    expect(quiet.trendReason).toMatch(/^Solo/);
    expect(decideTeamSize(solo, [], 'Comedy').trendReason).toMatch(/not enough trend data/);
  });

  it('spots common multi-person cues and ignores solo text', () => {
    expect(multiPersonCues('Stitch this with your bestie').map((c) => c.label)).toEqual(expect.arrayContaining(['duets', '"with a friend" videos']));
    expect(multiPersonCues('My skincare routine, step by step')).toEqual([]);
  });
});

describe('selection', () => {
  it('picks the viewer plus reachable, niche-fitting people, never strangers or the viewer twice', async () => {
    const idx = web();
    const team = await teamView(campaign({ teamSize: 3 }), 'li:vera', { index: idx, credit: neutralCredit, trending: [] });
    expect(team.size).toBe(3);
    expect(team.members).toHaveLength(3);
    expect(team.members[0].id).toBe('li:vera');
    const ids = team.members.map((m) => m.id);
    expect(new Set(ids).size).toBe(3);
    expect(ids).not.toContain('li:sam');
    expect(ids).not.toContain('li:kit');
    expect(ids).not.toContain('li:tess');
    const dist = hopMap(idx, 'li:vera', 'social').dist;
    for (const id of ids.slice(1)) expect([1, 2]).toContain(dist.get(id));
    expect(team.reason).toMatch(/connected on LinkedIn|knows you both/);
    expect(team.members.every((m) => m.creditScore === 600)).toBe(true);
  });

  it('prefers teammates who get on with each other and come from different places', async () => {
    const idx = web();
    const team = await teamView(campaign({ teamSize: 3 }), 'li:vera', { index: idx, credit: neutralCredit, trending: [] });
    const ids = team.members.map((m) => m.id);
    // Ava, Bo and Cy fit equally; Ava and Cy know each other, so that pairing beats Ava and Bo (who only share Vera).
    expect(ids).toEqual(['li:vera', 'li:ava', 'li:cy']);
    expect(team.reason).toMatch(/already know each other too/);
  });

  it('words each reach from the returned path: a one-way follower is never "knows you"', () => {
    const person = { id: 'ig:jo', name: 'Jo Jokes' } as GrowthPartner['person'];
    const mutual = { id: 'li:mia', name: 'Mia Mutual' } as GrowthPartner['person'];
    const step = (via: string) => ({ from: 'a', to: 'b', via, strength: 0.5 });
    const p = (hop: 1 | 2, vias: string[]) => ({ person, hop, mutual: hop === 2 ? mutual : undefined, path: { steps: vias.map(step) } }) as unknown as GrowthPartner;
    expect(reachPhrase(p(1, ['ig_followed_by']))).toBe('Jo (follows you on Instagram)');
    expect(reachPhrase(p(1, ['li']))).toBe('Jo (you are connected on LinkedIn)');
    expect(reachPhrase(p(1, ['ig_mutual']))).toBe('Jo (you follow each other on Instagram)');
    expect(reachPhrase(p(2, ['li', 'ig_mutual']))).toBe('Jo (Mia knows you both)');
    expect(reachPhrase(p(2, ['li', 'ig_followed_by']))).toBe('Jo (through Mia)');
    // An Instagram-only mutual with no display name: the handle, marked as one, never passed off as a name.
    const handle = { id: 'ig:itslucianguyen', name: 'itslucianguyen' } as GrowthPartner['person'];
    expect(reachPhrase({ ...p(2, ['ig_mutual', 'ig_mutual']), mutual: handle } as GrowthPartner)).toBe('Jo (@itslucianguyen knows you both)');
  });

  it('leaves spots open rather than adding strangers', async () => {
    const team = await teamView(campaign({ teamSize: 5, category: 'finance', niche: 'finance' }), 'li:vera', { index: web(), credit: neutralCredit, trending: [] });
    expect(team.members.map((m) => m.id)).toContain('li:sam');
    expect(team.members.length).toBeLessThan(5);
    expect(team.reason).toMatch(/still open/);
    expect(team.payoutNote).toMatch(/open spot/);
  });

  it('respects minCreditScore for teammates, never for the viewer, and nudges by credit', async () => {
    const credit: CreditSource = {
      scoresFor: async (ids) => new Map(ids.map((id) => [id, id === 'li:ava' ? 520 : id === 'li:vera' ? 400 : 700])),
      boost: (s) => 1 + (s - 600) / 2000,
    };
    const team = await teamView(campaign({ teamSize: 2, minCreditScore: 550 }), 'li:vera', { index: web(), credit, trending: [] });
    const ids = team.members.map((m) => m.id);
    expect(ids[0]).toBe('li:vera');
    expect(team.members[0].creditScore).toBe(400);
    expect(ids).not.toContain('li:ava');
    expect(team.reason).toMatch(/minimum credit score of 550/);
  });

  it('falls back to a neutral score when the credit source throws', async () => {
    const broken: CreditSource = { scoresFor: async () => { throw new Error('down'); }, boost: () => { throw new Error('down'); } };
    const team = await teamView(campaign({ teamSize: 2 }), 'li:vera', { index: web(), credit: broken, trending: [] });
    expect(team.members).toHaveLength(2);
    expect(team.members.every((m) => m.creditScore === 600)).toBe(true);
  });

  it('is just the viewer for a solo campaign', async () => {
    const team = await teamView(campaign(), 'li:vera', { index: web(), credit: neutralCredit, trending: [] });
    expect(team.size).toBe(1);
    expect(team.members.map((m) => m.id)).toEqual(['li:vera']);
    expect(team.split).toEqual([expect.objectContaining({ sharePct: 100, amountUsd: 0 })]);
    expect(team.trendReason).toBeUndefined();
  });
});

describe('even split', () => {
  const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `li:p${i}`, name: `P ${i}`, isUploader: false }));
  it('sums exactly, remainder on the first member', () => {
    expect(evenParts(100, 3)).toEqual([33.34, 33.33, 33.33]);
    expect(evenParts(0.05, 3)).toEqual([0.03, 0.01, 0.01]);
    for (const n of [1, 2, 3, 4, 5]) {
      const { split } = evenSplit({ payoutModel: 'fixed_per_creator', fixedPerCreator: 133.33, reward: '' }, people(n));
      const cents = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) * 100);
      expect(cents(split.map((s) => s.amountUsd))).toBe(Math.round(133.33 * n * 100));
      expect(cents(split.map((s) => s.sharePct))).toBe(10_000);
    }
    const three = evenSplit({ payoutModel: 'fixed_per_creator', fixedPerCreator: 400 / 3, reward: '' }, people(3));
    expect(three.payoutNote).toBe('$400 for the team, $133.33 each');
  });

  it('per 1,000 views: amounts are 0 and the note explains the rate split', () => {
    const { split, payoutNote } = evenSplit({ payoutModel: 'per_1k_views', ratePer1k: 2, reward: '' }, people(3));
    expect(split.map((s) => s.amountUsd)).toEqual([0, 0, 0]);
    expect(payoutNote).toBe('$2 per 1,000 views, split 3 ways evenly; amounts depend on views');
  });
});

describe('first-timer bonus', () => {
  it('defaults to a $25 placeholder and reads env', () => {
    expect(firstTimerTerms({})).toEqual({ amountUsd: 25, final: false });
    expect(firstTimerTerms({ FIRST_CAMPAIGN_BONUS_USD: '40', FIRST_CAMPAIGN_BONUS_FINAL: 'true' })).toEqual({ amountUsd: 40, final: true });
    expect(firstTimerTerms({ FIRST_CAMPAIGN_BONUS_USD: 'lots' }).amountUsd).toBe(25);
  });

  it('goes only to people with no other campaign', async () => {
    // Zoe and Daniel have no history; Lena has a recorded (seed demo) outcome from the credit module.
    expect(await hasCampaignHistory(LENA)).toBe(true);
    expect(await hasCampaignHistory(ZOE)).toBe(false);
    const other = campaign({ id: 'other-campaign' });
    await joinTeam(other, ZOE, undefined);
    expect(await hasCampaignHistory(ZOE)).toBe(true);
    expect(await hasCampaignHistory(ZOE, 'other-campaign')).toBe(false);
    expect(await hasCampaignHistory(DANIEL)).toBe(false);

    const c = campaign({ id: 'bonus-campaign', category: 'food', teamSize: 1 });
    const zoe = await teamView(c, ZOE, { credit: neutralCredit });
    expect(zoe.members[0].firstCampaign).toBe(false);
    expect(zoe.firstTimerBonus).toEqual([]);
    expect((await teamView(c, LENA, { credit: neutralCredit })).firstTimerBonus).toEqual([]);
    const daniel = await teamView(c, DANIEL, { credit: neutralCredit });
    expect(daniel.members[0].firstCampaign).toBe(true);
    expect(daniel.firstTimerBonus).toEqual([{ person: expect.objectContaining({ id: DANIEL }), amountUsd: 25 }]);
    expect(daniel.bonusTerms).toEqual({ amountUsd: 25, final: false });
    // Joining this campaign does not take this campaign's bonus away.
    const joined = await joinTeam(c, DANIEL, undefined);
    expect(joined.members[0].firstCampaign).toBe(true);
  });

  it('joining a second campaign later does not take the first one\'s bonus away', async () => {
    const first = campaign({ id: 'first-campaign', category: 'food', teamSize: 1 });
    const second = campaign({ id: 'second-campaign', category: 'food', teamSize: 1 });
    expect((await joinTeam(first, DANIEL, undefined, { now: new Date('2026-12-05T10:00:00.000Z') })).members[0].firstCampaign).toBe(true);
    await joinTeam(second, DANIEL, undefined, { now: new Date('2026-12-05T11:00:00.000Z') });
    expect((await teamView(first, DANIEL, { credit: neutralCredit })).firstTimerBonus).toHaveLength(1);
    expect((await teamView(second, DANIEL, { credit: neutralCredit })).firstTimerBonus).toEqual([]);
  });
});

describe('joins', () => {
  const food = (extra: Partial<Campaign> = {}) => campaign({
    id: 'food-team', category: 'food', teamSize: 2, payoutModel: 'fixed_per_creator', fixedPerCreator: 150, budget: 1000, ...extra,
  });

  it('persists, is idempotent, and shows the joined team afterwards', async () => {
    const c = food();
    const view = await teamView(c, LENA, { credit: neutralCredit });
    expect(view.members[0].id).toBe(LENA);
    expect(view.members).toHaveLength(2);
    const first = await joinTeam(c, LENA, undefined);
    expect(first.teamId).toMatch(/^team-/);
    expect(first.members[0]).toMatchObject({ id: LENA, joined: true });
    expect(first.members[1].joined).toBe(false);
    const again = await joinTeam(c, LENA, undefined);
    expect(again.teamId).toBe(first.teamId);
    const stored = readTeams();
    expect(stored).toHaveLength(1);
    expect(stored[0].joined.map((j) => j.person)).toEqual([LENA]);
    expect((await teamView(c, LENA, { credit: neutralCredit })).teamId).toBe(first.teamId);
    // The team of 2 holds its whole payout (2 x $150) from the moment it forms.
    expect(await allocatedUsd(c.id, c)).toBe(300);
    expect((await teamsForCampaign(c.id, { campaign: c })).map((t) => t.teamId)).toEqual([first.teamId]);
  });

  it('the picked teammate sees and fills the team; then it is full (409)', async () => {
    const c = food();
    const lena = await joinTeam(c, LENA, undefined);
    const mate = lena.members[1].id;
    const seen = await teamView(c, mate, { credit: neutralCredit });
    expect(seen.teamId).toBe(lena.teamId);
    expect(seen.reason).toMatch(/picked you/);
    if (checkSeed(mate)) {
      const done = await joinTeam(c, mate, undefined);
      expect(done.members.every((m) => m.joined)).toBe(true);
    } else {
      const t = readTeams();
      t[0].joined.push({ person: mate, at: new Date().toISOString() });
      fs.writeFileSync(teamsFile(), JSON.stringify({ version: 1, teams: t }));
    }
    const other = [MAYA, 'li:priya-nair-design', 'li:omar-haddad'].find((id) => id !== LENA && id !== mate)!;
    await expect(joinTeam(c, other, undefined, { teamId: lena.teamId })).rejects.toMatchObject({ status: 409 });
  });

  it('refuses joins past the budget with 409', async () => {
    const c = food({ teamSize: 1, budget: 150 });
    await joinTeam(c, LENA, undefined);
    await expect(joinTeam(c, MAYA, undefined)).rejects.toMatchObject({ status: 409 });
  });

  it('refuses new joins once the deadline has passed (409)', async () => {
    const c = food({ id: 'late-team', teamSize: 1, deadline: '2026-12-01T00:00:00.000Z' });
    await expect(joinTeam(c, LENA, undefined, { now: new Date('2026-12-05T00:00:00.000Z') })).rejects.toMatchObject({ status: 409 });
    expect((await joinTeam(c, LENA, undefined, { now: new Date('2026-11-30T00:00:00.000Z') })).members[0].joined).toBe(true);
  });

  it('allows seed personas without a token; real members need theirs', async () => {
    const res = await uploadRoute(new Request('http://x/api/upload', { method: 'POST', body: JSON.stringify({
      version: 1, uploader: { name: 'Tia Teamtest', linkedin: 'tia-teamtest-zz' },
      consent: { acceptedAt: '2026-12-05T10:00:00.000Z', shareContactsInWeb: true },
      linkedin: { connections: [{ slug: 'lena-park-films', firstName: 'Lena', lastName: 'Park', connectedOn: '2026-01-10' }], positions: [], education: [], skills: [] },
      stats: { rowsSeen: 1, rowsDropped: 0 },
    }) }));
    const up = (await res.json()) as UploadResult;
    expect(res.status).toBeLessThan(300);
    const c = food({ id: 'token-team', teamSize: 1 });
    await expect(joinTeam(c, up.uploaderId, undefined)).rejects.toMatchObject({ status: 403 });
    await expect(joinTeam(c, up.uploaderId, 'wrong')).rejects.toMatchObject({ status: 403 });
    const ok = await joinTeam(c, up.uploaderId, up.deleteToken);
    expect(ok.members[0]).toMatchObject({ id: up.uploaderId, joined: true });
    expect((await joinTeam(c, LENA, undefined)).members[0].id).toBe(LENA);
    const idx = await getStore().getIndex();
    const nonMember = [...idx.people.values()].find((p) => !p.isUploader)!;
    await expect(joinTeam(c, nonMember.id, undefined)).rejects.toMatchObject({ status: 403 });
  });
});

describe('budget and one team per person (bug bash)', () => {
  const SEEDS = [MAYA, 'li:priya-nair-design', 'li:omar-haddad', DANIEL, 'li:sofia-rossi-mktg', 'li:mateo-alvarez-ml', LENA, ZOE];
  // Budget 2400 at $600 per creator, teams of 3: one team holds $1,800, so a second team (+$1,800) cannot form.
  const brew = (extra: Partial<Campaign> = {}) => campaign({
    id: 'brew-team', category: 'food', teamSize: 3, payoutModel: 'fixed_per_creator', fixedPerCreator: 600, budget: 2400, ...extra,
  });

  it('counts each team\'s full promise and refuses a team that would go over the budget (409)', async () => {
    const c = brew();
    const first = await joinTeam(c, 'li:sofia-rossi-mktg', undefined);
    expect(await allocatedUsd(c.id, c)).toBe(1800);
    expect(promisedUsd(c, readTeams())).toBe(1800);
    const outsider = SEEDS.find((id) => !first.members.some((m) => m.id === id))!;
    const view = await teamView(c, outsider, { credit: neutralCredit });
    expect(view.reason).toMatch(/budget is fully promised/);
    await expect(joinTeam(c, outsider, undefined)).rejects.toMatchObject({ status: 409 });
    expect(readTeams()).toHaveLength(1);
    // Someone picked for the existing team can still take their spot: it was already promised.
    const picked = first.members.find((m) => m.id !== 'li:sofia-rossi-mktg' && checkSeed(m.id));
    if (picked) expect((await joinTeam(c, picked.id, undefined)).teamId).toBe(first.teamId);
    expect(await allocatedUsd(c.id, c)).toBe(1800);
  });

  it('never suggests someone already on another team for the campaign, joined or pending', async () => {
    const c = brew({ budget: 100_000 });
    const first = await joinTeam(c, 'li:sofia-rossi-mktg', undefined);
    const taken = new Set(first.members.map((m) => m.id));
    for (const viewer of SEEDS.filter((id) => !taken.has(id))) {
      const view = await teamView(c, viewer, { credit: neutralCredit });
      if (view.teamId) continue; // an open spot on an existing team
      expect(view.members.slice(1).filter((m) => taken.has(m.id))).toEqual([]);
    }
    const outsider = SEEDS.find((id) => !taken.has(id))!;
    await joinTeam(c, outsider, undefined);
    const rosters = readTeams().filter((t) => t.campaignId === c.id).flatMap((t) => t.roster);
    expect(new Set(rosters).size).toBe(rosters.length);
  });

  it('lets only one of two simultaneous joins promise the last of the budget', async () => {
    const c = brew();
    const [a, b] = SEEDS.filter((id) => id !== MAYA).slice(0, 2);
    // Both plans are made before either write; the lock re-checks the budget for the second.
    const results = await Promise.allSettled([joinTeam(c, a, undefined), joinTeam(c, b, undefined)]);
    const ok = results.filter((r) => r.status === 'fulfilled');
    const refused = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(ok.length).toBeGreaterThanOrEqual(1);
    for (const r of refused) expect(r.reason).toMatchObject({ status: 409 });
    expect(promisedUsd(c, readTeams())).toBeLessThanOrEqual(2400);
    const rosters = readTeams().flatMap((t) => t.roster);
    expect(new Set(rosters).size).toBe(rosters.length);
  });

  it('cleans legacy records with a person pending on two teams for one campaign', () => {
    const t = (id: string, createdAt: string, roster: string[], joined: string[]): TeamRecord => ({
      id, campaignId: 'c', size: 3, roster, joined: joined.map((person) => ({ person, at: createdAt })), createdAt,
    });
    const out = oneTeamPerPerson([
      t('team-b', '2026-12-05T12:48:00.000Z', ['li:lena', 'li:priya'], ['li:lena']),
      t('team-a', '2026-12-05T12:47:00.000Z', ['li:sofia', 'li:priya', 'li:maya'], ['li:sofia', 'li:maya']),
      t('team-c', '2026-12-05T12:49:00.000Z', ['li:omar', 'li:lena'], ['li:omar']),
    ]);
    expect(out.find((x) => x.id === 'team-a')!.roster).toEqual(['li:sofia', 'li:priya', 'li:maya']);
    expect(out.find((x) => x.id === 'team-b')!.roster).toEqual(['li:lena']);
    expect(out.find((x) => x.id === 'team-c')!.roster).toEqual(['li:omar']);
  });
});

function checkSeed(id: string): boolean {
  return ['li:maya-chen-to', 'li:priya-nair-design', 'li:omar-haddad', 'li:daniel-okafor', 'li:sofia-rossi-mktg', 'li:mateo-alvarez-ml', LENA, 'li:zoe-tremblay-uw'].includes(id);
}

describe('routes', () => {
  const get = (id: string, viewer: string) => teamRoute(new NextRequest(`http://x/api/campaigns/${id}/team?viewer=${encodeURIComponent(viewer)}`), { params: Promise.resolve({ id }) });
  const post = (id: string, body: unknown) => joinRoute(new Request(`http://x/api/campaigns/${id}/team/join`, { method: 'POST', body: JSON.stringify(body) }), { params: Promise.resolve({ id }) });

  it('404 for an unknown campaign', async () => {
    expect((await get('nope', LENA)).status).toBe(404);
    expect((await post('nope', { viewer: LENA })).status).toBe(404);
  });

  it('GET returns the team and POST joins it', async () => {
    const c = campaign({ id: 'route-team', category: 'food', teamSize: 'auto', brief: 'Cook one dinner with a friend who never cooks.', payoutModel: 'per_1k_views', ratePer1k: 2 });
    campaigns.byId.set(c.id, c);
    const res = await get(c.id, LENA);
    expect(res.status).toBeLessThan(300);
    const team = (await res.json()) as CampaignTeam;
    expect(team.size).toBe(2);
    expect(team.trendReason).toMatch(/with a friend/);
    expect(team.payoutNote).toMatch(/per 1,000 views/);
    const joined = await post(c.id, { viewer: LENA });
    expect(joined.status).toBe(200);
    expect(((await joined.json()) as CampaignTeam).members[0].joined).toBe(true);
    expect((await post(c.id, { viewer: LENA })).status).toBe(200);
    expect(readTeams()).toHaveLength(1);
    expect((await post(c.id, {})).status).toBe(400);
    expect((await post(c.id, { viewer: LENA, teamId: '../etc' })).status).toBe(400);
  });
});
