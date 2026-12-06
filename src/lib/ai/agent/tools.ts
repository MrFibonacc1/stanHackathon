// Tools the network agent can call. Every tool is scoped to one viewer and reads the in-memory web of people.
// Output is names, companies, titles, handles and paths only: never emails, never message content.
import type Anthropic from '@anthropic-ai/sdk';
import type { AgentPerson, PersonLite, SharedKind } from '../../api-client';
import type { FieldId, PathResult, Person, PersonId } from '../../types';
import {
  findMatches, getCompanyReach, getPath, getPerson, getShortestPath, listCompanies, nicheCloseness, rankIntroducers,
} from '../../graph';
import { isSharedKind } from '../../graph/match';
import { buildPathResult, searchFrom, shortestLayer, traceSteps } from '../../graph/path';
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

/**
 * The viewer's route to a person through real ties only (LinkedIn connections, Instagram follows): the fewest
 * hops, warmest among those. Null when there is none. `hops` equals the social distance, and the second person
 * on it is the friend to ask, so a card's hop, path and introducer always describe the same route.
 */
export function socialRoute(ctx: ToolContext, id: PersonId): PathResult | null {
  if (id === ctx.viewerId || !ctx.social.has(id)) return null;
  const search = searchFrom(ctx.index, ctx.viewerId, 'social');
  const layer = shortestLayer(search, id);
  const steps = layer > 0 ? traceSteps(search, id, layer) : [];
  return steps.length ? buildPathResult(ctx.index, ctx.viewerId, 'all', steps) : null;
}

/** First sentence of a path explanation: the chain itself, without the "Weakest link" note. */
const chainOf = (path: PathResult) => path.explanation.split('. Weakest link:')[0];

/** What the model sees about one person. `hop` and `introducer` come from the same friend route. */
function card(ctx: ToolContext, p: Person, extra: Record<string, unknown> = {}) {
  const route = socialRoute(ctx, p.id);
  const friend = route && route.hops >= 2 ? route.people[1] : undefined;
  return {
    id: p.id,
    name: p.name,
    position: p.position,
    company: p.company,
    instagram: handle(p),
    fields: p.fields.map((f) => FIELD_LABELS[f]),
    schools: hubLabels(ctx, p.id, ['school']).filter((s) => s !== p.schoolInferred).slice(0, 3),
    hop: route?.hops ?? null,
    onWeft: p.isUploader,
    ...(friend ? { introducer: { id: friend.id, name: friend.name, route: chainOf(route!) } } : {}),
    ...extra,
  };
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
      'Matches words against job title, headline, name, company (current and past), fields, schools, degrees and interests; filters narrow ' +
      'the results. Each person comes with `matched` (which word matched where) and, for partial matches, `missing` words they do not match: ' +
      'never present a partial match as a full fit. Also returns the social hop distance from the user (1 = direct contact, null = not ' +
      'reachable through friends) and, when hop >= 2, the friend on that route to ask (`introducer`). ' +
      'Use several short searches with different wording rather than one long query.',
    input_schema: obj({
      query: { type: 'string', description: 'Words to match, e.g. "game designer" or "product manager fintech". Optional if a filter is given.' },
      field: FIELD_ENUM,
      company: { type: 'string', description: 'Company name to require (current or past employer), e.g. "Shopify".' },
      current_company_only: { type: 'boolean', description: 'With company: only people who work there now.' },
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

// ---------- people search ----------

/** Where a query word matched, strongest first. Instagram handles and accounts a person follows are never searched. */
export type MatchWhere = 'job title' | 'company' | 'headline' | 'field' | 'school' | 'degree' | 'name' | 'past company' | 'interest';
const WHERE_WEIGHT: Record<MatchWhere, number> = {
  'job title': 2, company: 1.5, headline: 1, field: 1, school: 1, degree: 1, name: 1, 'past company': 0.75, interest: 0.5,
};

export const tokensOf = (s: string | undefined): string[] => (s ?? '').toLowerCase().split(/[^\p{L}\p{N}+#]+/u).filter(Boolean);

/**
 * Whole-word match with light stemming: "tech" fits "technology", "designers" fits "designer", and a word under
 * four letters must match exactly, so "ai" never fits "maintain" or "airbnb".
 */
export function wordFits(word: string, tokens: string[]): boolean {
  return tokens.some((t) =>
    t === word
    || (word.length >= 4 && t.startsWith(word))
    || (t.length >= 4 && word.startsWith(t) && word.length - t.length <= 3));
}

/** All words of `phrase` appear, in order, as consecutive tokens of `label`. */
function phraseFits(phrase: string[], label: string[]): boolean {
  if (!phrase.length || phrase.length > label.length) return false;
  for (let i = 0; i + phrase.length <= label.length; i++) {
    if (phrase.every((w, j) => label[i + j] === w)) return true;
  }
  return false;
}

export interface SearchQuery {
  words: string[];
  field?: FieldId;
  /** Company name; must match the person's own employer (current or, unless currentOnly, past), never a shared hub. */
  company?: string;
  currentCompanyOnly?: boolean;
  school?: string;
  topic?: string;
  reachableOnly?: boolean;
}

export interface SearchHit {
  p: Person;
  score: number;
  hop: number | null;
  /** Query word -> where it matched. */
  matched: Map<string, MatchWhere>;
  missing: string[];
  /** Set when a company filter was given: how the person is tied to that company. */
  companyTie?: 'current' | 'past';
}

/**
 * Everyone who fits the query. When some people match every word, only they are returned (`partial` false);
 * otherwise the people matching at least one word, with what they miss (`partial` true).
 */
export function findPeople(ctx: ToolContext, q: SearchQuery): { hits: SearchHit[]; partial: boolean } {
  const companyTokens = tokensOf(q.company);
  const schoolTokens = tokensOf(q.school);
  const topicTokens = tokensOf(q.topic);
  const hits: SearchHit[] = [];
  for (const p of ctx.index.people.values()) {
    if (p.id === ctx.viewerId) continue;
    const hop = ctx.social.get(p.id) ?? null;
    if (q.reachableOnly && hop === null) continue;
    if (q.field && !p.fields.includes(q.field)) continue;
    const hubs = ctx.index.personHubs.get(p.id) ?? [];
    const labels = (kind: string, current?: boolean) =>
      hubs.filter((l) => l.hub.kind === kind && (current === undefined || l.current === current)).map((l) => tokensOf(l.hub.label));

    const currentCompanies = [tokensOf(p.company), ...labels('company', true)].filter((t) => t.length);
    const pastCompanies = labels('company', false);
    let companyTie: SearchHit['companyTie'];
    if (companyTokens.length) {
      if (currentCompanies.some((t) => phraseFits(companyTokens, t))) companyTie = 'current';
      else if (!q.currentCompanyOnly && pastCompanies.some((t) => phraseFits(companyTokens, t))) companyTie = 'past';
      else continue;
    }
    if (schoolTokens.length && !labels('school').some((t) => phraseFits(schoolTokens, t))) continue;
    if (topicTokens.length && !labels('interest').some((t) => phraseFits(topicTokens, t))) continue;

    const matched = new Map<string, MatchWhere>();
    const missing: string[] = [];
    let score = 0;
    if (q.words.length) {
      const facets: [MatchWhere, string[][]][] = [
        ['job title', [tokensOf(p.position)]],
        ['company', currentCompanies],
        ['headline', [tokensOf(p.headline)]],
        ['field', p.fields.map((f) => tokensOf(FIELD_LABELS[f]))],
        ['school', labels('school')],
        ['degree', labels('degree')],
        ['name', [tokensOf(p.name)]],
        ['past company', pastCompanies],
        ['interest', labels('interest')],
      ];
      for (const w of q.words) {
        const where = facets.find(([, lists]) => lists.some((t) => wordFits(w, t)))?.[0];
        if (where) {
          matched.set(w, where);
          score += WHERE_WEIGHT[where];
        } else missing.push(w);
      }
      if (matched.size === 0) continue;
    }
    if (companyTie) score += companyTie === 'current' ? 1.5 : 0.75;
    score += hop === null ? 0 : hop === 1 ? 0.6 : hop === 2 ? 0.4 : 0.2;
    if (p.isUploader) score += 0.1;
    hits.push({ p, score, hop, matched, missing, companyTie });
  }
  const complete = hits.filter((h) => h.missing.length === 0);
  const partial = complete.length === 0 && hits.length > 0;
  const out = partial ? hits : complete;
  out.sort((a, b) => b.score - a.score || (a.hop ?? 9) - (b.hop ?? 9) || a.p.name.localeCompare(b.p.name) || (a.p.id < b.p.id ? -1 : 1));
  return { hits: out, partial };
}

/** Query words from free text: letters, digits and + # (c++, c#), at least two characters. */
export const wordsOf = (text: string): string[] =>
  text.toLowerCase().split(/[^\p{L}\p{N}+#]+/u).filter((w) => w.length > 1);

function searchPeople(ctx: ToolContext, input: Record<string, unknown>): ToolOutcome {
  const words = [...new Set(wordsOf(clean(input.query, 120)))];
  const field = fieldFrom(input.field);
  const company = clean(input.company, 60);
  const school = clean(input.school, 80);
  const topic = clean(input.topic, 60);
  const limit = intIn(input.limit, 1, 25, 12);
  if (!words.length && !field && !company && !school && !topic) return bad('Give a query or at least one filter.');

  const { hits, partial } = findPeople(ctx, {
    words, field, company, school, topic,
    currentCompanyOnly: input.current_company_only === true, reachableOnly: input.reachable_only === true,
  });
  const top = hits.slice(0, limit).map((h) => card(ctx, h.p, {
    ...(h.matched.size ? { matched: Object.fromEntries(h.matched) } : {}),
    ...(h.missing.length ? { missing: h.missing } : {}),
    ...(h.companyTie ? { companyTie: h.companyTie === 'current' ? 'works there now' : 'worked there before' } : {}),
  }));
  const summary = !hits.length ? 'No one matched'
    : partial ? `No full match; ${plural(hits.length, 'partial match', 'partial matches')}`
    : `Found ${plural(hits.length, 'person', 'people')}`;
  return ok({ total: hits.length, partialMatchesOnly: partial || undefined, people: top }, summary);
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

/**
 * A person card for the app. `hop`, `path` and `via` all describe one route: the friend route (real ties only)
 * when there is one, with `via` the friend on it. Without a friend route, hop is null and there is no path
 * or via, so a shared school or field is never drawn as if it were a way in.
 */
export function agentPerson(ctx: ToolContext, p: Person, why: string): AgentPerson {
  const route = socialRoute(ctx, p.id);
  if (!route) return { person: lite(p), hop: null, why };
  const via = route.hops >= 2 ? route.people[1] : undefined;
  return { person: lite(p), hop: route.hops, path: route, ...(via ? { via } : {}), why };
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
