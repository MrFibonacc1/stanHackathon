import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Campaign } from '../../api-client';
import { buildIndex, getPath, type GraphIndex } from '../../graph';
import { NOW, upload } from '../../graph/__tests__/fixtures';
import { hopMap } from '../../graph/traverse';
import type { FieldId } from '../../types';
import { ADJACENT_FIELDS, buildIntroDraft, matchCampaign, nicheFit, verifyMatchPath, viewerFit } from '../match';
import { generateScript, parseScriptJson, referenceSteps, templateScript } from '../script';
import { CampaignError, createCampaign, getCampaign, listCampaigns, validateNewCampaign } from '../store';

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

  it('validates and tidies a new campaign', () => {
    const c = validateNewCampaign({ ...valid, title: '  Teach   it back ', referenceUrl: 'https://example.com/v/1', createdBy: 'LI:Vera', id: 'x', isSeed: true });
    expect(c.title).toBe('Teach it back');
    expect(c.referenceUrl).toBe('https://example.com/v/1');
    expect(c.createdBy).toBe('li:vera');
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

  it('ships about five valid seed campaigns across niches', async () => {
    delete process.env.WEFT_CAMPAIGN_SEED_DIR;
    const seeds = (await listCampaigns()).filter((c) => c.isSeed);
    expect(seeds.length).toBeGreaterThanOrEqual(5);
    expect(new Set(seeds.map((c) => c.niche)).size).toBeGreaterThanOrEqual(4);
    expect(seeds.filter((c) => c.referenceNotes).length).toBeGreaterThanOrEqual(2);
    for (const c of seeds) expect(c.introBonus.length).toBeGreaterThan(0);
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
