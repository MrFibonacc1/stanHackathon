// The budgeted, viewer-centred slice sent to the client, and paging of one node's neighbours.
import type {
  Edge, FilterState, GraphData, GraphLink, GraphNode, Hub, HubId, Person, PersonId, WebId,
} from '../types';
import type { GraphIndex, HopMap, Step } from './types';
import { getPath, searchFrom, traceSteps, warmestLayer } from './path';
import { LENS_META, isLensId, lensLimit, rankLens } from './lenses';
import { viewerProfile } from './profile';
import type { ViewerProfile } from './profile';
import {
  hopMap, hubBase, hubKindsFor, hubLinksFor, hubStrength, igReverseStrength, isWebId, memberFactor, resolveId, stepsFrom,
} from './traverse';

export const DEFAULT_NODE_BUDGET = 1500;
/** 5,000 links for the default 1,500 nodes; scales with a custom budget. */
const LINKS_PER_NODE = 10 / 3;
const LEAF_CAP = 600;
const PER_PARENT_CAP = 150;
const HUB_CAP_ATTRIBUTE = 40;
const HUB_CAP_ALL = 24;
const CLUSTER_CAP = 60;

const numberFormat = new Intl.NumberFormat('en-US');

function emptyGraph(index: GraphIndex, viewerId: PersonId, web: WebId): GraphData {
  return {
    viewerId, web, version: index.version, nodes: [], links: [],
    stats: { totalPeople: index.people.size, reachable: { 1: 0, 2: 0, 3: 0 }, truncated: false },
  };
}

function reachableCounts(hops: HopMap): GraphData['stats']['reachable'] {
  const reachable = { 1: 0, 2: 0, 3: 0 };
  for (const d of hops.dist.values()) if (d === 1 || d === 2 || d === 3) reachable[d]++;
  return reachable;
}

function clusterLayer(web: WebId): GraphLink['layer'] {
  return web === 'direct' ? 'li' : web === 'following' || web === 'followers' ? 'ig' : 'attr';
}

function matchesSearch(p: Person, needle: string): boolean {
  const hay = `${p.name} ${p.company ?? ''} ${p.position ?? ''} ${p.headline ?? ''}`.toLowerCase();
  return needle.split(/\s+/).every((token) => hay.includes(token));
}

/** Predicate for the fields / search / hub / uploadersOnly filters. */
export function makeMatcher(
  index: GraphIndex,
  f: Pick<FilterState, 'fields' | 'search' | 'hubId' | 'uploadersOnly'>,
): (p: Person) => boolean {
  const fields = f.fields && f.fields.length > 0 ? new Set(f.fields) : null;
  const needle = f.search?.trim().toLowerCase() || null;
  const hubMembers = f.hubId ? new Set((index.hubMembers.get(f.hubId) ?? []).map((m) => m.personId)) : null;
  return (p) => {
    if (f.uploadersOnly && !p.isUploader) return false;
    if (fields && !p.fields.some((x) => fields.has(x))) return false;
    if (hubMembers && !hubMembers.has(p.id)) return false;
    if (needle && !matchesSearch(p, needle)) return false;
    return true;
  };
}

/** role / tie / confidence are filled for the viewer's direct social contacts only. */
function personNode(p: Person, hop: number | null, val: number, profile?: ViewerProfile | null): GraphNode {
  const node: GraphNode = {
    id: p.id, kind: 'person', label: p.name, hop, val,
    isUploader: p.isUploader, company: p.company, position: p.position, fields: p.fields,
    ...(p.schoolInferred ? { schoolInferred: p.schoolInferred } : {}),
  };
  const contact = profile?.byId.get(p.id);
  if (contact) {
    node.role = contact.role;
    node.tie = contact.tie;
    node.confidence = contact.confidence;
  }
  return node;
}

function hubNode(hub: Hub, hop: number | null): GraphNode {
  return { id: hub.id, kind: 'hub', label: hub.label, hop, val: 3 + Math.log2(hub.size), hubKind: hub.kind, size: hub.size };
}

function clusterNode(ownerId: PersonId, web: WebId, hiddenCount: number, ownerHop: number | null): GraphNode {
  return {
    id: `cluster:${ownerId}:${web}`, kind: 'cluster', label: `+${numberFormat.format(hiddenCount)} more`,
    hop: ownerHop === null ? null : ownerHop + 1, val: 2 + 2 * Math.log10(hiddenCount + 1), ownerId, hiddenCount,
  };
}

/** Collects links, at most one per pair and layer, up to a cap. */
class LinkSet {
  readonly links: GraphLink[] = [];
  private readonly seen = new Set<string>();
  constructor(private readonly cap: number) {}

  get full(): boolean {
    return this.links.length >= this.cap;
  }
  has(layer: string, a: string, b: string): boolean {
    return this.seen.has(a < b ? `${layer}|${a}|${b}` : `${layer}|${b}|${a}`);
  }
  /** Returns false only when the link was refused because the cap is reached. */
  add(link: GraphLink, force = false): boolean {
    const a = link.source, b = link.target;
    const key = a < b ? `${link.layer}|${a}|${b}` : `${link.layer}|${b}|${a}`;
    if (this.seen.has(key)) return true;
    if (!force && this.full) return false;
    this.seen.add(key);
    this.links.push(link);
    return true;
  }
}

function edgeLink(edge: Edge, web: WebId): GraphLink {
  if (edge.layer === 'li') {
    return { source: edge.source, target: edge.target, layer: 'li', directed: false, mutual: true, strength: edge.strength, since: edge.since, confidence: edge.confidence };
  }
  // Strength in the direction this web travels: "following" goes with the follow, everything else against it.
  const strength = web === 'following' ? edge.strength : igReverseStrength(edge);
  return { source: edge.source, target: edge.target, layer: 'ig', directed: true, mutual: edge.mutual, strength, since: edge.since, confidence: edge.confidence };
}

function spokeLink(personId: PersonId, hub: Hub, current: boolean): GraphLink {
  return { source: personId, target: hub.id, layer: 'attr', directed: false, mutual: false, strength: hubStrength(hub) * memberFactor(hub, current) };
}

/** Links that draw one traversal step: a social link, or two spokes through the hub. */
function stepLinks(index: GraphIndex, step: Step): GraphLink[] {
  if (step.via === 'attr' && step.hub) {
    const hub = step.hub;
    const currentOf = (id: PersonId) => index.personHubs.get(id)?.find((l) => l.hub === hub)?.current ?? true;
    return [spokeLink(step.from, hub, currentOf(step.from)), spokeLink(step.to, hub, currentOf(step.to))];
  }
  if (step.via === 'li') {
    return [{ source: step.from, target: step.to, layer: 'li', directed: false, mutual: true, strength: step.strength, since: step.since, confidence: step.confidence }];
  }
  // Instagram links always point follower -> followee.
  const [follower, followee] = step.via === 'ig_followed_by' ? [step.to, step.from] : [step.from, step.to];
  return [{ source: follower, target: followee, layer: 'ig', directed: true, mutual: step.via === 'ig_mutual', strength: step.strength, since: step.since, confidence: step.confidence }];
}

/** Social edges of a person that the web draws. */
function drawnEdges(index: GraphIndex, web: WebId, id: PersonId): { to: PersonId; edge: Edge }[] {
  const out: { to: PersonId; edge: Edge }[] = [];
  if (web === 'direct' || web === 'all') out.push(...(index.liAdj.get(id) ?? []));
  if (web === 'following' || web === 'followers' || web === 'all') {
    out.push(...(index.igOut.get(id) ?? []), ...(index.igIn.get(id) ?? []));
  }
  return out;
}

export function getGraphFor(index: GraphIndex, viewerRaw: PersonId, filtersRaw: FilterState): GraphData {
  const filters: Partial<FilterState> = filtersRaw ?? {};
  const web: WebId = isWebId(filters.web) ? filters.web : 'all';
  const viewerId = resolveId(index, viewerRaw);
  if (!viewerId) return emptyGraph(index, String(viewerRaw ?? ''), web);
  const viewer = index.people.get(viewerId) as Person;
  if (isLensId(filters.lens)) return lensGraph(index, viewerId, web, filters);

  const maxHops = Math.min(3, Math.max(1, Math.floor(Number(filters.maxHops) || 2)));
  const budget = Math.max(8, Math.floor(Number(filters.nodeBudget) || DEFAULT_NODE_BUDGET));
  const linkBudget = Math.max(16, Math.round(budget * LINKS_PER_NODE));
  const minStrength = Number(filters.minStrength) || 0;

  const hops = hopMap(index, viewerId, web);
  const profile = viewerProfile(index, viewerId);
  const hubKinds = hubKindsFor(web);
  const rendersHubs = hubKinds.length > 0;
  const hubCap = !rendersHubs ? 0 : web === 'all' ? HUB_CAP_ALL : HUB_CAP_ATTRIBUTE;
  const hubReserve = Math.min(hubCap, Math.floor(budget * 0.1));
  const clusterReserve = Math.min(CLUSTER_CAP, Math.max(1, Math.floor(budget * 0.05)));
  /** Room for people + hubs; the rest is kept for cluster nodes. */
  const limit = budget - clusterReserve;

  const matches = makeMatcher(index, filters);
  const viewerFields = new Set(viewer.fields);
  const relevanceCache = new Map<PersonId, number>();
  /** strength of the step that reaches them + 0.5 if they share a field with the viewer. */
  const relevance = (id: PersonId): number => {
    let r = relevanceCache.get(id);
    if (r === undefined) {
      const p = index.people.get(id);
      r = (hops.parent.get(id)?.strength ?? 0) + (p && p.fields.some((f) => viewerFields.has(f)) ? 0.5 : 0);
      relevanceCache.set(id, r);
    }
    return r;
  };

  // Everyone in range who passes the filters.
  const candidates: PersonId[] = [];
  for (const [id, d] of hops.dist) {
    if (d < 1 || d > maxHops) continue;
    const p = index.people.get(id);
    if (p && matches(p)) candidates.push(id);
  }
  const hopOf = (id: PersonId) => hops.dist.get(id) ?? null;

  // ---- selection ----
  const selected = new Set<PersonId>([viewerId]);
  const requiredHubs = new Set<HubId>();
  const used = () => selected.size + Math.max(requiredHubs.size, hubReserve);

  /**
   * Selects a person together with the chain of BFS parents (and hubs) that connects them to the
   * viewer, so nothing is ever drawn floating. Returns false when the budget cannot fit the chain.
   */
  const select = (id: PersonId): boolean => {
    if (selected.has(id)) return true;
    const chain: PersonId[] = [];
    const chainHubs: HubId[] = [];
    let cur: PersonId | undefined = id;
    while (cur !== undefined && !selected.has(cur)) {
      chain.push(cur);
      const step = hops.parent.get(cur);
      if (!step) return false; // not connected to the viewer in this web
      if (step.hub && !requiredHubs.has(step.hub.id) && !chainHubs.includes(step.hub.id)) chainHubs.push(step.hub.id);
      cur = step.from;
    }
    const hubsAfter = Math.max(requiredHubs.size + chainHubs.length, hubReserve);
    if (selected.size + chain.length + hubsAfter > limit) return false;
    for (const c of chain) selected.add(c);
    for (const h of chainHubs) requiredHubs.add(h);
    return true;
  };
  const room = () => used() < limit;

  // 1. Focus person and the path to them: always shown, whatever the filters or budget say.
  const pathSteps: Step[] = [];
  const focusId = filters.focusId ? resolveId(index, filters.focusId) : null;
  if (focusId && focusId !== viewerId) {
    const path = getPath(index, viewerId, focusId, web);
    if (path.found) {
      for (const s of path.steps) {
        pathSteps.push({ from: s.from, to: s.to, via: s.via, strength: s.strength, since: s.since, hub: s.hub, confidence: s.confidence, tie: s.tie });
        selected.add(s.from);
        selected.add(s.to);
        if (s.hub && rendersHubs) requiredHubs.add(s.hub.id);
      }
    } else {
      selected.add(focusId); // unreachable in this web: shown on its own, hop null
    }
  }

  // 2. Uploaders in range, nearest first.
  const byHopThenRelevance = (a: PersonId, b: PersonId) =>
    (hopOf(a) as number) - (hopOf(b) as number) || relevance(b) - relevance(a) || (a < b ? -1 : 1);
  for (const id of candidates.filter((c) => index.people.get(c)?.isUploader).sort(byHopThenRelevance)) {
    if (!room()) break;
    select(id);
  }

  // 3. Bridges: people linked to two or more already-selected nodes carry the 2nd/3rd-degree structure.
  const bridgeCount = new Map<PersonId, number>();
  if (web === 'direct' || web === 'following' || web === 'followers' || web === 'all') {
    const lastCountedFor = new Map<PersonId, PersonId>();
    for (const s of selected) {
      for (const { to } of drawnEdges(index, web, s)) {
        if (lastCountedFor.get(to) === s) continue; // a mutual follow appears twice
        lastCountedFor.set(to, s);
        bridgeCount.set(to, (bridgeCount.get(to) ?? 0) + 1);
      }
    }
    const bridges = candidates
      .filter((c) => !selected.has(c) && (bridgeCount.get(c) ?? 0) >= 2)
      .sort((a, b) => (bridgeCount.get(b) as number) - (bridgeCount.get(a) as number) || byHopThenRelevance(a, b));
    const bridgeLimit = selected.size + Math.floor(limit * 0.5);
    for (const id of bridges) {
      if (!room() || selected.size >= bridgeLimit) break;
      select(id);
    }
  }

  // 5-6. First-degree leaves by relevance, then 2nd and 3rd degree with a cap per parent.
  const byRing: PersonId[][] = [[], [], [], []];
  for (const c of candidates) if (!selected.has(c)) byRing[hopOf(c) as number].push(c);
  const byRelevance = (a: PersonId, b: PersonId) => relevance(b) - relevance(a) || (a < b ? -1 : 1);
  const leftovers: PersonId[] = [];

  byRing[1].sort(byRelevance);
  const leafCap = Math.min(LEAF_CAP, Math.floor(limit * 0.4));
  let leaves = 0;
  for (const id of byRing[1]) {
    if (leaves < leafCap && room() && select(id)) leaves++;
    else leftovers.push(id);
  }
  for (const ring of [2, 3]) {
    const perParent = new Map<PersonId, number>();
    byRing[ring].sort((a, b) => (bridgeCount.get(b) ?? 0) - (bridgeCount.get(a) ?? 0) || byRelevance(a, b));
    for (const id of byRing[ring]) {
      const parentId = hops.parent.get(id)?.from ?? viewerId;
      const count = perParent.get(parentId) ?? 0;
      if (count < PER_PARENT_CAP && room() && select(id)) perParent.set(parentId, count + 1);
      else leftovers.push(id);
    }
  }
  // The caps above set priority only: any room still left is filled, nearest ring first.
  for (const id of leftovers) {
    if (!room()) break;
    select(id);
  }

  // 7. Everything dropped collapses into one cluster per nearest shown ancestor.
  const hidden = new Map<PersonId, number>();
  let droppedCount = 0;
  for (const c of candidates) {
    if (selected.has(c)) continue;
    droppedCount++;
    let owner: PersonId = viewerId;
    let cur = hops.parent.get(c)?.from;
    for (let guard = 0; cur !== undefined && guard < 8; guard++) {
      if (selected.has(cur)) {
        owner = cur;
        break;
      }
      cur = hops.parent.get(cur)?.from;
    }
    hidden.set(owner, (hidden.get(owner) ?? 0) + 1);
  }
  const clusters = [...hidden.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, clusterReserve);

  // 4. Hubs: the ones the tree runs through, then the ones joining the most shown people.
  const shownHubs = new Set<HubId>(requiredHubs);
  if (rendersHubs) {
    const shownMembers = new Map<HubId, number>();
    for (const id of selected) {
      for (const link of hubLinksFor(index, web, id)) shownMembers.set(link.hub.id, (shownMembers.get(link.hub.id) ?? 0) + 1);
    }
    const optional = [...shownMembers.entries()]
      .filter(([hubId, count]) => count >= 2 && !shownHubs.has(hubId))
      .map(([hubId, count]) => {
        const hub = index.hubs.get(hubId) as Hub;
        return { hubId, score: hubId === filters.hubId ? Infinity : count * hubBase(hub.kind) };
      })
      .sort((a, b) => b.score - a.score || (a.hubId < b.hubId ? -1 : 1));
    const slots = Math.min(hubCap - shownHubs.size, budget - selected.size - shownHubs.size - clusters.length);
    for (const { hubId } of optional.slice(0, Math.max(0, slots))) shownHubs.add(hubId);
  }

  // ---- nodes ----
  const nodes: GraphNode[] = [];
  const hubHop = new Map<HubId, number>();
  for (const id of selected) {
    const p = index.people.get(id) as Person;
    const hop = hopOf(id);
    const val = id === viewerId ? 12 : p.isUploader ? 8 : (bridgeCount.get(id) ?? 0) >= 2 ? 4 : 2;
    nodes.push(personNode(p, hop, val, profile));
    if (rendersHubs && hop !== null) {
      for (const link of hubLinksFor(index, web, id)) {
        if (!shownHubs.has(link.hub.id)) continue;
        const prev = hubHop.get(link.hub.id);
        if (prev === undefined || hop < prev) hubHop.set(link.hub.id, hop);
      }
    }
  }
  for (const hubId of shownHubs) {
    const hub = index.hubs.get(hubId);
    if (hub) nodes.push(hubNode(hub, hubHop.get(hubId) ?? null)); // a hub sits half a step beyond its nearest member
  }
  for (const [ownerId, count] of clusters) nodes.push(clusterNode(ownerId, web, count, hopOf(ownerId)));

  // ---- links: path first, then the tree that keeps everything attached, then the rest by strength ----
  const linkSet = new LinkSet(linkBudget);
  for (const step of pathSteps) {
    if (step.via === 'attr' && !(step.hub && shownHubs.has(step.hub.id))) continue;
    for (const l of stepLinks(index, step)) linkSet.add(l, true);
  }
  for (const id of selected) {
    const step = hops.parent.get(id);
    if (!step || !selected.has(step.from)) continue;
    if (step.via === 'attr' && !(step.hub && shownHubs.has(step.hub.id))) continue;
    for (const l of stepLinks(index, step)) linkSet.add(l, true);
  }
  for (const [ownerId] of clusters) {
    linkSet.add({ source: ownerId, target: `cluster:${ownerId}:${web}`, layer: clusterLayer(web), directed: false, mutual: false, strength: 0.1 }, true);
  }
  const extra: GraphLink[] = [];
  for (const id of selected) {
    for (const { to, edge } of drawnEdges(index, web, id)) {
      if (id > to || !selected.has(to)) continue; // each pair once
      // A mutual follow is two stored edges; draw it once.
      if (edge.layer === 'ig' && edge.mutual && edge.source > edge.target) continue;
      extra.push(edgeLink(edge, web));
    }
    for (const link of hubLinksFor(index, web, id)) {
      if (shownHubs.has(link.hub.id)) extra.push(spokeLink(id, link.hub, link.current));
    }
  }
  extra.sort((a, b) => b.strength - a.strength);
  let linksDropped = false;
  for (const l of extra) {
    if (l.strength < minStrength && !linkSet.has(l.layer, l.source, l.target)) continue;
    if (!linkSet.add(l)) linksDropped = true;
  }
  // An optional hub whose spokes all fell to the link cap would float on its own: leave it out.
  const linked = new Set<string>();
  for (const l of linkSet.links) linked.add(l.target);
  const shownNodes = nodes.filter((n) => n.kind !== 'hub' || linked.has(n.id));

  return {
    viewerId, web, version: index.version, nodes: shownNodes, links: linkSet.links,
    stats: { totalPeople: index.people.size, reachable: reachableCounts(hops), truncated: droppedCount > 0 || linksDropped || shownNodes.length < nodes.length },
  };
}

/**
 * A lens slice: the viewer, the top `lensLimit` ranked people, and only the people (and hubs) on each
 * ranked person's real warmest path in the active web. No clusters, no other leaves. maxHops and the node
 * budget do not apply: the lens decides who is shown. Links are the path steps plus every real social
 * link (and hub spoke) between people already on screen.
 */
function lensGraph(index: GraphIndex, viewerId: PersonId, web: WebId, filters: Partial<FilterState>): GraphData {
  const lens = filters.lens as NonNullable<FilterState['lens']>;
  const limit = lensLimit(filters.lensLimit);
  const hops = hopMap(index, viewerId, web);
  const profile = viewerProfile(index, viewerId);
  const search = searchFrom(index, viewerId, web);
  const all = rankLens(index, viewerId, lens, filters);
  const rendersHubs = hubKindsFor(web).length > 0;

  const selected = new Set<PersonId>([viewerId]);
  const hubIds = new Set<HubId>();
  const steps: Step[] = [];
  const ranked: typeof all = [];
  // "One intro away" on the combined web names a social introducer ("Ask Priya"): draw that very route
  // (viewer -> introducer -> person, both real social steps the web contains), not a cheaper hub hop.
  const introRoute = (id: PersonId): Step[] | null => {
    if (lens !== 'one_intro' || web !== 'all') return null;
    const sd = profile?.second.get(id);
    return sd ? [sd.first, sd.onward] : null;
  };
  const addPath = (id: PersonId, ranked = false): boolean => {
    const layer = warmestLayer(search, id);
    const path = (ranked ? introRoute(id) : null) ?? (layer > 0 ? traceSteps(search, id, layer) : []);
    if (path.length === 0) return false;
    for (const s of path) {
      steps.push(s);
      selected.add(s.from);
      selected.add(s.to);
      if (s.hub && rendersHubs) hubIds.add(s.hub.id);
    }
    return true;
  };
  for (const r of all) {
    if (ranked.length >= limit) break;
    if (addPath(r.id, true)) ranked.push({ ...r, rank: ranked.length + 1 });
  }
  const focusId = filters.focusId ? resolveId(index, filters.focusId) : null;
  if (focusId && focusId !== viewerId && !selected.has(focusId) && !addPath(focusId)) selected.add(focusId);

  const rankedIds = new Set(ranked.map((r) => r.id));
  const hopOf = (id: PersonId) => hops.dist.get(id) ?? null;
  const nodes: GraphNode[] = [];
  for (const id of selected) {
    const p = index.people.get(id) as Person;
    const val = id === viewerId ? 12 : rankedIds.has(id) ? (p.isUploader ? 8 : 5) : 2;
    nodes.push(personNode(p, hopOf(id), val, profile));
  }
  const hubHop = new Map<HubId, number>();
  for (const s of steps) {
    if (!s.hub || !hubIds.has(s.hub.id)) continue;
    const h = hopOf(s.from);
    if (h !== null && (hubHop.get(s.hub.id) === undefined || h < (hubHop.get(s.hub.id) as number))) hubHop.set(s.hub.id, h);
  }
  for (const hubId of hubIds) {
    const hub = index.hubs.get(hubId);
    if (hub) nodes.push(hubNode(hub, hubHop.get(hubId) ?? null));
  }

  const linkSet = new LinkSet(Math.max(16, Math.round((selected.size + hubIds.size) * LINKS_PER_NODE * 1.5)));
  for (const s of steps) {
    if (s.via === 'attr' && !(s.hub && hubIds.has(s.hub.id))) continue;
    for (const l of stepLinks(index, s)) linkSet.add(l, true);
  }
  const extra: GraphLink[] = [];
  for (const id of selected) {
    for (const { to, edge } of drawnEdges(index, web, id)) {
      if (id > to || !selected.has(to)) continue;
      if (edge.layer === 'ig' && edge.mutual && edge.source > edge.target) continue;
      extra.push(edgeLink(edge, web));
    }
    for (const link of hubLinksFor(index, web, id)) {
      if (hubIds.has(link.hub.id)) extra.push(spokeLink(id, link.hub, link.current));
    }
  }
  extra.sort((a, b) => b.strength - a.strength);
  let linksDropped = false;
  for (const l of extra) if (!linkSet.add(l)) linksDropped = true;

  return {
    viewerId, web, version: index.version, nodes, links: linkSet.links,
    stats: { totalPeople: index.people.size, reachable: reachableCounts(hops), truncated: all.length > ranked.length || linksDropped },
    lens: { id: lens, label: LENS_META[lens].label, ranked },
  };
}

/** "cluster:<ownerId>:<web>" -> owner id. Owner ids contain ":" themselves, so split from the right. */
function clusterOwner(nodeId: string): string | null {
  if (!nodeId.startsWith('cluster:')) return null;
  const rest = nodeId.slice('cluster:'.length);
  const cut = rest.lastIndexOf(':');
  return cut > 0 ? rest.slice(0, cut) : rest;
}

/**
 * One page of a node's neighbours in a web.
 *  - person id: their one-hop neighbours, most relevant first.
 *  - hub id: its members, nearest to the viewer first.
 *  - cluster id: the owner's neighbours that hang off the owner in the viewer's hop tree (the people a
 *    cluster stands for), LEAST relevant first, because the most relevant ones are already on screen.
 * stats.truncated is true while more pages remain.
 */
export function expand(
  index: GraphIndex, viewerRaw: PersonId, nodeId: string, webRaw: WebId, offset = 0, limit = 200,
): GraphData {
  const web: WebId = isWebId(webRaw) ? webRaw : 'all';
  const viewerId = resolveId(index, viewerRaw);
  if (!viewerId || typeof nodeId !== 'string') return emptyGraph(index, String(viewerRaw ?? ''), web);
  const graph = emptyGraph(index, viewerId, web);
  const hops = hopMap(index, viewerId, web);
  const profile = viewerProfile(index, viewerId);
  graph.stats.reachable = reachableCounts(hops);
  const start = Math.max(0, Math.floor(Number(offset) || 0));
  const size = Math.min(1000, Math.max(1, Math.floor(Number(limit) || 200)));
  const hopOf = (id: PersonId) => hops.dist.get(id) ?? null;
  const viewerFields = new Set(index.people.get(viewerId)?.fields ?? []);
  const sharesField = (p: Person | undefined) => (p && p.fields.some((f) => viewerFields.has(f)) ? 0.5 : 0);
  const valOf = (p: Person) => (p.id === viewerId ? 12 : p.isUploader ? 8 : 2);
  const links = new LinkSet(Infinity);
  const nodeIds = new Set<string>();
  const addNode = (n: GraphNode) => {
    if (nodeIds.has(n.id)) return;
    nodeIds.add(n.id);
    graph.nodes.push(n);
  };

  // A hub: page through its members.
  const hub = index.hubs.get(nodeId);
  if (hub) {
    const members = [...(index.hubMembers.get(hub.id) ?? [])].sort((a, b) => {
      const ha = hopOf(a.personId) ?? 99, hb = hopOf(b.personId) ?? 99;
      return ha - hb || (a.personId < b.personId ? -1 : 1);
    });
    let nearest: number | null = null;
    for (const m of members.slice(start, start + size)) {
      const p = index.people.get(m.personId);
      if (!p) continue;
      const hop = hopOf(p.id);
      if (hop !== null && (nearest === null || hop < nearest)) nearest = hop;
      addNode(personNode(p, hop, valOf(p), profile));
      links.add(spokeLink(p.id, hub, m.current));
    }
    graph.nodes.unshift(hubNode(hub, nearest));
    graph.links = links.links;
    graph.stats.truncated = start + size < members.length;
    return graph;
  }

  // A person, or a cluster standing in for a person's hidden neighbours.
  const clusterOf = clusterOwner(nodeId);
  const ownerId = resolveId(index, clusterOf ?? nodeId);
  const owner = ownerId ? index.people.get(ownerId) : undefined;
  if (!ownerId || !owner) return graph;

  let steps = stepsFrom(index, web, ownerId);
  const score = (s: Step) => s.strength + sharesField(index.people.get(s.to));
  if (clusterOf !== null) {
    steps = steps.filter((s) => hops.parent.get(s.to)?.from === ownerId);
    steps.sort((a, b) => score(a) - score(b) || (a.to < b.to ? -1 : 1));
  } else {
    steps.sort((a, b) => score(b) - score(a) || (a.to < b.to ? -1 : 1));
  }

  addNode(personNode(owner, hopOf(ownerId), valOf(owner), profile));
  for (const step of steps.slice(start, start + size)) {
    const p = index.people.get(step.to);
    if (!p) continue;
    addNode(personNode(p, hopOf(p.id), valOf(p), profile));
    if (step.hub) addNode(hubNode(step.hub, hopOf(ownerId)));
    for (const l of stepLinks(index, step)) links.add(l);
  }
  graph.links = links.links;
  graph.stats.truncated = start + size < steps.length;
  return graph;
}

/**
 * A small web of chosen people: the viewer, each person, and the friends on the way to them (real ties only:
 * LinkedIn connections and Instagram follows). People with no route are drawn on their own (hop null).
 */
export function graphOfPeople(index: GraphIndex, viewerRaw: PersonId, ids: PersonId[]): GraphData {
  const viewerId = resolveId(index, viewerRaw);
  if (!viewerId) return emptyGraph(index, String(viewerRaw ?? ''), 'all');
  const hops = hopMap(index, viewerId, 'social');
  const profile = viewerProfile(index, viewerId);
  const shown = new Map<PersonId, GraphNode>();
  const links: GraphLink[] = [];
  const seenLinks = new Set<string>();
  const add = (id: PersonId, val: number) => {
    const p = index.people.get(id);
    if (p && !shown.has(id)) shown.set(id, personNode(p, hops.dist.get(id) ?? null, val, profile));
  };
  add(viewerId, 8);
  for (const raw of ids.slice(0, 200)) {
    const id = resolveId(index, raw);
    if (!id || id === viewerId) continue;
    add(id, 5);
    let cur: PersonId | undefined = id;
    for (let guard = 0; cur !== undefined && cur !== viewerId && guard < 6; guard++) {
      const step = hops.parent.get(cur);
      if (!step) break;
      add(step.from, 3);
      for (const l of stepLinks(index, step)) {
        const key = `${l.source}|${l.target}|${l.layer}`;
        if (!seenLinks.has(key)) { seenLinks.add(key); links.push(l); }
      }
      cur = step.from;
    }
  }
  const reachable = { 1: 0, 2: 0, 3: 0 };
  for (const n of shown.values()) if (n.hop === 1 || n.hop === 2 || n.hop === 3) reachable[n.hop]++;
  return { viewerId, web: 'all', version: index.version, nodes: [...shown.values()], links, stats: { totalPeople: index.people.size, reachable, truncated: ids.length > 200 } };
}
