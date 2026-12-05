// The "follows" web: people linked by Instagram accounts they both follow.
import { describe, expect, it } from 'vitest';
import { buildIndex, getGraphFor, getHops, getPath } from '../index';
import { isWebId } from '../traverse';
import { NOW, upload } from './fixtures';

function web() {
  return buildIndex([
    upload({ name: 'Ann', li: 'ann', ig: 'ann.ig', following: ['coolacct', 'bakery.to'] }),
    upload({ name: 'Ben', li: 'ben', ig: 'ben.ig', following: ['coolacct'] }),
    upload({ name: 'Cat', li: 'cat', ig: 'cat.ig', following: ['bakery.to'] }),
    upload({ name: 'Dan', li: 'dan', ig: 'dan.ig', following: ['somethingelse'] }),
  ], 1, NOW);
}

describe('follows web', () => {
  it('is a valid web id', () => {
    expect(isWebId('follows')).toBe(true);
  });

  it('links people through accounts they both follow, shown as hubs', () => {
    const g = getGraphFor(web(), 'li:ann', { web: 'follows', maxHops: 2 });
    const people = g.nodes.filter((n) => n.kind === 'person').map((n) => n.id).sort();
    const hubs = g.nodes.filter((n) => n.kind === 'hub');
    expect(people).toEqual(['li:ann', 'li:ben', 'li:cat']);
    expect(hubs.every((h) => h.hubKind === 'follows')).toBe(true);
    expect(hubs.map((h) => h.label).sort()).toEqual(['@bakery.to', '@coolacct']);
    expect(g.nodes.find((n) => n.id === 'li:ben')?.hop).toBe(1);
  });

  it('never links someone who shares no followed account', () => {
    const index = web();
    expect(getPath(index, 'li:ann', 'li:dan', 'follows').found).toBe(false);
    expect(getHops(index, 'li:ann', 'li:dan').perWeb.follows ?? null).toBeNull();
  });

  it('explains the shared account in the path', () => {
    const p = getPath(web(), 'li:ann', 'li:cat', 'follows');
    expect(p.found).toBe(true);
    expect(p.hops).toBe(1);
    expect(p.explanation).toContain('@bakery.to');
  });

  it('still keeps follows hubs out of the "all" web', () => {
    const g = getGraphFor(web(), 'li:ann', { web: 'all', maxHops: 3 });
    expect(g.nodes.some((n) => n.id.startsWith('hub:follows:'))).toBe(false);
  });
});
