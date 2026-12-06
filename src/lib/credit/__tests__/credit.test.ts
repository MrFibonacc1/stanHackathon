// Credit score: pure scoring rules, the seed demo history, and the complete/rate permissions against a temp data dir.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('next/server', async (orig) => ({ ...(await orig<typeof import('next/server')>()), connection: async () => {} }));
import { NextRequest } from 'next/server';
import { GET as creditRoute } from '@/app/api/credit/route';
import { POST as completeRoute } from '@/app/api/campaigns/[id]/complete/route';
import { POST as rateRoute } from '@/app/api/campaigns/[id]/rate/route';
import type { Campaign, CreditScore } from '../../api-client';
import { createAdvertiser } from '../../advertisers/store';
import { createCampaign } from '../../campaigns/store';
import { getStore } from '../../store';
import { writeTeams } from '../../teams/store';
import { creditScoresFor, getCreditScore, loadCredit } from '..';
import { CREDIT, bandFor, computeScore, creditBoost, creditScore, type OutcomeRecord, type RatingRecord, type ScoreInput } from '../score';
import { seedOutcomes, seedRatings } from '../seed';

const NOW = Date.parse('2026-12-05T12:00:00.000Z');
const DAY = 86_400_000;
const ago = (days: number) => new Date(NOW - days * DAY).toISOString();
const ME = 'li:me-test';

let n = 0;
function outcome(p: Partial<OutcomeRecord> = {}): OutcomeRecord {
  n += 1;
  return { id: `o${n}`, campaignId: `c${n}`, creator: ME, completed: true, onTime: true, recordedAt: ago(10), ...p };
}
function rating(p: Partial<RatingRecord> = {}): RatingRecord {
  n += 1;
  return { id: `r${n}`, campaignId: `c${n}`, from: `li:rater-${n}`, to: ME, stars: 5, createdAt: ago(10), ...p };
}
const input = (p: Partial<ScoreInput> = {}): ScoreInput => ({ subject: ME, kind: 'creator', outcomes: [], ratings: [], ...p });
const score = (p: Partial<ScoreInput> = {}) => computeScore(input(p), NOW);
const effect = (s: { factors: { key: string; effect: number }[] }, key: string) => s.factors.find((f) => f.key === key)!.effect;

describe('scoring rules', () => {
  it('starts everyone without history at a neutral 600, band New', () => {
    const s = creditScore(input(), NOW);
    expect(s).toMatchObject({ subject: ME, kind: 'creator', score: 600, band: 'New' });
    expect(s.factors.every((f) => f.effect === 0)).toBe(true);
    expect(s.factors.map((f) => f.key)).toEqual(['campaigns', 'performance', 'reliability', 'ratings', 'network', 'vouches', 'feedback', 'tenure']);
    expect(s.history).toEqual([{ at: new Date(NOW).toISOString(), score: 600 }]);
    const adv = creditScore(input({ subject: 'adv:new', kind: 'advertiser' }), NOW);
    expect(adv).toMatchObject({ score: 600, band: 'New' });
    expect(adv.factors.map((f) => f.key)).toEqual(['campaigns', 'ratings', 'payments', 'feedback', 'tenure']);
  });

  it('never lowers the score for completing one more campaign, with diminishing returns', () => {
    const outcomes: OutcomeRecord[] = [];
    let prev = score().score;
    const gains: number[] = [];
    for (let i = 0; i < 25; i++) {
      outcomes.push(outcome({ recordedAt: ago(i * 7) }));
      const s = score({ outcomes: [...outcomes] });
      expect(s.score).toBeGreaterThanOrEqual(prev);
      gains.push(effect(s, 'campaigns'));
      prev = s.score;
    }
    for (let i = 2; i < gains.length; i++) expect(gains[i] - gains[i - 1]).toBeLessThanOrEqual(gains[1] - gains[0] + 1);
    expect(gains.at(-1)).toBeLessThanOrEqual(CREDIT.campaigns.max);
  });

  it('rewards views above the niche typical and penalises views below it, within caps', () => {
    const hi = score({ outcomes: [outcome({ views: 40_000, typicalViews: 10_000 })] });
    const lo = score({ outcomes: [outcome({ views: 2_500, typicalViews: 10_000 })] });
    expect(effect(hi, 'performance')).toBeGreaterThan(0);
    expect(effect(lo, 'performance')).toBeLessThan(0);
    const huge = score({ outcomes: Array.from({ length: 40 }, () => outcome({ views: 1e9, typicalViews: 10 })) });
    expect(effect(huge, 'performance')).toBeLessThanOrEqual(CREDIT.performance.max);
    expect(huge.score).toBeLessThanOrEqual(CREDIT.max);
  });

  it('counts reliability: missed and late campaigns cost points, capped', () => {
    const missed = score({ outcomes: [outcome({ completed: false })] });
    const late = score({ outcomes: [outcome({ onTime: false })] });
    const onTime = score({ outcomes: [outcome()] });
    expect(effect(missed, 'reliability')).toBeLessThan(effect(late, 'reliability'));
    expect(effect(late, 'reliability')).toBeLessThan(effect(onTime, 'reliability'));
    const flake = score({ outcomes: Array.from({ length: 50 }, () => outcome({ completed: false })) });
    expect(effect(flake, 'reliability')).toBe(CREDIT.reliability.min);
    expect(flake.score).toBeGreaterThanOrEqual(CREDIT.min);
    expect(flake.band).toBe('Building');
  });

  it('counts team joins as accepted campaigns: in progress moves nothing, outcomes are not double counted', () => {
    const none = score();
    expect(none.factors.find((f) => f.key === 'reliability')!.detail).toBe('No accepted campaigns yet.');
    const joined = score({ accepted: [{ campaignId: 'j1', at: ago(2) }] });
    expect(joined.score).toBe(600);
    expect(joined.factors.find((f) => f.key === 'reliability')!.detail).toMatch(/^Delivered 0 of 1 accepted campaign; 1 in progress/);
    const o = outcome({ campaignId: 'j1' });
    const both = score({ outcomes: [o], accepted: [{ campaignId: 'j1', at: ago(20) }, { campaignId: 'j2', at: ago(1) }] });
    expect(both.factors.find((f) => f.key === 'reliability')!.detail).toBe('Delivered 1 of 2 accepted campaigns, 1 on time; 1 in progress.');
    expect(effect(both, 'reliability')).toBe(effect(score({ outcomes: [o] }), 'reliability'));
    // A join after `now` is ignored.
    expect(score({ accepted: [{ campaignId: 'later', at: new Date(NOW + DAY).toISOString() }] }).factors.find((f) => f.key === 'reliability')!.detail).toBe('No accepted campaigns yet.');
  });

  it('caps how far any single rating, or any single rater, can move the score', () => {
    const one = score({ ratings: [rating({ stars: 1 })] });
    expect(Math.abs(one.score - 600)).toBeLessThanOrEqual(25);
    const base = [rating({ stars: 5 }), rating({ stars: 5 }), rating({ stars: 4 })];
    const before = score({ ratings: base }).score;
    const after = score({ ratings: [...base, rating({ stars: 1 })] }).score;
    expect(before - after).toBeLessThanOrEqual(25);
    // One rater rating twenty times weighs no more than 1.5 ratings.
    const spam = score({ ratings: Array.from({ length: 20 }, () => rating({ from: 'li:pal', stars: 5 })) });
    const two = score({ ratings: [rating({ stars: 5 }), rating({ stars: 5 })] });
    expect(effect(spam, 'ratings')).toBeLessThanOrEqual(effect(two, 'ratings'));
    expect(score({ ratings: [rating({ from: ME, stars: 5 })] }).score).toBe(600); // self-ratings never count
  });

  it('smooths: no single event moves the score by more than 45 points', () => {
    const history = [outcome({ recordedAt: ago(100) }), outcome({ recordedAt: ago(60) }), rating({ stars: 4, createdAt: ago(50) })];
    const events: (Partial<OutcomeRecord> | Partial<RatingRecord>)[] = [
      { completed: false }, { views: 1e9, typicalViews: 10 }, { views: 0, typicalViews: 1e6 }, { onTime: false },
    ];
    for (const start of [[], history]) {
      const os = start.filter((x): x is OutcomeRecord => 'creator' in x);
      const rs = start.filter((x): x is RatingRecord => 'stars' in x);
      const base = score({ outcomes: os, ratings: rs }).score;
      for (const e of events) expect(Math.abs(score({ outcomes: [...os, outcome(e as Partial<OutcomeRecord>)], ratings: rs }).score - base)).toBeLessThanOrEqual(45);
      for (const stars of [1, 5] as const) expect(Math.abs(score({ outcomes: os, ratings: [...rs, rating({ stars })] }).score - base)).toBeLessThanOrEqual(25);
    }
  });

  it('weights recent activity more', () => {
    const recent = score({ ratings: [rating({ stars: 1, createdAt: ago(5) })] });
    const old = score({ ratings: [rating({ stars: 1, createdAt: ago(700) })] });
    expect(recent.score).toBeLessThan(old.score);
  });

  it('assigns bands by the documented thresholds', () => {
    expect(bandFor(600, false)).toBe('New');
    expect(bandFor(619, false)).toBe('New');
    expect(bandFor(620, false)).toBe('Building');
    expect(bandFor(600, true)).toBe('Building');
    expect(bandFor(649, true)).toBe('Building');
    expect(bandFor(650, true)).toBe('Good');
    expect(bandFor(700, true)).toBe('Great');
    expect(bandFor(750, true)).toBe('Excellent');
    expect(bandFor(850, true)).toBe('Excellent');
  });

  it('keeps the boost within 0.95..1.08 and exactly 1 at 600', () => {
    expect(creditBoost(600)).toBe(1);
    expect(creditBoost(undefined)).toBe(1);
    expect(creditBoost(Number.NaN)).toBe(1);
    expect(creditBoost(850)).toBeCloseTo(1.08, 10);
    expect(creditBoost(300)).toBeCloseTo(0.95, 10);
    expect(creditBoost(5000)).toBeCloseTo(1.08, 10);
    expect(creditBoost(-5)).toBeCloseTo(0.95, 10);
    for (let s = 300; s < 850; s += 10) expect(creditBoost(s + 10)).toBeGreaterThan(creditBoost(s));
  });

  it('explains itself: factors sum exactly to score - 600, with plain details', () => {
    const cases: Partial<ScoreInput>[] = [
      {}, { outcomes: [outcome({ views: 12_345, typicalViews: 7_000 }), outcome({ completed: false })], ratings: [rating({ stars: 3 })], network: { joined: 2, intros: 1 }, since: ago(200) },
      { subject: 'adv:x', kind: 'advertiser', outcomes: [outcome({ advertiserId: 'adv:x' })], ratings: [rating({ to: 'adv:x', stars: 2 })], since: ago(40) },
    ];
    for (const c of cases) {
      const s = creditScore(input(c), NOW);
      expect(s.factors.reduce((t, f) => t + f.effect, 0)).toBe(s.score - 600);
      for (const f of s.factors) { expect(Number.isInteger(f.effect)).toBe(true); expect(f.detail.length).toBeGreaterThan(5); }
    }
  });

  it('keeps advertiser payments neutral until payouts exist', () => {
    const s = score({ subject: 'adv:x', kind: 'advertiser', outcomes: [outcome({ advertiserId: 'adv:x' })] });
    expect(effect(s, 'payments')).toBe(0);
    expect(effect(s, 'campaigns')).toBeGreaterThan(0);
  });
});

describe('seed demo history', () => {
  let tmp: string;
  beforeAll(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'weft-credit-seed-')); process.env.WEFT_DATA_DIR = tmp; });
  afterAll(() => { delete process.env.WEFT_DATA_DIR; fs.rmSync(tmp, { recursive: true, force: true }); });

  it('is deterministic, marked as seed, and never stored', () => {
    expect(seedOutcomes()).toEqual(seedOutcomes());
    expect(seedRatings()).toEqual(seedRatings());
    for (const r of [...seedOutcomes(), ...seedRatings()]) { expect(r.seed).toBe(true); expect(r.id.startsWith('seed_')).toBe(true); }
    expect(getCreditScore('li:lena-park-films', NOW)).toEqual(getCreditScore('li:lena-park-films', NOW));
    expect(fs.existsSync(path.join(tmp, 'credit.json'))).toBe(false);
  });

  it('gives the personas varied, believable scores', async () => {
    const band = (id: string) => getCreditScore(id, NOW).band;
    expect(band('li:lena-park-films')).toBe('Great');
    expect(band('li:maya-chen-to')).toBe('Good');
    expect(band('li:priya-nair-design')).toBe('Building');
    expect(band('li:sofia-rossi-mktg')).toBe('Building');
    expect(getCreditScore('li:daniel-okafor', NOW)).toMatchObject({ score: 600, band: 'New' });
    expect(getCreditScore('ig:lena.films', NOW).subject).toBe('li:lena-park-films'); // aliases resolve
    const lena = getCreditScore('li:lena-park-films', NOW);
    expect(lena.history.length).toBeGreaterThan(3);
    expect(lena.history.at(-1)!.score).toBe(lena.score);
    const many = await creditScoresFor(['li:lena-park-films', 'li:daniel-okafor', 'li:nobody-zz'], NOW);
    expect([...many.values()]).toEqual([lena.score, 600, 600]);
    expect(() => getCreditScore('nonsense', NOW)).toThrow();
  });
});

describe('complete and rate', () => {
  let tmp: string;
  let brand: { advertiserId: string; token: string };
  let other: { advertiserId: string; token: string };
  let campaign: Campaign;
  let member: { id: string; token: string };
  const LENA = 'li:lena-park-films', MAYA = 'li:maya-chen-to', OMAR = 'li:omar-haddad';

  const post = async (route: typeof completeRoute, id: string, body: unknown) => {
    const res = await route(new Request(`http://x/api/campaigns/${id}/x`, { method: 'POST', body: JSON.stringify(body) }), { params: Promise.resolve({ id }) });
    return { status: res.status, body: await res.json() };
  };
  const getScore = async (subject: string) => {
    const res = await creditRoute(new NextRequest(`http://x/api/credit?subject=${encodeURIComponent(subject)}`));
    return { status: res.status, body: (await res.json()) as CreditScore };
  };

  beforeAll(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'weft-credit-'));
    process.env.WEFT_DATA_DIR = tmp;
    brand = await createAdvertiser({ name: 'Test Brand' });
    other = await createAdvertiser({ name: 'Other Brand' });
    campaign = await createCampaign({
      title: 'Test launch', brand: 'Test Brand', brief: 'A short test brief for the credit score tests.', category: 'gaming',
      reward: '$100', introBonus: 'A shout-out', budget: 500, payoutModel: 'fixed_per_creator', fixedPerCreator: 100,
    }, { advertiserId: brand.advertiserId });
    const up = await getStore().saveUpload({
      version: 1, uploader: { name: 'Credit Tester', linkedin: 'https://www.linkedin.com/in/credit-tester-zz' },
      consent: { acceptedAt: '2026-12-05T10:00:00.000Z', shareContactsInWeb: true },
      linkedin: { connections: [], positions: [], education: [], skills: [] }, stats: { rowsSeen: 0, rowsDropped: 0 },
    } as never);
    member = { id: up.uploaderId, token: up.deleteToken };
    writeTeams([{ id: 'team-test', campaignId: campaign.id, size: 3, roster: [LENA, MAYA, member.id], joined: [
      { person: LENA, at: ago(3) }, { person: MAYA, at: ago(3) }, { person: member.id, at: ago(3) },
    ], createdAt: ago(3) }]);
  });
  afterAll(() => { delete process.env.WEFT_DATA_DIR; fs.rmSync(tmp, { recursive: true, force: true }); });

  it('serves a new member a neutral 600 New over HTTP, and 400 without a subject', async () => {
    expect((await getScore(member.id)).body).toMatchObject({ score: 600, band: 'New', kind: 'creator' });
    expect((await getScore(brand.advertiserId)).body).toMatchObject({ score: 600, band: 'New', kind: 'advertiser' });
    const res = await creditRoute(new NextRequest('http://x/api/credit'));
    expect(res.status).toBe(400);
  });

  it('counts a team join as an accepted campaign for reliability (in progress until an outcome)', async () => {
    const s = (await getScore(member.id)).body;
    const rel = s.factors.find((f) => f.key === 'reliability')!;
    expect(rel.effect).toBe(0);
    expect(rel.detail).toBe('Delivered 0 of 1 accepted campaign; 1 in progress. This counts once the brand records how it went.');
    expect(rel.detail).not.toMatch(/No accepted campaigns/);
  });

  it('lets only the campaign brand record outcomes, with its token, for creators who joined', async () => {
    const ok = { advertiserId: brand.advertiserId, token: brand.token, creator: member.id, completed: true, onTime: true, views: 30_000 };
    expect((await post(completeRoute, campaign.id, { ...ok, token: 'wrong' })).status).toBe(403);
    expect((await post(completeRoute, campaign.id, { ...ok, token: undefined })).status).toBe(403);
    expect((await post(completeRoute, campaign.id, { ...ok, advertiserId: other.advertiserId, token: other.token })).status).toBe(403);
    expect((await post(completeRoute, campaign.id, { ...ok, advertiserId: 'adv:lanternfish', token: undefined })).status).toBe(403);
    expect((await post(completeRoute, campaign.id, { ...ok, creator: OMAR })).status).toBe(403);          // did not join
    expect((await post(completeRoute, campaign.id, { ...ok, completed: 'yes' })).status).toBe(400);
    expect((await post(completeRoute, campaign.id, { ...ok, views: -1 })).status).toBe(400);
    expect((await post(completeRoute, 'no-such-campaign', ok)).status).toBe(404);
    const res = await post(completeRoute, campaign.id, ok);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ campaignId: campaign.id, creator: member.id, completed: true, onTime: true, views: 30_000 });
    expect(res.body).not.toHaveProperty('typicalViews');
    const again = await post(completeRoute, campaign.id, { ...ok, views: 40_000 });       // recording again updates
    expect(again.body.id).toBe(res.body.id);
    expect(loadCredit().outcomes).toHaveLength(1);
    const s = (await getScore(member.id)).body;
    expect(s.score).toBeGreaterThan(600);
    expect(s.band).not.toBe('New');
    expect((await getScore(brand.advertiserId)).body.score).toBeGreaterThan(600);
  });

  it('lets the seed brand record on its own campaign without a token', async () => {
    const seedCampaign = 'seed-tidewake-first-ten-minutes';
    writeTeams([
      { id: 'team-test', campaignId: campaign.id, size: 3, roster: [LENA, MAYA, member.id], joined: [
        { person: LENA, at: ago(3) }, { person: MAYA, at: ago(3) }, { person: member.id, at: ago(3) }], createdAt: ago(3) },
      { id: 'team-seed', campaignId: seedCampaign, size: 2, roster: [OMAR], joined: [{ person: OMAR, at: ago(2) }], createdAt: ago(2) },
    ]);
    const res = await post(completeRoute, seedCampaign, { advertiserId: 'adv:lanternfish', creator: OMAR, completed: true });
    expect(res.status).toBe(201);
  });

  it('lets participants rate each other once per campaign, never themselves', async () => {
    const rate = (body: Record<string, unknown>) => post(rateRoute, campaign.id, body);
    expect((await rate({ from: LENA, to: LENA, stars: 5 })).status).toBe(400);                          // self
    expect((await rate({ from: 'ig:lena.films', to: LENA, stars: 5 })).status).toBe(400);               // self, by alias
    expect((await rate({ from: LENA, to: MAYA, stars: 6 })).status).toBe(400);
    expect((await rate({ from: LENA, to: MAYA, stars: 4.5 })).status).toBe(400);
    expect((await rate({ from: LENA, to: MAYA, stars: 4, note: 'x'.repeat(281) })).status).toBe(400);
    expect((await rate({ from: OMAR, to: MAYA, stars: 5 })).status).toBe(403);                          // not on this campaign
    expect((await rate({ from: LENA, to: OMAR, stars: 1 })).status).toBe(403);
    expect((await rate({ from: member.id, to: LENA, stars: 5 })).status).toBe(403);                     // real member needs a token
    expect((await rate({ from: member.id, token: 'bad', to: LENA, stars: 5 })).status).toBe(403);
    expect((await rate({ from: other.advertiserId, token: other.token, to: LENA, stars: 1 })).status).toBe(403); // other brand
    const ok = await rate({ from: LENA, to: MAYA, stars: 4, note: '  Solid  work ' });
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({ campaignId: campaign.id, from: LENA, to: MAYA, stars: 4, note: 'Solid work' });
    expect((await rate({ from: LENA, to: MAYA, stars: 1 })).status).toBe(409);                           // once per pair
    expect((await rate({ from: MAYA, to: LENA, stars: 5 })).status).toBe(201);                           // the other direction is its own
    expect((await rate({ from: member.id, token: member.token, to: brand.advertiserId, stars: 5 })).status).toBe(201);
    expect((await rate({ from: brand.advertiserId, token: brand.token, to: member.id, stars: 5 })).status).toBe(201);
    expect((await rate({ from: brand.advertiserId, to: LENA, stars: 5 })).status).toBe(403);             // brand needs its token
    expect(loadCredit().ratings).toHaveLength(4);
  });

  it('gives the reviewer +3 per review on a completed campaign, capped at +15', () => {
    const fb = (n2: number, done = true) => {
      const outcomes = Array.from({ length: n2 }, (_, i) => outcome({ campaignId: `fb${i}`, creator: 'li:someone-else', completed: done }));
      const ratings = Array.from({ length: n2 }, (_, i) => rating({ campaignId: `fb${i}`, from: ME, to: 'li:someone-else' }));
      return computeScore(input({ outcomes, ratings }), NOW).factors.find((f) => f.key === 'feedback')!;
    };
    expect(fb(0)).toMatchObject({ effect: 0, label: 'Gives feedback' });
    expect(fb(2)).toMatchObject({ effect: 6, detail: 'Left 2 reviews after campaigns.' });
    expect(fb(9).effect).toBe(15);
    expect(fb(2, false).effect).toBe(0);                 // the campaign was not completed
  });

  it('keeps the completed outcome after a later rating (complete then rate keeps both effects)', async () => {
    const before = (await getScore(LENA)).body.score;
    const done = await post(completeRoute, campaign.id, { advertiserId: brand.advertiserId, token: brand.token, creator: LENA, completed: true, onTime: true, views: 40_000 });
    expect(done.status).toBe(201);
    const afterComplete = (await getScore(LENA)).body.score;
    expect(afterComplete).toBeGreaterThan(before);
    expect((await post(rateRoute, campaign.id, { from: LENA, to: brand.advertiserId, stars: 5 })).status).toBe(201);
    // Leaving a review after a completed campaign adds a little to the reviewer's own score.
    expect((await getScore(LENA)).body.score).toBeGreaterThanOrEqual(afterComplete);
    const data = loadCredit();
    expect(data.outcomes.some((o) => o.id === done.body.id)).toBe(true);
    expect(data.ratings.some((r) => r.from === LENA && r.to === brand.advertiserId)).toBe(true);
  });

  it('loses no records when completes and ratings run concurrently', async () => {
    const before = loadCredit();
    const results = await Promise.all([
      post(completeRoute, campaign.id, { advertiserId: brand.advertiserId, token: brand.token, creator: MAYA, completed: true }),
      post(rateRoute, campaign.id, { from: MAYA, to: member.id, stars: 4 }),
      post(rateRoute, campaign.id, { from: LENA, to: member.id, stars: 5 }),
      post(rateRoute, campaign.id, { from: member.id, token: member.token, to: MAYA, stars: 5 }),
      post(rateRoute, campaign.id, { from: brand.advertiserId, token: brand.token, to: MAYA, stars: 4 }),
    ]);
    expect(results.map((r) => r.status)).toEqual([201, 201, 201, 201, 201]);
    const after = loadCredit();
    expect(after.outcomes).toHaveLength(before.outcomes.length + 1);
    expect(after.ratings).toHaveLength(before.ratings.length + 4);
    for (const o of before.outcomes) expect(after.outcomes.map((x) => x.id)).toContain(o.id);
    expect(fs.existsSync(path.join(tmp, 'credit.json.lock'))).toBe(false);
  });
});
