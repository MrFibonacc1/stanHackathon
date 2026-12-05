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
