// Every node in a graph slice hangs off the viewer through drawn links, whatever the budget.
import { describe, expect, it } from 'vitest';
import { buildIndex, getGraphFor } from '../index';
import type { GraphData, WebId } from '../../types';
import { NOW, upload, type Conn } from './fixtures';

const titles = ['Software Engineer', 'Product Designer', 'Data Scientist', 'Account Executive', 'Recruiter', 'Marketing Lead'];
function denseWeb() {
  const shared: Conn[] = Array.from({ length: 120 }, (_, i) => ({
    slug: `p${i}`, name: `Person ${i}`, company: `Co ${i % 7}`, position: titles[i % titles.length], on: '2024-01-01',
  }));
  const uploaders = ['u1', 'u2', 'u3', 'u4'].map((li, k) => upload({
    name: `Up ${k}`, li, positions: [{ company: `Co ${k}`, title: titles[k], start: '2020-01-01' }],
    conns: [...shared.filter((_, i) => i % (k + 2) !== 0), ...['u1', 'u2', 'u3', 'u4'].filter((x) => x !== li)],
  }));
  return buildIndex(uploaders, 1, NOW);
}

function floating(g: GraphData): string[] {
  const adj = new Map<string, string[]>();
  for (const l of g.links) {
    adj.set(l.source, [...(adj.get(l.source) ?? []), l.target]);
    adj.set(l.target, [...(adj.get(l.target) ?? []), l.source]);
  }
  const seen = new Set([g.viewerId]);
  const queue = [g.viewerId];
  while (queue.length) for (const y of adj.get(queue.pop() as string) ?? []) if (!seen.has(y)) { seen.add(y); queue.push(y); }
  return g.nodes.filter((n) => !seen.has(n.id)).map((n) => n.id);
}

describe('graph slice connectivity', () => {
  const index = denseWeb();
  it('never sends a hub (or anyone) with no drawn link to the rest of the web', () => {
    for (const web of ['all', 'field', 'company'] as WebId[]) {
      for (const nodeBudget of [8, 30, 60, 120, 300]) {
        const g = getGraphFor(index, 'li:u1', { web, maxHops: 2, nodeBudget });
        expect(floating(g), `${web} budget ${nodeBudget}`).toEqual([]);
      }
    }
  });
});

describe('gap insight wording', () => {
  it('agrees in number and does not call one contact a strength', async () => {
    const { analyzeGaps } = await import('../index');
    const idx = buildIndex([
      upload({ name: 'Vera Viewer', li: 'v', conns: [{ slug: 'a', name: 'Ann Able', position: 'Software Engineer', on: '2024-01-01' }] }),
      upload({ name: 'Ann Able', li: 'a', conns: [{ slug: 'v', on: '2024-01-01' }, { slug: 's', name: 'Sam Seller', position: 'Account Executive', on: '2024-01-01' }] }),
    ], 1, NOW);
    const g = analyzeGaps(idx, 'li:v');
    const text = g.insights.map((i) => `${i.title} ${i.body}`).join('\n');
    expect(text).not.toMatch(/Strong in Software/);
    expect(text).not.toMatch(/\b1 person in [\w &]+ are\b/);
    expect(text).toMatch(/1 person in Sales is one introduction away/);
  });
});

describe('introducer reasons', () => {
  it('says "knows" only for real ties, not for a shared employer on the way', async () => {
    const { rankIntroducers } = await import('../index');
    const idx = buildIndex([
      upload({ name: 'Vera Viewer', li: 'v', conns: [{ slug: 'a', name: 'Ann Able', on: '2024-01-01' }] }),
      upload({ name: 'Ann Able', li: 'a', positions: [{ company: 'Acme', title: 'Engineer', start: '2020-01-01' }], conns: [{ slug: 'v', on: '2024-01-01' }] }),
      upload({ name: 'Bea Bee', li: 'b', positions: [{ company: 'Acme', title: 'Engineer', start: '2020-01-01' }], conns: [{ slug: 't', name: 'Tom Tee', on: '2024-01-01' }] }),
    ], 1, NOW);
    const [top] = rankIntroducers(idx, 'li:v', 'li:t');
    expect(top.introducer.id).toBe('li:a');
    expect(top.reasons.join(' | ')).toMatch(/is linked to Tom Tee through Bea Bee/);
    expect(top.reasons.join(' | ')).not.toMatch(/knows Tom/);
  });
});
