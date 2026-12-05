// Tools the network agent can call. Every tool is scoped to one viewer and reads the in-memory web of people.
// Output is names, companies, titles, handles and paths only: never emails, never message content.
import type Anthropic from '@anthropic-ai/sdk';
import type { AgentPerson, PersonLite, SharedKind } from '../../api-client';
import type { FieldId, Person, PersonId } from '../../types';
import {
  findMatches, getCompanyReach, getPath, getPerson, getShortestPath, listCompanies, nicheCloseness, rankIntroducers,
} from '../../graph';
import { isSharedKind } from '../../graph/match';
import { hopMap, resolveId } from '../../graph/traverse';
import type { GraphIndex } from '../../graph/types';
import { FIELD_IDS, FIELD_LABELS } from '../../taxonomy';
import { buildDraftFacts, draftTemplate } from '../draft';
import { matchCampaign } from '../../campaigns/match';
import { listCampaigns } from '../../campaigns/store';

export interface ToolContext {
  index: GraphIndex;
  viewerId: PersonId;
  /** Social hop distances from the viewer (LinkedIn + Instagram), computed once per request. */
  social: Map<PersonId, number>;
}

export interface ToolOutcome {
  /** JSON sent back to the model. */
  content: string;
  /** Short plain-words result for the UI, e.g. "Found 14 people". */
  summary: string;
  /** People the model asked to show (only from show_people). */
  show?: AgentPerson[];
  isError?: boolean;
}

export function makeContext(index: GraphIndex, viewerId: PersonId): ToolContext {
  return { index, viewerId, social: hopMap(index, viewerId, 'social').dist };
}

// ---------- helpers ----------

export const lite = (p: Person): PersonLite => ({
  id: p.id, name: p.name, company: p.company, position: p.position, isUploader: p.isUploader,
});

const clean = (v: unknown, max = 120): string =>
  typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';
const intIn = (v: unknown, min: number, max: number, dflt: number): number => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
};
const handle = (p: Person): string | undefined => p.keys.find((k) => k.startsWith('ig:'))?.slice(3);

function fieldFrom(v: unknown): FieldId | undefined {
  const s = clean(v, 40).toLowerCase();
  if (!s) return undefined;
  return FIELD_IDS.find((f) => f === s || FIELD_LABELS[f].toLowerCase() === s || FIELD_LABELS[f].toLowerCase().includes(s));
}

function hubLabels(ctx: ToolContext, id: PersonId, kinds: string[]): string[] {
  return (ctx.index.personHubs.get(id) ?? []).filter((l) => kinds.includes(l.hub.kind)).map((l) => l.hub.label);
}

/** What the model sees about one person. */
function card(ctx: ToolContext, p: Person, extra: Record<string, unknown> = {}) {
  return {
    id: p.id,
    name: p.name,
    position: p.position,
    company: p.company,
    instagram: handle(p),
    fields: p.fields.map((f) => FIELD_LABELS[f]),
    schools: hubLabels(ctx, p.id, ['school']).slice(0, 3),
    hop: ctx.social.get(p.id) ?? null,
    onWeft: p.isUploader,
    ...extra,
  };
}

function bestIntroducer(ctx: ToolContext, targetId: PersonId) {
  const hop = ctx.social.get(targetId);
  if (hop === undefined || hop < 2) return undefined;
  const top = rankIntroducers(ctx.index, ctx.viewerId, targetId, 1)[0];
  return top ? { id: top.introducer.id, name: top.introducer.name, reasons: top.reasons.slice(0, 2) } : undefined;
}

// ---------- tool definitions ----------

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: 'object' as const, properties, required, additionalProperties: false,
});
const FIELD_ENUM = { type: 'string', enum: FIELD_IDS as unknown as string[], description: 'Broad field of work.' };

export const AGENT_TOOLS: Anthropic.Tool[] = [
  {
    name: 'search_people',
    description:
      "Search everyone in the user's web (their contacts, contacts of contacts, and people linked by school, company or interests). " +
      'Matches words against name, job title, company, fields and schools; filters narrow the results. Returns each person with id, ' +
      'social hop distance from the user (1 = direct contact, null = not reachable through friends) and the best introducer when hop >= 2. ' +
      'Use several short searches with different wording rather than one long query.',
    input_schema: obj({
      query: { type: 'string', description: 'Words to match, e.g. "game designer" or "product manager fintech". Optional if a filter is given.' },
      field: FIELD_ENUM,
      company: { type: 'string', description: 'Company name to require, e.g. "Shopify".' },
      school: { type: 'string', description: 'School name to require, e.g. "University of Waterloo".' },
      topic: { type: 'string', description: 'Interest or niche to require, e.g. "gaming".' },
      reachable_only: { type: 'boolean', description: 'Only people reachable through friends (hop not null).' },
      limit: { type: 'integer', minimum: 1, maximum: 25 },
    }),
  },
  {
    name: 'get_person',
    description: 'Details about one person by id: role, company, fields, schools, interests, Instagram handle, and social hop distance from the user.',
    input_schema: obj({ id: { type: 'string' } }, ['id']),
  },
  {
    name: 'find_path',
    description:
      'The real chain of people from the user to a person: the warmest path (strongest relationships) and, if different, the shortest. ' +
      'Each step says how two people know each other. Only explain routes this tool returns.',
    input_schema: obj({
      id: { type: 'string', description: 'Target person id.' },
      web: { type: 'string', enum: ['all', 'direct', 'following', 'followers', 'school', 'company'], description: 'Default "all".' },
    }, ['id']),
  },
  {
    name: 'best_introducers',
    description: "The user's own contacts best placed to introduce them to a person, ranked, with reasons.",
    input_schema: obj({ id: { type: 'string' }, limit: { type: 'integer', minimum: 1, maximum: 5 } }, ['id']),
  },
  {
    name: 'find_matches',
    description:
      'People the user should meet because they share real things across LinkedIn and Instagram (school, company, past company, degree, ' +
      'field, Instagram topics, accounts both follow, niches), boosted when reachable through a friend.',
    input_schema: obj({
      kind: { type: 'string', enum: ['school', 'company', 'past_company', 'degree', 'field', 'topic', 'follows', 'niche'] },
      reachable_only: { type: 'boolean' },
      limit: { type: 'integer', minimum: 1, maximum: 15 },
    }),
  },
  {
    name: 'company_reach',
    description: 'Who the user knows at a company, and who there is one introduction away (with the introducer).',
    input_schema: obj({ company: { type: 'string', description: 'Company name, e.g. "Shopify".' } }, ['company']),
  },
  {
    name: 'niche_closeness',
    description: 'How close the user is to each field of work: people at 1, 2 and 3 hops, and which contacts open the most doors there.',
    input_schema: obj({ field: FIELD_ENUM }),
  },
  {
    name: 'campaign_matches',
    description: 'Open content campaigns, and for one campaign the collaborators who fit it and are exactly one friend away.',
    input_schema: obj({ campaign_id: { type: 'string', description: 'Omit to list campaigns.' } }),
  },
  {
    name: 'draft_intro',
    description:
      'A ready-to-send message built only from real path data: an intro request to an introducer, a direct note, or a reconnect note. ' +
      'The user sends it themselves.',
    input_schema: obj({
      target: { type: 'string', description: 'Person id to reach.' },
      introducer: { type: 'string', description: 'Optional introducer id.' },
      kind: { type: 'string', enum: ['intro_request', 'direct', 'reconnect'] },
      goal: { type: 'string', description: 'What the user wants, in a few words.' },
    }, ['target']),
  },
  {
    name: 'show_people',
    description:
      'Call once at the end with the people your answer recommends (most relevant first, at most 6), so the app can show them as cards ' +
      'with their real connection path. Use only ids returned by other tools.',
    input_schema: obj({
      people: {
        type: 'array',
        maxItems: 6,
        items: obj({ id: { type: 'string' }, why: { type: 'string', description: 'One short sentence: why this person fits.' } }, ['id', 'why']),
      },
    }, ['people']),
  },
];

/** Plain-words label for the UI while a tool runs. */
export function toolLabel(name: string, input: Record<string, unknown>, ctx: ToolContext): string {
  const who = (id: unknown) => (typeof id === 'string' ? getPerson(ctx.index, resolveId(ctx.index, id) ?? id)?.name : undefined) ?? 'them';
  switch (name) {
    case 'search_people': {
      const bits = [clean(input.query, 40), fieldFrom(input.field) && FIELD_LABELS[fieldFrom(input.field)!], clean(input.company, 30), clean(input.school, 30), clean(input.topic, 30)].filter(Boolean);
      return bits.length ? `Searching people: ${bits.join(', ')}` : 'Searching people';
    }
    case 'get_person': return `Looking up ${who(input.id)}`;
    case 'find_path': return `Finding your path to ${who(input.id)}`;
    case 'best_introducers': return `Finding who can introduce you to ${who(input.id)}`;
    case 'find_matches': return isSharedKind(input.kind) ? `Finding people who share your ${String(input.kind).replace('_', ' ')}` : 'Finding people you should meet';
    case 'company_reach': return `Checking who you know at ${clean(input.company, 40) || 'that company'}`;
    case 'niche_closeness': return fieldFrom(input.field) ? `Measuring how close you are to ${FIELD_LABELS[fieldFrom(input.field)!]}` : 'Measuring how close you are to each field';
    case 'campaign_matches': return input.campaign_id ? 'Matching you to a campaign' : 'Looking at open campaigns';
    case 'draft_intro': return `Drafting a message about ${who(input.target)}`;
    case 'show_people': return 'Preparing people to show';
    default: return 'Working';
  }
}

// ---------- execution ----------

const ok = (data: unknown, summary: string): ToolOutcome => ({ content: JSON.stringify(data), summary });
const bad = (message: string): ToolOutcome => ({ content: JSON.stringify({ error: message }), summary: message, isError: true });

function personOr(ctx: ToolContext, id: unknown): Person | null {
  const resolved = resolveId(ctx.index, id);
  return resolved ? getPerson(ctx.index, resolved) : null;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function searchPeople(ctx: ToolContext, input: Record<string, unknown>): ToolOutcome {
  const words = clean(input.query, 120).toLowerCase().split(/[^\p{L}\p{N}.+#]+/u).filter((w) => w.length > 1);
  const field = fieldFrom(input.field);
  const company = clean(input.company, 60).toLowerCase();
  const school = clean(input.school, 80).toLowerCase();
  const topic = clean(input.topic, 60).toLowerCase();
  const reachableOnly = input.reachable_only === true;
  const limit = intIn(input.limit, 1, 25, 12);
  if (!words.length && !field && !company && !school && !topic) return bad('Give a query or at least one filter.');

  const scored: { p: Person; score: number; hop: number | null; hits: number }[] = [];
  for (const p of ctx.index.people.values()) {
    if (p.id === ctx.viewerId) continue;
    const hop = ctx.social.get(p.id) ?? null;
    if (reachableOnly && hop === null) continue;
    if (field && !p.fields.includes(field)) continue;
    const hubs = ctx.index.personHubs.get(p.id) ?? [];
    const has = (kinds: string[], needle: string) => hubs.some((l) => kinds.includes(l.hub.kind) && l.hub.label.toLowerCase().includes(needle));
    if (company && !((p.company ?? '').toLowerCase().includes(company) || has(['company'], company))) continue;
    if (school && !has(['school'], school)) continue;
    if (topic && !has(['interest'], topic)) continue;

    let score = 0;
    let hits = 0;
    if (words.length) {
      const title = (p.position ?? '').toLowerCase();
      const rest = [p.name, p.company, p.headline, ...p.fields.map((f) => FIELD_LABELS[f]), ...hubs.map((l) => l.hub.label)].join(' ').toLowerCase();
      for (const w of words) {
        const s = title.includes(w) ? 2 : rest.includes(w) ? 1 : 0;
        score += s;
        if (s) hits++;
      }
      if (score === 0) continue;
    }
    score += hop === null ? 0 : hop === 1 ? 0.6 : hop === 2 ? 0.4 : 0.2;
    if (p.isUploader) score += 0.1;
    scored.push({ p, score, hop, hits });
  }
  // When some people match every word, the partial matches are noise ("product" alone matches hundreds).
  if (words.length > 1 && scored.some((x) => x.hits === words.length)) {
    for (let i = scored.length - 1; i >= 0; i--) if (scored[i].hits < words.length) scored.splice(i, 1);
  }
  scored.sort((a, b) => b.score - a.score || (a.hop ?? 9) - (b.hop ?? 9) || a.p.name.localeCompare(b.p.name));
  const top = scored.slice(0, limit).map(({ p }) => card(ctx, p, { introducer: bestIntroducer(ctx, p.id) }));
  return ok({ total: scored.length, people: top }, scored.length ? `Found ${plural(scored.length, 'person', 'people')}` : 'No one matched');
}

function findPath(ctx: ToolContext, input: Record<string, unknown>): ToolOutcome {
  const p = personOr(ctx, input.id);
  if (!p) return bad('Unknown person id.');
  const web = ['all', 'direct', 'following', 'followers', 'school', 'company'].includes(String(input.web)) ? (input.web as 'all') : 'all';
  const warm = getPath(ctx.index, ctx.viewerId, p.id, web);
  if (!warm.found) return ok({ found: false, explanation: warm.explanation }, `No path to ${p.name}`);
  const short = getShortestPath(ctx.index, ctx.viewerId, p.id, web);
  const fmt = (r: typeof warm) => ({ hops: r.hops, explanation: r.explanation, steps: r.steps.map((s) => s.label), people: r.people.map((x) => x.name) });
  const differs = short.found && short.people.map((x) => x.id).join() !== warm.people.map((x) => x.id).join();
  return ok({ found: true, warmest: fmt(warm), shortest: differs ? fmt(short) : undefined }, `${plural(warm.hops, 'step')} away`);
}

async function campaigns(ctx: ToolContext, input: Record<string, unknown>): Promise<ToolOutcome> {
  const all = await listCampaigns();
  const id = clean(input.campaign_id, 80);
  if (!id) {
    return ok({ campaigns: all.slice(0, 12).map((c) => ({ id: c.id, title: c.title, brand: c.brand, niche: FIELD_LABELS[c.niche], reward: c.reward, introBonus: c.introBonus })) },
      `Found ${plural(all.length, 'campaign')}`);
  }
  const c = all.find((x) => x.id === id);
  if (!c) return bad('Unknown campaign id.');
  const r = matchCampaign(ctx.index, ctx.viewerId, c, 6);
  return ok({
    campaign: { id: c.id, title: c.title, brand: c.brand, brief: c.brief },
    matches: r.matches.map((m) => ({ partner: m.partner, through: m.mutual.name, reasons: m.reasons.slice(0, 2) })),
  }, `Found ${plural(r.total, 'match', 'matches')}`);
}

/** Validates show_people ids against the index and attaches real engine paths. */
function showPeople(ctx: ToolContext, input: Record<string, unknown>): ToolOutcome {
  const items = Array.isArray(input.people) ? input.people.slice(0, 6) : [];
  const out: AgentPerson[] = [];
  const dropped: string[] = [];
  for (const raw of items) {
    const it = (raw ?? {}) as Record<string, unknown>;
    const p = personOr(ctx, it.id);
    if (!p || p.id === ctx.viewerId || out.some((o) => o.person.id === p.id)) { dropped.push(String(it.id)); continue; }
    out.push(agentPerson(ctx, p, clean(it.why, 200) || 'Fits what you asked for.'));
  }
  return {
    content: JSON.stringify({ shown: out.map((o) => o.person.id), unknownIds: dropped.length ? dropped : undefined }),
    summary: `Showing ${plural(out.length, 'person', 'people')}`,
    show: out,
  };
}

export function agentPerson(ctx: ToolContext, p: Person, why: string): AgentPerson {
  const hop = ctx.social.get(p.id) ?? null;
  const path = getPath(ctx.index, ctx.viewerId, p.id, 'all');
  let via: PersonLite | undefined;
  if (hop !== null && hop >= 2) {
    // Prefer the friend the shown path actually goes through, so the card and the route agree.
    const first = path.found && path.hops >= 2 && path.steps[0]?.via !== 'attr' ? path.people[1] : undefined;
    via = first ?? rankIntroducers(ctx.index, ctx.viewerId, p.id, 1)[0]?.introducer;
  }
  return { person: lite(p), hop, path: path.found ? path : undefined, via, why };
}

export async function runTool(ctx: ToolContext, name: string, input: Record<string, unknown>): Promise<ToolOutcome> {
  switch (name) {
    case 'search_people': return searchPeople(ctx, input);
    case 'get_person': {
      const p = personOr(ctx, input.id);
      if (!p) return bad('Unknown person id.');
      return ok(card(ctx, p, {
        headline: p.headline,
        location: p.location,
        interests: hubLabels(ctx, p.id, ['interest']).slice(0, 8),
        pastCompanies: hubLabels(ctx, p.id, ['company']).filter((c) => c !== p.company).slice(0, 4),
        introducer: bestIntroducer(ctx, p.id),
      }), p.name);
    }
    case 'find_path': return findPath(ctx, input);
    case 'best_introducers': {
      const p = personOr(ctx, input.id);
      if (!p) return bad('Unknown person id.');
      const r = rankIntroducers(ctx.index, ctx.viewerId, p.id, intIn(input.limit, 1, 5, 3));
      return ok({ introducers: r.map((x) => ({ id: x.introducer.id, name: x.introducer.name, reasons: x.reasons, route: x.path.explanation })) },
        r.length ? `Found ${plural(r.length, 'introducer')}` : 'No introducer found');
    }
    case 'find_matches': {
      const kind: SharedKind | undefined = isSharedKind(input.kind) ? input.kind : undefined;
      const r = findMatches(ctx.index, ctx.viewerId, { kind, reachableOnly: input.reachable_only === true, limit: intIn(input.limit, 1, 15, 8) });
      return ok({ matches: r.map((m) => ({ ...m.person, hop: m.hop, shared: m.shared.map((s) => `${s.kind}: ${s.label}`), via: m.via?.name, reason: m.reason })) },
        `Found ${plural(r.length, 'match', 'matches')}`);
    }
    case 'company_reach': {
      const name = clean(input.company, 60);
      const hub = listCompanies(ctx.index, ctx.viewerId, name, 1)[0];
      if (!hub) return ok({ found: false }, `No one at ${name || 'that company'}`);
      const r = getCompanyReach(ctx.index, ctx.viewerId, hub.hubId);
      return ok({
        company: r.company?.label,
        people: r.people.slice(0, 15).map((x) => ({ id: x.person.id, name: x.person.name, position: x.person.position, hop: x.hop, via: x.via?.name, route: x.pathLabel })),
        total: r.people.length,
      }, `Found ${plural(r.people.length, 'person', 'people')} at ${hub.label}`);
    }
    case 'niche_closeness': {
      const field = fieldFrom(input.field);
      const all = nicheCloseness(ctx.index, ctx.viewerId);
      const rows = (field ? all.filter((n) => n.field === field) : all.slice(0, 8))
        .map((n) => ({ field: n.label, hop1: n.counts[1], hop2: n.counts[2], hop3: n.counts[3], doorOpeners: n.doorOpeners.slice(0, 3) }));
      return ok({ fields: rows }, field ? `Checked ${FIELD_LABELS[field]}` : `Checked ${plural(rows.length, 'field')}`);
    }
    case 'campaign_matches': return campaigns(ctx, input);
    case 'draft_intro': {
      const target = personOr(ctx, input.target);
      if (!target) return bad('Unknown person id.');
      const introducer = input.introducer ? personOr(ctx, input.introducer) : null;
      const kind = ['intro_request', 'direct', 'reconnect'].includes(String(input.kind)) ? (input.kind as 'direct') : undefined;
      const facts = buildDraftFacts(ctx.index, ctx.viewerId, { target: target.id, introducer: introducer?.id, kind, goal: clean(input.goal, 160) || undefined });
      if (!facts) return bad('Cannot draft a message to that person.');
      return ok({ kind: facts.kind, to: facts.introducer?.name ?? facts.target.name, text: draftTemplate(facts) }, 'Draft ready');
    }
    case 'show_people': return showPeople(ctx, input);
    default: return bad(`Unknown tool ${name}.`);
  }
}
