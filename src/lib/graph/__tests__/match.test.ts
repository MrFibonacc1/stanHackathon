// Instagram closeness signals, "follows" / topic hubs, and findMatches (build-contract-v3.md).
import { describe, expect, it } from 'vitest';
import { buildIndex, findMatches, getGraphFor } from '../index';
import type { GraphIndex } from '../types';
import type { PersonMatch, SharedKind } from '../../api-client';
import { NOW, upload, type Conn } from './fixtures';

const edge = (index: GraphIndex, from: string, to: string) => {
  const e = index.edges.get(`ig|${from}>${to}`);
  if (!e) throw new Error(`no edge ${from}>${to}`);
  return e;
};

describe('Instagram signals', () => {
  const recent = '2026-10-01T00:00:00Z';
  const handles = ['b', 'c', 'd', 'e', 'g', 'h'];
  const index = buildIndex([
    upload({
      name: 'A', ig: 'a',
      following: [...handles, 'k', 'liked1way'],
      followers: handles,
      igSignals: {
        b: { dmSent: 12, dmReceived: 9, lastDmAt: recent },
        c: { dmSent: 12, lastDmAt: recent },
        d: { commentsGiven: 5 },
        e: { storyLikes: 5 },
        g: { likesGiven: 10 },
        liked1way: { likesGiven: 3 },
        stranger: { dmSent: 4, dmReceived: 4, lastDmAt: recent }, // no follow either way: ignored
      },
    }),
  ], 1, NOW);

  it('ranks two-way DMs, one-way DMs, comments, story likes, likes, then a plain mutual follow', () => {
    const s = (h: string) => edge(index, 'ig:a', `ig:${h}`).strength;
    expect(s('b')).toBeGreaterThan(s('c'));
    expect(s('c')).toBeGreaterThan(s('d'));
    expect(s('d')).toBeGreaterThan(s('e'));
    expect(s('e')).toBeGreaterThan(s('g'));
    expect(s('g')).toBeGreaterThan(s('h'));
    expect(s('h')).toBeCloseTo(0.6, 9);
    for (const h of handles) expect(s(h)).toBeLessThanOrEqual(0.95);
    // the pair's interaction counts for both follow directions
    expect(edge(index, 'ig:b', 'ig:a').strength).toBeCloseTo(s('b'), 9);
  });

  it('sets confidence: high for two-way DMs, medium for other signals or a mutual follow, low for a bare one-way follow', () => {
    expect(edge(index, 'ig:a', 'ig:b').confidence).toBe('high');
    for (const h of ['c', 'd', 'e', 'g', 'h']) expect(edge(index, 'ig:a', `ig:${h}`).confidence).toBe('medium');
    expect(edge(index, 'ig:a', 'ig:liked1way').confidence).toBe('medium');
    expect(edge(index, 'ig:a', 'ig:k').confidence).toBe('low');
    expect(edge(index, 'ig:a', 'ig:k').strength).toBeCloseTo(0.15, 9);
  });

  it('ignores accounts with no follow either way, so they never enter the web', () => {
    expect(index.people.has('ig:stranger')).toBe(false);
    expect([...index.igSignals.keys()].some((k) => k.includes('stranger'))).toBe(false);
    expect(JSON.stringify(getGraphFor(index, 'ig:a', { web: 'all', maxHops: 3 }))).not.toContain('stranger');
  });

  it('merges two uploads of the same DMs by taking the larger count, not the sum', () => {
    const one = buildIndex([
      upload({ name: 'A', ig: 'a', following: ['b'], followers: ['b'], igSignals: { b: { dmSent: 10, dmReceived: 10, lastDmAt: recent } } }),
      upload({ name: 'B', ig: 'b', following: ['a'], followers: ['a'], igSignals: { a: { dmSent: 10, dmReceived: 10, lastDmAt: recent } } }),
    ], 1, NOW);
    const alone = buildIndex([
      upload({ name: 'A', ig: 'a', following: ['b'], followers: ['b'], igSignals: { b: { dmSent: 10, dmReceived: 10, lastDmAt: recent } } }),
    ], 1, NOW);
    expect(edge(one, 'ig:a', 'ig:b').strength).toBeCloseTo(edge(alone, 'ig:a', 'ig:b').strength, 9);
  });

  it('drops malformed counts', () => {
    const bad = buildIndex([
      upload({ name: 'A', ig: 'a', following: ['b'], igSignals: { b: { dmSent: -3, likesGiven: Number.NaN, lastDmAt: 'never' } as never } }),
    ], 1, NOW);
    expect(edge(bad, 'ig:a', 'ig:b').confidence).toBe('low');
    expect(bad.igSignals.size).toBe(0);
  });
});

describe('follows and topic hubs', () => {
  const index = buildIndex([
    upload({ name: 'One', ig: 'one', following: ['coolacct', 'two', 'solo'], topics: ['Street Photography'] }),
    upload({ name: 'Two', ig: 'two', following: ['coolacct'], topics: ['street photography'] }),
  ], 1, NOW);

  it('makes a follows hub for an account two uploaders follow, labelled with the handle', () => {
    const hub = index.hubs.get('hub:follows:coolacct');
    expect(hub).toMatchObject({ kind: 'follows', label: '@coolacct', size: 2 });
    expect(index.hubs.has('hub:follows:solo')).toBe(false); // one follower connects nobody
    expect(index.hubs.has('hub:follows:two')).toBe(false); // an uploader is a person, not a taste
  });

  it('puts Instagram topics into interest hubs', () => {
    expect(index.hubs.get('hub:interest:street-photography')).toMatchObject({ kind: 'interest', size: 2 });
  });

  it('skips accounts that nearly every uploader follows', () => {
    const many = Array.from({ length: 12 }, (_, i) => upload({ name: `U${i}`, ig: `u${i}`, following: ['instagram', ...(i < 3 ? ['niche.acct'] : [])] }));
    const big = buildIndex(many, 1, NOW);
    expect(big.hubs.has('hub:follows:instagram')).toBe(false);
    expect(big.hubs.has('hub:follows:niche.acct')).toBe(true);
  });

  it('keeps follows hubs out of every web the explorer travels', () => {
    const g = getGraphFor(index, 'ig:one', { web: 'all', maxHops: 3 });
    expect(g.nodes.some((n) => n.id.startsWith('hub:follows:'))).toBe(false);
  });
});

// ---------- findMatches ----------

function matchWeb(): GraphIndex {
  return buildIndex([
    upload({
      name: 'Viv Viewer', li: 'v', ig: 'v.ig',
      positions: [{ company: 'Shopify', title: 'Software Engineer' }, { company: 'Acme Labs', title: 'Intern', end: '2020-01-01' }],
      education: [{ school: 'University of Toronto', fieldOfStudy: 'Computer Science' }],
      niches: ['Climbing'], topics: ['Photography'],
      conns: [{ slug: 'f', on: '2020-01-01' }, { slug: 'd', name: 'Dee Direct', company: 'Shopify', position: 'Designer' }],
      following: ['coolacct', 'z.ig', 'mutualfan'], followers: ['mutualfan'],
    }),
    upload({
      name: 'Fay Friend', li: 'f',
      positions: [{ company: 'Bakery', title: 'Owner' }],
      conns: [{ slug: 'v' }, { slug: 'x', name: 'Xan Colleague', company: 'Shopify', position: 'Product Manager', on: '2021-01-01' }],
    }),
    upload({ name: 'Yu School', li: 'y', education: [{ school: 'UofT', fieldOfStudy: 'History' }], positions: [{ company: 'Museum', title: 'Curator' }] }),
    upload({
      name: 'Zed Both', li: 'z', ig: 'z.ig',
      positions: [{ company: 'Acme Labs', title: 'Engineer' }],
      education: [{ school: 'McGill' }],
      following: ['coolacct'], topics: ['photography'],
    }),
    // One human, two uploads we cannot tie together: LinkedIn only, then Instagram only.
    upload({ name: 'Wen Li', li: 'w', education: [{ school: 'University of Toronto' }], positions: [{ company: 'Gallery', title: 'Curator' }] }),
    upload({ name: 'wen.insta', ig: 'w.insta', following: ['coolacct'], topics: ['Photography'] }),
    // A LinkedIn skill alone is not a shared niche.
    upload({ name: 'Sam Skill', li: 's', skills: ['Climbing'], positions: [{ company: 'Farm', title: 'Farmer' }] }),
    // Shares only a broad field.
    upload({ name: 'Fiona Field', li: 'fi', positions: [{ company: 'Other Co', title: 'Software Engineer' }] }),
  ], 1, NOW);
}

/** Every shared thing must be a hub both people belong to. */
function assertReal(index: GraphIndex, viewer: string, m: PersonMatch) {
  const hubKind: Record<SharedKind, string> = {
    school: 'school', company: 'company', past_company: 'company', degree: 'degree', field: 'field',
    topic: 'interest', niche: 'interest', follows: 'follows',
  };
  for (const t of m.shared) {
    const hub = [...index.hubs.values()].find((h) => h.kind === hubKind[t.kind] && h.label === t.label);
    expect(hub, `${t.kind} ${t.label}`).toBeDefined();
    const members = (index.hubMembers.get(hub!.id) ?? []).map((x) => x.personId);
    expect(members).toContain(viewer);
    expect(members).toContain(m.person.id);
  }
}

function assertRealPath(index: GraphIndex, viewer: string, m: PersonMatch) {
  if (!m.path) return;
  expect(m.path.found).toBe(true);
  expect(m.path.people[0].id).toBe(viewer);
  expect(m.path.people[m.path.hops].id).toBe(m.person.id);
  // The card's hop number and introducer describe the route it draws.
  expect(m.hop).toBe(m.path.hops);
  if (m.path.hops >= 2) expect(m.via?.id).toBe(m.path.people[1].id);
  for (const s of m.path.steps) {
    const [a, b] = [s.from, s.to].sort();
    if (s.via === 'li') expect(index.edges.has(`li|${a}|${b}`)).toBe(true);
    else {
      expect(s.via).toBe('ig_mutual');
      expect(index.edges.has(`ig|${s.from}>${s.to}`) && index.edges.has(`ig|${s.to}>${s.from}`)).toBe(true);
    }
  }
}

describe('findMatches', () => {
  const index = matchWeb();
  const all = findMatches(index, 'li:v', { limit: 100 });
  const byId = new Map(all.map((m) => [m.person.id, m]));

  it('never returns the viewer or people already in touch (connections, mutual follows)', () => {
    expect(byId.has('li:v')).toBe(false);
    expect(byId.has('li:f')).toBe(false);
    expect(byId.has('li:d')).toBe(false);
    expect(byId.has('ig:mutualfan')).toBe(false);
    expect(findMatches(index, 'ig:v.ig').map((m) => m.person.id)).toEqual(findMatches(index, 'li:v').map((m) => m.person.id));
  });

  it('only lists shared things that exist for both people, and only real friend paths', () => {
    expect(all.length).toBeGreaterThan(0);
    for (const m of all) {
      assertReal(index, 'li:v', m);
      assertRealPath(index, 'li:v', m);
      expect(m.score).toBeGreaterThan(0);
      expect(m.score).toBeLessThanOrEqual(1);
      expect(m.reason).toMatch(/^You both .+\.$/);
    }
  });

  it('shares across platforms for someone who uploaded both', () => {
    const z = byId.get('li:z');
    expect(z?.platforms).toEqual(['linkedin', 'instagram']);
    const kinds = z?.shared.map((t) => t.kind);
    expect(kinds).toEqual(expect.arrayContaining(['past_company', 'follows', 'topic']));
    expect(z?.shared.find((t) => t.kind === 'follows')?.label).toBe('@coolacct');
    expect(z?.shared.find((t) => t.kind === 'past_company')?.label).toBe('Acme Labs');
  });

  it('never ties together identities that were not uploaded together', () => {
    const w = byId.get('li:w');
    const wi = byId.get('ig:w.insta');
    expect(w?.platforms).toEqual(['linkedin']);
    expect(wi?.platforms).toEqual(['instagram']);
    expect(w?.shared.map((t) => t.kind)).toEqual(['school']);
    expect(new Set(wi?.shared.map((t) => t.kind))).toEqual(new Set(['follows', 'topic']));
  });

  it('matches schools through aliases, but not a LinkedIn skill against a niche, nor a broad field alone', () => {
    expect(byId.get('li:y')?.shared).toEqual([{ kind: 'school', label: 'University of Toronto' }]);
    expect(byId.has('li:s')).toBe(false);
    expect(byId.has('li:fi')).toBe(false);
    expect(findMatches(index, 'li:v', { kind: 'field', limit: 100 }).some((m) => m.person.id === 'li:fi')).toBe(true);
  });

  it('boosts people reachable through a friend and names the friend', () => {
    const x = byId.get('li:x');
    expect(x?.shared[0]).toEqual({ kind: 'company', label: 'Shopify' });
    expect(x?.hop).toBe(2);
    expect(x?.path?.hops).toBe(2);
    expect(x?.via?.id).toBe('li:f');
    expect(x?.reason).toContain('Fay Friend can introduce you');
    expect(all[0].person.id).toBe('li:x');
    const y = byId.get('li:y');
    expect(y?.hop).toBeNull();
    expect(y?.path).toBeUndefined();
    expect(y?.via).toBeUndefined();
  });

  it('filters by kind and by reachability', () => {
    const follows = findMatches(index, 'li:v', { kind: 'follows', limit: 100 });
    expect(follows.map((m) => m.person.id).sort()).toEqual(['ig:w.insta', 'li:z']);
    for (const m of follows) expect(m.shared.some((t) => t.kind === 'follows')).toBe(true);
    const reachable = findMatches(index, 'li:v', { reachableOnly: true, limit: 100 });
    expect(reachable.map((m) => m.person.id)).toEqual(['li:x']);
    for (const m of reachable) expect(m.via).toBeDefined();
  });

  it('respects the limit and ignores an unknown kind', () => {
    expect(findMatches(index, 'li:v', { limit: 2 })).toHaveLength(2);
    expect(findMatches(index, 'li:v', { kind: 'nonsense' as SharedKind, limit: 100 })).toHaveLength(all.length);
  });

  it('shows at most two things of one kind and lets repeats count for less', () => {
    const accts = Array.from({ length: 8 }, (_, i) => `acct${i}`);
    const many = buildIndex([
      upload({ name: 'A', ig: 'a', following: accts, topics: ['Jazz'] }),
      upload({ name: 'B', ig: 'b', following: accts, topics: ['Jazz'] }),
    ], 1, NOW);
    const [m] = findMatches(many, 'ig:a', {});
    expect(m.shared.filter((t) => t.kind === 'follows')).toHaveLength(2);
    expect(m.shared.some((t) => t.kind === 'topic')).toBe(true);
    expect(m.score).toBeLessThan(0.6); // eight shared follows are not eight reasons (unreachable: x0.6)
  });

  it('returns nothing for an unknown viewer', () => {
    expect(findMatches(index, 'li:nobody', {})).toEqual([]);
    expect(findMatches(index, '', {})).toEqual([]);
  });

  it('stays fast for an uploader with 3,000 connections', () => {
    const titles = ['Software Engineer', 'Registered Nurse', 'Product Designer', 'Investment Banker', 'Marketing Manager'];
    const conn = (prefix: string, i: number, companies = 400): Conn => ({
      slug: `${prefix}${i}`, name: `${prefix}${i} Person`, company: `Company ${i % companies}`, position: titles[i % titles.length],
      on: `${2012 + (i % 15)}-0${1 + (i % 9)}-15`,
    });
    const following = Array.from({ length: 800 }, (_, i) => `acct${i}`);
    const start = performance.now();
    const big = buildIndex([
      upload({
        name: 'Big', li: 'big', ig: 'big.ig', positions: [{ company: 'Company 1', title: 'Software Engineer' }],
        education: [{ school: 'McGill' }], topics: ['Food'], conns: [...Array.from({ length: 3000 }, (_, i) => conn('a', i)), { slug: 'other' }],
        following,
      }),
      upload({
        name: 'Other', li: 'other', ig: 'other.ig', education: [{ school: 'McGill' }], topics: ['Food'], following: following.slice(0, 400),
        conns: [...Array.from({ length: 2500 }, (_, i) => conn('b', i, 20)), { slug: 'big' }],
      }),
    ], 1, NOW);
    const t0 = performance.now();
    const matches = findMatches(big, 'li:big', { limit: 50 });
    const elapsed = performance.now() - t0;
    expect(matches).toHaveLength(50);
    expect(matches.every((m) => m.person.id !== 'li:big' && m.person.id !== 'li:other')).toBe(true);
    expect(matches.some((m) => m.via?.id === 'li:other')).toBe(true);
    expect(elapsed).toBeLessThan(1500);
    // 400 shared follows show as at most two chips
    const other = findMatches(big, 'ig:big.ig', { kind: 'follows' });
    expect(other).toHaveLength(0); // Other is a direct connection, so not someone to meet
    for (const m of matches) expect(m.shared.filter((t) => t.kind === 'follows').length).toBeLessThanOrEqual(2);
    expect(performance.now() - start).toBeLessThan(4000);
  });
});
