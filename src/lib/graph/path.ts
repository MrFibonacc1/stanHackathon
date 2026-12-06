// Warmest and shortest paths, hop summaries and the sentences that explain them.
import { schoolGuessed } from './schools';
import type { HopSummary, PathResult, PathStep, PersonId, WebId } from '../types';
import type { GraphIndex, SearchResult, SearchState, Step, TraverseWeb } from './types';
import {
  MAX_HOPS, WEB_IDS, attrStep, hopOf, hubLinksFor, hubStrength, isWebId, memberFactor, resolveId, socialSteps, sociallyLinked,
} from './traverse';

/** Fixed cost per hop: a shorter path wins unless the longer one is clearly warmer. */
const HOP_COST = 0.35;
const stepCost = (strength: number) => HOP_COST - Math.log(Math.max(strength, 1e-6));

/**
 * Hop-layered shortest-cost search (Dijkstra over (person, hopsUsed) states, done layer by layer).
 * layers[h] holds the cheapest way to reach each person in exactly h hops, skipping any state that
 * an earlier layer already beats (fewer hops AND lower cost). Hubs are virtual nodes: for each hub
 * we take the cheapest entry in the layer and fan out once, so cost stays linear in memberships.
 *
 * reverse = true searches backwards from `origin`: states are people who can reach origin, and
 * every recorded step still points in the real direction of travel (towards origin).
 */
export function layeredSearch(
  index: GraphIndex, origin: PersonId, web: TraverseWeb,
  opts: { maxHops?: number; reverse?: boolean; blocked?: Set<PersonId> } = {},
): SearchResult {
  const maxHops = opts.maxHops ?? MAX_HOPS;
  const reverse = opts.reverse ?? false;
  const blocked = opts.blocked;
  const layers: Map<PersonId, SearchState>[] = [new Map([[origin, { cost: 0, step: null }]])];
  const bestCost = new Map<PersonId, number>([[origin, 0]]);

  for (let h = 0; h < maxHops; h++) {
    const layer = layers[h];
    const next = new Map<PersonId, SearchState>();
    const relax = (node: PersonId, cost: number, step: Step) => {
      if (blocked?.has(node)) return;
      const seen = bestCost.get(node);
      if (seen !== undefined && cost >= seen) return; // an earlier layer is at least as good
      const pending = next.get(node);
      if (!pending || cost < pending.cost) next.set(node, { cost, step });
    };

    /** Cheapest way into each hub from this layer. */
    const hubEntry = new Map<string, { cost: number; person: PersonId; current: boolean }>();
    for (const [p, state] of layer) {
      for (const s of socialSteps(index, web, p, reverse)) {
        relax(reverse ? s.from : s.to, state.cost + stepCost(s.strength), s);
      }
      for (const link of hubLinksFor(index, web, p)) {
        const cost = state.cost - Math.log(memberFactor(link.hub, link.current));
        const entry = hubEntry.get(link.hub.id);
        if (!entry || cost < entry.cost) hubEntry.set(link.hub.id, { cost, person: p, current: link.current });
      }
    }
    for (const [hubId, entry] of hubEntry) {
      const hub = index.hubs.get(hubId);
      if (!hub) continue;
      const through = entry.cost + stepCost(hubStrength(hub));
      for (const m of index.hubMembers.get(hubId) ?? []) {
        if (m.personId === entry.person) continue;
        const cost = through - Math.log(memberFactor(hub, m.current));
        const step = reverse
          ? attrStep(m.personId, entry.person, hub, m.current, entry.current)
          : attrStep(entry.person, m.personId, hub, entry.current, m.current);
        relax(m.personId, cost, step);
      }
    }

    if (next.size === 0) break;
    for (const [node, state] of next) bestCost.set(node, state.cost);
    layers.push(next);
  }
  return { origin, reverse, layers };
}

/** Forward search from the viewer, cached per viewer+web. */
export function searchFrom(index: GraphIndex, viewerId: PersonId, web: TraverseWeb): SearchResult {
  const key = `${viewerId}|${web}`;
  let found = index.cache.searches.get(key);
  if (!found) {
    found = layeredSearch(index, viewerId, web);
    index.cache.searches.set(key, found);
  }
  return found;
}

/** Steps of the recorded path between `node` (reached at `layer`) and the search origin, in travel order. */
export function traceSteps(result: SearchResult, node: PersonId, layer: number): Step[] {
  const steps: Step[] = [];
  let cur = node;
  for (let h = layer; h >= 1; h--) {
    const step = result.layers[h]?.get(cur)?.step;
    if (!step) return [];
    if (result.reverse) {
      steps.push(step);
      cur = step.to;
    } else {
      steps.unshift(step);
      cur = step.from;
    }
  }
  return steps;
}

/** The layer with the lowest cost for a node, or -1. */
export function warmestLayer(result: SearchResult, node: PersonId): number {
  let best = -1;
  let bestCost = Infinity;
  for (let h = 1; h < result.layers.length; h++) {
    const state = result.layers[h].get(node);
    if (state && state.cost < bestCost) {
      bestCost = state.cost;
      best = h;
    }
  }
  return best;
}

/** The first layer that reaches a node (fewest hops), or -1. */
export function shortestLayer(result: SearchResult, node: PersonId): number {
  for (let h = 1; h < result.layers.length; h++) if (result.layers[h].has(node)) return h;
  return -1;
}

// ---------- wording ----------

function year(since: string | undefined): string | null {
  if (!since) return null;
  const t = Date.parse(since);
  return Number.isNaN(t) ? null : String(new Date(t).getUTCFullYear());
}

function nameOf(index: GraphIndex, id: PersonId, viewerId: PersonId, sentenceStart = false): string {
  if (id === viewerId) return sentenceStart ? 'You' : 'you';
  return index.people.get(id)?.name ?? id;
}

/** Short label shown next to a step, e.g. "connected 2023" or "same company: Shopify". */
export function stepLabel(index: GraphIndex, step: Step, viewerId: PersonId): string {
  const from = nameOf(index, step.from, viewerId);
  const to = nameOf(index, step.to, viewerId);
  const involvesViewer = step.from === viewerId || step.to === viewerId;
  switch (step.via) {
    case 'li': {
      const y = year(step.since);
      return y ? `connected ${y}` : 'connected on LinkedIn';
    }
    case 'ig_mutual': return involvesViewer ? 'you follow each other' : 'follow each other';
    case 'ig_follows': return step.from === viewerId ? `you follow ${to}` : `${from} follows ${to}`;
    case 'ig_followed_by': return step.to === viewerId ? `you follow ${from}` : `${to} follows ${from}`;
    case 'attr': {
      const hub = step.hub;
      if (!hub) return 'shared background';
      if (hub.kind === 'company' && step.bothCurrent === false) return `both worked at ${hub.label}`;
      if (hub.kind === 'interest') return `shared interest: ${hub.label}`;
      if (hub.kind === 'follows') return `both follow ${hub.label}`;
      return `same ${hub.kind}: ${hub.label}`;
    }
  }
}

/** One sentence describing how solid a single step is. */
function linkSentence(index: GraphIndex, step: Step, viewerId: PersonId): string {
  const a = nameOf(index, step.from, viewerId, true);
  const b = nameOf(index, step.to, viewerId);
  const pair = `${a} and ${b}`;
  const oneWay = (follower: PersonId, followee: PersonId) => {
    const fName = nameOf(index, follower, viewerId, true);
    const tName = nameOf(index, followee, viewerId);
    const follows = follower === viewerId ? 'follow' : 'follows';
    const doesnt = followee === viewerId ? "don't" : "doesn't";
    return `${fName} ${follows} ${tName} on Instagram, but ${tName} ${doesnt} follow back.`;
  };
  switch (step.via) {
    case 'li': {
      const y = year(step.since);
      return y ? `${pair} have been connected on LinkedIn since ${y}.` : `${pair} are connected on LinkedIn.`;
    }
    case 'ig_mutual': return `${pair} follow each other on Instagram.`;
    case 'ig_follows': return oneWay(step.from, step.to);
    case 'ig_followed_by': return oneWay(step.to, step.from);
    case 'attr': {
      const kind = step.hub?.kind;
      const shared =
        kind === 'company' ? (step.bothCurrent === false ? 'have worked at the same company' : 'share an employer')
        : kind === 'school' ? (schoolGuessed(index.people, step.hub?.label, step.from, step.to) ? 'have a school in common' : 'went to the same school')
        : kind === 'degree' ? 'studied the same subject'
        : kind === 'interest' ? 'share an interest'
        : kind === 'follows' ? 'follow the same account'
        : 'work in the same field';
      // Only claim "aren't connected" when that is actually true.
      return sociallyLinked(index, step.from, step.to) ? `${pair} ${shared}.` : `${pair} ${shared} but aren't connected.`;
    }
  }
}

function brief(index: GraphIndex, id: PersonId): PathResult['people'][number] {
  const p = index.people.get(id);
  return { id, name: p?.name ?? id, company: p?.company, position: p?.position, isUploader: p?.isUploader ?? false };
}

export function notFound(web: WebId, explanation: string): PathResult {
  return { found: false, web, hops: 0, score: 0, people: [], steps: [], explanation };
}

/** Turns a verified chain of steps (starting at the viewer) into the public PathResult. */
export function buildPathResult(index: GraphIndex, viewerId: PersonId, web: WebId, steps: Step[]): PathResult {
  if (steps.length === 0) return notFound(web, 'No path found.');
  const pathSteps: PathStep[] = steps.map((s) => ({
    from: s.from, to: s.to, via: s.via, hub: s.hub, since: s.since, strength: s.strength,
    label: stepLabel(index, s, viewerId),
    confidence: s.confidence ?? 'low',
    ...(s.tie ? { tie: s.tie } : {}),
  }));
  const score = steps.reduce((acc, s) => acc * s.strength, 1);
  const people = [brief(index, steps[0].from), ...steps.map((s) => brief(index, s.to))];

  let chain = nameOf(index, steps[0].from, viewerId, true);
  for (let i = 0; i < steps.length; i++) chain += ` → ${nameOf(index, steps[i].to, viewerId)} (${pathSteps[i].label})`;
  let weakest = steps[0];
  for (const s of steps) if (s.strength < weakest.strength) weakest = s;
  const explanation = `${chain}. Weakest link: ${linkSentence(index, weakest, viewerId)}`;

  return { found: true, web, hops: steps.length, score, people, steps: pathSteps, explanation };
}

// ---------- public API ----------

function findPath(index: GraphIndex, viewerRaw: PersonId, targetRaw: PersonId, webRaw: WebId, mode: 'warmest' | 'shortest'): PathResult {
  const web: WebId = isWebId(webRaw) ? webRaw : 'all';
  const viewerId = resolveId(index, viewerRaw);
  const targetId = resolveId(index, targetRaw);
  if (!viewerId || !targetId) return notFound(web, 'That person is not in the web.');
  if (viewerId === targetId) {
    return { found: true, web, hops: 0, score: 1, people: [brief(index, viewerId)], steps: [], explanation: 'This is you.' };
  }
  const result = searchFrom(index, viewerId, web);
  const layer = mode === 'warmest' ? warmestLayer(result, targetId) : shortestLayer(result, targetId);
  const steps = layer > 0 ? traceSteps(result, targetId, layer) : [];
  if (steps.length === 0) {
    const name = index.people.get(targetId)?.name ?? targetId;
    return notFound(web, `No path to ${name} within ${MAX_HOPS} hops in this web.`);
  }
  return buildPathResult(index, viewerId, web, steps);
}

/** Warmest path: lowest total of (0.35 - ln strength) per hop, at most MAX_HOPS hops. */
export function getPath(index: GraphIndex, viewerId: PersonId, targetId: PersonId, web: WebId): PathResult {
  return findPath(index, viewerId, targetId, web, 'warmest');
}

/** Fewest hops; among equally short paths, the warmest one. */
export function getShortestPath(index: GraphIndex, viewerId: PersonId, targetId: PersonId, web: WebId): PathResult {
  return findPath(index, viewerId, targetId, web, 'shortest');
}

/**
 * Hops of the path getPath shows for this web (its warmest path), or null when there is none.
 * This is what the person panel draws, so every number it shows per web matches the route behind it.
 * It can exceed the fewest-hops distance (hopMap) when a longer route is clearly warmer; the fewest-hops
 * route is still returned separately as "shortest".
 */
export function shownHops(index: GraphIndex, viewerId: PersonId, web: TraverseWeb, targetId: PersonId): number | null {
  if (viewerId === targetId) return index.people.has(viewerId) ? 0 : null;
  const layer = warmestLayer(searchFrom(index, viewerId, web), targetId);
  return layer > 0 ? layer : null;
}

/**
 * Fewest hops by real ties only (LinkedIn, or Instagram follows on their own), or null.
 * A shared school, company, field or interest never counts. This is the number lists show as closeness.
 */
export function socialHop(index: GraphIndex, viewerId: PersonId, targetId: PersonId): number | null {
  let social: number | null = null;
  for (const web of ['direct', 'following', 'followers'] as const) {
    const h = hopOf(index, viewerId, web, targetId);
    if (h !== null && (social === null || h < social)) social = h;
  }
  return social;
}

/**
 * Hop counts for one person. Three kinds of number, never one blended figure:
 *  - perWeb[web]: hops of the path shown for that web (see shownHops), so it always agrees with `path.hops`
 *    from /api/person for the same web.
 *  - social: fewest hops through real ties only (see socialHop).
 *  - best: the web with the fewest shown hops.
 */
export function getHops(index: GraphIndex, viewerRaw: PersonId, targetRaw: PersonId): HopSummary {
  const viewerId = resolveId(index, viewerRaw);
  const targetId = resolveId(index, targetRaw);
  const perWeb: HopSummary['perWeb'] = {};
  for (const web of WEB_IDS) perWeb[web] = viewerId && targetId ? shownHops(index, viewerId, web, targetId) : null;
  const social = viewerId && targetId ? socialHop(index, viewerId, targetId) : null;

  // Ties go to the more specific web: social first, "all" last. The field web (everyone in "Software") only
  // counts when nothing else reaches them, so a shared broad field is never offered as the best way in.
  let best: HopSummary['best'] = null;
  for (const web of ['direct', 'following', 'followers', 'school', 'company', 'degree', 'interest', 'follows', 'all'] as const) {
    const h = perWeb[web];
    if (h !== null && h !== undefined && (best === null || h < best.hops)) best = { web, hops: h };
  }
  const field = perWeb.field;
  if (best === null && field !== null && field !== undefined) best = { web: 'field', hops: field };
  return { personId: targetId ?? String(targetRaw), perWeb, social, best };
}
