// Neighbour enumeration and per-web hop distances over the full index.
import type { Edge, Hub, HubKind, PersonId, WebId } from '../types';
import type { GraphIndex, HopMap, HubLink, Step, TraverseWeb } from './types';
import { STRENGTH_CAP, tieFromStrength } from './strength';

/** Longest path we ever report. Hop maps and path searches share this limit, so they always agree. */
export const MAX_HOPS = 4;

export const WEB_IDS: WebId[] = ['direct', 'following', 'followers', 'school', 'degree', 'company', 'field', 'interest', 'follows', 'all'];
/**
 * Hub kinds the attribute webs travel through. "follows" hubs (an account two uploaders both follow) are
 * left out on purpose: the follow edges already connect those people through the account itself, and a
 * shared follow is a taste, not a way in. Matching (match.ts) reads them directly, and the dedicated
 * "follows" web shows them on their own.
 */
export const ATTRIBUTE_KINDS: HubKind[] = ['company', 'school', 'degree', 'interest', 'field'];

export function isWebId(value: unknown): value is WebId {
  return typeof value === 'string' && (WEB_IDS as string[]).includes(value);
}

/** Canonical id of a known person, or null. Accepts any alias (e.g. a merged uploader's ig: key). */
export function resolveId(index: GraphIndex, id: unknown): PersonId | null {
  if (typeof id !== 'string') return null;
  const key = id.trim();
  const canonical = index.alias.get(key) ?? index.alias.get(key.toLowerCase()) ?? key;
  if (index.people.has(canonical)) return canonical;
  const lower = canonical.toLowerCase();
  return index.people.has(lower) ? lower : null;
}

const USES_LI = new Set<TraverseWeb>(['direct', 'all', 'social', 'intro', 'friends']);
const USES_FOLLOWING = new Set<TraverseWeb>(['following', 'all', 'social', 'intro']);
const USES_FOLLOWERS = new Set<TraverseWeb>(['followers', 'all', 'social', 'intro']);

export function hubKindsFor(web: TraverseWeb): HubKind[] {
  switch (web) {
    case 'school': case 'degree': case 'company': case 'field': case 'interest': case 'follows': return [web];
    case 'all': return ATTRIBUTE_KINDS;
    case 'intro': return ['company', 'school'];
    default: return [];
  }
}

/** Hubs of a person that the given web travels through. */
export function hubLinksFor(index: GraphIndex, web: TraverseWeb, id: PersonId): HubLink[] {
  const kinds = hubKindsFor(web);
  if (kinds.length === 0) return [];
  const links = index.personHubs.get(id);
  if (!links) return [];
  if (kinds.length === ATTRIBUTE_KINDS.length && !links.some((l) => l.hub.kind === 'follows')) return links;
  return links.filter((l) => kinds.includes(l.hub.kind));
}

// ---------- strengths ----------

/** Strength of an Instagram edge travelled against the follow (followee reaching a follower). */
export function igReverseStrength(edge: Edge): number {
  // one-way: 0.15 forward ("I'm a fan") vs 0.35 reverse ("they pay attention to me"); any recency bonus carries over.
  return edge.mutual ? edge.strength : Math.min(STRENGTH_CAP, edge.strength + 0.2);
}

const ATTRIBUTE_BASE: Record<HubKind, number> = { company: 0.35, school: 0.3, degree: 0.15, interest: 0.12, field: 0.08, follows: 0.1 };
/** A former (not current) employer counts for less, per endpoint. */
const FORMER_COMPANY_FACTOR = 0.6;

export function hubBase(kind: HubKind): number {
  return ATTRIBUTE_BASE[kind];
}

/** Strength of one person -> hub -> person hop, damped by hub size. */
export function hubStrength(hub: Hub): number {
  return ATTRIBUTE_BASE[hub.kind] / (1 + Math.log10(Math.max(1, hub.size)));
}

/** Per-endpoint factor on top of hubStrength. */
export function memberFactor(hub: Hub, current: boolean): number {
  return hub.kind === 'company' && !current ? FORMER_COMPANY_FACTOR : 1;
}

export function attrStep(from: PersonId, to: PersonId, hub: Hub, fromCurrent: boolean, toCurrent: boolean): Step {
  return {
    from, to, via: 'attr', hub,
    strength: hubStrength(hub) * memberFactor(hub, fromCurrent) * memberFactor(hub, toCurrent),
    bothCurrent: fromCurrent && toCurrent,
    confidence: 'low', // a shared background, not a known relationship
  };
}

// ---------- steps ----------

/**
 * Social (non-hub) steps touching `id` in the given web.
 * Forward: every real step id -> x. Reverse: every real step x -> id.
 * `via` and `strength` always describe the real direction of travel (from -> to).
 */
export function socialSteps(index: GraphIndex, web: TraverseWeb, id: PersonId, reverse = false): Step[] {
  const steps: Step[] = [];
  const add = (other: PersonId, via: Step['via'], strength: number, edge: Edge) => {
    const since = edge.since;
    const confidence = edge.confidence;
    // Instagram strength depends on the direction of travel, so its tie does too.
    const tie = edge.layer === 'li' ? edge.tie : tieFromStrength(strength);
    steps.push(reverse
      ? { from: other, to: id, via, strength, since, confidence, tie }
      : { from: id, to: other, via, strength, since, confidence, tie });
  };
  if (USES_LI.has(web)) {
    for (const { to, edge } of index.liAdj.get(id) ?? []) add(to, 'li', edge.strength, edge);
  }
  // "friends" web: only follows returned both ways. Each mutual pair has an edge in both lists, so one list is enough.
  if (web === 'friends') {
    const list = reverse ? index.igIn.get(id) : index.igOut.get(id);
    for (const { to, edge } of list ?? []) if (edge.mutual) add(to, 'ig_mutual', edge.strength, edge);
  }
  // "following" web: travel from a follower to the account they follow.
  if (USES_FOLLOWING.has(web)) {
    const list = reverse ? index.igIn.get(id) : index.igOut.get(id);
    for (const { to, edge } of list ?? []) add(to, edge.mutual ? 'ig_mutual' : 'ig_follows', edge.strength, edge);
  }
  // "followers" web: travel from an account to someone who follows it.
  if (USES_FOLLOWERS.has(web)) {
    const list = reverse ? index.igOut.get(id) : index.igIn.get(id);
    for (const { to, edge } of list ?? []) add(to, edge.mutual ? 'ig_mutual' : 'ig_followed_by', igReverseStrength(edge), edge);
  }
  return steps;
}

/**
 * Every one-hop neighbour of `id` in a web, hubs expanded, strongest step per neighbour.
 * Cost is the sum of the person's hub sizes, so use it for one node at a time, not inside a full traversal.
 */
export function stepsFrom(index: GraphIndex, web: TraverseWeb, id: PersonId): Step[] {
  const best = new Map<PersonId, Step>();
  const offer = (s: Step) => {
    const prev = best.get(s.to);
    if (!prev || s.strength > prev.strength) best.set(s.to, s);
  };
  for (const s of socialSteps(index, web, id)) offer(s);
  for (const link of hubLinksFor(index, web, id)) {
    for (const m of index.hubMembers.get(link.hub.id) ?? []) {
      if (m.personId !== id) offer(attrStep(id, m.personId, link.hub, link.current, m.current));
    }
  }
  return [...best.values()];
}

/** True when two people have any LinkedIn or Instagram link, in either direction. */
export function sociallyLinked(index: GraphIndex, a: PersonId, b: PersonId): boolean {
  const [x, y] = a < b ? [a, b] : [b, a];
  return index.edges.has(`li|${x}|${y}`) || index.edges.has(`ig|${a}>${b}`) || index.edges.has(`ig|${b}>${a}`);
}

// ---------- hop distances ----------

/**
 * BFS from the viewer over the FULL index (never a trimmed slice), to MAX_HOPS.
 * A hub is a half-step: person -> hub -> person is one hop, and each hub is opened once,
 * so the traversal stays linear even with very large hubs.
 */
export function hopMap(index: GraphIndex, viewerId: PersonId, web: TraverseWeb): HopMap {
  const cacheKey = `${viewerId}|${web}`;
  const cached = index.cache.hops.get(cacheKey);
  if (cached) return cached;

  const dist = new Map<PersonId, number>();
  const parent = new Map<PersonId, Step>();
  const result: HopMap = { dist, parent };
  index.cache.hops.set(cacheKey, result);
  if (!index.people.has(viewerId)) return result;

  dist.set(viewerId, 0);
  const queue: PersonId[] = [viewerId];
  const openedHubs = new Set<string>();
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i];
    const d = dist.get(p) as number;
    if (d >= MAX_HOPS) continue;
    for (const s of socialSteps(index, web, p)) {
      if (dist.has(s.to)) continue;
      dist.set(s.to, d + 1);
      parent.set(s.to, s);
      queue.push(s.to);
    }
    for (const link of hubLinksFor(index, web, p)) {
      if (openedHubs.has(link.hub.id)) continue;
      openedHubs.add(link.hub.id);
      for (const m of index.hubMembers.get(link.hub.id) ?? []) {
        if (dist.has(m.personId)) continue;
        dist.set(m.personId, d + 1);
        parent.set(m.personId, attrStep(p, m.personId, link.hub, link.current, m.current));
        queue.push(m.personId);
      }
    }
  }
  return result;
}

/** Hop distance or null when unreachable within MAX_HOPS. */
export function hopOf(index: GraphIndex, viewerId: PersonId, web: TraverseWeb, id: PersonId): number | null {
  return hopMap(index, viewerId, web).dist.get(id) ?? null;
}
