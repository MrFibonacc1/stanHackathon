import { describe, expect, it } from 'vitest';
import {
  buildIndex, expand, getGraphFor, getHops, getPath, getPerson, getShortestPath, listPeople, listUploaders,
  nicheCloseness, rankIntroducers,
} from '../index';
import type { GraphData } from '../../types';
import { NOW, upload } from './fixtures';

const build = (...specs: Parameters<typeof upload>[0][]) => buildIndex(specs.map(upload), 7, NOW);
const names = (p: { people: { name: string }[] }) => p.people.map((x) => x.name);

describe('identity', () => {
  const index = build(
    {
      name: 'Ali Khan', li: 'https://www.linkedin.com/in/Ali/', ig: '@Ali.IG',
      conns: [{ slug: 'xena', name: 'Xena Old', company: 'OldCo', position: 'Engineer', on: '2019-01-01' }],
      positions: [{ company: 'Shopify', title: 'Staff Engineer' }, { company: 'Acme', title: 'Engineer', end: '2020-01-01' }],
    },
    {
      name: 'Bea', li: 'bea', ig: 'bea.ig',
      conns: [
        { slug: 'Xena', name: 'Xena New', company: 'NewCo', position: 'Designer', on: '2024-01-01' },
        { slug: 'ali', name: 'Wrong Name', company: 'WrongCo', position: 'Wrong', on: '2025-01-01' },
      ],
      following: ['ali.ig', 'xena'],
    },
  );

  it('merges the same contact across uploaders', () => {
    const xena = getPerson(index, 'li:xena');
    expect(xena?.seenBy.sort()).toEqual(['li:ali', 'li:bea']);
    // attributes come from the row with the most recent connectedOn
    expect(xena?.company).toBe('NewCo');
    expect(xena?.position).toBe('Designer');
    expect(xena?.fields).toEqual(['design']);
  });

  it("unifies an uploader's own LinkedIn and Instagram keys, li canonical", () => {
    const ali = getPerson(index, 'ig:ali.ig');
    expect(ali?.id).toBe('li:ali');
    expect(ali?.keys.sort()).toEqual(['ig:ali.ig', 'li:ali']);
    expect(ali?.isUploader).toBe(true);
    // self-uploaded data beats another uploader's contact row
    expect(ali?.name).toBe('Ali Khan');
    expect(ali?.company).toBe('Shopify');
    expect(ali?.position).toBe('Staff Engineer');
    // Bea following "ali.ig" lands on the merged person
    expect(index.edges.has('ig|li:bea>li:ali')).toBe(true);
    expect(index.people.has('ig:ali.ig')).toBe(false);
  });

  it('never links a non-uploader across platforms', () => {
    // "xena" on LinkedIn and "xena" on Instagram stay two separate people.
    expect(getPerson(index, 'li:xena')?.keys).toEqual(['li:xena']);
    expect(getPerson(index, 'ig:xena')?.keys).toEqual(['ig:xena']);
    expect(getPerson(index, 'ig:xena')?.name).toBe('xena');
  });

  it('de-duplicates LinkedIn edges and records who attested them', () => {
    const e = index.edges.get('li|li:ali|li:bea');
    expect(e?.attestedBy).toEqual(['li:bea']);
    expect(index.liAdj.get('li:xena')?.map((a) => a.to).sort()).toEqual(['li:ali', 'li:bea']);
    expect(listUploaders(index)).toEqual([
      { id: 'li:ali', name: 'Ali Khan', headline: undefined, isSeed: false },
      { id: 'li:bea', name: 'Bea', headline: undefined, isSeed: false },
    ]);
  });

  it('resolves aliases everywhere', () => {
    expect(getHops(index, 'ig:ali.ig', 'li:xena').perWeb.direct).toBe(1);
    expect(getHops(index, 'LI:ALI', 'li:xena').perWeb.direct).toBe(1);
    expect(getPath(index, 'ig:bea.ig', 'ig:ali.ig', 'direct').people.map((p) => p.id)).toEqual(['li:bea', 'li:ali']);
    expect(getGraphFor(index, 'ig:ali.ig', { web: 'direct', maxHops: 1 }).viewerId).toBe('li:ali');
  });
});

describe('hop distances', () => {
  // ali - x - bea - y - cy - z - dee - w   (LinkedIn chain through bridge contacts)
  const index = build(
    { name: 'Ali', li: 'ali', conns: ['x', 'leaf'] },
    { name: 'Bea', li: 'bea', conns: ['x', 'y'] },
    { name: 'Cy', li: 'cy', conns: ['y', 'z'] },
    { name: 'Dee', li: 'dee', conns: ['z', 'w'] },
  );

  it('finds a 2nd-degree person through a bridge contact', () => {
    expect(getHops(index, 'li:ali', 'li:bea').perWeb.direct).toBe(2);
    const path = getPath(index, 'li:ali', 'li:bea', 'direct');
    expect(path.found).toBe(true);
    expect(path.hops).toBe(2);
    expect(path.people.map((p) => p.id)).toEqual(['li:ali', 'li:x', 'li:bea']);
  });

  it('finds a 3rd-degree chain and stops at 4 hops', () => {
    expect(getHops(index, 'li:ali', 'li:y').perWeb.direct).toBe(3);
    expect(getHops(index, 'li:ali', 'li:cy').perWeb.direct).toBe(4);
    expect(getPath(index, 'li:ali', 'li:cy', 'direct').people.map((p) => p.id)).toEqual(['li:ali', 'li:x', 'li:bea', 'li:y', 'li:cy']);
    // five hops away: no number, no path
    expect(getHops(index, 'li:ali', 'li:z').perWeb.direct).toBeNull();
    expect(getPath(index, 'li:ali', 'li:z', 'direct').found).toBe(false);
    expect(getShortestPath(index, 'li:ali', 'li:z', 'direct').found).toBe(false);
  });

  it('reports social, per-web and best separately', () => {
    const hops = getHops(index, 'li:ali', 'li:bea');
    expect(hops.social).toBe(2);
    expect(hops.perWeb.following).toBeNull();
    expect(hops.perWeb.school).toBeNull();
    expect(hops.best).toEqual({ web: 'direct', hops: 2 });
    expect(getHops(index, 'li:ali', 'li:ali').perWeb.direct).toBe(0);
  });

  it('counts reachable people per ring on the full graph', () => {
    const g = getGraphFor(index, 'li:ali', { web: 'direct', maxHops: 3 });
    expect(g.stats.reachable).toEqual({ 1: 2, 2: 1, 3: 1 });
    expect(g.stats.totalPeople).toBe(9);
    expect(g.version).toBe(7);
    const hopById = Object.fromEntries(g.nodes.map((n) => [n.id, n.hop]));
    expect(hopById).toEqual({ 'li:ali': 0, 'li:x': 1, 'li:leaf': 1, 'li:bea': 2, 'li:y': 3 });
  });
});

describe('instagram direction', () => {
  // ali follows bea; bea follows dan; cat follows ali; ali <-> eve mutual
  const index = build(
    { name: 'Ali', ig: 'ali', following: ['bea', { username: 'eve', at: '2026-10-01T00:00:00Z' }], followers: ['cat', 'eve'] },
    { name: 'Bea', ig: 'bea', following: ['dan'], followers: ['ali'] },
  );

  it('gives different hops in the following and followers webs', () => {
    expect(getHops(index, 'ig:ali', 'ig:bea').perWeb).toMatchObject({ following: 1, followers: null });
    expect(getHops(index, 'ig:ali', 'ig:dan').perWeb).toMatchObject({ following: 2, followers: null });
    expect(getHops(index, 'ig:ali', 'ig:cat').perWeb).toMatchObject({ following: null, followers: 1 });
    expect(getHops(index, 'ig:bea', 'ig:ali').perWeb).toMatchObject({ following: null, followers: 1 });
    expect(getHops(index, 'ig:dan', 'ig:ali').perWeb).toMatchObject({ following: null, followers: 2 });
    expect(getHops(index, 'ig:ali', 'ig:dan').social).toBe(2);
    expect(getHops(index, 'ig:ali', 'ig:dan').perWeb.direct).toBeNull();
  });

  it('sets the mutual flag only when both directions exist', () => {
    expect(index.edges.get('ig|ig:ali>ig:eve')?.mutual).toBe(true);
    expect(index.edges.get('ig|ig:eve>ig:ali')?.mutual).toBe(true);
    expect(index.edges.get('ig|ig:ali>ig:bea')?.mutual).toBe(false);
    expect(index.edges.get('ig|ig:ali>ig:bea')?.attestedBy.sort()).toEqual(['ig:ali', 'ig:bea']);
    expect(index.edges.has('ig|ig:bea>ig:ali')).toBe(false);
  });

  it('scores each direction of travel differently', () => {
    const fan = getPath(index, 'ig:ali', 'ig:bea', 'following');
    expect(fan.steps[0]).toMatchObject({ via: 'ig_follows', label: 'you follow Bea' });
    expect(fan.score).toBeCloseTo(0.15);
    const reach = getPath(index, 'ig:bea', 'ig:ali', 'followers');
    expect(reach.steps[0]).toMatchObject({ via: 'ig_followed_by', label: 'Ali follows you' });
    expect(reach.score).toBeCloseTo(0.35);
    const mutual = getPath(index, 'ig:ali', 'ig:eve', 'following');
    expect(mutual.steps[0]).toMatchObject({ via: 'ig_mutual', label: 'you follow each other' });
    expect(mutual.score).toBeCloseTo(0.65); // 0.60 + 0.05 for a follow under a year old
  });

  it('draws a mutual follow as one link', () => {
    const g = getGraphFor(index, 'ig:ali', { web: 'followers', maxHops: 1 });
    const eveLinks = g.links.filter((l) => l.source === 'ig:eve' || l.target === 'ig:eve');
    expect(eveLinks).toHaveLength(1);
    expect(eveLinks[0]).toMatchObject({ layer: 'ig', directed: true, mutual: true });
    const catLink = g.links.find((l) => l.source === 'ig:cat');
    expect(catLink).toMatchObject({ target: 'ig:ali', directed: true, mutual: false });
    expect(g.nodes.map((n) => n.id).sort()).toEqual(['ig:ali', 'ig:cat', 'ig:eve']);
  });
});

describe('attribute webs', () => {
  const index = build(
    {
      name: 'Ali', li: 'ali', conns: [],
      education: [{ school: 'University of Toronto', fieldOfStudy: 'Computer Science' }],
      skills: ['Rock Climbing', 'Only Mine'],
    },
    {
      name: 'Hana', li: 'hana', conns: [],
      education: [{ school: 'U of T', fieldOfStudy: 'comp sci' }],
      niches: ['rock climbing'],
    },
  );

  it('reaches someone through a shared school only', () => {
    const hops = getHops(index, 'li:ali', 'li:hana');
    expect(hops.perWeb).toMatchObject({ direct: null, following: null, followers: null, school: 1, degree: 1, interest: 1, company: null, all: 1 });
    expect(hops.social).toBeNull();
    expect(hops.best).toEqual({ web: 'school', hops: 1 });
    expect(getPath(index, 'li:ali', 'li:hana', 'direct').found).toBe(false);

    const path = getPath(index, 'li:ali', 'li:hana', 'school');
    expect(path.hops).toBe(1);
    expect(path.people.map((p) => p.id)).toEqual(['li:ali', 'li:hana']); // person -> person, hub on the step
    expect(path.steps[0]).toMatchObject({ from: 'li:ali', to: 'li:hana', via: 'attr', label: 'same school: University of Toronto' });
    expect(path.steps[0].hub).toMatchObject({ id: 'hub:school:university-of-toronto', kind: 'school', size: 2 });
    expect(path.score).toBeCloseTo(0.3 / (1 + Math.log10(2)));
    expect(path.explanation).toBe(
      "You → Hana (same school: University of Toronto). Weakest link: You and Hana went to the same school but aren't connected.",
    );
  });

  it('drops single-member hubs', () => {
    expect(index.hubs.has('hub:interest:rock-climbing')).toBe(true);
    expect(index.hubs.has('hub:interest:only-mine')).toBe(false);
    expect([...index.hubs.values()].every((h) => h.size >= 2)).toBe(true);
  });

  it('renders hubs as nodes with spokes in attribute webs, not in social webs', () => {
    const g = getGraphFor(index, 'li:ali', { web: 'school', maxHops: 2 });
    expect(g.nodes.map((n) => `${n.kind}:${n.id}`).sort()).toEqual([
      'hub:hub:school:university-of-toronto', 'person:li:ali', 'person:li:hana',
    ]);
    expect(g.nodes.find((n) => n.kind === 'hub')).toMatchObject({ hubKind: 'school', size: 2, label: 'University of Toronto' });
    expect(g.links).toHaveLength(2);
    expect(g.links.every((l) => l.layer === 'attr' && l.target === 'hub:school:university-of-toronto')).toBe(true);
    expect(g.nodes.find((n) => n.id === 'li:hana')?.hop).toBe(1);

    const social = getGraphFor(index, 'li:ali', { web: 'direct', maxHops: 2 });
    expect(social.nodes.map((n) => n.id)).toEqual(['li:ali']);
    const all = getGraphFor(index, 'li:ali', { web: 'all', maxHops: 2 });
    expect(all.nodes.filter((n) => n.kind === 'hub').length).toBe(3); // school, degree, interest
  });
});

describe('hub damping', () => {
  const big = Array.from({ length: 40 }, (_, i) => ({ slug: `big${i}`, company: 'BigCo Inc.' }));
  const tiny = Array.from({ length: 3 }, (_, i) => ({ slug: `tiny${i}`, company: 'Tiny' }));
  const index = build({ name: 'Ali', li: 'ali', conns: [...big, ...tiny, { slug: 'solo', company: 'Self-employed' }] });

  it('makes a hop through a big hub weaker than through a small one', () => {
    expect(index.hubs.get('hub:company:bigco')?.size).toBe(40);
    expect(index.hubs.get('hub:company:tiny')?.size).toBe(3);
    expect([...index.hubs.keys()].sort()).toEqual(['hub:company:bigco', 'hub:company:tiny']); // junk label rejected
    const viaBig = getPath(index, 'li:big0', 'li:big1', 'company');
    const viaTiny = getPath(index, 'li:tiny0', 'li:tiny1', 'company');
    expect(viaBig.score).toBeCloseTo(0.35 / (1 + Math.log10(40)));
    expect(viaTiny.score).toBeCloseTo(0.35 / (1 + Math.log10(3)));
    expect(viaTiny.score).toBeGreaterThan(viaBig.score * 1.7);
    expect(viaBig.steps[0].label).toBe('same company: BigCo Inc.');
    // people at different companies are not linked in the company web
    expect(getHops(index, 'li:big0', 'li:tiny0').perWeb.company).toBeNull();
  });

  it('discounts a former employer', () => {
    const idx = build(
      { name: 'Ali', li: 'ali', positions: [{ company: 'Acme', title: 'Engineer', end: '2021-01-01' }] },
      { name: 'Bea', li: 'bea', positions: [{ company: 'Acme', title: 'Engineer' }] },
    );
    const path = getPath(idx, 'li:ali', 'li:bea', 'company');
    expect(path.steps[0].label).toBe('both worked at Acme');
    expect(path.score).toBeCloseTo((0.35 / (1 + Math.log10(2))) * 0.6);
  });
});

describe('LinkedIn strength', () => {
  it('follows the documented formula', () => {
    const idx = build(
      {
        name: 'Ali', li: 'ali', ig: 'ali',
        conns: [{ slug: 'old', on: '2020-12-01' }, { slug: 'bea', on: '2020-12-01' }, 'undated'],
        positions: [{ company: 'Acme', title: 'Engineer' }],
        education: [{ school: 'UofT' }],
        following: ['bea'], followers: ['bea'],
      },
      {
        name: 'Bea', li: 'bea', ig: 'bea', conns: [{ slug: 'ali', on: '2020-12-01' }],
        positions: [{ company: 'Acme Inc', title: 'Designer' }],
        education: [{ school: 'University of Toronto' }],
      },
    );
    // Phase 2 formula (strength.ts): depth rises with duration and levels off; six years old, no signals,
    // so a small drift applies.
    const base = 0.42 + 0.24 * (1 - Math.exp(-6 / 1.5)) - 0.08 * (1 - Math.exp(-1 / 6));
    expect(idx.edges.get('li|li:ali|li:old')?.strength).toBeCloseTo(base, 3);
    // + both attest (0.05) + same current company (0.10) + same school (0.10) + Instagram mutual (0.10), capped
    expect(idx.edges.get('li|li:ali|li:bea')?.strength).toBeCloseTo(Math.min(0.95, base + 0.35), 3);
    // an unknown date is treated as five years, with no drift
    expect(idx.edges.get('li|li:ali|li:undated')?.strength).toBeCloseTo(0.42 + 0.24 * (1 - Math.exp(-5 / 1.5)), 3);
    for (const e of idx.edges.values()) expect(e.strength).toBeLessThanOrEqual(0.95);
  });
});

describe('warmest versus shortest', () => {
  // Vic follows Tara (one-way, weak) and is freshly connected to Ami, who is freshly connected to Tara.
  const index = build(
    { name: 'Vic', li: 'vic', ig: 'vic', conns: [{ slug: 'ami', name: 'Ami', on: '2026-06-01' }], following: ['tara.ig'] },
    { name: 'Tara', li: 'tara', ig: 'tara.ig', conns: [{ slug: 'ami', name: 'Ami', on: '2026-06-01' }] },
  );

  it('prefers two warm hops over one cold one', () => {
    const shortest = getShortestPath(index, 'li:vic', 'li:tara', 'all');
    const warmest = getPath(index, 'li:vic', 'li:tara', 'all');
    expect(shortest.hops).toBe(1);
    expect(shortest.steps[0].via).toBe('ig_follows');
    expect(shortest.score).toBeCloseTo(0.15);
    expect(names(shortest)).toEqual(['Vic', 'Tara']);

    expect(warmest.hops).toBe(2);
    expect(names(warmest)).toEqual(['Vic', 'Ami', 'Tara']);
    expect(warmest.steps.map((s) => s.via)).toEqual(['li', 'li']);
    expect(warmest.score).toBeGreaterThan(shortest.score);
    expect(warmest.score).toBeCloseTo(warmest.steps[0].strength * warmest.steps[1].strength);
    // Each web's number is the hop count of the path shown for it, so "all" agrees with the warmest path above.
    expect(getHops(index, 'li:vic', 'li:tara').perWeb).toMatchObject({ direct: 2, following: 1, all: 2 });
    expect(getHops(index, 'li:vic', 'li:tara').social).toBe(1);
  });

  it('gives the same answer when both agree', () => {
    expect(getPath(index, 'li:vic', 'li:ami', 'all')).toEqual(getShortestPath(index, 'li:vic', 'li:ami', 'all'));
  });

  it('answers per web', () => {
    expect(getPath(index, 'li:vic', 'li:tara', 'direct').hops).toBe(2);
    expect(getPath(index, 'li:vic', 'li:tara', 'following').hops).toBe(1);
    expect(getPath(index, 'li:vic', 'li:tara', 'followers').found).toBe(false);
  });
});

describe('explanations', () => {
  const index = build(
    { name: 'Vic', li: 'vic', conns: [{ slug: 'ali', name: 'Ali', company: 'Shopify', on: '2023-03-04' }] },
    { name: 'Wes', li: 'wes', conns: [{ slug: 'sara', name: 'Sara', company: 'Shopify Inc', on: '2022-01-01' }] },
  );

  it('writes the chain and calls out the weakest link', () => {
    const path = getPath(index, 'li:vic', 'li:sara', 'all');
    expect(path.steps.map((s) => s.label)).toEqual(['connected 2023', 'same company: Shopify']);
    expect(path.explanation).toBe(
      "You → Ali (connected 2023) → Sara (same company: Shopify). Weakest link: Ali and Sara share an employer but aren't connected.",
    );
    expect(path.steps[1].hub?.id).toBe('hub:company:shopify');
    expect(path.steps[1].from).toBe('li:ali');
    expect(path.steps[1].to).toBe('li:sara');
  });

  it("does not claim people aren't connected when they are", () => {
    const idx = build({
      name: 'Vic', li: 'vic', conns: [{ slug: 'ali', name: 'Ali', on: '2023-03-04' }],
      positions: [{ company: 'Shopify', title: '' }],
    }, { name: 'Ali', li: 'ali', positions: [{ company: 'Shopify', title: '' }] });
    const path = getPath(idx, 'li:vic', 'li:ali', 'company');
    expect(path.explanation).toBe('You → Ali (same company: Shopify). Weakest link: You and Ali share an employer.');
    const direct = getPath(idx, 'li:vic', 'li:ali', 'direct');
    expect(direct.explanation).toBe('You → Ali (connected 2023). Weakest link: You and Ali have been connected on LinkedIn since 2023.');
  });

  it('describes one-way follows from both sides', () => {
    const idx = build({ name: 'Vic', ig: 'vic', following: ['star'], followers: ['fan'] });
    expect(getPath(idx, 'ig:vic', 'ig:star', 'following').explanation).toBe(
      "You → star (you follow star). Weakest link: You follow star on Instagram, but star doesn't follow back.",
    );
    expect(getPath(idx, 'ig:vic', 'ig:fan', 'followers').explanation).toBe(
      "You → fan (fan follows you). Weakest link: fan follows you on Instagram, but you don't follow back.",
    );
  });

  it('explains the trivial and the impossible', () => {
    expect(getPath(index, 'li:vic', 'li:vic', 'all')).toMatchObject({ found: true, hops: 0, score: 1, explanation: 'This is you.' });
    const none = getPath(index, 'li:vic', 'li:wes', 'direct');
    expect(none).toMatchObject({ found: false, hops: 0, score: 0, people: [], steps: [] });
    expect(none.explanation).toBe('No path to Wes within 4 hops in this web.');
  });
});

describe('introducers', () => {
  const index = build(
    {
      name: 'Vic', li: 'vic', ig: 'vic',
      conns: [
        { slug: 'c1', name: 'Cora One', company: 'Shopify', position: 'Product Designer', on: '2025-01-01' },
        { slug: 'c2', name: 'Cal Two', company: 'Elsewhere', position: 'Accountant', on: '2012-01-01' },
        { slug: 'c3', name: 'Cid Three', on: '2025-01-01' },
        { slug: 'c4', name: 'Coworker Four', company: 'Shopify', position: 'Barista', on: '2012-01-01' },
      ],
    },
    {
      name: 'Tara', li: 'tara',
      positions: [{ company: 'Shopify', title: 'Senior Designer' }],
      conns: [
        { slug: 'c1', name: 'Cora One', company: 'Shopify', position: 'Product Designer', on: '2024-01-01' },
        { slug: 'c2', name: 'Cal Two', company: 'Elsewhere', position: 'Accountant', on: '2014-01-01' },
      ],
    },
  );

  it('ranks the warmest introducer first, with reasons', () => {
    const ranked = rankIntroducers(index, 'li:vic', 'li:tara');
    expect(ranked.map((r) => r.introducer.id)).toEqual(['li:c1', 'li:c2', 'li:c4']);
    expect(ranked[0].score).toBeGreaterThan(ranked[1].score);
    expect(ranked[1].score).toBeGreaterThan(ranked[2].score);
    expect(ranked[0].reasons).toEqual(['connected to you since 2025', 'connected to Tara since 2024', 'both in Design']);
    expect(ranked[1].reasons).toEqual(['connected to you since 2012', 'connected to Tara since 2014']);
    // c4 is not connected to Tara but works at the same company
    expect(ranked[2].reasons).toEqual(['connected to you since 2012', 'works with Tara at Shopify']);
    expect(ranked[0].path.people.map((p) => p.id)).toEqual(['li:vic', 'li:c1', 'li:tara']);
    expect(ranked[0].path.found).toBe(true);
    // score = s(viewer,c) * pathScore(c -> target) * (1 + 0.25 * sharedFields)
    const [s1, s2] = ranked[0].path.steps.map((s) => s.strength);
    expect(ranked[0].score).toBeCloseTo(s1 * s2 * 1.25);
  });

  it('never suggests someone who cannot reach the target, or the target themself', () => {
    const ids = rankIntroducers(index, 'li:vic', 'li:tara', 10).map((r) => r.introducer.id);
    expect(ids).not.toContain('li:c3');
    expect(ids).not.toContain('li:tara');
    expect(rankIntroducers(index, 'li:vic', 'li:tara', 1)).toHaveLength(1);
    expect(rankIntroducers(index, 'li:vic', 'li:c3')).toEqual([]);
  });
});

describe('niche closeness', () => {
  const index = build(
    { name: 'Vic', li: 'vic', conns: [{ slug: 'bea', name: 'Bea' }, { slug: 'd1', name: 'Dez', position: 'UX Designer' }] },
    {
      name: 'Bea', li: 'bea', headline: 'Investment Banker',
      conns: [
        { slug: 'f1', position: 'Accountant' }, { slug: 'f2', position: 'Trader' }, { slug: 'f3', position: 'Auditor, CPA' },
        { slug: 'd2', position: 'Designer' },
      ],
    },
  );

  it('counts people per field by hop and names door-openers', () => {
    const niches = nicheCloseness(index, 'li:vic');
    expect(niches).toHaveLength(12);
    const finance = niches.find((n) => n.field === 'finance');
    expect(finance).toMatchObject({ label: 'Finance', counts: { 1: 1, 2: 3, 3: 0 }, closeness: 2.2 });
    expect(finance?.doorOpeners).toEqual([{ id: 'li:bea', name: 'Bea', opens: 3 }]);
    const design = niches.find((n) => n.field === 'design');
    expect(design).toMatchObject({ counts: { 1: 1, 2: 1, 3: 0 }, closeness: 1.4 });
    expect(design?.doorOpeners).toEqual([{ id: 'li:bea', name: 'Bea', opens: 1 }]);
    expect(niches[0].field).toBe('finance'); // sorted by closeness
    expect(niches.find((n) => n.field === 'health')).toMatchObject({ counts: { 1: 0, 2: 0, 3: 0 }, closeness: 0, doorOpeners: [] });
  });
});

describe('people search', () => {
  const index = build(
    { name: 'Vic', li: 'vic', conns: [{ slug: 'bea', name: 'Bea Stone' }, { slug: 'sam', name: 'Sam Shopper', company: 'Shopify', position: 'Engineer' }] },
    { name: 'Bea Stone', li: 'bea', conns: [{ slug: 'shona', name: 'Shona Reed', company: 'Acme', position: 'Designer' }] },
    { name: 'Far Away', li: 'far', conns: [{ slug: 'sho', name: 'Sho Island', company: 'Nowhere' }] },
  );

  it('searches everyone by name, company or position, with hops', () => {
    const r = listPeople(index, 'li:vic', { search: 'sho' });
    expect(r.total).toBe(3);
    // name-prefix matches first (nearest first), then other matches
    expect(r.people.map((p) => [p.id, p.hop])).toEqual([['li:shona', 2], ['li:sho', null], ['li:sam', 1]]);
    expect(listPeople(index, 'li:vic', { search: 'designer' }).people.map((p) => p.id)).toEqual(['li:shona']);
    expect(listPeople(index, 'li:vic', { fields: ['software'] }).people.map((p) => p.id)).toEqual(['li:sam']);
  });

  it('pages and survives an unknown viewer', () => {
    const all = listPeople(index, 'li:vic', {});
    expect(all.total).toBe(6);
    expect(all.people[0]).toMatchObject({ id: 'li:vic', hop: 0 });
    const page = listPeople(index, 'li:vic', { limit: 2, offset: 1 });
    expect(page.people.map((p) => p.id)).toEqual(all.people.slice(1, 3).map((p) => p.id));
    expect(page.total).toBe(6);
    const anon = listPeople(index, 'li:nobody', { search: 'bea' });
    expect(anon.people.map((p) => p.hop)).toEqual([null]);
  });
});

describe('unknown ids never throw', () => {
  const index = build({ name: 'Vic', li: 'vic', conns: ['a'] });
  const empty = { nodes: [], links: [], stats: { totalPeople: 2, reachable: { 1: 0, 2: 0, 3: 0 }, truncated: false } };

  it('returns empty results', () => {
    expect(getGraphFor(index, 'li:nobody', { web: 'all', maxHops: 2 })).toMatchObject(empty);
    expect(expand(index, 'li:nobody', 'li:vic', 'direct')).toMatchObject(empty);
    expect(expand(index, 'li:vic', 'li:nobody', 'direct')).toMatchObject({ nodes: [], links: [] });
    expect(expand(index, 'li:vic', 'cluster:li:nobody:direct', 'direct')).toMatchObject({ nodes: [], links: [] });
    expect(getPath(index, 'li:vic', 'li:nobody', 'all')).toMatchObject({ found: false, hops: 0, people: [], steps: [] });
    expect(getPath(index, 'li:nobody', 'li:vic', 'all').found).toBe(false);
    expect(getShortestPath(index, 'li:nobody', 'li:nobody2', 'all').found).toBe(false);
    expect(getHops(index, 'li:vic', 'li:nobody')).toMatchObject({ personId: 'li:nobody', social: null, best: null });
    expect(getHops(index, 'li:nobody', 'li:vic').perWeb.direct).toBeNull();
    expect(rankIntroducers(index, 'li:vic', 'li:nobody')).toEqual([]);
    expect(rankIntroducers(index, 'li:nobody', 'li:vic')).toEqual([]);
    expect(nicheCloseness(index, 'li:nobody')).toEqual([]);
    expect(getPerson(index, 'li:nobody')).toBeNull();
    expect(getPerson(index, undefined as unknown as string)).toBeNull();
  });

  it('tolerates bad webs, filters and empty input', () => {
    expect(getGraphFor(index, 'li:vic', { web: 'nonsense' as never, maxHops: 9 as never }).web).toBe('all');
    expect(getGraphFor(index, 'li:vic', undefined as never).nodes.length).toBe(2);
    expect(getGraphFor(index, 'li:vic', { web: 'direct', maxHops: 1, focusId: 'li:nobody', hubId: 'hub:company:none' }).nodes.map((n) => n.id)).toEqual(['li:vic']);
    const blank = buildIndex([], 1, NOW);
    expect(getGraphFor(blank, 'li:vic', { web: 'all', maxHops: 2 }).nodes).toEqual([]);
    expect(listUploaders(blank)).toEqual([]);
    expect(listPeople(blank, 'li:vic', {})).toEqual({ people: [], total: 0 });
    // an upload with no usable identity is skipped rather than crashing the build
    const odd = buildIndex([{ ...upload({ name: 'X', li: 'x' }), uploaderId: 'garbage', data: { ...upload({ name: 'X' }).data } }], 1, NOW);
    expect(odd.people.size).toBe(0);
  });
});

// ---------- budget, clusters, filters ----------

/** Every drawn person must be attached to the viewer through drawn links. */
function assertSound(g: GraphData, budget: number, linkBudget: number) {
  const ids = new Set(g.nodes.map((n) => n.id));
  expect(ids.size).toBe(g.nodes.length); // no duplicate nodes
  expect(g.nodes.length).toBeLessThanOrEqual(budget);
  expect(g.links.length).toBeLessThanOrEqual(linkBudget);
  const pairKeys = new Set<string>();
  const adj = new Map<string, string[]>();
  for (const l of g.links) {
    expect(ids.has(l.source) && ids.has(l.target)).toBe(true);
    const key = `${l.layer}|${[l.source, l.target].sort().join('|')}`;
    expect(pairKeys.has(key)).toBe(false); // at most one link per pair and layer
    pairKeys.add(key);
    adj.set(l.source, [...(adj.get(l.source) ?? []), l.target]);
    adj.set(l.target, [...(adj.get(l.target) ?? []), l.source]);
  }
  const seen = new Set([g.viewerId]);
  const queue = [g.viewerId];
  while (queue.length) {
    for (const n of adj.get(queue.pop() as string) ?? []) {
      if (seen.has(n)) continue;
      seen.add(n);
      queue.push(n);
    }
  }
  const floating = g.nodes.filter((n) => !seen.has(n.id));
  expect(floating.map((n) => n.id)).toEqual([]);
}

describe('budget and clusters with a 3,000-connection uploader', () => {
  const years = ['2016', '2018', '2020', '2022', '2024', '2026'];
  const titles = ['Software Engineer', 'Designer', 'Accountant', 'Marketing Manager', 'Nurse', ''];
  const bigConns = Array.from({ length: 3000 }, (_, i) => ({
    slug: `c${i}`, name: `Contact ${i}`, company: `Company ${i % 50}`, position: titles[i % titles.length],
    on: `${years[i % years.length]}-0${(i % 9) + 1}-15`,
  }));
  const specs = [
    { name: 'Big', li: 'big', conns: bigConns, positions: [{ company: 'Company 1', title: 'Software Engineer' }] },
    // shares 100 contacts with Big, plus 300 of their own
    { name: 'Bridge Pal', li: 'pal', conns: [...bigConns.slice(0, 100), ...Array.from({ length: 300 }, (_, i) => ({ slug: `p${i}` }))] },
  ];
  const index = build(...specs);

  it('stays inside the default budget and collapses the rest into a cluster', () => {
    const g = getGraphFor(index, 'li:big', { web: 'direct', maxHops: 2 });
    assertSound(g, 1500, 5000);
    expect(g.stats.reachable).toEqual({ 1: 3000, 2: 1, 3: 300 });
    expect(g.stats.totalPeople).toBe(3302);
    expect(g.stats.truncated).toBe(true);
    expect(g.nodes.length).toBeGreaterThan(1300); // the budget is actually used

    const people = g.nodes.filter((n) => n.kind === 'person');
    const clusters = g.nodes.filter((n) => n.kind === 'cluster');
    expect(clusters.length).toBeGreaterThanOrEqual(1);
    const mine = clusters.find((c) => c.ownerId === 'li:big');
    expect(mine?.id).toBe('cluster:li:big:direct');
    expect(mine?.label).toBe(`+${mine?.hiddenCount?.toLocaleString('en-US')} more`);
    expect(mine?.label).toMatch(/^\+\d,\d{3} more$/);
    // nobody is lost: shown + hidden = everyone within two hops (+ the viewer)
    const hiddenTotal = clusters.reduce((sum, c) => sum + (c.hiddenCount ?? 0), 0);
    expect(people.length + hiddenTotal).toBe(1 + 3000 + 1);
    expect(g.links.some((l) => l.source === 'li:big' && l.target === 'cluster:li:big:direct')).toBe(true);

    // structure first: the other uploader and all 100 bridges are shown
    const ids = new Set(g.nodes.map((n) => n.id));
    expect(ids.has('li:pal')).toBe(true);
    for (let i = 0; i < 100; i++) expect(ids.has(`li:c${i}`)).toBe(true);
    const byId = new Map(g.nodes.map((n) => [n.id, n]));
    expect(byId.get('li:big')).toMatchObject({ hop: 0, val: 12, isUploader: true });
    expect(byId.get('li:pal')).toMatchObject({ hop: 2, val: 8 });
    expect(byId.get('li:c5')).toMatchObject({ hop: 1, val: 4 });
    expect(g.nodes.filter((n) => n.kind === 'hub')).toEqual([]);
  });

  it('builds and slices fast', () => {
    const t0 = performance.now();
    const fresh = build(...specs);
    const t1 = performance.now();
    getGraphFor(fresh, 'li:big', { web: 'direct', maxHops: 3 });
    const t2 = performance.now();
    const all = getGraphFor(fresh, 'li:big', { web: 'all', maxHops: 3 });
    const t3 = performance.now();
    getPath(fresh, 'li:big', 'li:p299', 'all');
    rankIntroducers(fresh, 'li:big', 'li:pal');
    nicheCloseness(fresh, 'li:big');
    const t4 = performance.now();
    expect(t1 - t0).toBeLessThan(500);
    expect(t2 - t1).toBeLessThan(500);
    expect(t3 - t2).toBeLessThan(500);
    expect(t4 - t3).toBeLessThan(500);
    assertSound(all, 1500, 5000);
  });

  it('respects a custom budget in every web', () => {
    for (const web of ['direct', 'company', 'field', 'all'] as const) {
      for (const nodeBudget of [20, 200]) {
        const g = getGraphFor(index, 'li:big', { web, maxHops: 3, nodeBudget });
        assertSound(g, nodeBudget, Math.round((nodeBudget * 10) / 3));
        if (web !== 'company') expect(g.stats.truncated).toBe(true);
        expect(g.nodes[0].id).toBe('li:big');
      }
    }
  });

  it('caps hubs and only shows hubs joining at least two shown people', () => {
    for (const web of ['company', 'all'] as const) {
      const g = getGraphFor(index, 'li:big', { web, maxHops: 2 });
      assertSound(g, 1500, 5000);
      const hubs = g.nodes.filter((n) => n.kind === 'hub');
      expect(hubs.length).toBeGreaterThan(0);
      expect(hubs.length).toBeLessThanOrEqual(40);
      for (const hub of hubs) {
        const spokes = g.links.filter((l) => l.target === hub.id && l.layer === 'attr');
        expect(spokes.length).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('always includes the focus person and the path to them', () => {
    const plain = getGraphFor(index, 'li:big', { web: 'direct', maxHops: 1, nodeBudget: 50 });
    const shown = new Set(plain.nodes.map((n) => n.id));
    const trimmed = bigConns.map((c) => `li:${c.slug}`).find((id) => !shown.has(id)) as string;
    const g = getGraphFor(index, 'li:big', { web: 'direct', maxHops: 1, nodeBudget: 50, focusId: trimmed });
    assertSound(g, 50, 167);
    expect(g.nodes.some((n) => n.id === trimmed)).toBe(true);

    // beyond maxHops: the 2-hop person and the bridge on the way are both there
    const far = getGraphFor(index, 'li:big', { web: 'direct', maxHops: 1, nodeBudget: 50, focusId: 'li:p7' });
    assertSound(far, 50, 167);
    const path = getPath(index, 'li:big', 'li:p7', 'direct');
    expect(path.hops).toBe(3);
    for (const p of path.people) expect(far.nodes.some((n) => n.id === p.id)).toBe(true);
    for (const s of path.steps) {
      expect(far.links.some((l) => (l.source === s.from && l.target === s.to) || (l.source === s.to && l.target === s.from))).toBe(true);
    }
    expect(far.nodes.find((n) => n.id === 'li:p7')?.hop).toBe(3);

    // a focus that is unreachable in this web is still shown, with hop null
    const lonely = build({ name: 'A', li: 'a', conns: ['x'] }, { name: 'B', li: 'b', conns: ['y'] });
    const g2 = getGraphFor(lonely, 'li:a', { web: 'direct', maxHops: 2, focusId: 'li:b' });
    expect(g2.nodes.find((n) => n.id === 'li:b')).toMatchObject({ hop: null });
  });

  it('applies field, search and hub filters', () => {
    const design = getGraphFor(index, 'li:big', { web: 'direct', maxHops: 1, fields: ['design'] });
    assertSound(design, 1500, 5000);
    expect(design.nodes.filter((n) => n.kind === 'person' && n.id !== 'li:big').every((n) => n.fields?.includes('design'))).toBe(true);
    expect(design.nodes.length).toBe(501); // 500 designers + viewer, nothing hidden
    expect(design.stats.truncated).toBe(false);

    const search = getGraphFor(index, 'li:big', { web: 'direct', maxHops: 2, search: 'contact 299' }); // every word must match somewhere
    expect(search.nodes.map((n) => n.label).sort()).toEqual(['Big', 'Contact 1299', 'Contact 2299', 'Contact 299', 'Contact 2990', 'Contact 2991', 'Contact 2992', 'Contact 2993', 'Contact 2994', 'Contact 2995', 'Contact 2996', 'Contact 2997', 'Contact 2998', 'Contact 2999']);

    const hub = getGraphFor(index, 'li:big', { web: 'all', maxHops: 1, hubId: 'hub:company:company-7' });
    assertSound(hub, 1500, 5000);
    const persons = hub.nodes.filter((n) => n.kind === 'person' && n.id !== 'li:big');
    expect(persons).toHaveLength(60);
    expect(persons.every((n) => n.company === 'Company 7')).toBe(true);
    expect(hub.nodes.some((n) => n.id === 'hub:company:company-7')).toBe(true);

    // a filtered 2nd-degree match keeps the connector that leads to it
    const far = getGraphFor(index, 'li:big', { web: 'direct', maxHops: 3, search: 'bridge pal' });
    assertSound(far, 1500, 5000);
    expect(far.nodes.map((n) => n.id).sort()).toEqual(['li:big', far.nodes.find((n) => n.hop === 1)?.id, 'li:pal'].sort());

    const uploaders = getGraphFor(index, 'li:big', { web: 'direct', maxHops: 2, uploadersOnly: true });
    expect(uploaders.nodes.filter((n) => n.isUploader).map((n) => n.id).sort()).toEqual(['li:big', 'li:pal']);
    expect(uploaders.nodes.length).toBe(3);
  });

  it('pages through neighbours with expand', () => {
    const first = expand(index, 'li:big', 'li:big', 'direct', 0, 200);
    expect(first.nodes).toHaveLength(201);
    expect(first.links).toHaveLength(200);
    expect(first.stats.truncated).toBe(true);
    expect(first.nodes[0]).toMatchObject({ id: 'li:big', hop: 0 });
    const last = expand(index, 'li:big', 'li:big', 'direct', 2900, 200);
    expect(last.nodes).toHaveLength(101);
    expect(last.stats.truncated).toBe(false);
    // most relevant first
    expect(first.nodes[1].fields).toContain('software'); // shares the viewer's field
    expect(last.nodes[last.nodes.length - 1].fields).not.toContain('software');

    // a cluster reveals the least relevant (hidden) people first
    const g = getGraphFor(index, 'li:big', { web: 'direct', maxHops: 1 });
    const shown = new Set(g.nodes.map((n) => n.id));
    const more = expand(index, 'li:big', 'cluster:li:big:direct', 'direct', 0, 200);
    const fresh = more.nodes.filter((n) => !shown.has(n.id));
    expect(fresh.length).toBe(200);
    expect(more.nodes.every((n) => n.kind === 'person')).toBe(true);

    // another person's neighbours, with hops from the viewer
    const pal = expand(index, 'li:big', 'li:pal', 'direct', 0, 500);
    expect(pal.nodes).toHaveLength(401);
    expect(pal.nodes.find((n) => n.id === 'li:p0')?.hop).toBe(3);

    // a hub pages through its members
    const hub = expand(index, 'li:big', 'hub:company:company-7', 'company', 0, 10);
    expect(hub.nodes[0]).toMatchObject({ kind: 'hub', id: 'hub:company:company-7', size: 60 });
    expect(hub.nodes).toHaveLength(11);
    expect(hub.links.every((l) => l.layer === 'attr' && l.target === 'hub:company:company-7')).toBe(true);
    expect(hub.stats.truncated).toBe(true);

    // expanding in an attribute web brings the hub that links them
    const co = expand(index, 'li:big', 'li:c7', 'company', 0, 5);
    expect(co.nodes.some((n) => n.id === 'hub:company:company-7')).toBe(true);
    expect(co.links.every((l) => l.layer === 'attr')).toBe(true);
  });
});

describe('hop numbers agree with the paths shown (bug bash)', () => {
  // Vee and Tia only share the broad Software field. Vee's friend Pri works with Tia at Wealthy, which is warmer.
  const index = build(
    {
      name: 'Vee', li: 'vee', positions: [{ company: 'Acme', title: 'Software Engineer' }],
      conns: [{ slug: 'pri', name: 'Pri', on: '2026-06-01' }],
    },
    {
      name: 'Pri', li: 'pri', positions: [{ company: 'Wealthy', title: 'Product Designer' }],
      conns: [{ slug: 'vee', on: '2026-06-01' }],
    },
    {
      name: 'Other', li: 'other',
      conns: [{ slug: 'tia', name: 'Tia Target', company: 'Wealthy', position: 'Software Engineer', on: '2025-01-01' }],
    },
  );

  it('the field web alone links them in one hop, but the shown all-web path is the warmer two-hop one', () => {
    expect(getShortestPath(index, 'li:vee', 'li:tia', 'all')).toMatchObject({ hops: 1 });
    expect(getShortestPath(index, 'li:vee', 'li:tia', 'all').steps[0].hub?.kind).toBe('field');
    const path = getPath(index, 'li:vee', 'li:tia', 'all');
    expect(names(path)).toEqual(['Vee', 'Pri', 'Tia Target']);
  });

  it('perWeb matches the hops of the path /api/person shows for every web', () => {
    const hops = getHops(index, 'li:vee', 'li:tia');
    for (const web of ['direct', 'following', 'followers', 'school', 'degree', 'company', 'field', 'interest', 'follows', 'all'] as const) {
      const p = getPath(index, 'li:vee', 'li:tia', web);
      expect(hops.perWeb[web] ?? null).toBe(p.found ? p.hops : null);
    }
    expect(hops.perWeb.all).toBe(2);
    expect(hops.social).toBeNull();
  });

  it('never offers the broad field web as the best way in when another web reaches them', () => {
    expect(getHops(index, 'li:vee', 'li:tia').perWeb.field).toBe(1);
    expect(getHops(index, 'li:vee', 'li:tia').best).toEqual({ web: 'all', hops: 2 });
  });

  it('people lists report social distance, so a shared field is not "1 hop"', () => {
    const r = listPeople(index, 'li:vee', { search: 'tia' });
    expect(r.people.map((p) => [p.id, p.hop])).toEqual([['li:tia', null]]);
    expect(listPeople(index, 'li:vee', { search: 'pri' }).people[0]).toMatchObject({ id: 'li:pri', hop: 1 });
    // the same number the person detail calls "social"
    expect(getHops(index, 'li:vee', 'li:pri').social).toBe(1);
  });
});
