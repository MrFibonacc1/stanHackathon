// Phase 2: interaction signals, tie / confidence, roles, outreach, company reach, gaps, coach context.
import { describe, expect, it } from 'vitest';
import {
  analyzeGaps, buildCoachContext, buildIndex, getCompanyReach, getDirectContacts, getGraphFor, getOutreach, getPath,
  listCompanies,
} from '../index';
import type { GraphIndex } from '../index';
import { signalsFor } from '../strength';
import type { LiSignals } from '../../types';
import { NOW, upload } from './fixtures';
import type { Conn } from './fixtures';

const build = (...specs: Parameters<typeof upload>[0][]) => buildIndex(specs.map(upload), 3, NOW);
const edge = (index: GraphIndex, a: string, b: string) => {
  const [x, y] = `li:${a}` < `li:${b}` ? [a, b] : [b, a];
  const e = index.edges.get(`li|li:${x}|li:${y}`);
  if (!e) throw new Error(`no edge ${a}-${b}`);
  return e;
};
const strength = (index: GraphIndex, b: string) => edge(index, 'me', b).strength;

describe('signals in strength', () => {
  const THREE_YEARS = '2023-12-01';
  const index = build({
    name: 'Me', li: 'me',
    conns: [
      { slug: 'plain', on: THREE_YEARS },
      { slug: 'oneway', on: THREE_YEARS, signals: { messagesSent: 6, lastMessageAt: '2026-10-01' } },
      { slug: 'twoway', on: THREE_YEARS, signals: { messagesSent: 6, messagesReceived: 5, lastMessageAt: '2026-10-01' } },
      { slug: 'chatty', on: THREE_YEARS, signals: { messagesSent: 60, messagesReceived: 50, lastMessageAt: '2026-10-01' } },
      { slug: 'stale', on: THREE_YEARS, signals: { messagesSent: 6, messagesReceived: 5, lastMessageAt: '2024-01-01' } },
      { slug: 'recommended', on: THREE_YEARS, signals: { recommendationReceived: true } },
      { slug: 'endorsed', on: THREE_YEARS, signals: { endorsementsReceived: 4 } },
      { slug: 'invited', on: THREE_YEARS, signals: { invitedBy: 'them' } },
      { slug: 'junk', on: THREE_YEARS, signals: { messagesSent: -4, messagesReceived: Number.NaN, invitedBy: 'nobody', text: 'hello there' } as unknown as LiSignals },
      { slug: 'lastweek', on: '2026-11-24' },
      { slug: 'oneyear', on: '2025-12-01' },
      { slug: 'fouryears', on: '2022-12-01' },
      { slug: 'fiveyears', on: '2021-12-01' },
      { slug: 'ancient', on: '2015-12-01' },
      { slug: 'lapsed', on: '2018-12-01', signals: { messagesSent: 3, messagesReceived: 3, lastMessageAt: '2020-01-01' } },
      { slug: 'undated' },
    ],
  });

  it('ranks evidence: two-way > one-way messages > nothing; recommendation > endorsement > invitation', () => {
    expect(strength(index, 'chatty')).toBeGreaterThan(strength(index, 'twoway'));
    expect(strength(index, 'twoway')).toBeGreaterThan(strength(index, 'stale'));
    expect(strength(index, 'stale')).toBeGreaterThan(strength(index, 'oneway'));
    expect(strength(index, 'twoway')).toBeGreaterThan(strength(index, 'recommended'));
    expect(strength(index, 'oneway')).toBeGreaterThan(strength(index, 'plain'));
    expect(strength(index, 'recommended')).toBeGreaterThan(strength(index, 'endorsed'));
    expect(strength(index, 'endorsed')).toBeGreaterThan(strength(index, 'invited'));
    expect(strength(index, 'invited')).toBeGreaterThan(strength(index, 'plain'));
    for (const e of index.edges.values()) {
      expect(e.strength).toBeGreaterThan(0);
      expect(e.strength).toBeLessThanOrEqual(0.95);
    }
  });

  it('sets confidence from the evidence', () => {
    expect(edge(index, 'me', 'twoway').confidence).toBe('high');
    expect(edge(index, 'me', 'stale').confidence).toBe('high');
    for (const slug of ['oneway', 'recommended', 'endorsed', 'invited']) expect(edge(index, 'me', slug).confidence).toBe('medium');
    for (const slug of ['plain', 'junk', 'undated']) expect(edge(index, 'me', slug).confidence).toBe('low');
  });

  it('drops malformed signals instead of trusting them', () => {
    expect(edge(index, 'me', 'junk').signals).toBeUndefined();
    expect(strength(index, 'junk')).toBeCloseTo(strength(index, 'plain'), 10);
    expect(JSON.stringify([...index.edges.values()])).not.toContain('hello there');
  });

  it('depth rises with duration and then levels off; rows without signals stay mid-range', () => {
    expect(strength(index, 'lastweek')).toBeLessThan(strength(index, 'oneyear'));
    expect(strength(index, 'oneyear')).toBeLessThan(strength(index, 'plain'));
    expect(strength(index, 'plain')).toBeLessThan(strength(index, 'fouryears'));
    expect(Math.abs(strength(index, 'fiveyears') - strength(index, 'fouryears'))).toBeLessThan(0.02);
    expect(strength(index, 'ancient')).toBeLessThanOrEqual(strength(index, 'fiveyears'));
    for (const slug of ['lastweek', 'oneyear', 'plain', 'fouryears', 'fiveyears', 'ancient', 'undated']) {
      expect(strength(index, slug)).toBeGreaterThanOrEqual(0.4);
      expect(strength(index, slug)).toBeLessThanOrEqual(0.7);
    }
  });

  it('applies the tie thresholds', () => {
    expect(edge(index, 'me', 'chatty').tie).toBe('strong');
    expect(edge(index, 'me', 'twoway').tie).toBe('strong');
    expect(edge(index, 'me', 'fouryears').tie).toBe('moderate');
    expect(edge(index, 'me', 'undated').tie).toBe('moderate');
    expect(edge(index, 'me', 'lastweek').tie).toBe('weak');
    expect(edge(index, 'me', 'oneyear').tie).toBe('weak');
    expect(edge(index, 'me', 'ancient').tie).toBe('dormant'); // old, no signals, nothing shared
    expect(edge(index, 'me', 'lapsed').tie).toBe('dormant');  // the conversation stopped years ago
    for (const e of index.edges.values()) {
      if (e.tie === 'strong') expect(e.strength).toBeGreaterThanOrEqual(0.75);
      if (e.tie === 'moderate') expect(e.strength).toBeGreaterThanOrEqual(0.58);
      if (e.tie === 'weak') expect(e.strength).toBeLessThan(0.58);
    }
  });

  it('carries confidence and tie on path steps, graph links and nodes', () => {
    const path = getPath(index, 'li:me', 'li:twoway', 'direct');
    expect(path.steps[0]).toMatchObject({ confidence: 'high', tie: 'strong' });
    const graph = getGraphFor(index, 'li:me', { web: 'direct', maxHops: 1 });
    const link = graph.links.find((l) => [l.source, l.target].includes('li:twoway'));
    expect(link?.confidence).toBe('high');
    expect(graph.links.find((l) => [l.source, l.target].includes('li:plain'))?.confidence).toBe('low');
    const node = graph.nodes.find((n) => n.id === 'li:ancient');
    expect(node).toMatchObject({ tie: 'dormant', role: 'dormant', confidence: 'low' });
    expect(graph.nodes.find((n) => n.id === 'li:me')?.role).toBeUndefined();
  });
});

describe('signals merged from two uploads', () => {
  const index = build(
    { name: 'Abe', li: 'abe', conns: [{ slug: 'bo', on: '2022-01-01', signals: { messagesSent: 3, invitedBy: 'me', lastMessageAt: '2025-01-01' } }] },
    {
      name: 'Bo', li: 'bo',
      conns: [{ slug: 'abe', on: '2022-01-01', signals: { messagesSent: 4, messagesReceived: 1, recommendationGiven: true, lastMessageAt: '2026-06-01' } }],
    },
    { name: 'Cy', li: 'cy', conns: [{ slug: 'abe', on: '2022-01-01' }, { slug: 'di', on: '2022-01-01' }] },
    { name: 'Di', li: 'di', conns: [{ slug: 'cy', on: '2022-01-01' }] },
  );

  it('stores one merged view per edge, from the edge source side', () => {
    const e = edge(index, 'abe', 'bo');
    expect(e.source).toBe('li:abe');
    // Abe sent 3 (his count) vs Bo received 1: the same messages, so the larger count, not the sum.
    expect(e.signals).toEqual({ messagesSent: 3, messagesReceived: 4, recommendationReceived: true, invitedBy: 'me', lastMessageAt: '2026-06-01' });
    expect(signalsFor(e, 'li:bo')).toEqual({ messagesSent: 4, messagesReceived: 3, recommendationGiven: true, invitedBy: 'them', lastMessageAt: '2026-06-01' });
    expect(e.confidence).toBe('high'); // only two-way once both uploads are combined
    expect(e.attestedBy.sort()).toEqual(['li:abe', 'li:bo']);
  });

  it('is medium when both uploads attest the edge, low when only one does', () => {
    expect(edge(index, 'cy', 'di').confidence).toBe('medium');
    expect(edge(index, 'abe', 'cy').confidence).toBe('low');
    expect(edge(index, 'abe', 'bo').strength).toBeGreaterThan(edge(index, 'cy', 'di').strength);
  });
});

// ---------- one hand-built web for roles, outreach and companies ----------
const peers: Conn[] = Array.from({ length: 8 }, (_, i) => ({
  slug: `peer${i}`, name: `Peer${i} Dev`, company: 'Northwind', position: 'Software Engineer', on: '2022-03-01',
}));
const bankers: Conn[] = Array.from({ length: 5 }, (_, i) => ({
  slug: `banker${i}`, name: `Banker${i} Lee`, company: 'Maple Bank', position: 'Investment Banker', on: '2021-05-01',
}));
const web = () => build(
  {
    name: 'Maya Chen', li: 'me',
    positions: [{ company: 'Northwind', title: 'Software Engineer' }],
    conns: [
      ...peers,
      { slug: 'close', name: 'Cleo Close', company: 'Otherco', position: 'Software Engineer', on: '2021-01-01', signals: { messagesSent: 30, messagesReceived: 30, lastMessageAt: '2026-11-01' } },
      { slug: 'newdev', name: 'Nico New', company: 'Otherco', position: 'Software Engineer', on: '2026-11-10' },
      { slug: 'nurse', name: 'Nora Nurse', company: 'Mercy Hospital', position: 'Registered Nurse', on: '2026-10-01' },
      { slug: 'oldceo', name: 'Olga Old', company: 'Vintage Goods', position: 'CEO', on: '2015-02-01' },
      { slug: 'oldpeer', name: 'Otto Old', company: 'Otherco', position: 'Software Engineer', on: '2014-02-01' },
      { slug: 'hub', name: 'Hana Hub', on: '2022-03-01' },
    ],
  },
  {
    name: 'Hana Hub', li: 'hub',
    positions: [{ company: 'Otherco', title: 'Software Engineer' }],
    conns: [{ slug: 'me', on: '2022-03-01' }, ...bankers, { slug: 'peer0', on: '2022-03-01' }],
  },
  // Not linked to Maya in any way.
  { name: 'Far Away', li: 'far', conns: [{ slug: 'z1', name: 'Zed One', company: 'Zed Corp', position: 'Analyst' }, { slug: 'z2', name: 'Zed Two', company: 'Zed Corp', position: 'Analyst' }] },
);

describe('roles', () => {
  const index = web();
  const contacts = getDirectContacts(index, 'li:me');
  const role = (slug: string) => contacts.find((c) => c.person.id === `li:${slug}`)?.role;

  it('lists every direct contact once, strongest first, with a role', () => {
    expect(contacts).toHaveLength(14);
    expect(new Set(contacts.map((c) => c.person.id)).size).toBe(14);
    for (let i = 1; i < contacts.length; i++) expect(contacts[i - 1].strength).toBeGreaterThanOrEqual(contacts[i].strength);
    for (const c of contacts) expect(['bridge', 'anchor', 'explorer', 'dormant']).toContain(c.role);
    expect(contacts[0].person.id).toBe('li:close');
  });

  it('classifies bridge, anchor, explorer and dormant', () => {
    expect(role('nurse')).toBe('bridge');   // the only contact in Health
    expect(role('hub')).toBe('bridge');     // the only way to five people, all in Finance
    expect(role('close')).toBe('anchor');   // strong tie in the viewer's own field
    expect(role('peer3')).toBe('anchor');   // moderate tie, same company
    expect(role('newdev')).toBe('explorer'); // weak tie in a well-represented field
    expect(role('oldpeer')).toBe('dormant');
    expect(role('oldceo')).toBe('dormant'); // a dormant tie stays dormant even in a rare field
  });

  it('fills role, tie and confidence on graph nodes for direct contacts only', () => {
    const graph = getGraphFor(index, 'li:me', { web: 'direct', maxHops: 2 });
    expect(graph.nodes.find((n) => n.id === 'li:nurse')).toMatchObject({ role: 'bridge', tie: 'weak', confidence: 'low' });
    expect(graph.nodes.find((n) => n.id === 'li:hub')).toMatchObject({ role: 'bridge', confidence: 'medium' });
    const banker = graph.nodes.find((n) => n.id === 'li:banker0');
    expect(banker).toBeDefined();
    expect(banker?.role).toBeUndefined();
    expect(banker?.tie).toBeUndefined();
  });

  it('never throws on unknown ids', () => {
    expect(getDirectContacts(index, 'li:nobody')).toEqual([]);
    expect(getOutreach(index, 'li:nobody')).toEqual([]);
    expect(listCompanies(index, 'li:nobody')).toEqual([]);
    expect(getCompanyReach(index, 'li:nobody', 'hub:company:nope')).toEqual({ company: null, people: [] });
    expect(getCompanyReach(index, 'li:me', undefined as unknown as string)).toEqual({ company: null, people: [] });
    expect(analyzeGaps(index, 'li:nobody').insights).toEqual([]);
    expect(buildCoachContext(index, 'li:nobody')).toEqual({ known: false });
    expect(getOutreach(buildIndex([], 1, NOW), 'li:me')).toEqual([]);
  });
});

describe('outreach', () => {
  const index = web();
  const queue = getOutreach(index, 'li:me');
  const direct = new Set(getDirectContacts(index, 'li:me').map((c) => c.person.id));

  it('puts the weak-tie bridge first, then dormant ties worth waking, and skips anchors', () => {
    expect(queue[0].person.id).toBe('li:nurse');
    expect(queue[0]).toMatchObject({ hop: 1, role: 'bridge', tie: 'weak' });
    const ids = queue.map((t) => t.person.id);
    expect(ids).toContain('li:oldceo');           // dormant, senior, rare field
    expect(ids).not.toContain('li:oldpeer');      // dormant with nothing to gain
    expect(ids).not.toContain('li:close');        // already an active relationship
    expect(ids).not.toContain('li:me');
    expect(ids.indexOf('li:nurse')).toBeLessThan(ids.indexOf('li:oldceo'));
    expect(new Set(ids).size).toBe(ids.length);
    for (let i = 1; i < queue.length; i++) expect(queue[i - 1].score).toBeGreaterThanOrEqual(queue[i].score);
  });

  it('only names introducers who are real direct contacts with a real edge to the target', () => {
    const viaTargets = queue.filter((t) => t.hop === 2);
    expect(viaTargets.length).toBeGreaterThan(0);
    for (const t of viaTargets) {
      expect(t.via).toBeDefined();
      const via = t.via!.id;
      expect(direct.has(via)).toBe(true);
      expect(direct.has(t.person.id)).toBe(false);
      const [a, b] = via < t.person.id ? [via, t.person.id] : [t.person.id, via];
      expect(index.edges.has(`li|${a}|${b}`) || index.edges.has(`ig|${via}>${t.person.id}`) || index.edges.has(`ig|${t.person.id}>${via}`)).toBe(true);
      expect(t.opener).toContain('Hana'); // the mutual friend, by first name
      expect(t.opener).toContain(`Hi ${t.person.name.split(' ')[0]},`);
    }
    for (const t of queue) {
      expect(index.people.has(t.person.id)).toBe(true);
      expect(t.reasons.length).toBeGreaterThan(0);
      expect(t.reasons.length).toBeLessThanOrEqual(3);
      expect(t.opener.length).toBeGreaterThan(20);
      if (t.hop === 1) expect(direct.has(t.person.id)).toBe(true);
    }
  });

  it('diversifies: one introducer cannot fill the list', () => {
    expect(queue.filter((t) => t.via?.id === 'li:hub').length).toBeLessThanOrEqual(3);
    expect(getOutreach(index, 'li:me', 5).filter((t) => t.via?.id === 'li:hub').length).toBeLessThanOrEqual(2);
    expect(getOutreach(index, 'li:me', 2)).toHaveLength(2);
  });

  it('writes openers that suit the tie', () => {
    const nurse = queue.find((t) => t.person.id === 'li:nurse')!;
    expect(nurse.opener).toMatch(/^Hi Nora,/);
    expect(nurse.opener).toContain('2026');
    expect(nurse.reasons[0]).toBe('Your only direct contact in Health');
    const ceo = queue.find((t) => t.person.id === 'li:oldceo')!;
    expect(ceo.opener).toMatch(/been a while/);
  });
});

describe('company reach', () => {
  const index = web();

  it('ranks companies with direct contacts first, then one intro away', () => {
    const list = listCompanies(index, 'li:me');
    expect(list[0]).toMatchObject({ label: 'Northwind', direct: 8, reachable: 0 });
    const bank = list.find((c) => c.label === 'Maple Bank');
    expect(bank).toMatchObject({ direct: 0, reachable: 5 });
    expect(list.findIndex((c) => c.label === 'Mercy Hospital')).toBeLessThan(list.indexOf(bank!)); // a company of one is still found
    expect(list.find((c) => c.label === 'Zed Corp')).toBeUndefined(); // out of reach
    for (let i = 1; i < list.length; i++) expect(list[i - 1].direct).toBeGreaterThanOrEqual(list[i].direct);
  });

  it('searches labels case-insensitively and shows unreachable matches with zero counts', () => {
    expect(listCompanies(index, 'li:me', 'mApLe').map((c) => c.label)).toEqual(['Maple Bank']);
    expect(listCompanies(index, 'li:me', 'ZED')).toEqual([{ hubId: 'hub:company:zed', label: 'Zed Corp', direct: 0, reachable: 0 }]);
    expect(listCompanies(index, 'li:me', 'no such company')).toEqual([]);
    expect(listCompanies(index, 'li:me', undefined, 1)).toHaveLength(1);
  });

  it('gives the people with hop, a real introducer and a path label', () => {
    const bankId = listCompanies(index, 'li:me', 'maple')[0].hubId;
    const reach = getCompanyReach(index, 'li:me', bankId);
    expect(reach.company).toMatchObject({ label: 'Maple Bank', direct: 0, reachable: 5 });
    expect(reach.people).toHaveLength(5);
    for (const row of reach.people) {
      expect(row.hop).toBe(2);
      expect(row.via?.id).toBe('li:hub');
      expect(row.pathLabel).toBe('through Hana Hub, connected 2021');
      expect(edge(index, 'hub', row.person.id.slice(3))).toBeDefined();
    }

    const own = getCompanyReach(index, 'li:me', 'hub:company:northwind');
    expect(own.people).toHaveLength(8); // the viewer works there too but is not listed
    expect(own.people[0]).toMatchObject({ hop: 1, tie: 'moderate', confidence: 'low', pathLabel: 'connected 2022' });
    expect(own.people[0].via).toBeUndefined();

    const solo = getCompanyReach(index, 'li:me', listCompanies(index, 'li:me', 'mercy')[0].hubId);
    expect(solo.people.map((r) => r.person.name)).toEqual(['Nora Nurse']);
  });

  it('never fabricates a path to a company out of reach', () => {
    const zed = getCompanyReach(index, 'li:me', 'hub:company:zed');
    expect(zed.company).toMatchObject({ label: 'Zed Corp', direct: 0, reachable: 0 });
    expect(zed.people).toEqual([]);
    expect(getCompanyReach(index, 'li:me', 'hub:field:software')).toEqual({ company: null, people: [] }); // not a company
  });
});

describe('gap analysis', () => {
  const lopsided = build({
    name: 'Mono', li: 'mono', positions: [{ company: 'Northwind', title: 'Software Engineer' }],
    conns: Array.from({ length: 12 }, (_, i) => ({ slug: `dev${i}`, name: `Dev${i} X`, company: 'Northwind', position: 'Software Engineer', on: '2021-01-01' })),
  });
  const titles = ['Software Engineer', 'Registered Nurse', 'Product Designer', 'Investment Banker', 'Marketing Manager', 'Account Executive', 'Professor', 'Recruiter'];
  const balanced = build({
    name: 'Poly', li: 'poly', positions: [{ company: 'Northwind', title: 'Software Engineer' }],
    conns: Array.from({ length: 24 }, (_, i) => ({ slug: `p${i}`, name: `P${i} Y`, company: `Co${i}`, position: titles[i % titles.length], on: '2021-01-01' })),
  });

  it('scores a one-field, one-company web as all bonding and no bridging', () => {
    const g = analyzeGaps(lopsided, 'li:mono');
    expect(g.bridgingScore).toBeLessThanOrEqual(5);
    expect(g.bondingScore).toBeGreaterThan(50);
    expect(g.totals).toEqual({ direct: 12, bridges: 0, anchors: 12, explorers: 0, dormant: 0 });
    expect(g.confidence).toEqual({ high: 0, medium: 0, low: 12 });
    expect(g.fields.find((f) => f.field === 'software')).toMatchObject({ direct: 12, share: 1, status: 'strong' });
    expect(g.fields.find((f) => f.field === 'health')).toMatchObject({ direct: 0, status: 'missing' });
    expect(g.insights.some((i) => i.kind === 'gap' && /leans heavily on Software/.test(i.title))).toBe(true);
  });

  it('scores a spread-out web much higher on bridging', () => {
    const g = analyzeGaps(balanced, 'li:poly');
    expect(g.bridgingScore).toBeGreaterThan(55);
    expect(g.bridgingScore).toBeGreaterThan(analyzeGaps(lopsided, 'li:mono').bridgingScore + 40);
    expect(g.bondingScore).toBeLessThan(analyzeGaps(lopsided, 'li:mono').bondingScore);
    expect(g.totals.direct).toBe(g.totals.bridges + g.totals.anchors + g.totals.explorers + g.totals.dormant);
  });

  it('returns 4-6 insights whose people are real direct contacts, with actions that name them', () => {
    const index = web();
    const direct = new Map(getDirectContacts(index, 'li:me').map((c) => [c.person.id, c.person.name]));
    for (const g of [analyzeGaps(index, 'li:me'), analyzeGaps(lopsided, 'li:mono'), analyzeGaps(balanced, 'li:poly')]) {
      expect(g.insights.length).toBeGreaterThanOrEqual(4);
      expect(g.insights.length).toBeLessThanOrEqual(6);
      expect(g.bridgingScore).toBeGreaterThanOrEqual(0);
      expect(g.bridgingScore).toBeLessThanOrEqual(100);
      expect(g.bondingScore).toBeLessThanOrEqual(100);
      expect(g.fields).toHaveLength(12);
    }
    const g = analyzeGaps(index, 'li:me');
    expect(g.insights.map((i) => i.kind)).toEqual(expect.arrayContaining(['strength', 'gap', 'action']));
    for (const insight of g.insights) {
      for (const id of insight.personIds ?? []) {
        expect(direct.has(id)).toBe(true);
        expect(`${insight.title} ${insight.body}`).toContain(direct.get(id));
      }
    }
    // Finance is missing directly, and Hana is the one who can open it.
    expect(g.fields.find((f) => f.field === 'finance')).toMatchObject({ direct: 0, secondDegree: 5, status: 'missing' });
    const action = g.insights.find((i) => i.kind === 'action' && /Finance/.test(i.title));
    expect(action?.personIds).toEqual(['li:hub']);
    expect(g.totals).toMatchObject({ direct: 14, dormant: 2, bridges: 2 });
    expect(g.confidence).toEqual({ high: 1, medium: 1, low: 12 });
  });
});

describe('coach context', () => {
  it('is compact, JSON-safe and carries names and companies only', () => {
    const index = web();
    const ctx = buildCoachContext(index, 'li:me');
    const text = JSON.stringify(ctx);
    expect(JSON.parse(text)).toEqual(ctx);
    expect(text).not.toMatch(/li:|ig:|linkedin\.com|@/);
    expect(text.length).toBeLessThan(6000);
    expect(ctx).toMatchObject({ known: true, viewer: { name: 'Maya Chen', company: 'Northwind' }, counts: { direct: 14, oneIntroAway: 5 } });
    expect((ctx.outreach as unknown[]).length).toBeLessThanOrEqual(8);
    expect((ctx.introducers as { name: string }[])[0].name).toBe('Hana Hub');
    expect(text).toContain('Nora Nurse');
  });
});

describe('scale', () => {
  it('stays fast for an uploader with 3,000 connections', () => {
    const titles = ['Software Engineer', 'Registered Nurse', 'Product Designer', 'Investment Banker', 'Marketing Manager', 'Account Executive', 'CEO', 'Recruiter', 'Data Scientist', 'Video Editor'];
    const conn = (prefix: string, i: number): Conn => ({
      slug: `${prefix}${i}`, name: `${prefix}${i} Person`, company: `Company ${i % 400}`, position: titles[i % titles.length],
      on: `${2012 + (i % 15)}-0${1 + (i % 9)}-15`,
      signals: i % 7 === 0 ? { messagesSent: i % 13, messagesReceived: i % 5, lastMessageAt: '2026-01-01' } : undefined,
    });
    const big = Array.from({ length: 3000 }, (_, i) => conn('a', i));
    const other = [...Array.from({ length: 500 }, (_, i) => conn('a', i * 6)), ...Array.from({ length: 2500 }, (_, i) => conn('b', i)), { slug: 'big' }];
    const start = performance.now();
    const index = buildIndex([
      upload({ name: 'Big', li: 'big', positions: [{ company: 'Company 1', title: 'Software Engineer' }], conns: [...big, { slug: 'other' }] }),
      upload({ name: 'Other', li: 'other', conns: other }),
    ], 1, NOW);
    const contacts = getDirectContacts(index, 'li:big');
    const queue = getOutreach(index, 'li:big', 20);
    const companies = listCompanies(index, 'li:big');
    const reach = getCompanyReach(index, 'li:big', companies[0].hubId);
    const gaps = analyzeGaps(index, 'li:big');
    const ctx = buildCoachContext(index, 'li:big');
    const graph = getGraphFor(index, 'li:big', { web: 'direct', maxHops: 2 });
    const elapsed = performance.now() - start;

    expect(contacts).toHaveLength(3001);
    expect(queue).toHaveLength(20);
    expect(queue.some((t) => t.hop === 2 && t.via?.id === 'li:other')).toBe(true);
    expect(new Set(queue.map((t) => t.person.id)).size).toBe(20);
    expect(companies.length).toBeGreaterThan(0);
    expect(reach.people.length).toBeGreaterThan(0);
    expect(gaps.totals.direct).toBe(3001);
    expect(gaps.insights.length).toBeGreaterThanOrEqual(4);
    expect(JSON.stringify(ctx).length).toBeLessThan(8000);
    expect(graph.nodes.length).toBeGreaterThan(100);
    expect(elapsed).toBeLessThan(3000);

    const again = performance.now();
    getOutreach(index, 'li:big', 50);
    analyzeGaps(index, 'li:big');
    listCompanies(index, 'li:big', 'company 3');
    expect(performance.now() - again).toBeLessThan(500);
  });
});
