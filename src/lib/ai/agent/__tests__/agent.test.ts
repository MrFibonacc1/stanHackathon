import { describe, expect, it } from 'vitest';
import { buildIndex } from '../../../graph';
import type { AgentEvent } from '../../../api-client';
import { cleanAgentMessages, runAgentBasic } from '../run';
import { AGENT_TOOLS, makeContext, runTool, toolLabel } from '../tools';
import { NOW, upload } from '../../../graph/__tests__/fixtures';

function web() {
  return buildIndex([
    upload({
      name: 'Viv Viewer', li: 'v', ig: 'v.ig',
      positions: [{ company: 'Shopify', title: 'Software Engineer' }],
      conns: [{ slug: 'f', name: 'Fay Friend', company: 'Bakery', position: 'Owner', on: '2020-01-01' }],
    }),
    upload({
      name: 'Fay Friend', li: 'f',
      positions: [{ company: 'Bakery', title: 'Owner' }],
      conns: [
        { slug: 'v' },
        { slug: 'g', name: 'Gus Game', company: 'Lanternfish Games', position: 'Game Designer', on: '2021-01-01' },
        { slug: 'h', name: 'Hal Hidden', company: 'Lanternfish Games', position: 'Accountant', on: '2021-01-01' },
      ],
    }),
  ], 1, NOW);
}

const collect = () => {
  const events: AgentEvent[] = [];
  return { events, emit: (e: AgentEvent) => events.push(e) };
};

describe('agent tools', () => {
  it('declares every tool with an object schema and no extra keys', () => {
    for (const t of AGENT_TOOLS) {
      expect(t.input_schema.type).toBe('object');
      expect((t.input_schema as { additionalProperties?: boolean }).additionalProperties).toBe(false);
    }
  });

  it('search_people ranks title matches first and gives the introducer', async () => {
    const ctx = makeContext(web(), 'li:v');
    const out = await runTool(ctx, 'search_people', { query: 'game designer' });
    const data = JSON.parse(out.content);
    expect(data.people[0].id).toBe('li:g');
    expect(data.people[0].hop).toBe(2);
    expect(data.people[0].introducer.id).toBe('li:f');
    expect(out.summary).toMatch(/Found/);
  });

  it('never returns emails and rejects empty searches', async () => {
    const ctx = makeContext(web(), 'li:v');
    expect((await runTool(ctx, 'search_people', {})).isError).toBe(true);
    const out = await runTool(ctx, 'search_people', { company: 'lanternfish' });
    expect(out.content).not.toMatch(/@[a-z0-9-]+\.[a-z]{2,}/i);
  });

  it('find_path returns the real route', async () => {
    const ctx = makeContext(web(), 'li:v');
    const data = JSON.parse((await runTool(ctx, 'find_path', { id: 'li:g' })).content);
    expect(data.found).toBe(true);
    expect(data.warmest.people).toEqual(['Viv Viewer', 'Fay Friend', 'Gus Game']);
  });

  it('show_people keeps only real ids, not the viewer, with engine paths', async () => {
    const ctx = makeContext(web(), 'li:v');
    const out = await runTool(ctx, 'show_people', { people: [
      { id: 'li:g', why: 'Ships games.' }, { id: 'li:nobody', why: 'x' }, { id: 'li:v', why: 'me' }, { id: 'li:g', why: 'dup' },
    ] });
    expect(out.show?.map((p) => p.person.id)).toEqual(['li:g']);
    expect(out.show?.[0].via?.id).toBe('li:f');
    expect(out.show?.[0].path?.found).toBe(true);
    expect(JSON.parse(out.content).unknownIds).toContain('li:nobody');
  });

  it('labels tools in plain words', () => {
    const ctx = makeContext(web(), 'li:v');
    expect(toolLabel('find_path', { id: 'li:g' }, ctx)).toBe('Finding your path to Gus Game');
    expect(toolLabel('search_people', { query: 'game designer' }, ctx)).toBe('Searching people: game designer');
  });

  it('handles unknown ids and tools without throwing', async () => {
    const ctx = makeContext(web(), 'li:v');
    expect((await runTool(ctx, 'get_person', { id: 'li:zzz' })).isError).toBe(true);
    expect((await runTool(ctx, 'nope', {})).isError).toBe(true);
  });
});

describe('cleanAgentMessages', () => {
  it('requires a final user message, merges same-role turns and caps history', () => {
    expect(cleanAgentMessages('x')).toBeNull();
    expect(cleanAgentMessages([{ role: 'assistant', content: 'hi' }])).toBeNull();
    const many = Array.from({ length: 30 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `m${i}` }));
    many.push({ role: 'user', content: 'last' });
    const out = cleanAgentMessages(many)!;
    expect(out.length).toBeLessThanOrEqual(12);
    expect(out[0].role).toBe('user');
    expect(out[out.length - 1].content).toContain('last');
    expect(cleanAgentMessages([{ role: 'user', content: 'a' }, { role: 'user', content: 'b' }])).toEqual([{ role: 'user', content: 'a\n\nb' }]);
  });
});

describe('basic agent', () => {
  it('emits tool events, a reply and real people, ending with done', async () => {
    const { events, emit } = collect();
    await runAgentBasic(web(), 'li:v', [{ role: 'user', content: 'Find me a game designer' }], emit);
    const tools = events.filter((e) => e.type === 'tool');
    expect(tools.some((e) => e.type === 'tool' && e.status === 'running')).toBe(true);
    expect(tools.some((e) => e.type === 'tool' && e.status === 'done')).toBe(true);
    const done = events[events.length - 1];
    expect(done.type).toBe('done');
    if (done.type !== 'done') return;
    expect(done.source).toBe('basic');
    expect(done.people[0].person.id).toBe('li:g');
    expect(done.people[0].via?.name).toBe('Fay Friend');
    expect(done.reply).toContain('Gus Game');
    expect(done.reply).toContain('Fay Friend');
    expect(done.suggestions.length).toBeGreaterThan(0);
  });
});

describe('basic agent honesty (bug bash)', () => {
  // Viv works at Shopify and follows @shopify. Jo used to work at Shopify and also follows @shopify.
  // Sam works at Shopify now (a contact of Fay). Zed only went to the same school as Viv.
  const index = buildIndex([
    upload({
      name: 'Viv Viewer', li: 'v', ig: 'v.ig',
      positions: [{ company: 'Shopify', title: 'Software Engineer' }],
      education: [{ school: 'Maple University' }],
      conns: [{ slug: 'f', name: 'Fay Friend', on: '2020-01-01' }, { slug: 'jo', name: 'Jo Former', on: '2021-01-01' }],
      following: ['shopify', 'jo.ig'],
    }),
    upload({
      name: 'Fay Friend', li: 'f',
      positions: [{ company: 'Bakery', title: 'Owner' }],
      conns: [
        { slug: 'v' },
        { slug: 'sam', name: 'Sam Current', company: 'Shopify', position: 'Product Manager', on: '2022-01-01' },
        { slug: 'g', name: 'Gus Game', company: 'Lanternfish Games', position: 'Game Designer', on: '2021-01-01' },
      ],
    }),
    upload({
      name: 'Jo Former', li: 'jo', ig: 'jo.ig',
      positions: [{ company: 'Stan', title: 'Creator Partnerships' }, { company: 'Shopify', title: 'Marketer', end: '2023-01-01' }],
      conns: [{ slug: 'v' }],
      following: ['shopify'],
      topics: ['Shopify'],
    }),
    upload({
      name: 'Zed School', li: 'zed',
      positions: [{ company: 'Pixel Bank', title: 'Product Designer' }],
      education: [{ school: 'Maple University' }],
    }),
  ], 1, NOW);

  const consistent = (x: { hop: number | null; path?: { found: boolean; hops: number; people: { id: string }[] }; via?: { id: string } }) => {
    if (x.hop === null) {
      expect(x.path).toBeUndefined();
      expect(x.via).toBeUndefined();
      return;
    }
    expect(x.path?.found).toBe(true);
    expect(x.path?.hops).toBe(x.hop);
    expect(x.via?.id).toBe(x.hop >= 2 ? x.path?.people[1].id : undefined);
  };
  const ask = async (content: string) => {
    const { events, emit } = collect();
    await runAgentBasic(index, 'li:v', [{ role: 'user', content }], emit);
    const done = events[events.length - 1];
    if (done.type !== 'done') throw new Error('no done event');
    done.people.forEach(consistent);
    return done;
  };

  it('a company word matches only people who work there, not a past job, a followed account or a topic', async () => {
    const done = await ask('Someone at Shopify');
    expect(done.people.map((p) => p.person.id)).toEqual(['li:sam']);
    expect(done.people[0].why).toContain('Works at Shopify');
    expect(done.people[0].via?.id).toBe('li:f');
    expect(done.reply).toContain('ask Fay Friend for an intro');
  });

  it('does not pad the answer with unrelated people presented as fits', async () => {
    const done = await ask('Find me a zzqx specialist');
    expect(done.reply).toMatch(/couldn't find anyone in your web who matches "zzqx specialist"/);
    expect(done.reply).toContain("they don't match what you asked");
    for (const p of done.people) expect(p.why).toMatch(/^Not a match for "zzqx specialist": /);
  });

  it('labels partial matches as partial', async () => {
    const done = await ask('A game designer who works in fintech');
    expect(done.reply).toContain('Nobody in your web matches all of "game designer fintech"');
    expect(done.people[0].person.id).toBe('li:g');
    expect(done.people[0].why).toContain('does not match "fintech"');
  });

  it('a shared school is never drawn as a route: no hop, no path, no introducer', async () => {
    const done = await ask('product designer');
    const zed = done.people.find((p) => p.person.id === 'li:zed');
    expect(zed).toMatchObject({ hop: null });
    expect(done.reply).toMatch(/Zed School, Product Designer at Pixel Bank: no friend links you to them yet \(you only share this: same school: Maple University\)/);
  });

  it('show_people (AI path) uses the same single route', async () => {
    const ctx = makeContext(index, 'li:v');
    const out = await runTool(ctx, 'show_people', { people: [{ id: 'li:zed', why: 'x' }, { id: 'li:sam', why: 'y' }, { id: 'li:jo', why: 'z' }] });
    out.show?.forEach(consistent);
    expect(out.show?.map((p) => [p.person.id, p.hop, p.via?.id])).toEqual([['li:zed', null, undefined], ['li:sam', 2, 'li:f'], ['li:jo', 1, undefined]]);
  });

  it('search_people says where each word matched and never matches Instagram follows', async () => {
    const ctx = makeContext(index, 'li:v');
    const data = JSON.parse((await runTool(ctx, 'search_people', { query: 'shopify' })).content);
    const byId = new Map(data.people.map((p: { id: string }) => [p.id, p]));
    expect((byId.get('li:sam') as { matched: object }).matched).toEqual({ shopify: 'company' });
    expect((byId.get('li:jo') as { matched: object }).matched).toEqual({ shopify: 'past company' });
    const company = JSON.parse((await runTool(ctx, 'search_people', { company: 'Shopify', current_company_only: true })).content);
    expect(company.people.map((p: { id: string }) => p.id)).toEqual(['li:sam']);
    const sam = company.people[0];
    expect(sam.hop).toBe(2);
    expect(sam.introducer.id).toBe('li:f');
  });
});
