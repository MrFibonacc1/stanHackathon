// Pure helpers shared by the 3D (three.js) and 2D (canvas) renderers of the web: node sizing, the
// hop-shell layout, colours and which nodes stay lit or get a label. No DOM, no three.js.
import type { GraphData, GraphNode } from '@/lib/types';
import { hopColor, linkLayer, withAlpha, type LayerKey, type ThemePalette } from './palette';

export const SHELL = 150;
export const REL_SIZE = 3.2;
export const EMPTY_IDS: string[] = [];

/** Above this many nodes the explorer prefers 2D and the 3D view trims its extras. */
export const LARGE_WEB = 800;

/** Fields both renderers add to a node. */
export interface SimFields {
  __deg: number;
  /** True for the viewer (hubs the viewer belongs to also report hop 0, so hop alone is not enough). */
  __you?: boolean;
  /** Target distance from the centre: the hop shell this node sits on. */
  __r: number;
}
export type BaseNode = GraphNode & SimFields & { x?: number; y?: number };

export function hash01(str: string, salt: number): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

export function shellRadius(n: Pick<GraphNode, 'kind' | 'hop'>, you: boolean, shell: number): number {
  if (you) return 0;
  if (n.hop === null || n.hop === undefined) return n.kind === 'hub' ? 1.5 * shell : 3.6 * shell;
  // A hub reports the hop of its closest member; it floats just outside that shell so it reads as
  // "something these people share" rather than as a person.
  if (n.kind === 'hub') return (Math.min(n.hop, 3) + 0.55) * shell;
  return Math.max(1, Math.min(n.hop, 4)) * shell;
}

export function hubRadius(n: GraphNode): number {
  return Math.min(16, 5 + Math.sqrt(n.size ?? 4) * 0.9);
}
export function clusterRadius(n: GraphNode): number {
  return Math.max(10, Math.min(24, 6 + Math.log10((n.hiddenCount ?? 10) + 1) * 5));
}
export function personVal(n: BaseNode): number {
  const v = n.val > 0 ? n.val : 1 + 1.5 * Math.sqrt(n.__deg);
  return Math.max(1, Math.min(12, v));
}
export function nodeRadius(n: BaseNode, relSize: number): number {
  if (n.__you) return 13;
  if (n.kind === 'hub') return hubRadius(n);
  if (n.kind === 'cluster') return clusterRadius(n);
  return Math.cbrt(personVal(n)) * relSize;
}

export const endId = (e: string | { id: string }): string => (typeof e === 'object' ? e.id : e);

export interface LinkSpec {
  source: string;
  target: string;
  layerKey: LayerKey;
  strength: number;
}

/** Deduplicated links with their colour layer, and each node's neighbours. */
export function buildLinks(data: GraphData, incoming: Map<string, GraphNode>): { links: LinkSpec[]; neighbours: Map<string, Set<string>> } {
  const neighbours = new Map<string, Set<string>>();
  const links: LinkSpec[] = [];
  const seen = new Set<string>();
  for (const l of data.links) {
    const s = incoming.get(l.source);
    const t = incoming.get(l.target);
    if (!s || !t || s === t) continue;
    const key = l.source < l.target ? `${l.source}|${l.target}|${l.layer}` : `${l.target}|${l.source}|${l.layer}`;
    if (seen.has(key)) continue;
    seen.add(key);
    links.push({ source: l.source, target: l.target, strength: l.strength, layerKey: linkLayer(l, data.web, s, t) });
    let a = neighbours.get(l.source);
    if (!a) neighbours.set(l.source, (a = new Set()));
    let b = neighbours.get(l.target);
    if (!b) neighbours.set(l.target, (b = new Set()));
    a.add(l.target);
    b.add(l.source);
  }
  return { links, neighbours };
}

/** Denser webs get wider shells and smaller nodes so the centre never clogs. */
export function crowding(data: GraphData): { shell: number; relSize: number; people: number } {
  const perHop = [0, 0, 0, 0];
  let people = 0;
  for (const n of data.nodes) {
    if (n.kind !== 'person') continue;
    people++;
    if (n.hop !== null && n.hop >= 1 && n.hop <= 3) perHop[n.hop]++;
  }
  const crowd = Math.max(perHop[1] / 160, perHop[2] / 640, perHop[3] / 1440);
  const shell = SHELL * Math.max(1, Math.min(1.7, Math.sqrt(crowd)));
  const relSize = REL_SIZE * Math.max(0.8, Math.min(1, Math.sqrt(400 / Math.max(people, 1))));
  return { shell, relSize, people };
}

/** Is this the viewer's own node? (First match wins; hubs the viewer belongs to also report hop 0.) */
export function isYou(n: GraphNode, data: GraphData, already: string | null): boolean {
  return n.kind === 'person' && (n.id === data.viewerId || n.hop === 0) && (already === null || already === n.id);
}

// ---------------------------------------------------------------- what stays lit

export function highlightSet(highlightIds: string[], viewerId: string | null): Set<string> | null {
  if (highlightIds.length === 0) return null;
  const set = new Set<string>(highlightIds);
  if (viewerId) set.add(viewerId);
  return set;
}

/** What stays lit while something is selected: the path, the selection and its neighbours. */
export function relevantSet(
  selectedId: string | null,
  pathIds: string[],
  highlight: Set<string> | null,
  neighbours: Map<string, Set<string>>,
  kindOf: (id: string) => GraphNode['kind'] | undefined,
  viewerId: string | null,
): Set<string> | null {
  if (!selectedId && pathIds.length === 0 && !highlight) return null;
  const set = new Set<string>(pathIds);
  if (highlight) for (const id of highlight) set.add(id);
  if (selectedId) {
    set.add(selectedId);
    // Neighbours stay lit for hubs (their members) and for people with a readable number of
    // contacts; a 500-contact fan would bury the path.
    const nb = neighbours.get(selectedId);
    const isPerson = kindOf(selectedId) === 'person';
    if (nb && (!isPerson || nb.size <= 36 || pathIds.length === 0)) for (const id of nb) set.add(id);
  }
  if (viewerId) set.add(viewerId);
  return set;
}

// ---------------------------------------------------------------- colours

export function nodeFill(pal: ThemePalette, node: BaseNode, relevant: Set<string> | null, selectedId: string | null, colorBy: 'hop' | 'role'): string {
  if (relevant && !relevant.has(node.id)) return pal.dimNode;
  if (node.id === selectedId) return pal.text;
  if (node.kind === 'person') {
    const dormant = node.role === 'dormant' || node.tie === 'dormant';
    if (colorBy === 'role') {
      if (node.role) return pal.roles[node.role];
      if (dormant) return pal.roles.dormant;
      if (node.hop === 1) return pal.roleNone;
    } else if (dormant && node.hop === 1) return pal.dormantHop;
  }
  return hopColor(pal, node.hop);
}

/** Link colour as rgba(). Three alpha steps by strength keeps the number of distinct colours tiny. */
export function linkStroke(
  pal: ThemePalette,
  layerKey: LayerKey,
  strength: number,
  s: string,
  t: string,
  relevant: Set<string> | null,
  highlight: Set<string> | null,
  selectedId: string | null,
  linkAlpha: number,
): { color: string; alpha: number } {
  const dark = pal.mode === 'dark';
  const base = pal.layers[layerKey];
  if (relevant) {
    const lit =
      (selectedId !== null && (s === selectedId || t === selectedId) && relevant.has(s) && relevant.has(t)) ||
      (highlight !== null && highlight.has(s) && highlight.has(t));
    return lit ? { color: base, alpha: dark ? 0.62 : 0.7 } : { color: pal.dimLink, alpha: dark ? 0.35 : 0.5 };
  }
  const a = dark
    ? strength >= 0.66 ? 0.62 : strength >= 0.33 ? 0.44 : 0.3
    : strength >= 0.66 ? 0.5 : strength >= 0.33 ? 0.4 : 0.3;
  return { color: base, alpha: Math.round(a * linkAlpha * 100) / 100 };
}

/** linkStroke() as a CSS rgba() string. */
export function linkRgba(...args: Parameters<typeof linkStroke>): string {
  const { color, alpha } = linkStroke(...args);
  return withAlpha(color, alpha);
}

export function linkAlphaFor(linkCount: number): number {
  return Math.max(0.45, Math.min(1, Math.sqrt(1400 / Math.max(linkCount, 1))));
}

// ---------------------------------------------------------------- labels

export interface LabelSpec {
  id: string;
  text: string;
  tone: 'you' | 'selected' | 'hover' | 'path' | 'uploader';
  sub?: string;
  /** Hubs and clusters hang their label below the node so it does not cover people's names. */
  below?: boolean;
}

export function labelFor(n: BaseNode, tone: LabelSpec['tone']): LabelSpec {
  if (n.__you) return { id: n.id, tone: 'you', text: 'You' };
  let sub: string | undefined;
  if (n.kind === 'cluster') sub = 'click to load more';
  else if (n.kind === 'hub') sub = n.size ? `${n.size.toLocaleString()} people` : n.hubKind;
  else if (tone === 'hover' || tone === 'selected') sub = n.position || n.company;
  const text = n.kind === 'cluster' && n.hiddenCount ? `+${n.hiddenCount.toLocaleString()} more` : n.label;
  return { id: n.id, tone, text, sub, below: n.kind !== 'person' };
}

/** The few nodes that carry a name: you, the selection, the path, a lit set's first few, uploaders. Never the hovered node (drawn on its own). */
export function pickLabels(
  get: (id: string) => BaseNode | undefined,
  nodes: BaseNode[],
  viewerId: string | null,
  selectedId: string | null,
  pathIds: string[],
  highlightIds: string[],
  relevant: Set<string> | null,
): LabelSpec[] {
  const out = new Map<string, LabelSpec>();
  const add = (id: string | null, tone: LabelSpec['tone']) => {
    if (!id || out.has(id)) return;
    const n = get(id);
    if (n) out.set(id, labelFor(n, tone));
  };
  add(viewerId, 'you');
  add(selectedId, 'selected');
  for (const id of pathIds) add(id, 'path');
  let named = 0;
  for (const id of highlightIds) {
    if (named >= 8) break;
    if (!out.has(id) && get(id)?.kind === 'person') {
      add(id, 'path');
      named++;
    }
  }
  let uploaders = 0;
  for (const n of nodes) {
    if (uploaders >= 10) break;
    if (n.isUploader && n.kind === 'person' && n.hop !== 0 && !(relevant && !relevant.has(n.id))) {
      if (!out.has(n.id)) uploaders++;
      add(n.id, 'uploader');
    }
  }
  return [...out.values()];
}
