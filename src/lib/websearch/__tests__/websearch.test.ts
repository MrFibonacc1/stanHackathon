// Ask your web: keyword parsing, matching on index facts only, and the web of results (seed personas, no AI).
import { describe, expect, it } from 'vitest';
import { matchesFor } from '../../circle';
import { getStore } from '../../store';
import { parseByKeywords, webSearch } from '..';

const LENA = 'li:lena-park-films';

describe('ask your web', () => {
  it('reads niches, platform intent and role words without AI', async () => {
    const index = await getStore().getIndex();
    const p = parseByKeywords(index, 'Find designers who make comedy and are not on the platform');
    expect(p.roles).toContain('designers');
    expect(p.niches).toContain('comedy');
    expect(p.onPlatform).toBe(false);
    expect(parseByKeywords(index, 'members who are founders').onPlatform).toBe(true);
    expect(parseByKeywords(index, 'engineers in Toronto').places).toEqual(['toronto']);
    expect(parseByKeywords(index, 'recruiters not on the platform').roles).toEqual(['recruiters']);
  });

  it('finds people by role, with a why from their own data and a web that links them', async () => {
    const index = await getStore().getIndex();
    const someone = [...index.people.values()].find((x) => x.id !== LENA && x.position && x.position.split(' ').length === 1 && x.position.length > 4)!;
    const word = someone.position!.toLowerCase();
    const res = await webSearch(LENA, `${word}`, 30, { useAi: false });
    expect(res.source).toBe('keywords');
    expect(res.people.length).toBeGreaterThan(0);
    for (const x of res.people) {
      const person = index.people.get(x.person.id)!;
      expect(`${person.position ?? ''} ${person.headline ?? ''}`.toLowerCase()).toContain(word.replace(/s$/, ''));
      expect(x.onPlatform).toBe(person.isUploader);
      expect(x.score).toBeGreaterThan(0);
      if (x.hop && x.hop > 1) expect(x.via).toBeTruthy();
    }
    const ids = new Set(res.graph.nodes.map((n) => n.id));
    expect(ids.has(LENA)).toBe(true);
    for (const x of res.people) expect(ids.has(x.person.id)).toBe(true);
    for (const l of res.graph.links) { expect(ids.has(l.source)).toBe(true); expect(ids.has(l.target)).toBe(true); }
  });

  it('uses the AI reading when given one, keeps members-only intent, and says when results are partial', async () => {
    const res = await webSearch(LENA, 'anyone', 10, { useAi: true, parse: async () => ({ roles: [], companies: [], schools: [], places: [], niches: [], onPlatform: true }) });
    expect(res.source).toBe('ai');
    expect(res.people.length).toBeGreaterThan(0);
    expect(res.people.every((x) => x.onPlatform)).toBe(true);
    const none = await webSearch(LENA, 'zzzqqq', 10, { useAi: true, parse: async () => ({ roles: ['zzzqqq'], companies: ['zzzqqq corp'], schools: [], places: [], niches: [] }) });
    expect(none.people).toEqual([]);
    expect(none.partial).toBe(false);
    await expect(webSearch(LENA, ' ', 10, { useAi: false })).rejects.toMatchObject({ status: 400 });
    await expect(webSearch('li:nobody', 'designers', 10, { useAi: false })).rejects.toMatchObject({ status: 404 });
  });

  it('closest matches can be limited to members', async () => {
    const list = await matchesFor(LENA, { limit: 20, membersOnly: true });
    expect(list.every((m) => m.person.isUploader)).toBe(true);
  });
});
