// Graph lenses (docs/plan/lenses-and-roadmap.md section 1): rankings, the lens slice, filters, followers seen.
import { describe, expect, it } from 'vitest';
import { followersSeen, getGraphFor, getPath, listLenses, rankLens, LENS_IDS } from '../index';
import { searchFrom, traceSteps, warmestLayer } from '../path';
import type { GraphIndex } from '../types';
import type { FilterState, GraphData, LensId, WebId } from '../../types';
import { lensFixture } from './lens-fixture';
import { buildIndex } from '../build-index';
import { NOW, upload } from './fixtures';

const ids = (r: { id: string }[]) => r.map((x) => x.id);

describe('lens rankings', () => {
  const index = lensFixture();

  it('warmest: direct contacts by tie strength, labelled from real signals', () => {
    const r = rankLens(index, 'li:v', 'warmest');
    expect(r[0].id).toBe('li:a');
    expect(r[0].valueLabel).toMatch(/^Strong · messaged both ways$/);
    expect(new Set(ids(r))).toEqual(new Set(['li:a', 'li:b', 'li:c', 'ig:gina', 'ig:star'])); // star: Vera follows them
    for (let i = 1; i < r.length; i++) expect(r[i - 1].value).toBeGreaterThanOrEqual(r[i].value);
    expect(r.map((x) => x.rank)).toEqual(r.map((_, i) => i + 1));
  });

  it('followed: Instagram followers seen in the data, never the viewer, nobody with zero', () => {
    expect(followersSeen(index, 'ig:gina')).toBe(4);
    expect(followersSeen(index, 'ig:star')).toBe(2);
    const r = rankLens(index, 'li:v', 'followed');
    expect(ids(r)).toEqual(['ig:gina', 'ig:star']);
    expect(r[0]).toMatchObject({ value: 4, valueLabel: '4 followers seen' });
    expect(r[1].valueLabel).toBe('2 followers seen');
  });

  it('bridges: direct contacts who alone open 2nd-degree people', () => {
    const r = rankLens(index, 'li:v', 'bridges');
    expect(r[0]).toMatchObject({ id: 'li:b', value: 4, valueLabel: 'Opens 4 new people' });
    expect(ids(r)).toContain('li:a');
    expect(ids(r)).not.toContain('li:c');
  });

  it('one_intro: 2nd-degree people with the real introducer named', () => {
    const r = rankLens(index, 'li:v', 'one_intro');
    const byId = new Map(r.map((x) => [x.id, x]));
    expect(byId.get('li:t')?.valueLabel).toBe('Ask Ann');
    expect(byId.get('li:e1')?.valueLabel).toBe('Ask Bob');
    for (const id of ['li:a', 'li:b', 'li:c', 'li:v']) expect(byId.has(id)).toBe(false);
  });

  it('on_weft: reachable uploaders only, never the viewer', () => {
    const r = rankLens(index, 'li:v', 'on_weft');
    expect(new Set(ids(r))).toEqual(new Set(['li:a', 'li:b', 'ig:gina']));
    expect(r.every((x) => x.valueLabel === 'On Stan Campaigns')).toBe(true);
  });

  it('compatible: findMatches order, people already known left out', () => {
    const r = rankLens(index, 'li:v', 'compatible');
    expect(ids(r)).toContain('li:t'); // shared past company Acme
    expect(ids(r)).not.toContain('li:a');
    expect(r[0].valueLabel).toMatch(/^\d+% compatible$/);
  });

  it('web, fields and search filter before ranking', () => {
    expect(ids(rankLens(index, 'li:v', 'followed', { web: 'direct' }))).toEqual([]);
    expect(ids(rankLens(index, 'li:v', 'followed', { web: 'following' }))).toEqual(['ig:gina', 'ig:star']);
    expect(ids(rankLens(index, 'li:v', 'warmest', { web: 'direct' }))).not.toContain('ig:gina');
    expect(ids(rankLens(index, 'li:v', 'warmest', { fields: ['finance'] }))).toEqual(['li:b']);
    expect(ids(rankLens(index, 'li:v', 'one_intro', { search: 'eve' }))).toEqual(['li:e1']);
  });

  it('listLenses: every lens, counts and the honest note on followers', () => {
    const list = listLenses(index, 'li:v');
    expect(list.map((l) => l.id)).toEqual(LENS_IDS);
    expect(list.find((l) => l.id === 'followed')).toMatchObject({ count: 2 });
    expect(list.find((l) => l.id === 'followed')?.note).toMatch(/LinkedIn/);
    expect(list.find((l) => l.id === 'on_weft')?.count).toBe(3);
    expect(listLenses(index, 'li:nobody').every((l) => l.count === 0)).toBe(true);
  });
});

/** Every link must exist in the index: a stored social edge, or a spoke to a hub the person belongs to. */
function assertRealLinks(index: GraphIndex, g: GraphData) {
  for (const l of g.links) {
    if (l.layer === 'li') {
      const [x, y] = l.source < l.target ? [l.source, l.target] : [l.target, l.source];
      expect(index.edges.has(`li|${x}|${y}`), `li ${x}-${y}`).toBe(true);
    } else if (l.layer === 'ig') {
      expect(index.edges.has(`ig|${l.source}>${l.target}`), `ig ${l.source}>${l.target}`).toBe(true);
    } else {
      const members = index.hubMembers.get(l.target) ?? [];
      expect(members.some((m) => m.personId === l.source), `spoke ${l.source}-${l.target}`).toBe(true);
    }
  }
}

function connectedFromViewer(g: GraphData): Set<string> {
  const adj = new Map<string, string[]>();
  for (const l of g.links) {
    adj.set(l.source, [...(adj.get(l.source) ?? []), l.target]);
    adj.set(l.target, [...(adj.get(l.target) ?? []), l.source]);
  }
  const seen = new Set([g.viewerId]);
  const queue = [g.viewerId];
  while (queue.length) for (const n of adj.get(queue.shift() as string) ?? []) if (!seen.has(n)) { seen.add(n); queue.push(n); }
  return seen;
}

describe('lens graph', () => {
  const index = lensFixture();
  const graph = (lens: LensId, web: WebId = 'all', extra: Partial<FilterState> = {}) =>
    getGraphFor(index, 'li:v', { web, maxHops: 2, lens, ...extra });

  for (const lens of LENS_IDS) {
    for (const web of ['all', 'direct', 'following'] as WebId[]) {
      it(`${lens} / ${web}: only ranked people plus their warmest-path nodes, every link real, everyone attached`, () => {
        const g = graph(lens, web);
        const ranked = g.lens?.ranked ?? [];
        expect(g.lens?.id).toBe(lens);
        expect(g.nodes.some((n) => n.kind === 'cluster')).toBe(false);
        const allowed = new Set<string>([g.viewerId, ...ranked.map((r) => r.id)]);
        const search = searchFrom(index, 'li:v', web);
        for (const r of ranked) {
          for (const s of traceSteps(search, r.id, warmestLayer(search, r.id))) {
            allowed.add(s.from);
            allowed.add(s.to);
            if (s.hub) allowed.add(s.hub.id);
          }
        }
        for (const n of g.nodes) expect(allowed.has(n.id), `${n.id} should not be shown`).toBe(true);
        assertRealLinks(index, g);
        const attached = connectedFromViewer(g);
        for (const r of ranked) expect(attached.has(r.id), `${r.id} floats`).toBe(true);
        expect(ranked).toEqual(rankLens(index, 'li:v', lens, { web }).slice(0, 50));
      });
    }
  }

  it('one_intro keeps the introducer on screen as a path node', () => {
    const g = graph('one_intro', 'direct', { search: 'tara' });
    expect(g.lens?.ranked.map((r) => r.id)).toEqual(['li:t']);
    expect(new Set(g.nodes.map((n) => n.id))).toEqual(new Set(['li:v', 'li:a', 'li:t']));
    expect(g.links).toHaveLength(2);
  });

  it('lensLimit caps the ranked list and marks the slice truncated', () => {
    const g = graph('warmest', 'all', { lensLimit: 1 });
    expect(g.lens?.ranked).toHaveLength(1);
    expect(g.lens?.ranked[0]).toMatchObject({ id: 'li:a', rank: 1 });
    expect(g.stats.truncated).toBe(true);
    expect(g.nodes.filter((n) => n.kind === 'person').map((n) => n.id).sort()).toEqual(['li:a', 'li:v']);
  });

  it('fields filter applies inside the lens graph', () => {
    const g = graph('warmest', 'all', { fields: ['finance'] });
    expect(g.lens?.ranked.map((r) => r.id)).toEqual(['li:b']);
  });

  it('without a lens the normal slice is unchanged (no lens field)', () => {
    expect(getGraphFor(index, 'li:v', { web: 'all', maxHops: 2 }).lens).toBeUndefined();
  });
});

describe('warmest lens labels', () => {
  it("reads the other uploader's Instagram counts from their side", () => {
    // Vera's export has no activity counts; Gwen's says Gwen liked Vera's posts. Vera did not like Gwen's.
    const idx = buildIndex([
      upload({ name: 'Vera Viewer', ig: 'vera', following: ['gwen'], followers: ['gwen'] }),
      upload({ name: 'Gwen Gram', ig: 'gwen', following: ['vera'], followers: ['vera'], igSignals: { vera: { likesGiven: 12, commentsGiven: 3 } } }),
    ], 1, NOW);
    const [row] = rankLens(idx, 'ig:vera', 'warmest');
    expect(row.id).toBe('ig:gwen');
    expect(row.valueLabel).toMatch(/comments on your posts/);
    expect(row.valueLabel).not.toMatch(/you comment|you like/);
    const [back] = rankLens(idx, 'ig:gwen', 'warmest');
    expect(back.valueLabel).toMatch(/you comment on their posts/);
  });
});

describe('one intro away on a single-platform web', () => {
  // Vera's best social introducer to Tess is Bea (Instagram, DMs both ways); on LinkedIn the only route is Ann.
  const idx = buildIndex([
    upload({ name: 'Vera Viewer', li: 'v', ig: 'vig', conns: [{ slug: 'a', name: 'Ann Able', on: '2010-01-01' }], following: ['bea'], followers: ['bea'], igSignals: { bea: { dmSent: 9, dmReceived: 9 } } }),
    upload({ name: 'Bea Gram', ig: 'bea', following: ['vig', 'tig'], followers: ['vig', 'tig'], igSignals: { tig: { dmSent: 9, dmReceived: 9 } } }),
    upload({ name: 'Ann Able', li: 'a', conns: [{ slug: 'v', on: '2010-01-01' }, { slug: 't', name: 'Tess Target', on: '2010-01-01' }] }),
    upload({ name: 'Tess Target', li: 't', ig: 'tig', conns: [{ slug: 'a', on: '2010-01-01' }], following: ['bea'], followers: ['bea'] }),
  ], 1, NOW);

  it('names the introducer on the path the lens graph draws', () => {
    expect(rankLens(idx, 'li:v', 'one_intro', { web: 'all' }).find((r) => r.id === 'li:t')?.valueLabel).toBe('Ask Bea');
    const direct = getGraphFor(idx, 'li:v', { web: 'direct', maxHops: 2, nodeBudget: 100, lens: 'one_intro' });
    expect(direct.lens?.ranked.find((r) => r.id === 'li:t')?.valueLabel).toBe('Ask Ann');
    expect(direct.nodes.map((n) => n.id).sort()).toEqual(['li:a', 'li:t', 'li:v']);
  });
});

describe('one intro away on the combined web', () => {
  it('draws the named introducer, even when a small shared employer is a cheaper hop', () => {
    const idx = buildIndex([
      upload({ name: 'Vera Viewer', li: 'v', positions: [{ company: 'Tiny Co', title: 'Engineer', start: '2020-01-01' }], conns: [{ slug: 'a', name: 'Ann Able', on: '2010-01-01' }] }),
      upload({ name: 'Tess Target', li: 't', positions: [{ company: 'Tiny Co', title: 'Engineer', start: '2020-01-01' }], conns: [{ slug: 'a', name: 'Ann Able', on: '2010-01-01' }] }),
    ], 1, NOW);
    // The warmest route on this web is the shared employer, so the lens must not just draw the warmest path.
    expect(getPath(idx, 'li:v', 'li:t', 'all').steps.map((s) => s.via)).toEqual(['attr']);
    const g = getGraphFor(idx, 'li:v', { web: 'all', maxHops: 2, nodeBudget: 100, lens: 'one_intro' });
    expect(g.lens?.ranked.map((r) => [r.id, r.valueLabel])).toEqual([['li:t', 'Ask Ann']]);
    expect(g.nodes.some((n) => n.id === 'li:a')).toBe(true);
    const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
    const li = new Set(g.links.filter((l) => l.layer === 'li').map((l) => key(l.source, l.target)));
    expect(li.has(key('li:v', 'li:a')) && li.has(key('li:a', 'li:t'))).toBe(true);
  });
});
