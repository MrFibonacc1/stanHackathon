// The factual skeleton of a reach roadmap: pure, no I/O, no AI. Spec: docs/plan/lenses-and-roadmap.md section 2.
// Every person, link and video in the output comes from the index or the viral niches passed in; the
// template wording only states what that data shows (who is linked to whom, how, what both share).
import { schoolGuessed } from '../graph/schools';
import type { FieldId, Person, PersonId } from '../types';
import type { PersonLite, Roadmap, RoadmapStage, RoadmapStep, RoadmapStepKind } from '../api-client';
import type { GraphIndex, Step } from '../graph/types';
import { buildPathResult, searchFrom, stepLabel, traceSteps, warmestLayer } from '../graph/path';
import { rankIntroducers } from '../graph/introducers';
import { lite } from '../graph/profile';
import { resolveId, socialSteps } from '../graph/traverse';
import { FIELD_LABELS, inferFields } from '../taxonomy';

export type Horizon = 4 | 8 | 12;
export const HORIZONS: Horizon[] = [4, 8, 12];
export const DEFAULT_HORIZON: Horizon = 8;
export const ROADMAP_LIMITS = { targetText: 200, goal: 200, id: 300 } as const;
const LADDER_DIRECT = 5;
const LADDER_MAX = 8;
const OUTSIDE_LADDER = 6;
/** Colleagues count as "linked to the target" only at companies small enough for that to mean something. */
const MAX_COLLEAGUE_HUB = 300;

export interface RoadmapInput {
  target?: PersonId;
  targetText?: string;
  goal?: string;
  horizonWeeks: Horizon;
}

/** A viral tracker niche with its current top videos (ids only matter here). */
export interface NicheVideos {
  name: string;
  label: string;
  field?: FieldId;
  videos: { id: string; title?: string; sample?: boolean }[];
}

export class RoadmapError extends Error {
  constructor(message: string, public status = 400) { super(message); this.name = 'RoadmapError'; }
}

// ---------- input ----------

const cleanText = (v: unknown, max: number): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const s = v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return s ? s.slice(0, max) : undefined;
};

/** Validates a POST /api/roadmap body (minus the viewer). Throws RoadmapError(400). */
export function parseRoadmapInput(body: Record<string, unknown>): RoadmapInput {
  const target = cleanText(body.target, ROADMAP_LIMITS.id + 1)?.toLowerCase();
  if (target && target.length > ROADMAP_LIMITS.id) throw new RoadmapError('That target id is too long.');
  const rawText = typeof body.targetText === 'string' ? body.targetText.trim() : '';
  if (rawText.length > ROADMAP_LIMITS.targetText) throw new RoadmapError(`Describe the target in under ${ROADMAP_LIMITS.targetText} characters.`);
  const rawGoal = typeof body.goal === 'string' ? body.goal.trim() : '';
  if (rawGoal.length > ROADMAP_LIMITS.goal) throw new RoadmapError(`Keep the goal under ${ROADMAP_LIMITS.goal} characters.`);
  const targetText = cleanText(rawText, ROADMAP_LIMITS.targetText);
  const goal = cleanText(rawGoal, ROADMAP_LIMITS.goal);
  if (!target && !targetText) throw new RoadmapError('Pick someone to reach, or describe them.');
  let horizonWeeks: Horizon = DEFAULT_HORIZON;
  if (body.horizonWeeks !== undefined && body.horizonWeeks !== null) {
    const h = Number(body.horizonWeeks);
    if (!HORIZONS.includes(h as Horizon)) throw new RoadmapError('horizonWeeks must be 4, 8 or 12.');
    horizonWeeks = h as Horizon;
  }
  return { ...(target ? { target } : {}), ...(targetText ? { targetText } : {}), ...(goal ? { goal } : {}), horizonWeeks };
}

// ---------- small helpers ----------

function firstName(name: string): string {
  return name.split(/\s+/)[0] || name;
}
function year(since: string | undefined): string | null {
  if (!since) return null;
  const t = Date.parse(since);
  return Number.isNaN(t) ? null : String(new Date(t).getUTCFullYear());
}
function listWords(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}
function igHandle(p: Person): string | undefined {
  return p.keys.find((k) => k.startsWith('ig:'))?.slice(3);
}
/** How sentences refer to a described (outside) target: "a fintech founder" -> "the fintech founder", "Ali Abdaal, YouTuber" -> "Ali Abdaal". */
export function describedRef(text: string): string {
  const t = text.trim();
  const article = t.match(/^(a|an)\s+(.+)$/i);
  if (article) return `the ${article[2]}`;
  if (/^(someone|somebody|anyone)\b/i.test(t)) return t;
  const head = t.split(/[,(\-–—|]/)[0].trim();
  return head || t;
}

function roleOf(p: Person): string {
  if (p.position && p.company) return `${p.position} at ${p.company}`;
  return p.position ?? p.company ?? 'in your web';
}

const STOPWORDS = new Set([
  'a', 'an', 'the', 'in', 'at', 'of', 'for', 'from', 'and', 'or', 'to', 'on', 'with', 'who', 'is', 'famous', 'well', 'known',
  'someone', 'person', 'big', 'top', 'like', 'based', 'very', 'really', 'best', 'some', 'any', 'one', 'that', 'this', 'my',
]);
/** Words that point at a field but are not in the title taxonomy. */
const EXTRA_FIELD_WORDS: Record<string, FieldId> = {
  fintech: 'finance', investor: 'finance', investing: 'finance', vc: 'finance', startup: 'founder_exec', startups: 'founder_exec',
  youtuber: 'creator_media', youtube: 'creator_media', tiktoker: 'creator_media', podcaster: 'creator_media', influencer: 'creator_media',
  ai: 'data_ai', ml: 'data_ai', designer: 'design', ux: 'design', marketer: 'marketing', engineer: 'software', developer: 'software',
  fitness: 'health', doctor: 'health',
};

function tokens(text: string): string[] {
  return text.toLowerCase().split(/[^\p{L}\p{N}+#]+/u).filter((w) => w.length > 1 && !STOPWORDS.has(w));
}
function hasPhrase(text: string, phrase: string): boolean {
  const norm = (s: string) => ` ${s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
  const p = norm(phrase);
  return p.trim().length > 0 && norm(text).includes(p);
}

/** Warmest route from the viewer through people, companies and schools (never a bare shared field). */
interface Route { steps: Step[]; score: number; hops: number }
function routeTo(index: GraphIndex, viewerId: PersonId, id: PersonId): Route | null {
  const search = searchFrom(index, viewerId, 'intro');
  const layer = warmestLayer(search, id);
  if (layer < 1) return null;
  const steps = traceSteps(search, id, layer);
  if (steps.length === 0) return null;
  return { steps, score: steps.reduce((acc, s) => acc * s.strength, 1), hops: steps.length };
}

function routePhrase(index: GraphIndex, route: Route): string {
  const first = route.steps[0];
  if (route.hops === 1) return first.via === 'attr' ? `you share a background (${stepLabel(index, first, first.from)})` : 'your direct contact';
  const via = index.people.get(route.steps[0].to)?.name ?? route.steps[0].to;
  return route.hops === 2 ? `you reach them through ${via}` : `${route.hops} steps from you, starting with ${via}`;
}

/** How `x` is linked to the target (a predicate: "<x> is connected to ..."), from a step travelled target -> x. */
function linkToTarget(step: Step, targetName: string): string {
  switch (step.via) {
    case 'li': {
      const y = year(step.since);
      return y ? `has been connected to ${targetName} on LinkedIn since ${y}` : `is connected to ${targetName} on LinkedIn`;
    }
    case 'ig_mutual': return `follows ${targetName} on Instagram and is followed back`;
    case 'ig_follows': return `is followed by ${targetName} on Instagram`;
    case 'ig_followed_by': return `follows ${targetName} on Instagram`;
    case 'attr': return step.hub ? `works with ${targetName} at ${step.hub.label}` : `shares a background with ${targetName}`;
  }
}

/** Things the viewer and the target both belong to, strongest kinds first. */
function sharedThings(index: GraphIndex, a: PersonId, b: PersonId): string[] {
  const mine = new Map((index.personHubs.get(a) ?? []).map((l) => [l.hub.id, l]));
  const order = ['company', 'school', 'degree', 'interest', 'follows', 'field'];
  const out: { kind: string; text: string }[] = [];
  for (const l of index.personHubs.get(b) ?? []) {
    const m = mine.get(l.hub.id);
    if (!m) continue;
    const h = l.hub;
    const text = h.kind === 'company' ? (l.current && m.current ? `both work at ${h.label}` : `both worked at ${h.label}`)
      : h.kind === 'school' ? (schoolGuessed(index.people, h.label, a, b) ? `both have ties to ${h.label}` : `both went to ${h.label}`)
      : h.kind === 'degree' ? `both studied ${h.label}`
      : h.kind === 'interest' ? `a shared interest in ${h.label}`
      : h.kind === 'follows' ? `both follow ${h.label}`
      : `both work in ${h.label}`;
    out.push({ kind: h.kind, text });
  }
  out.sort((x, y) => order.indexOf(x.kind) - order.indexOf(y.kind));
  return out.slice(0, 3).map((x) => x.text);
}

/** `n` weeks spread evenly over [start, end]. */
function spread(n: number, start: number, end: number): number[] {
  if (n <= 0) return [];
  if (n === 1) return [start];
  return Array.from({ length: n }, (_, i) => Math.round(start + ((end - start) * i) / (n - 1)));
}

/** Stage boundaries: 4 -> 1 | 2-3 | 4, 8 -> 1-3 | 4-6 | 7-8, 12 -> 1-4 | 5-10 | 11-12. */
export function stageWeeks(h: Horizon): [number, number][] {
  const e1 = Math.max(1, Math.round(h / 3));
  const e2 = Math.max(e1 + 1, h - Math.max(1, Math.round(h * 0.2)));
  return [[1, e1], [e1 + 1, e2], [e2 + 1, h]];
}
const weeksLabel = ([a, b]: [number, number]) => (a === b ? `Week ${a}` : `Weeks ${a}-${b}`);

// ---------- target ----------

interface ResolvedTarget {
  person?: Person;
  label: string;
  fields: FieldId[];
  company?: string;
  /** Company hub ids the target is (or would be) at. */
  companyHubs: Set<string>;
  words: string[];
}

/** Words that, right before a name, mean the text describes someone else ("works with Priya Nair", "someone like Ali Abdaal"). */
const RELATION_BEFORE = new Set(['with', 'like', 'of', 'for', 'knows', 'know', 'than', 'to', 'under', 'besides', 'beside', 'via', 'through', 'by']);
/** False when the name is only a reference point: "Priya Nair's manager", "someone who works with Priya Nair". */
function namesThem(text: string, name: string): boolean {
  const norm = (x: string) => x.toLowerCase().replace(/[’`]/g, "'");
  const t = norm(text);
  const n = norm(name).trim();
  let from = 0;
  let found = false;
  for (let at = t.indexOf(n, from); at >= 0; at = t.indexOf(n, from)) {
    from = at + 1;
    found = true;
    const after = t.slice(at + n.length);
    const before = t.slice(0, at).trim().split(/[^\p{L}\p{N}']+/u).filter(Boolean).pop() ?? '';
    if (/^'s?\b/.test(after) || RELATION_BEFORE.has(before)) continue;
    return true;
  }
  return !found; // spelled differently (punctuation): keep the plain phrase match
}

function resolveText(index: GraphIndex, viewerId: PersonId, text: string): ResolvedTarget {
  // A full name of someone in the web ("Minh Lee, designer at Wealthsimple") is that person.
  let named: Person | undefined;
  for (const p of index.people.values()) {
    if (p.id === viewerId || p.name.trim().split(/\s+/).length < 2) continue;
    if (hasPhrase(text, p.name) && namesThem(text, p.name) && (!named || p.name.length > named.name.length)) named = p;
  }
  if (named) return fromPerson(index, named);

  const words = tokens(text);
  let company: { label: string; hubId: string } | undefined;
  for (const hub of index.hubs.values()) {
    if (hub.kind !== 'company' || hub.label.length < 3 || !hasPhrase(text, hub.label)) continue;
    if (!company || hub.label.length > company.label.length) company = { label: hub.label, hubId: hub.id };
  }
  for (const [hubId, solo] of index.soloCompanies) {
    if (solo.label.length < 3 || !hasPhrase(text, solo.label)) continue;
    if (!company || solo.label.length > company.label.length) company = { label: solo.label, hubId };
  }
  const fields = new Set<FieldId>(inferFields(text, text));
  for (const w of words) if (EXTRA_FIELD_WORDS[w]) fields.add(EXTRA_FIELD_WORDS[w]);
  return {
    label: text, fields: [...fields].slice(0, 2), company: company?.label,
    companyHubs: new Set(company ? [company.hubId] : []), words,
  };
}

function fromPerson(index: GraphIndex, p: Person): ResolvedTarget {
  const companyHubs = new Set((index.personHubs.get(p.id) ?? []).filter((l) => l.hub.kind === 'company' && l.current).map((l) => l.hub.id));
  return { person: p, label: p.name, fields: p.fields.slice(), company: p.company, companyHubs, words: [] };
}

// ---------- ladder ----------

interface Rung { person: Person; why: string; hop: number | null; route: Route | null; direct: boolean; linkStep?: Step }

/** People linked to the target (socially, or as colleagues at a small company), reachable by the viewer, warmest route first. */
function directRungs(index: GraphIndex, viewerId: PersonId, target: Person): Rung[] {
  const links = new Map<PersonId, Step>();
  for (const s of socialSteps(index, 'social', target.id)) {
    const prev = links.get(s.to);
    if (!prev || s.strength > prev.strength) links.set(s.to, s);
  }
  for (const l of index.personHubs.get(target.id) ?? []) {
    if (l.hub.kind !== 'company' || !l.current || l.hub.size > MAX_COLLEAGUE_HUB) continue;
    for (const m of index.hubMembers.get(l.hub.id) ?? []) {
      if (!m.current || links.has(m.personId)) continue;
      links.set(m.personId, { from: target.id, to: m.personId, via: 'attr', hub: l.hub, strength: 0.1, bothCurrent: true, confidence: 'low' });
    }
  }
  const out: Rung[] = [];
  for (const [id, step] of links) {
    if (id === viewerId || id === target.id) continue;
    const person = index.people.get(id);
    const route = routeTo(index, viewerId, id);
    // A route that already runs through the target is no way *to* the target.
    if (!person || !route || route.steps.some((s) => s.to === target.id)) continue;
    out.push({
      person, route, hop: route.hops, direct: true, linkStep: step,
      why: `${firstName(person.name)} ${linkToTarget(step, target.name)}; ${routePhrase(index, route)}.`,
    });
  }
  // Warmth of the whole route viewer -> rung -> target.
  const warmth = (r: Rung) => (r.route as Route).score * (r.linkStep?.strength ?? 0);
  out.sort((a, b) => warmth(b) - warmth(a) || (a.hop ?? 9) - (b.hop ?? 9) || a.person.name.localeCompare(b.person.name));
  return out.slice(0, LADDER_DIRECT);
}

/** The people on the viewer's route to each direct rung: each is a step nearer that rung. */
function routeRungs(index: GraphIndex, viewerId: PersonId, direct: Rung[], taken: Set<PersonId>): Rung[] {
  const out: Rung[] = [];
  for (const r of direct) {
    const steps = r.route?.steps ?? [];
    for (let i = 1; i < steps.length; i++) {
      const id = steps[i].from;
      if (taken.has(id) || id === viewerId) continue;
      const person = index.people.get(id);
      if (!person) continue;
      taken.add(id);
      const nextName = index.people.get(steps[i].to)?.name ?? steps[i].to;
      out.push({
        person, hop: i, direct: false, route: { steps: steps.slice(0, i), hops: i, score: steps.slice(0, i).reduce((a, s) => a * s.strength, 1) },
        why: `Your way to ${r.person.name}: ${firstName(person.name)} and ${nextName} are linked (${stepLabel(index, steps[i], viewerId)}).`,
      });
    }
  }
  return out;
}

/** For a target outside the web (or with no reachable links): the closest reachable people in their company or field. */
function nearbyRungs(index: GraphIndex, viewerId: PersonId, t: ResolvedTarget, exclude: Set<PersonId>): Rung[] {
  if (t.fields.length === 0 && t.companyHubs.size === 0 && t.words.length === 0) return [];
  const scored: { rung: Rung; score: number }[] = [];
  for (const p of index.people.values()) {
    if (p.id === viewerId || exclude.has(p.id)) continue;
    const atCompany = (index.personHubs.get(p.id) ?? []).some((l) => l.hub.kind === 'company' && t.companyHubs.has(l.hub.id));
    const sharedFields = p.fields.filter((f) => t.fields.includes(f));
    const hay = `${p.position ?? ''} ${p.headline ?? ''} ${p.company ?? ''} ${p.location ?? ''}`.toLowerCase();
    const hits = t.words.filter((w) => w.length > 2 && hay.includes(w)).length;
    const relevance = (atCompany ? 3 : 0) + sharedFields.length + 0.5 * hits;
    if (relevance < 1) continue;
    const route = routeTo(index, viewerId, p.id);
    if (!route || route.steps.some((s) => exclude.has(s.to))) continue;
    const bits: string[] = [];
    if (atCompany && t.company) bits.push(`at ${t.company}`);
    if (sharedFields.length) bits.push(`in ${listWords(sharedFields.map((f) => FIELD_LABELS[f]))}`);
    const what = `${p.position ? `${p.position}` : 'Works'}${p.company && !atCompany ? ` at ${p.company}` : ''}${bits.length ? ` ${bits.join(', ')}` : ''}`;
    scored.push({
      rung: { person: p, route, hop: route.hops, direct: false, why: `${what}; ${routePhrase(index, route)}.` },
      score: relevance + 2 * Math.sqrt(route.score),
    });
  }
  scored.sort((a, b) => b.score - a.score || a.rung.person.name.localeCompare(b.rung.person.name));
  return scored.slice(0, OUTSIDE_LADDER).map((s) => s.rung);
}

// ---------- niches ----------

interface NichePick { niche: NicheVideos; exact: boolean }

const ADJACENT: Partial<Record<FieldId, FieldId[]>> = {
  design: ['product', 'software', 'marketing'], product: ['software', 'founder_exec'], founder_exec: ['finance', 'software'],
  data_ai: ['software'], marketing: ['creator_media'], sales: ['finance'], ops_people: ['finance'],
};

function pickNiche(index: GraphIndex, viewer: Person, t: ResolvedTarget, niches: NicheVideos[], text: string): NichePick | null {
  if (niches.length === 0) return null;
  const unique = (field: FieldId) => {
    const hits = niches.filter((n) => n.field === field);
    return hits.length === 1 ? hits[0] : null;
  };
  // 1. a niche named in the description or the target's own interests
  const interests = t.person ? (index.personHubs.get(t.person.id) ?? []).filter((l) => l.hub.kind === 'interest').map((l) => l.hub.label).join(' ') : '';
  const hay = `${text} ${t.person?.headline ?? ''} ${interests}`;
  const named = niches.find((n) => hasPhrase(hay, n.name) || hasPhrase(hay, n.label));
  if (named) return { niche: named, exact: true };
  // 2. the target's own field
  for (const f of t.fields) {
    const n = unique(f);
    if (n) return { niche: n, exact: true };
  }
  // 3. a neighbouring field, then the viewer's own field
  for (const f of [...t.fields.flatMap((x) => ADJACENT[x] ?? []), ...viewer.fields]) {
    const n = unique(f);
    if (n) return { niche: n, exact: false };
  }
  return null;
}

// ---------- the skeleton ----------

interface Draft { kind: RoadmapStepKind; title: string; detail: string; people?: Person[]; videoIds?: string[] }

/**
 * Builds the factual roadmap (source 'template'). Throws RoadmapError(404) for an unknown target id and
 * RoadmapError(400) when the target is the viewer.
 */
export function buildRoadmapSkeleton(index: GraphIndex, viewerRaw: PersonId, input: RoadmapInput, niches: NicheVideos[] = []): Roadmap {
  const viewerId = resolveId(index, viewerRaw);
  if (!viewerId) throw new RoadmapError('That viewer is not in the web.', 404);
  const viewer = index.people.get(viewerId) as Person;
  const h = input.horizonWeeks;

  let t: ResolvedTarget;
  if (input.target) {
    const id = resolveId(index, input.target);
    if (!id) throw new RoadmapError('That person is not in the web.', 404);
    t = fromPerson(index, index.people.get(id) as Person);
  } else {
    t = resolveText(index, viewerId, input.targetText as string);
  }
  if (t.person?.id === viewerId) throw new RoadmapError('That is you. Pick someone else to reach.');
  const target = t.person;
  const tName = target ? target.name : describedRef(t.label);
  const tShort = target ? firstName(target.name) : tName;
  const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

  // ---- distance today ----
  const route = target ? routeTo(index, viewerId, target.id) : null;
  let distance: Roadmap['distance'];
  if (route) {
    distance = { hops: route.hops, explanation: buildPathResult(index, viewerId, 'all', route.steps).explanation };
  } else if (target) {
    distance = { hops: null, explanation: `No route to ${tName} yet through people, companies or schools in the web.` };
  } else {
    const where = [t.company, ...t.fields.map((f) => FIELD_LABELS[f])].filter(Boolean);
    distance = {
      hops: null,
      explanation: `"${t.label}" is not in anyone's uploaded data, so there is no known route yet.${where.length ? ` The ladder starts with the closest people you can reach in ${listWords(where as string[])}.` : ''}`,
    };
  }

  // ---- ladder ----
  let rungs: Rung[] = [];
  if (target) {
    const direct = directRungs(index, viewerId, target);
    const taken = new Set<PersonId>([viewerId, target.id, ...direct.map((r) => r.person.id)]);
    rungs = [...direct, ...routeRungs(index, viewerId, direct, taken)];
    if (direct.length === 0) rungs = nearbyRungs(index, viewerId, t, new Set([target.id]));
  } else {
    rungs = nearbyRungs(index, viewerId, t, new Set());
  }
  // Already directly connected: no ladder to climb; the plan is to share work and message them.
  if (route && route.hops === 1 && route.steps[0].via !== 'attr') rungs = [];
  rungs = rungs.slice(0, LADDER_MAX);
  const directOnes = rungs.filter((r) => r.direct);

  // ---- shared things, introducer, niche ----
  const shared = target ? sharedThings(index, viewerId, target.id) : [];
  // A one-hop route through a shared company or school is a background, not a relationship: the viewer still needs a way in.
  const connected = !!route && route.hops === 1 && route.steps[0].via !== 'attr';
  const sharedOnly = !!route && route.hops === 1 && route.steps[0].via === 'attr';
  const introducer = target && route && !connected ? rankIntroducers(index, viewerId, target.id, 1)[0] : undefined;
  const nichePick = pickNiche(index, viewer, t, niches, input.targetText ?? '');
  const topVideos = nichePick ? nichePick.niche.videos.slice(0, 3).map((v) => v.id) : [];
  const topic = nichePick?.niche.label ?? (t.fields[0] ? FIELD_LABELS[t.fields[0]] : t.company ?? 'your field');

  // ---- content ideas ----
  const targetWorld = t.fields.length ? listWords(t.fields.map((f) => FIELD_LABELS[f])) : t.company ?? topic;
  /** "in Finance" / "at Shopify". */
  const where = t.fields.length ? `in ${targetWorld}` : t.company ? `at ${t.company}` : `in ${topic}`;
  const contentIdeas: Roadmap['contentIdeas'] = [
    {
      title: `Your point of view on ${targetWorld}`,
      // Only say where the target works when the data (or the description) says so; never guess from the viewer's field.
      why: t.fields.length || t.company
        ? `${cap(tName)} ${target ? 'works' : 'is'} ${where}. A clear, useful take there gives ${target ? tShort : 'them'} and the people around them a reason to notice you.`
        : `A clear, useful take on ${targetWorld} gives ${target ? tShort : 'them'} and the people around them a reason to notice you.`,
    },
  ];
  if (nichePick && topVideos.length) {
    contentIdeas.push({
      title: `Borrow a format from this week's top ${nichePick.niche.label} videos`,
      why: nichePick.exact
        ? `These are the highest-scoring ${nichePick.niche.label} videos in the tracker right now. Reuse the hook and pacing, with your own substance.`
        : `No tracker niche matches ${targetWorld} directly; ${nichePick.niche.label} is the closest one. Reuse the hook and pacing, with your own substance.`,
      videoIds: topVideos,
    });
  }
  contentIdeas.push({
    title: viewer.company ? `What you are building at ${viewer.company}` : 'What you are working on right now',
    why: `Shows what you bring${viewer.position ? ` as ${viewer.position}` : ''} before you ask ${tShort} for anything.`,
  });

  // ---- steps ----
  const weeks = stageWeeks(h);
  const s1: Draft[] = [];
  const s2: Draft[] = [];
  const s3: Draft[] = [];

  const closerStep = (r: Rung): Draft => {
    const first = r.route?.steps[0];
    const via = first ? index.people.get(first.to) : undefined;
    const linkNote = r.direct && r.linkStep ? `${r.person.name} ${linkToTarget(r.linkStep, tName)}.` : `${r.person.name} is ${roleOf(r.person)}.`;
    if (first?.via === 'attr' && r.route?.hops === 1) {
      return {
        kind: 'get_closer', title: `Introduce yourself to ${r.person.name}`,
        detail: `${linkNote} You are not connected yet, but you share a background (${stepLabel(index, first, viewerId)}), so mention it and ask what they are working on.`,
        people: [r.person],
      };
    }
    if (r.hop === 1 || !via || via.id === r.person.id) {
      return {
        kind: 'get_closer', title: `Catch up with ${r.person.name}`,
        detail: first && first.via !== 'li' && first.via !== 'ig_mutual'
          ? `${linkNote} You are linked on Instagram (${stepLabel(index, first, viewerId)}), so a short, genuine message about their work is a natural start.`
          : `${linkNote} You are already in touch, so ask how things are going and what they are working on.`,
        people: [r.person],
      };
    }
    return {
      kind: 'warm_intro', title: `Ask ${via.name} to introduce you to ${r.person.name}`,
      detail: `${via.name} is ${(first as Step).via === 'attr' ? 'someone you share a background with' : 'your direct contact'} (${stepLabel(index, first as Step, viewerId)}) and is on your route to ${r.person.name}. ${linkNote}`,
      people: [via, r.person],
    };
  };
  const firstTwo = (directOnes.length ? directOnes : rungs).slice(0, 2);
  for (const r of firstTwo) s1.push(closerStep(r));
  if (shared.length && target) {
    s1.push({
      kind: 'get_closer', title: `Note what you share with ${tShort}`,
      detail: `From the data: ${listWords(shared)}. Keep it ready as a genuine opener; do not overstate it.`, people: [target],
    });
  }
  if (s1.length === 0) {
    s1.push({
      kind: 'get_closer', title: `Map who around you works ${where}`,
      detail: `No one in the web links to ${tName} yet. Start by asking your closest contacts who they know ${where}.`,
    });
  }

  // Stage 2: content, a collaboration, engagement.
  s2.push({ kind: 'content', title: `Post: ${contentIdeas[0].title}`, detail: contentIdeas[0].why });
  if (contentIdeas[1]?.videoIds) {
    s2.push({ kind: 'content', title: `Post: ${contentIdeas[1].title}`, detail: contentIdeas[1].why, videoIds: contentIdeas[1].videoIds });
  }
  const collab = rungs.find((r) => r.person.isUploader || r.person.fields.some((f) => viewer.fields.includes(f) || t.fields.includes(f))) ?? rungs[0];
  if (collab) {
    const common = collab.person.fields.filter((f) => viewer.fields.includes(f) || t.fields.includes(f)).map((f) => FIELD_LABELS[f]);
    s2.push({
      kind: 'collab', title: `Make one piece together with ${collab.person.name}`,
      detail: `Pitch ${firstName(collab.person.name)} a short joint post or session${common.length ? ` on ${listWords(common)}` : ` on ${topic}`}: one idea, both audiences. ${collab.person.name} is ${roleOf(collab.person)}.`,
      people: [collab.person],
    });
  }
  const handle = target ? igHandle(target) : undefined;
  s2.push({
    kind: 'engage', title: `Engage with ${tShort}'s public posts`,
    detail: handle
      ? `Follow @${handle} on Instagram and leave a few thoughtful comments over these weeks, adding something rather than just praise.`
      : `Follow ${tName} where they post publicly and leave a few thoughtful comments over these weeks, adding something rather than just praise.`,
    ...(target ? { people: [target] } : {}),
  });

  // Stage 3: the ask.
  const goalNote = input.goal ? ` Say plainly what you are hoping for: ${input.goal.replace(/[.!?]+$/, '')}.` : '';
  if (target && route && connected) {
    s3.push({
      kind: 'reach_out', title: `Message ${tShort} directly`,
      detail: `${route.steps[0].via === 'li' || route.steps[0].via === 'ig_mutual' ? 'You are already connected' : 'You are linked on Instagram'} (${stepLabel(index, route.steps[0], viewerId)}). Send a short note linking your best piece from the last weeks.${goalNote}`,
      people: [target],
    });
  } else if (target && introducer) {
    const intro = index.people.get(introducer.introducer.id) as Person;
    s3.push({
      kind: 'engage', title: `Share your best piece with ${intro.name}`,
      detail: `Before asking for anything, send ${firstName(intro.name)} the post that did best, so they have something concrete to pass on.`, people: [intro],
    });
    s3.push({
      kind: 'reach_out', title: `Ask ${intro.name} for an intro to ${tShort}`,
      detail: `${intro.name}: ${listWords(introducer.reasons.slice(0, 2))}. Ask for a short intro and make it easy to forward.${goalNote}`,
      people: [intro, target],
    });
  } else if (directOnes[0]) {
    const r = directOnes[0];
    s3.push({
      kind: 'reach_out', title: `Ask ${r.person.name} for an intro to ${tShort}`,
      detail: `${r.person.name} ${r.linkStep ? linkToTarget(r.linkStep, tName) : 'is linked to them'}. Once you are in touch, ask for a short intro.${goalNote}`,
      people: target ? [r.person, target] : [r.person],
    });
  } else if (target && route && sharedOnly) {
    s3.push({
      kind: 'reach_out', title: `Reach out to ${tShort} directly`,
      detail: `You are not connected yet, but you share a background (${stepLabel(index, route.steps[0], viewerId)}). Mention it in a short, specific note linking the piece that did best.${goalNote}`,
      people: [target],
    });
  } else {
    const r = rungs[0];
    if (r) {
      s3.push({
        kind: 'engage', title: `Ask ${r.person.name} who to talk to`,
        detail: `${r.person.name} is the closest person you can reach ${where}. Ask who they would suggest for getting in front of ${tName}.`,
        people: [r.person],
      });
    }
    s3.push({
      kind: 'reach_out', title: `Reach out to ${tName} with your work`,
      detail: `Send a short, specific note linking the piece that did best. Nobody in the web knows them yet, so let the work do the introducing.${goalNote}`,
      ...(target ? { people: [target] } : {}),
    });
  }

  let n = 0;
  const toSteps = (drafts: Draft[], [a, b]: [number, number], isLast: boolean): RoadmapStep[] => {
    const ws = spread(drafts.length, a, b);
    if (isLast && drafts.length > 0) ws[ws.length - 1] = b; // the ask lands in the final week
    return drafts.map((d, i) => {
      const step: RoadmapStep = { id: `s${++n}`, week: Math.min(h, Math.max(1, ws[i])), kind: d.kind, title: d.title, detail: d.detail };
      if (d.people?.length) step.people = d.people.map(lite);
      if (d.videoIds?.length) step.videoIds = d.videoIds;
      return step;
    });
  };
  const stages: RoadmapStage[] = [
    { title: 'Get closer', weeks: weeksLabel(weeks[0]), goal: target ? `Warm up the people nearest ${tShort}.` : `Get to know the closest people you can reach ${where}.`, steps: toSteps(s1, weeks[0], false) },
    { title: 'Build visibility', weeks: weeksLabel(weeks[1]), goal: `Show up in ${topic} with work ${tShort} would care about.`, steps: toSteps(s2, weeks[1], false) },
    { title: 'Make the ask', weeks: weeksLabel(weeks[2]), goal: input.goal ? `Ask for the intro, through the warmest route you have, with your goal in mind: ${input.goal.replace(/[.!?]+$/, '')}.` : 'Ask for the intro, through the warmest route you have.', steps: toSteps(s3, weeks[2], true) },
  ];

  // ---- summary ----
  const ladderNames = rungs.slice(0, 2).map((r) => r.person.name);
  const today = route
    ? `${tName} is ${route.hops} step${route.hops === 1 ? '' : 's'} away today.`
    : target ? `You have no route to ${tName} yet.` : `${cap(tName)} is not in the web yet.`;
  const plan = `Over ${h} weeks: ${ladderNames.length ? `get closer to ${listWords(ladderNames)}, ` : ''}post about ${topic}, then ${introducer ? `ask ${index.people.get(introducer.introducer.id)?.name} for the intro` : connected ? 'message them directly' : directOnes[0] ? `ask ${directOnes[0].person.name} for the intro` : sharedOnly ? 'reach out to them directly' : 'reach out with your work'}.`;

  return {
    target: { ...(target ? { person: lite(target) } : {}), label: target ? target.name : t.label, fields: t.fields, ...(t.company ? { company: t.company } : {}), inWeb: !!target },
    distance,
    summary: `${today} ${plan}`,
    ladder: rungs.map((r) => {
      const first = r.route?.steps[0];
      const social = !!first && first.via !== 'attr';
      return { person: lite(r.person), why: r.why, hop: r.hop, linked: social ? 'social' as const : 'shared' as const, ...(!social && first?.hub ? { shared: first.hub.label } : {}) };
    }),
    stages,
    contentIdeas,
    source: 'template',
  };
}

/** Every person id the roadmap mentions (target, ladder, step people). */
export function roadmapPeople(r: Roadmap): Map<PersonId, PersonLite> {
  const m = new Map<PersonId, PersonLite>();
  if (r.target.person) m.set(r.target.person.id, r.target.person);
  for (const l of r.ladder) m.set(l.person.id, l.person);
  for (const s of r.stages) for (const st of s.steps) for (const p of st.people ?? []) m.set(p.id, p);
  return m;
}

/** Every video id the roadmap mentions. */
export function roadmapVideos(r: Roadmap): Set<string> {
  const v = new Set<string>();
  for (const s of r.stages) for (const st of s.steps) for (const id of st.videoIds ?? []) v.add(id);
  for (const c of r.contentIdeas) for (const id of c.videoIds ?? []) v.add(id);
  return v;
}
