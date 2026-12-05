import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CAMPAIGN_CATEGORIES, type Campaign } from '../../api-client';
import { buildIndex, getPath, type GraphIndex } from '../../graph';
import { NOW, upload } from '../../graph/__tests__/fixtures';
import { hopMap } from '../../graph/traverse';
import type { FieldId } from '../../types';
import { ADJACENT_FIELDS, buildIntroDraft, categoryCollabs, matchCampaign, nicheFit, nicheMatchTotal, verifyMatchPath, viewerFit } from '../match';
import { generateScript, parseScriptJson, referenceSteps, templateScript } from '../script';
import { CAMPAIGN_PLATFORMS, CampaignError, createCampaign, getCampaign, listCampaigns, validateNewCampaign } from '../store';

function campaign(niche: FieldId, extra: Partial<Campaign> = {}): Campaign {
  return {
    id: `c-${niche}`, title: 'Redesign it in one take', brand: 'Framekit',
    brief: 'Pick an ugly screen and redesign it together in Framekit. Show the before and after side by side.',
    niche, reward: '$250 per video', introBonus: '+$80 with a friend-introduced partner', createdAt: '2026-12-01T00:00:00.000Z', ...extra,
  };
}

/**
 * Hand-built web, viewer = Vera (li:vera), an engineer.
 *   Vera -li- Mia (uploader)     strong, recent
 *   Vera -li- Noor (uploader)    older
 *   Vera -li- Dana               a designer Vera knows directly
 *   Mia  -li- Pat (designer), Quinn (filmmaker), Dana (designer), Sam (accountant), Uma (designer, also Noor's)
 *   Noor -li- Rio (designer), Uma
 *   Zed (uploader, designer) shares Vera's employer but has no social link to anyone Vera knows
 *   Tess -li- Kit (designer): strangers, three or more hops out
 *   Instagram: Vera follows @starcreator one way; @starcreator and @fan_designer follow each other
 */
function web(): GraphIndex {
  return buildIndex([
    upload({
      name: 'Vera Viewer', li: 'vera', ig: 'vera.v', headline: 'Software Engineer at Acme',
      positions: [{ company: 'Acme', title: 'Software Engineer' }],
      conns: [
        { slug: 'mia', name: 'Mia Mutual', company: 'Northwind', position: 'Product Manager', on: '2026-06-01' },
        { slug: 'noor', name: 'Noor Mutual', company: 'Globex', position: 'Recruiter', on: '2016-01-01' },
        { slug: 'dana', name: 'Dana Direct', company: 'Studio D', position: 'Product Designer', on: '2024-01-01' },
      ],
      following: ['starcreator'],
    }),
    upload({
      name: 'Mia Mutual', li: 'mia',
      positions: [{ company: 'Northwind', title: 'Product Manager' }],
      conns: [
        { slug: 'vera', name: 'Vera Viewer', company: 'Acme', position: 'Software Engineer', on: '2026-06-01' },
        { slug: 'pat', name: 'Pat Partner', company: 'Shopify', position: 'Senior Product Designer', on: '2026-03-01' },
        { slug: 'quinn', name: 'Quinn Creator', company: 'Indie', position: 'Filmmaker', on: '2026-03-01' },
        { slug: 'dana', name: 'Dana Direct', company: 'Studio D', position: 'Product Designer', on: '2025-01-01' },
        { slug: 'sam', name: 'Sam Sums', company: 'Ledgerly', position: 'Accountant', on: '2026-03-01' },
        { slug: 'uma', name: 'Uma Shared', company: 'Pixel Co', position: 'UX Designer', on: '2026-05-01' },
      ],
    }),
    upload({
      name: 'Noor Mutual', li: 'noor',
      positions: [{ company: 'Globex', title: 'Recruiter' }],
      conns: [
        { slug: 'vera', name: 'Vera Viewer', company: 'Acme', position: 'Software Engineer', on: '2016-01-01' },
        { slug: 'rio', name: 'Rio Partner', company: 'Figma', position: 'Product Designer', on: '2015-01-01' },
        { slug: 'uma', name: 'Uma Shared', company: 'Pixel Co', position: 'UX Designer', on: '2014-01-01' },
      ],
    }),
    upload({ name: 'Zed Colleague', li: 'zed', positions: [{ company: 'Acme', title: 'Product Designer' }], conns: [] }),
    upload({ name: 'Tess Stranger', li: 'tess', conns: [{ slug: 'kit', name: 'Kit Far', company: 'Faraway', position: 'Product Designer' }] }),
    upload({ name: 'Star Creator', ig: 'starcreator', followers: ['vera.v', 'fan_designer'], following: ['fan_designer'] }),
  ], 1, NOW);
}

describe('nicheFit', () => {
  it('scores exact fields above adjacent ones and unrelated fields at zero', () => {
    expect(nicheFit(['design'], 'design').fit).toBe(1);
    expect(nicheFit(['product', 'design'], 'design').fit).toBe(0.9);
    const adjacent = nicheFit(['creator_media'], 'design');
    expect(adjacent).toMatchObject({ fit: 0.6, field: 'creator_media', exact: false });
    expect(nicheFit(['finance'], 'design').fit).toBe(0);
    expect(nicheFit([], 'design').fit).toBe(0);
  });
  it('has an adjacency list for every field, never listing the field itself', () => {
    for (const [field, near] of Object.entries(ADJACENT_FIELDS)) expect(near).not.toContain(field);
  });
});

describe('matchCampaign', () => {
  const index = web();
  const { matches, total } = matchCampaign(index, 'li:vera', campaign('design'));
  const ids = matches.map((m) => m.partner.id);

  it('returns only partners exactly two social hops away', () => {
    const dist = hopMap(index, 'li:vera', 'social').dist;
    expect(matches.length).toBeGreaterThan(0);
    for (const m of matches) expect(dist.get(m.partner.id)).toBe(2);
    expect(ids).toEqual(expect.arrayContaining(['li:pat', 'li:rio', 'li:uma', 'li:quinn']));
    expect(total).toBe(matches.length);
  });

  it('never returns the viewer, direct contacts, attribute-only links or strangers', () => {
    expect(ids).not.toContain('li:vera');
    expect(ids).not.toContain('li:dana');   // designer, but already a direct contact
    expect(ids).not.toContain('li:mia');
    expect(ids).not.toContain('li:zed');    // same employer only: no friend in between
    expect(ids).not.toContain('li:kit');    // no mutual at all
    expect(ids).not.toContain('li:sam');    // two hops away but the wrong field
  });

  it('names a mutual friend who really links both sides, and the engine path agrees', () => {
    for (const m of matches) {
      expect(verifyMatchPath(m.path, 'li:vera', m.mutual.id, m.partner.id)).toBe(true);
      expect(m.path.people.map((p) => p.id)).toEqual(['li:vera', m.mutual.id, m.partner.id]);
      expect(m.path.steps.every((s) => s.via !== 'attr')).toBe(true);
      // Independent check through the public engine: each leg is a real one-hop social path.
      expect(getPath(index, 'li:vera', m.mutual.id, 'direct').hops).toBe(1);
      expect(getPath(index, m.mutual.id, m.partner.id, 'direct').hops).toBe(1);
      const shortest = getPath(index, 'li:vera', m.partner.id, 'direct');
      expect(shortest.found && shortest.hops === 2).toBe(true);
    }
  });

  it('scores niche fit x both link strengths, and picks the stronger mutual for a shared partner', () => {
    for (const m of matches) {
      const fit = nicheFit(index.people.get(m.partner.id)!.fields, 'design').fit;
      expect(m.score).toBeCloseTo(fit * m.path.steps[0].strength * m.path.steps[1].strength, 10);
      expect(m.score).toBeGreaterThan(0);
      expect(m.score).toBeLessThanOrEqual(1);
    }
    // Uma is reachable through Mia and through Noor: the chosen mutual is whichever the index says is warmer.
    const leg = (from: string, to: string) => getPath(index, from, to, 'direct').score;
    const viaMia = leg('li:vera', 'li:mia') * leg('li:mia', 'li:uma');
    const viaNoor = leg('li:vera', 'li:noor') * leg('li:noor', 'li:uma');
    const uma = matches.find((m) => m.partner.id === 'li:uma')!;
    if (viaMia !== viaNoor) expect(uma.mutual.id).toBe(viaMia > viaNoor ? 'li:mia' : 'li:noor');
    expect(uma.score).toBeCloseTo(Math.max(viaMia, viaNoor), 10);
    // Best score first, all the way down.
    for (let i = 1; i < matches.length; i++) expect(matches[i - 1].score).toBeGreaterThanOrEqual(matches[i].score);
  });

  it('lets an adjacent field in at a lower fit', () => {
    const quinn = matches.find((m) => m.partner.id === 'li:quinn')!;
    const pat = matches.find((m) => m.partner.id === 'li:pat')!;
    expect(quinn.reasons[0]).toMatch(/Creators & Media sits close to Design/);
    // Same mutual friend (Mia is Quinn's and Pat's only link), so only the fit can differ.
    if (quinn.mutual.id === pat.mutual.id) expect(quinn.score / quinn.path.steps[1].strength).toBeLessThan(pat.score / pat.path.steps[1].strength);
    // For a creator campaign Quinn is the exact fit and designers are the adjacent ones.
    const creators = matchCampaign(index, 'li:vera', campaign('creator_media')).matches;
    expect(creators[0].partner.id).toBe('li:quinn');
    expect(matchCampaign(index, 'li:vera', campaign('health')).matches).toEqual([]);
  });

  it('does not treat a one-way follow as a mutual friend', () => {
    // Vera follows @starcreator, who does not follow back: not someone who can introduce her.
    const all = matchCampaign(index, 'li:vera', campaign('creator_media'), 50).matches;
    expect(all.some((m) => m.mutual.id === 'ig:starcreator')).toBe(false);
  });

  it('spreads mutual friends and respects the limit', () => {
    const top2 = matchCampaign(index, 'li:vera', campaign('design'), 2);
    expect(top2.matches).toHaveLength(2);
    expect(top2.total).toBe(total);
    expect(new Set(matches.slice(0, 4).map((m) => m.mutual.id)).size).toBeGreaterThan(1);
    expect(matchCampaign(index, 'li:vera', campaign('design'), 0).matches).toEqual([]);
    expect(matchCampaign(index, 'li:nobody', campaign('design'))).toEqual({ matches: [], total: 0 });
  });

  it('writes reasons and an intro draft that name the real people', () => {
    const pat = matches.find((m) => m.partner.id === 'li:pat')!;
    expect(pat.reasons.join(' ')).toContain('Mia Mutual');
    expect(pat.reasons[0]).toContain('Works in Design');
    expect(pat.introDraft).toMatch(/^Hi Mia,/);
    expect(pat.introDraft).toContain('Pat Partner');
    expect(pat.introDraft).toContain('Framekit');
    expect(pat.introDraft).toContain('+$80');
    expect(buildIntroDraft(campaign('design'), pat.path.people[0], pat.mutual, pat.partner)).toContain('meet Vera Viewer');
  });
});

describe('categoryCollabs', () => {
  const index = web();
  const dist = hopMap(index, 'li:vera', 'social').dist;

  it('suggests only people exactly one friend away, each with a real mutual the engine path agrees on', () => {
    const collabs = categoryCollabs(index, 'li:vera', 'fashion', 20); // fashion -> design
    expect(collabs.length).toBeGreaterThan(0);
    for (const c of collabs) {
      expect(dist.get(c.partner.id)).toBe(2);
      expect(c.partner.id).not.toBe('li:vera');
      expect(verifyMatchPath(c.path, 'li:vera', c.mutual.id, c.partner.id)).toBe(true);
      expect(getPath(index, 'li:vera', c.partner.id, 'all').hops).toBe(2);
      expect(c.reason).toContain(c.mutual.name.split(' ')[0]);
    }
    const ids = collabs.map((c) => c.partner.id);
    for (const never of ['li:dana', 'li:zed', 'li:kit', 'li:mia', 'li:noor']) expect(ids).not.toContain(never);
    expect(ids).toContain('li:pat');
  });

  it('filters by the category field and matches campaign matching for the same field', () => {
    const fashion = categoryCollabs(index, 'li:vera', 'fashion', 20).map((c) => c.partner.id).sort();
    const viaCampaign = matchCampaign(index, 'li:vera', campaign('design'), 20).matches.map((m) => m.partner.id).sort();
    expect(fashion).toEqual(viaCampaign);
    const finance = categoryCollabs(index, 'li:vera', 'finance', 20).map((c) => c.partner.id);
    expect(finance).toContain('li:sam');
    expect(finance).not.toContain('li:pat');
    // creator_media categories find the filmmaker, not the accountant.
    const gaming = categoryCollabs(index, 'li:vera', 'gaming', 20).map((c) => c.partner.id);
    expect(gaming).toContain('li:quinn');
    expect(gaming).not.toContain('li:sam');
  });

  it('respects the limit and returns nothing for unknown categories or viewers', () => {
    expect(categoryCollabs(index, 'li:vera', 'fashion', 1)).toHaveLength(1);
    expect(categoryCollabs(index, 'li:vera', 'astrology' as never, 6)).toEqual([]);
    expect(categoryCollabs(index, 'li:nobody', 'fashion', 6)).toEqual([]);
  });

  it('caches niche totals that agree with matchCampaign', () => {
    for (const niche of ['design', 'finance', 'creator_media', 'software'] as FieldId[]) {
      expect(nicheMatchTotal(index, 'li:vera', niche)).toBe(matchCampaign(index, 'li:vera', campaign(niche), 0).total);
      expect(nicheMatchTotal(index, 'li:vera', niche)).toBe(matchCampaign(index, 'li:vera', campaign(niche), 0).total);
    }
  });
});

describe('viewerFit', () => {
  const index = web();
  it('rates the viewer higher for their own field and explains why', () => {
    const own = viewerFit(index, 'li:vera', campaign('software'));
    const far = viewerFit(index, 'li:vera', campaign('health'));
    expect(own.score).toBeGreaterThan(far.score);
    expect(own.reasons[0]).toBe('You work in Software');
    expect(far.reasons.join(' ')).toContain('No one a friend away fits yet');
    const design = viewerFit(index, 'li:vera', campaign('design'));
    expect(design.reasons.join(' ')).toMatch(/You already know 1 person in Design/);
    expect(design.score).toBeGreaterThan(0);
    expect(design.score).toBeLessThanOrEqual(1);
  });
});

describe('campaign store', () => {
  let dir: string;
  const saved = { data: process.env.WEFT_DATA_DIR, seed: process.env.WEFT_CAMPAIGN_SEED_DIR };
  const valid = {
    title: 'Teach it back', brand: 'Margin Notes', brief: 'Explain a topic, then answer the questions the app makes from your notes.',
    niche: 'education_research', reward: '$120 per video', introBonus: '+$40 through a mutual friend',
  };

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'weft-campaigns-'));
    fs.mkdirSync(path.join(dir, 'seed'));
    process.env.WEFT_DATA_DIR = path.join(dir, 'data');
    process.env.WEFT_CAMPAIGN_SEED_DIR = path.join(dir, 'seed');
  });
  afterEach(() => {
    if (saved.data === undefined) delete process.env.WEFT_DATA_DIR; else process.env.WEFT_DATA_DIR = saved.data;
    if (saved.seed === undefined) delete process.env.WEFT_CAMPAIGN_SEED_DIR; else process.env.WEFT_CAMPAIGN_SEED_DIR = saved.seed;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('a fixed payout must fit one whole team in the budget', () => {
    const base = { ...valid, payoutModel: 'fixed_per_creator', fixedPerCreator: 60, ratePer1k: undefined };
    expect(() => validateNewCampaign({ ...base, budget: 100, teamSize: 2 }, { advertiserId: 'adv:0123456789abcdef' })).toThrow(/costs more than/);
    expect(() => validateNewCampaign({ ...base, budget: undefined, teamSize: 1 }, { advertiserId: 'adv:0123456789abcdef' })).toThrow(/budget/);
    expect(validateNewCampaign({ ...base, budget: 120, teamSize: 2 }, { advertiserId: 'adv:0123456789abcdef' }).fixedPerCreator).toBe(60);
  });

  it('validates and tidies a new campaign', () => {
    const c = validateNewCampaign({ ...valid, title: '  Teach   it back ', referenceUrl: 'https://example.com/v/1', createdBy: 'LI:Maya-Chen-TO', id: 'x', isSeed: true });
    expect(c.title).toBe('Teach it back');
    expect(c.referenceUrl).toBe('https://example.com/v/1');
    expect(c.createdBy).toBe('li:maya-chen-to');
    // posting as a real member needs their token
    expect(() => validateNewCampaign({ ...valid, createdBy: 'li:not-a-member-zz' })).toThrow(/token/);
    expect(c).not.toHaveProperty('id');
    expect(c).not.toHaveProperty('isSeed');
  });

  it('rejects bad input with a readable message', () => {
    const bad: [unknown, RegExp][] = [
      [null, /JSON object/],
      [{ ...valid, title: '' }, /Title is required/],
      [{ ...valid, brief: 'too short' }, /Brief is too short/],
      [{ ...valid, niche: 'astrology' }, /niche/],
      [{ ...valid, reward: 7 }, /Reward is required/],
      [{ ...valid, introBonus: '' }, /Intro bonus is required/],
      [{ ...valid, referenceUrl: 'javascript:alert(1)' }, /http/],
      [{ ...valid, referenceUrl: 'not a url' }, /full web address/],
      [{ ...valid, brand: 'x'.repeat(200) }, /too long/],
    ];
    for (const [input, message] of bad) {
      expect(() => validateNewCampaign(input)).toThrow(CampaignError);
      expect(() => validateNewCampaign(input)).toThrow(message);
    }
  });

  it('persists posted campaigns and lists them before read-only seeds', async () => {
    fs.writeFileSync(path.join(dir, 'seed', '01-seed.json'), JSON.stringify({ ...valid, id: 'seed-one', title: 'Seed campaign', createdAt: '2026-11-01T00:00:00.000Z' }));
    fs.writeFileSync(path.join(dir, 'seed', '02-broken.json'), '{ not json');
    fs.writeFileSync(path.join(dir, 'seed', '03-invalid.json'), JSON.stringify({ title: 'No brief' }));
    expect((await listCampaigns()).map((c) => c.id)).toEqual(['seed-one']);

    const created = await createCampaign({ ...valid, referenceNotes: '1. Open cold. 2. Explain. 3. Close.' });
    expect(created.id).toMatch(/^margin-notes-teach-it-back-[0-9a-f]{6}$/);
    expect(created.isSeed).toBeUndefined();
    expect(Number.isNaN(Date.parse(created.createdAt))).toBe(false);

    const onDisk = JSON.parse(fs.readFileSync(path.join(dir, 'data', 'campaigns.json'), 'utf8'));
    expect(onDisk).toHaveLength(1);
    expect(onDisk[0].id).toBe(created.id);

    const list = await listCampaigns();
    expect(list.map((c) => c.id)).toEqual([created.id, 'seed-one']);
    expect(list[1].isSeed).toBe(true);
    expect(await getCampaign(created.id)).toMatchObject({ brand: 'Margin Notes', referenceNotes: '1. Open cold. 2. Explain. 3. Close.' });
    expect(await getCampaign('missing')).toBeNull();

    await expect(createCampaign({ ...valid, niche: 'nope' })).rejects.toThrow(CampaignError);
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'data', 'campaigns.json'), 'utf8'))).toHaveLength(1);
    // Seed files are never rewritten.
    expect(fs.readdirSync(path.join(dir, 'seed'))).toHaveLength(3);
  });

  it('accepts category, budget, rate and platforms, and derives the niche from the category', () => {
    const noNiche: Record<string, unknown> = { ...valid };
    delete noNiche.niche;
    const c = validateNewCampaign({ ...noNiche, category: 'fitness', budget: '2500', ratePer1k: 1.234, platforms: ['TikTok', 'youtube', 'tiktok'], featured: true });
    expect(c.niche).toBe('health');
    expect(c.category).toBe('fitness');
    expect(c.budget).toBe(2500);
    expect(c.ratePer1k).toBe(1.23);
    expect(c.platforms).toEqual(['tiktok', 'youtube']);
    expect(c).not.toHaveProperty('featured');
    // An explicit niche wins over the category's field.
    expect(validateNewCampaign({ ...valid, category: 'tech' }).niche).toBe('education_research');
  });

  it('rejects bad money, category and platform fields, and server-set counters', () => {
    const noNiche: Record<string, unknown> = { ...valid };
    delete noNiche.niche;
    const bad: [unknown, RegExp][] = [
      [{ ...valid, category: 'astrology' }, /category/],
      [noNiche, /niche or a category/],
      [{ ...valid, budget: 0 }, /Budget must be a positive/],
      [{ ...valid, budget: -5 }, /Budget must be a positive/],
      [{ ...valid, budget: 'lots' }, /Budget must be a positive/],
      [{ ...valid, budget: 1_000_001 }, /Budget is too high/],
      [{ ...valid, ratePer1k: 0 }, /Rate per 1,000 views must be a positive/],
      [{ ...valid, ratePer1k: 101 }, /Rate per 1,000 views is too high/],
      [{ ...valid, platforms: ['myspace'] }, /platforms/i],
      [{ ...valid, platforms: 'tiktok' }, /Platforms must be a list/],
      [{ ...valid, spent: 0 }, /set by Stan Campaigns/],
      [{ ...valid, creatorsJoined: 10 }, /set by Stan Campaigns/],
    ];
    for (const [input, message] of bad) expect(() => validateNewCampaign(input)).toThrow(message);
    expect(validateNewCampaign({ ...valid, budget: 1_000_000, ratePer1k: 100 })).toMatchObject({ budget: 1_000_000, ratePer1k: 100 });
  });

  it('starts posted campaigns at zero spent and zero creators, never featured', async () => {
    const created = await createCampaign({ ...valid, category: 'education', budget: 900, ratePer1k: 1, platforms: ['x'], featured: true });
    expect(created).toMatchObject({ spent: 0, creatorsJoined: 0, budget: 900, category: 'education' });
    expect(created.featured).toBeUndefined();
    const listed = await getCampaign(created.id);
    expect(listed).toMatchObject({ spent: 0, creatorsJoined: 0, budget: 900, platforms: ['x'] });
    expect(listed!.featured).toBeUndefined();
  });

  it('counts live team joins in creatorsJoined and spent, like the brand dashboard', async () => {
    const fixed = await createCampaign({ ...valid, category: 'education', budget: 300, payoutModel: 'fixed_per_creator', fixedPerCreator: 125 });
    const views = await createCampaign({ ...valid, category: 'education', budget: 900, ratePer1k: 1 });
    const team = (campaignId: string, people: string[]) => ({
      id: `team-${campaignId.length}${people.length}`, campaignId, size: 3, roster: people, joined: people.map((person) => ({ person, at: '2026-12-05T10:00:00.000Z' })), createdAt: '2026-12-05T10:00:00.000Z',
    });
    fs.writeFileSync(path.join(dir, 'data', 'teams.json'), JSON.stringify({ version: 1, teams: [team(fixed.id, ['li:a', 'li:b', 'li:c']), team(views.id, ['li:d'])] }));
    // Three fixed joins promise $375, capped at the $300 budget; a per-views join promises nothing up front.
    expect(await getCampaign(fixed.id)).toMatchObject({ creatorsJoined: 3, spent: 300 });
    expect(await getCampaign(views.id)).toMatchObject({ creatorsJoined: 1, spent: 0 });
  });

  it('still loads old campaigns that have none of the new fields', async () => {
    fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'data', 'campaigns.json'), JSON.stringify([{ ...valid, id: 'old-one', createdAt: '2026-11-01T00:00:00.000Z' }]));
    fs.writeFileSync(path.join(dir, 'seed', '01-old.json'), JSON.stringify({ ...valid, id: 'seed-old', featured: true, spent: 5, creatorsJoined: 2 }));
    const list = await listCampaigns();
    expect(list.map((c) => c.id)).toEqual(['old-one', 'seed-old']);
    expect(list[0]).not.toHaveProperty('category');
    expect(list[0]).not.toHaveProperty('budget');
    expect(list[0].niche).toBe('education_research');
    expect(list[1]).toMatchObject({ featured: true, spent: 5, creatorsJoined: 2, isSeed: true });
  });

  it('ships about 26 valid, fictional seed campaigns covering every category', async () => {
    delete process.env.WEFT_CAMPAIGN_SEED_DIR;
    const seedDir = path.join(process.cwd(), 'campaign-seed');
    const files = fs.readdirSync(seedDir).filter((f) => f.endsWith('.json'));
    const seeds = (await listCampaigns()).filter((c) => c.isSeed);
    expect(seeds.length).toBe(files.length); // none skipped as invalid
    expect(seeds.length).toBeGreaterThanOrEqual(24);
    expect(seeds.length).toBeLessThanOrEqual(28);
    expect(new Set(seeds.map((c) => c.id)).size).toBe(seeds.length);
    for (const id of ['seed-tidewake-first-ten-minutes', 'seed-pennyloop-money-conversation', 'seed-framekit-redesign-in-one-take',
      'seed-second-crack-neighbourhood-pour', 'seed-margin-notes-teach-it-back']) expect(seeds.map((c) => c.id)).toContain(id);

    const perCategory = new Map<string, number>();
    for (const c of seeds) perCategory.set(c.category!, (perCategory.get(c.category!) ?? 0) + 1);
    for (const cat of CAMPAIGN_CATEGORIES) {
      const n = perCategory.get(cat.id) ?? 0;
      expect(n, cat.id).toBeGreaterThanOrEqual(1);
      expect(n, cat.id).toBeLessThanOrEqual(3);
    }
    for (const cat of ['gaming', 'food', 'beauty', 'tech', 'fitness']) expect(perCategory.get(cat), cat).toBe(3);
    expect(seeds.filter((c) => c.featured)).toHaveLength(4);
    const notes = seeds.filter((c) => c.referenceNotes).length;
    expect(notes).toBeGreaterThanOrEqual(2);
    expect(notes).toBeLessThanOrEqual(3);

    const now = Date.parse('2026-12-05T00:00:00.000Z');
    const created = seeds.map((c) => Date.parse(c.createdAt));
    expect(Math.min(...created)).toBeGreaterThanOrEqual(now - 24 * 86_400_000);
    expect(Math.max(...created)).toBeLessThanOrEqual(now);
    expect(Math.max(...created) - Math.min(...created)).toBeGreaterThanOrEqual(14 * 86_400_000);

    for (const c of seeds) {
      const cat = CAMPAIGN_CATEGORIES.find((x) => x.id === c.category);
      expect(cat, c.id).toBeDefined();
      expect(c.niche, c.id).toBe(cat!.field);
      expect(c.budget!, c.id).toBeGreaterThanOrEqual(1000);
      expect(c.budget!, c.id).toBeLessThanOrEqual(50_000);
      expect(c.spent!, c.id).toBeGreaterThan(0);
      expect(c.spent!, c.id).toBeLessThan(c.budget!);
      expect(c.ratePer1k!, c.id).toBeGreaterThanOrEqual(0.5);
      expect(c.ratePer1k!, c.id).toBeLessThanOrEqual(5);
      expect(c.creatorsJoined!, c.id).toBeGreaterThanOrEqual(3);
      expect(c.creatorsJoined!, c.id).toBeLessThanOrEqual(400);
      expect(c.platforms!.length, c.id).toBeGreaterThan(0);
      for (const p of c.platforms!) expect(CAMPAIGN_PLATFORMS).toContain(p);
      // Reward text states the rate; the intro bonus is a flat amount well inside the budget.
      expect(c.reward, c.id).toMatch(new RegExp(`^\\$${c.ratePer1k!.toFixed(2).replace('.', '\\.')} per 1,000 views`));
      const bonus = /^\+\$(\d+) /.exec(c.introBonus);
      expect(bonus, c.id).not.toBeNull();
      expect(Number(bonus![1])).toBeLessThan(c.budget! / 20);
    }

    // Fictional brands only: no well-known real companies or trademarks in brand names or briefs.
    const real = /\b(nike|adidas|apple|google|samsung|sony|nintendo|xbox|playstation|microsoft|amazon|starbucks|sephora|ulta|loreal|l'or[eé]al|glossier|fenty|peloton|fitbit|garmin|lululemon|spotify|netflix|disney|coca[- ]?cola|pepsi|mcdonald|chipotle|shopify|figma|notion|canva|duolingo|robinhood|venmo|paypal|airbnb|uber|zara|h&m|uniqlo|patagonia|logitech|razer|chewy|purina|red bull|monster)\b/i;
    for (const c of seeds) expect(`${c.brand} ${c.title} ${c.brief}`, c.id).not.toMatch(real);
  });
});

describe('script', () => {
  const viewer = { id: 'li:vera', name: 'Vera Viewer', position: 'Software Engineer', company: 'Acme', isUploader: true, fields: ['software' as FieldId] };
  const partner = { id: 'li:pat', name: 'Pat Partner', position: 'Senior Product Designer', company: 'Shopify', isUploader: false, fields: ['design' as FieldId] };
  const mutual = { id: 'li:mia', name: 'Mia Mutual', isUploader: true };

  function expectShape(s: Awaited<ReturnType<typeof generateScript>>) {
    expect(s.hook.length).toBeGreaterThan(10);
    expect(s.beats.length).toBeGreaterThanOrEqual(4);
    expect(s.beats.length).toBeLessThanOrEqual(6);
    for (const b of s.beats) expect(b.length).toBeGreaterThan(5);
    expect(s.cta.length).toBeGreaterThan(10);
    expect(s.roles.you.length).toBeGreaterThan(5);
    expect(s.roles.partner.length).toBeGreaterThan(5);
  }

  it('falls back to a complete template when there is no AI', async () => {
    for (const generate of [undefined, null, async () => null, async () => 'Sorry, here is prose.', async () => { throw new Error('down'); }]) {
      const s = await generateScript({ campaign: campaign('design'), viewer, partner, mutual }, generate);
      expect(s.source).toBe('template');
      expectShape(s);
      expect(s.beats.some((b) => b.startsWith('Pat:'))).toBe(true);
      expect(s.beats.some((b) => b.startsWith('You:'))).toBe(true);
      expect(s.cta).toContain('Framekit');
      expect(s.cta).toContain('Mia');
    }
  });

  it('follows the advertiser reference notes in order, without claiming to have watched anything', () => {
    const notes = '1. Cold open on the ugly screen. 2. Both cursors in one file, sped up. 3. Pause on a disagreement. 4. Before and after side by side. 5. Each names one change.';
    expect(referenceSteps(notes)).toHaveLength(5);
    const s = templateScript({ campaign: campaign('design', { referenceNotes: notes }), viewer, partner });
    expectShape(s);
    expect(s.beats).toHaveLength(5);
    expect(s.beats[0]).toContain('Cold open on the ugly screen');
    expect(s.beats[3]).toContain('Before and after side by side');
    expect(JSON.stringify(s)).not.toMatch(/watched|analys/i);
    // Two notes are padded up to a full script; prose notes split on sentences.
    expectShape(templateScript({ campaign: campaign('design', { referenceNotes: 'Open cold.\nEnd on the logo.' }), viewer, partner }));
    expect(referenceSteps('Start with the screen. Then speed up. Then pause. Reveal both.')).toHaveLength(4);
    expect(referenceSteps(undefined)).toEqual([]);
  });

  it('accepts a strict JSON reply from the model and rejects malformed ones', async () => {
    const good = { hook: 'Open on the worst login screen in the city.', beats: ['You: a', 'Pat: b', 'You: c', 'Pat: d'].map((b) => `${b} beat text`), cta: 'Try Framekit today.', roles: { you: 'Host and edit.', partner: 'Designs live.' } };
    const s = await generateScript({ campaign: campaign('design'), viewer, partner }, async () => 'Here you go:\n```json\n' + JSON.stringify(good) + '\n```');
    expect(s).toEqual({ ...good, source: 'ai' });
    expect(parseScriptJson(JSON.stringify({ ...good, beats: ['only one'] }))).toBeNull();
    expect(parseScriptJson(JSON.stringify({ ...good, roles: { you: 'x' } }))).toBeNull();
    expect(parseScriptJson(JSON.stringify({ ...good, beats: [...good.beats, 'e', 'f', 'g', 'h'] }))!.beats).toHaveLength(6);
    expect(parseScriptJson('{"hook": ')).toBeNull();
    expect(parseScriptJson(null)).toBeNull();
  });
});

describe('brand campaign fields', () => {
  const now = new Date('2026-12-05T00:00:00.000Z');
  const base = {
    title: 'Five dinners, one budget', brand: 'Brineleaf', brief: 'Plan a week of family dinners on a fixed budget and film it.',
    category: 'food', reward: '$250 per creator', introBonus: '+$20 bonus', budget: 2000,
  };
  const ok = (extra: Record<string, unknown>, opts: Parameters<typeof validateNewCampaign>[1] = {}) => validateNewCampaign({ ...base, ...extra }, { now, ...opts });

  it('accepts every new field when valid', () => {
    expect(ok({ payoutModel: 'fixed_per_creator', fixedPerCreator: '250', teamSize: 'auto', deadline: '2027-01-15', status: 'paused', minCreditScore: 640 }, { advertiserId: 'adv:abc123' }))
      .toMatchObject({ advertiserId: 'adv:abc123', payoutModel: 'fixed_per_creator', fixedPerCreator: 250, teamSize: 'auto', deadline: '2027-01-15T00:00:00.000Z', status: 'paused', minCreditScore: 640 });
    expect(ok({ payoutModel: 'per_1k_views', ratePer1k: 2, teamSize: '5', minCreditScore: '300' })).toMatchObject({ teamSize: 5, minCreditScore: 300 });
    expect(ok({})).not.toHaveProperty('payoutModel');
  });

  it('rejects bad values for each new field', () => {
    const bad: [Record<string, unknown>, RegExp][] = [
      [{ payoutModel: 'per_view' }, /payout model/],
      [{ payoutModel: 'per_1k_views' }, /rate per 1,000/],
      [{ payoutModel: 'per_1k_views', ratePer1k: 2, fixedPerCreator: 10 }, /does not apply/],
      [{ payoutModel: 'fixed_per_creator' }, /fixed amount/],
      [{ payoutModel: 'fixed_per_creator', fixedPerCreator: 10, ratePer1k: 2 }, /does not apply/],
      [{ payoutModel: 'fixed_per_creator', fixedPerCreator: 2001 }, /whole budget/],
      [{ fixedPerCreator: 10 }, /fixed payout model/],
      [{ teamSize: 0 }, /Team size/], [{ teamSize: 6 }, /Team size/], [{ teamSize: 1.5 }, /Team size/], [{ teamSize: 'many' }, /Team size/],
      [{ deadline: '2026-12-04' }, /future/], [{ deadline: '2028-12-04' }, /too far/], [{ deadline: 'next week' }, /date/],
      [{ status: 'deleted' }, /status/i],
      [{ minCreditScore: 299 }, /credit score/], [{ minCreditScore: 851 }, /credit score/], [{ minCreditScore: 600.5 }, /credit score/],
      [{ advertiserId: 'adv:abc123' }, /brand account/],
    ];
    for (const [extra, re] of bad) expect(() => ok(extra), JSON.stringify(extra)).toThrow(re);
    expect(() => ok({}, { advertiserId: 'not-an-id' })).toThrow(/not valid/);
  });

  it('revives stored brand campaigns, keeping a deadline that has passed', () => {
    const v = validateNewCampaign({ ...base, advertiserId: 'adv:abc123', deadline: '2026-01-01', teamSize: 2 }, { stored: true });
    expect(v).toMatchObject({ advertiserId: 'adv:abc123', deadline: '2026-01-01T00:00:00.000Z', teamSize: 2 });
  });
});
