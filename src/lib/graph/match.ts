// "People you should meet": people who share real things with the viewer across LinkedIn and Instagram,
// ranked by what they share and boosted when a friend can introduce them. Contract: build-contract-v3.md.
//
// Shared things come only from hubs both people belong to (so they exist in both people's data):
//   school, company (both current), past_company (at least one of them left), degree, field (inferred),
//   topic / niche (an uploader's own Instagram topics and self-picked niches; LinkedIn skills are not used),
//   follows (an account both uploaders follow).
// A person's LinkedIn and Instagram identities are one person only when they uploaded both (buildIndex),
// so cross-platform sharing never links two identities we cannot tie together.
//
// score = shared * (0.6 + 0.4 * reach)
//   shared = 1 - exp(-sum(weight * specificity * 0.5^k) / 1.2), specificity = 1 / (1 + 0.5 * log10(hub size)),
//            k = how many stronger things of the same kind came before
//   reach  = warmth of the warmest path through friends (LinkedIn connections and mutual follows only):
//            sqrt(path score) at 2 hops, 0.6 * sqrt(path score) at 3 hops, 0 otherwise.
import { schoolGuessed } from './schools';
import type { MatchQuery, PersonLite, PersonMatch, SharedKind, SharedThing } from '../api-client';
import type { Hub, Person, PersonId } from '../types';
import type { GraphIndex } from './types';
import { buildPathResult, searchFrom, shortestLayer, traceSteps, warmestLayer } from './path';
import { hopMap, resolveId } from './traverse';

export const SHARED_KINDS: SharedKind[] = ['school', 'company', 'past_company', 'degree', 'field', 'topic', 'follows', 'niche'];
export const DEFAULT_MATCH_LIMIT = 20;
export const MAX_MATCH_LIMIT = 100;
/** A friend chain longer than this is not "through a friend". */
const REACH_HOPS = 3;
const MAX_SHARED_SHOWN = 6;
/** At most this many of one kind are shown, so a long list of shared follows does not crowd out the rest. */
const MAX_SHOWN_PER_KIND = 2;
/** Each further thing of the same kind counts half as much as the one before (twenty shared follows are not twenty reasons). */
const SAME_KIND_DECAY = 0.5;

const WEIGHT: Record<SharedKind, number> = {
  company: 1, school: 0.8, past_company: 0.55, degree: 0.45, niche: 0.45, topic: 0.35, follows: 0.3, field: 0.15,
};

export function isSharedKind(value: unknown): value is SharedKind {
  return typeof value === 'string' && (SHARED_KINDS as string[]).includes(value);
}

interface Found { thing: SharedThing; weight: number }
interface Candidate { id: PersonId; things: Map<string, Found> }

function lite(p: Person): PersonLite {
  return { id: p.id, name: p.name, company: p.company, position: p.position, isUploader: p.isUploader };
}

function specificity(hub: Hub): number {
  return 1 / (1 + 0.5 * Math.log10(Math.max(1, hub.size)));
}

/** The kind of shared interest, or null when either side has it only as a LinkedIn skill. */
function interestKind(index: GraphIndex, a: PersonId, b: PersonId, hubId: string): SharedKind | null {
  const sa = index.interestSources.get(a)?.get(hubId) ?? [];
  const sb = index.interestSources.get(b)?.get(hubId) ?? [];
  const own = (s: string[]) => s.includes('niche') || s.includes('topic');
  if (!own(sa) || !own(sb)) return null;
  return sa.includes('topic') && sb.includes('topic') && !(sa.includes('niche') && sb.includes('niche')) ? 'topic' : 'niche';
}

/** Already in touch: a LinkedIn connection or a mutual follow. */
function knowsDirectly(index: GraphIndex, a: PersonId, b: PersonId): boolean {
  const [x, y] = a < b ? [a, b] : [b, a];
  return index.edges.has(`li|${x}|${y}`) || (index.edges.has(`ig|${a}>${b}`) && index.edges.has(`ig|${b}>${a}`));
}

function platformsOf(p: Person): PersonMatch['platforms'] {
  const out: PersonMatch['platforms'] = [];
  if (p.keys.some((k) => k.startsWith('li:'))) out.push('linkedin');
  if (p.keys.some((k) => k.startsWith('ig:'))) out.push('instagram');
  return out;
}

function phrase(kind: SharedKind, labels: string, inferred = false): string {
  switch (kind) {
    case 'school': return inferred ? `have ties to ${labels}` : `went to ${labels}`;
    case 'company': return `work at ${labels}`;
    case 'past_company': return `have worked at ${labels}`;
    case 'degree': return `studied ${labels}`;
    case 'field': return `work in ${labels}`;
    case 'topic': return `like ${labels} on Instagram`;
    case 'niche': return `care about ${labels}`;
    case 'follows': return `follow ${labels}`;
  }
}

function reasonFor(shared: SharedThing[], hops: number | null, via: PersonLite | undefined): string {
  const [a, b] = shared;
  const what = !b ? phrase(a.kind, a.label, a.inferred)
    : a.kind === b.kind ? phrase(a.kind, `${a.label} and ${b.label}`, a.inferred || b.inferred)
    : `${phrase(a.kind, a.label, a.inferred)} and ${phrase(b.kind, b.label, b.inferred)}`;
  if (via && hops === 2) return `You both ${what}, and ${via.name} can introduce you.`;
  if (via) return `You both ${what}, and ${via.name} is the first friend on the way to them.`;
  return `You both ${what}, but no friend links you yet.`;
}

/**
 * People the viewer should meet, best first. Never the viewer, never someone they are already in touch with
 * (a LinkedIn connection or a mutual follow). Every shared thing is a hub both people belong to; every path
 * comes from the engine's own search.
 */
export function findMatches(
  index: GraphIndex, viewerRaw: PersonId, q: MatchQuery = {},
  /** Internal (lenses): a higher cap and a pre-filter applied before ranking. */
  opts: { maxLimit?: number; keep?: (id: PersonId) => boolean; scoresOnly?: boolean } = {},
): PersonMatch[] {
  const viewerId = resolveId(index, viewerRaw);
  if (!viewerId) return [];
  const viewer = index.people.get(viewerId);
  if (!viewer) return [];
  const kind = isSharedKind(q?.kind) ? q.kind : undefined;
  const limit = Math.min(opts.maxLimit ?? MAX_MATCH_LIMIT, Math.max(1, Math.floor(Number(q?.limit) || DEFAULT_MATCH_LIMIT)));

  // ---- 1. everything shared, by walking the viewer's own hubs ----
  const candidates = new Map<PersonId, Candidate>();
  const add = (other: PersonId, hub: Hub, sharedKind: SharedKind) => {
    let c = candidates.get(other);
    if (!c) candidates.set(other, (c = { id: other, things: new Map() }));
    const key = `${sharedKind}|${hub.id}`;
    const weight = WEIGHT[sharedKind] * specificity(hub);
    const prev = c.things.get(key);
    if (!prev || weight > prev.weight) c.things.set(key, { thing: { kind: sharedKind, label: hub.label, ...(sharedKind === 'school' && schoolGuessed(index.people, hub.label, viewerId, c.id) ? { inferred: true } : {}) }, weight });
  };
  for (const link of index.personHubs.get(viewerId) ?? []) {
    const hub = link.hub;
    for (const m of index.hubMembers.get(hub.id) ?? []) {
      if (m.personId === viewerId) continue;
      switch (hub.kind) {
        case 'company': add(m.personId, hub, link.current && m.current ? 'company' : 'past_company'); break;
        case 'school': case 'degree': case 'field': case 'follows': add(m.personId, hub, hub.kind); break;
        case 'interest': {
          const k = interestKind(index, viewerId, m.personId, hub.id);
          if (k) add(m.personId, hub, k);
          break;
        }
      }
    }
  }

  // ---- 2. reach through friends ----
  const dist = hopMap(index, viewerId, 'friends').dist;
  const search = searchFrom(index, viewerId, 'friends');

  const scored: { c: Candidate; shared: Found[]; score: number; hops: number | null; layer: number }[] = [];
  for (const c of candidates.values()) {
    if (knowsDirectly(index, viewerId, c.id)) continue;
    if (opts.keep && !opts.keep(c.id)) continue;
    const shared = [...c.things.values()].sort((a, b) => b.weight - a.weight || a.thing.label.localeCompare(b.thing.label));
    if (kind ? !shared.some((f) => f.thing.kind === kind) : !shared.some((f) => f.thing.kind !== 'field')) continue;
    // The warmest friend route, or the shortest one when the warmest is too long to count.
    let layer = warmestLayer(search, c.id);
    if (layer > REACH_HOPS) layer = shortestLayer(search, c.id);
    const steps = layer > 0 && layer <= REACH_HOPS ? traceSteps(search, c.id, layer) : [];
    const pathScore = steps.reduce((acc, s) => acc * s.strength, 1);
    const reach = steps.length === 2 ? Math.sqrt(pathScore) : steps.length === 3 ? 0.6 * Math.sqrt(pathScore) : 0;
    if (q?.reachableOnly && steps.length === 0) continue;
    const seen = new Map<SharedKind, number>();
    let raw = 0;
    for (const f of shared) {
      const n = seen.get(f.thing.kind) ?? 0;
      seen.set(f.thing.kind, n + 1);
      raw += f.weight * SAME_KIND_DECAY ** n;
    }
    const score = (1 - Math.exp(-raw / 1.2)) * (0.6 + 0.4 * Math.min(1, reach));
    // `hop` is the length of the path shown (so the card's number and its route agree); without one, the friend distance.
    scored.push({ c, shared, score, hops: steps.length > 0 ? steps.length : dist.get(c.id) ?? null, layer: steps.length > 0 ? layer : 0 });
  }

  const name = (id: PersonId) => index.people.get(id)?.name ?? id;
  scored.sort((a, b) => b.score - a.score || name(a.c.id).localeCompare(name(b.c.id)) || (a.c.id < b.c.id ? -1 : 1));

  // ---- 3. only the winners get full paths and sentences ----
  return scored.slice(0, limit).map(({ c, shared, score, hops, layer }) => {
    const person = index.people.get(c.id) as Person;
    if (opts.scoresOnly) return { person: lite(person), score, shared: [], hop: hops, platforms: [], reason: '' };
    const perKind = new Map<SharedKind, number>();
    const things: SharedThing[] = [];
    for (const f of shared) {
      const n = perKind.get(f.thing.kind) ?? 0;
      if (n >= MAX_SHOWN_PER_KIND || things.length >= MAX_SHARED_SHOWN) continue;
      perKind.set(f.thing.kind, n + 1);
      things.push(f.thing);
    }
    // The filtered kind is always on the card, even when stronger kinds filled it.
    if (kind && !things.some((t) => t.kind === kind)) {
      const first = shared.find((f) => f.thing.kind === kind);
      if (first) things.splice(Math.min(things.length, MAX_SHARED_SHOWN - 1), 1, first.thing);
    }
    const match: PersonMatch = {
      person: lite(person), score, shared: things, hop: hops, platforms: platformsOf(person), reason: '',
    };
    if (layer > 0) {
      const path = buildPathResult(index, viewerId, 'all', traceSteps(search, c.id, layer));
      match.path = path;
      if (path.hops >= 2) match.via = path.people[1];
    }
    match.reason = reasonFor(things, match.path?.hops ?? null, match.via);
    return match;
  });
}
