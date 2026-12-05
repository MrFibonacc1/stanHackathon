// Shared data shaping for the simple web views (Rings, Columns): who reaches whom, how people group,
// and who matters most on each ring. Pure functions over the GraphData the explorer already loads.
import type { GraphData, GraphNode, PersonId } from '@/lib/types';
import { FIELD_LABELS } from '@/components/explorer/meta';

export interface Lite { id: PersonId; name: string; company?: string; position?: string; isUploader?: boolean }
export const lite = (n: GraphNode): Lite => ({ id: n.id, name: n.label, company: n.company, position: n.position, isUploader: n.isUploader });

export interface Group {
  key: string;
  label: string;
  kind: 'company' | 'school' | 'field' | 'other' | 'more';
  hop: number;
  people: GraphNode[];
  /** People in this bucket that are not loaded (only for the "more" bucket). */
  hidden: number;
}

export interface WebModel {
  byId: Map<string, GraphNode>;
  viewer: GraphNode | undefined;
  /** Person-to-person neighbours with link strength. */
  adj: Map<string, Map<string, number>>;
  /** For people 2+ steps away: the closest neighbour one step nearer to you. */
  via: Map<string, GraphNode>;
  /** How many people one step further each person opens (in the loaded web). */
  reach: Map<string, number>;
  /** Group key for every person (company, else school, else field). */
  groupOf: Map<string, { key: string; label: string; kind: Group['kind'] }>;
  /** People by hop (1..3), best first. */
  rings: Map<number, GraphNode[]>;
  lensRank: Map<string, number> | null;
  /** Loaded vs. known totals per hop. */
  total: (hop: number) => number;
}

const TIE_SCORE: Record<string, number> = { strong: 30, moderate: 20, weak: 10, dormant: 0 };
const ROLE_SCORE: Record<string, number> = { bridge: 40, anchor: 20, explorer: 12, dormant: 0 };

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

export function buildModel(graph: GraphData): WebModel {
  const byId = new Map<string, GraphNode>();
  for (const n of graph.nodes) byId.set(n.id, n);
  const adj = new Map<string, Map<string, number>>();
  const schoolOf = new Map<string, string>();
  const link = (a: string, b: string, s: number) => {
    let m = adj.get(a);
    if (!m) adj.set(a, (m = new Map()));
    m.set(b, Math.max(m.get(b) ?? 0, s));
  };
  for (const l of graph.links) {
    const a = byId.get(l.source);
    const b = byId.get(l.target);
    if (!a || !b) continue;
    if (a.kind === 'person' && b.kind === 'person') {
      link(a.id, b.id, l.strength);
      link(b.id, a.id, l.strength);
    } else if (a.kind === 'person' && b.kind === 'hub' && b.hubKind === 'school') schoolOf.set(a.id, b.label);
    else if (b.kind === 'person' && a.kind === 'hub' && a.hubKind === 'school') schoolOf.set(b.id, a.label);
  }

  const via = new Map<string, GraphNode>();
  const reach = new Map<string, number>();
  for (const n of graph.nodes) {
    if (n.kind !== 'person' || !n.hop || n.hop < 2) continue;
    let best: GraphNode | undefined;
    let bestScore = -1;
    for (const [id, s] of adj.get(n.id) ?? []) {
      const nb = byId.get(id);
      if (!nb || nb.hop !== n.hop - 1) continue;
      const score = s + (nb.isUploader ? 0.5 : 0) + (nb.id === graph.viewerId ? 2 : 0);
      if (score > bestScore) {
        best = nb;
        bestScore = score;
      }
    }
    if (best) {
      via.set(n.id, best);
      reach.set(best.id, (reach.get(best.id) ?? 0) + 1);
    }
  }

  const groupOf: WebModel['groupOf'] = new Map();
  for (const n of graph.nodes) {
    if (n.kind !== 'person') continue;
    const company = n.company?.trim();
    const school = schoolOf.get(n.id);
    const field = n.fields?.[0];
    if (company) groupOf.set(n.id, { key: `c:${norm(company)}`, label: company, kind: 'company' });
    else if (school) groupOf.set(n.id, { key: `s:${norm(school)}`, label: school, kind: 'school' });
    else if (field) groupOf.set(n.id, { key: `f:${field}`, label: FIELD_LABELS[field], kind: 'field' });
    else groupOf.set(n.id, { key: 'o:other', label: 'Other', kind: 'other' });
  }

  const lensRank = graph.lens ? new Map(graph.lens.ranked.map((r) => [r.id, r.rank])) : null;
  const score = (n: GraphNode): number => {
    if (lensRank) return 10000 - (lensRank.get(n.id) ?? 9000);
    const v = via.get(n.id);
    const viaStrength = v ? adj.get(n.id)?.get(v.id) ?? 0 : 0;
    return (
      (n.isUploader ? 100 : 0) +
      (ROLE_SCORE[n.role ?? ''] ?? 0) +
      (TIE_SCORE[n.tie ?? ''] ?? 0) +
      Math.min(40, (reach.get(n.id) ?? 0) / 4) +
      viaStrength * 10 +
      (v?.isUploader ? 6 : 0) +
      (n.position ? 2 : 0)
    );
  };
  const rings = new Map<number, GraphNode[]>();
  for (const n of graph.nodes) {
    if (n.kind !== 'person' || !n.hop || n.hop < 1) continue;
    const h = Math.min(3, n.hop);
    if (!rings.has(h)) rings.set(h, []);
    rings.get(h)!.push(n);
  }
  const scored = new Map<string, number>();
  for (const list of rings.values()) {
    for (const n of list) scored.set(n.id, score(n));
    list.sort((a, b) => scored.get(b.id)! - scored.get(a.id)! || a.label.localeCompare(b.label));
  }

  const reachable = graph.stats.reachable as Record<number, number>;
  const total = (hop: number) => {
    const loaded = rings.get(hop)?.length ?? 0;
    if (lensRank) return loaded;
    return Math.max(loaded, reachable[hop] ?? 0);
  };

  return { byId, viewer: byId.get(graph.viewerId), adj, via, reach, groupOf, rings, lensRank, total };
}

/**
 * Split one ring into a few faces and a few group bubbles, at most `cap` items in all.
 * `pinned` people (the selected path) are always kept as faces when they are on this ring.
 */
export function composeRing(m: WebModel, hop: number, cap: number): { faces: GraphNode[]; groups: Group[] } {
  const people = m.rings.get(hop) ?? [];
  const hiddenTotal = Math.max(0, m.total(hop) - people.length);
  if (people.length === 0) return { faces: [], groups: hiddenTotal ? [{ key: `more:${hop}`, label: 'more', kind: 'more', hop, people: [], hidden: hiddenTotal }] : [] };
  if (people.length <= cap && hiddenTotal === 0) return { faces: people.slice(0, cap), groups: [] };

  const faceCount = Math.max(1, Math.round(cap * (m.lensRank ? 0.7 : hop === 1 ? 0.5 : 0.34)));
  const faces = people.slice(0, faceCount);
  const rest = people.slice(faceCount);
  const buckets = new Map<string, Group>();
  for (const n of rest) {
    const g = m.groupOf.get(n.id)!;
    let b = buckets.get(g.key);
    if (!b) buckets.set(g.key, (b = { key: g.key, label: g.label, kind: g.kind, hop, people: [], hidden: 0 }));
    b.people.push(n);
  }
  const ordered = [...buckets.values()]
    .filter((b) => b.kind !== 'other' && b.people.length >= 2)
    .sort((a, b) => b.people.length - a.people.length || a.label.localeCompare(b.label));
  const slots = Math.max(1, cap - faces.length - 1);
  const groups = ordered.slice(0, slots);
  const used = new Set(groups.flatMap((g) => g.people.map((p) => p.id)));
  const leftover = rest.filter((n) => !used.has(n.id));
  if (leftover.length || hiddenTotal) groups.push({ key: `more:${hop}`, label: 'more', kind: 'more', hop, people: leftover, hidden: hiddenTotal });
  return { faces, groups };
}

export const groupCount = (g: Group) => g.people.length + g.hidden;
export const groupTitle = (g: Group) => (g.kind === 'more' ? `+${groupCount(g).toLocaleString()} more` : `${g.label} · ${groupCount(g).toLocaleString()}`);
export const RING_NAMES: Record<number, string> = { 1: 'Friends', 2: 'Friends of friends', 3: 'Further' };
