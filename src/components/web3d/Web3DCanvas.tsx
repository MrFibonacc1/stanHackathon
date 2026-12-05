'use client';

// The real 3D canvas. Imports react-force-graph-3d (touches `window` at import), so it must only be
// loaded through ./Web3D.tsx, which wraps it in next/dynamic with ssr: false.
import {
  Component,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from 'react';
import ForceGraph3D, { type ForceGraphMethods } from 'react-force-graph-3d';
import * as THREE from 'three';
import { forceRadial } from 'd3-force-3d';
import type { GraphData, GraphNode } from '@/lib/types';
import { hopColor, hubLayer, linkLayer, withAlpha, type LayerKey, type ThemePalette } from './palette';
import { useThemePalette } from './useThemePalette';

export interface Web3DProps {
  data: GraphData;
  selectedId?: string | null;
  /** Ordered node ids of the highlighted path, viewer first. */
  pathIds?: string[];
  hoveredId?: string | null;
  /** An arbitrary set of node ids to keep lit while the rest of the web dims (a company, a gap, a role). */
  highlightIds?: string[];
  /** Node colouring: the hop brightness ramp (default) or the contact's role in the viewer's web. */
  colorBy?: 'hop' | 'role';
  onSelect?: (node: GraphNode) => void;
  onHover?: (node: GraphNode | null) => void;
  onBackgroundClick?: () => void;
  /** Decorative mode: no interaction, no labels, slow auto-rotate. */
  ambient?: boolean;
  /** @deprecated Bloom was removed (it washes the charcoal panel out); kept so callers still compile. */
  glow?: boolean;
  /** Idle auto-rotate (stops on input, resumes after 8s, never while something is selected). Default true. */
  autoRotate?: boolean;
  /** Change this number to fly the camera back to the whole-web view. */
  recenterKey?: number;
  /** Pixels of the canvas covered by floating panels; the web is framed inside what is left. */
  inset?: { top?: number; right?: number; bottom?: number; left?: number };
  /** Called once if WebGL is missing, the context is lost or the canvas crashes. */
  onUnavailable?: (reason: string) => void;
  ariaLabel?: string;
  className?: string;
  style?: CSSProperties;
}

// ---------------------------------------------------------------- simulation data

type SimNode = GraphNode & {
  x?: number; y?: number; z?: number;
  fx?: number; fy?: number; fz?: number;
  __deg: number;
  /** True for the viewer (hubs the viewer belongs to also report hop 0, so hop alone is not enough). */
  __you?: boolean;
  /** Target distance from the centre: the hop shell this node sits on. */
  __r: number;
  __threeObj?: THREE.Object3D;
};
interface SimLink {
  source: string | SimNode;
  target: string | SimNode;
  layerKey: LayerKey;
  strength: number;
}
interface SimGraph {
  graph: { nodes: SimNode[]; links: SimLink[] };
  neighbours: Map<string, Set<string>>;
  custom: SimNode[];
  viewerId: string | null;
  maxRadius: number;
  /** Sphere size multiplier, eased off as the web gets denser. */
  relSize: number;
  linkAlpha: number;
}

const SHELL = 150;
const REL_SIZE = 3.2;
const EMPTY_IDS: string[] = [];

function hash01(str: string, salt: number): number {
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

function shellRadius(n: Pick<GraphNode, 'kind' | 'hop'>, you: boolean, shell: number): number {
  if (you) return 0;
  if (n.hop === null || n.hop === undefined) return n.kind === 'hub' ? 1.5 * shell : 3.6 * shell;
  // A hub reports the hop of its closest member; it floats just outside that shell so it reads as
  // "something these people share" rather than as a person.
  if (n.kind === 'hub') return (Math.min(n.hop, 3) + 0.55) * shell;
  return Math.max(1, Math.min(n.hop, 4)) * shell;
}

function nodeRadius(n: SimNode, relSize: number): number {
  if (n.__you) return 13;
  if (n.kind === 'hub') return hubRadius(n);
  if (n.kind === 'cluster') return clusterRadius(n);
  return Math.cbrt(personVal(n)) * relSize;
}
function hubRadius(n: GraphNode): number {
  return Math.min(16, 5 + Math.sqrt(n.size ?? 4) * 0.9);
}
function clusterRadius(n: GraphNode): number {
  return Math.max(10, Math.min(24, 6 + Math.log10((n.hiddenCount ?? 10) + 1) * 5));
}
function personVal(n: SimNode): number {
  const v = n.val > 0 ? n.val : 1 + 1.5 * Math.sqrt(n.__deg);
  return Math.max(1, Math.min(12, v));
}
const endId = (e: string | SimNode): string => (typeof e === 'object' ? e.id : e);

/**
 * Merge fresh server data into the long-lived node objects. Node objects keep their identity (and so
 * their x/y/z) across web switches, filter changes and expansions; only links are rebuilt.
 */
function reconcile(cache: Map<string, SimNode>, data: GraphData): SimGraph {
  const incoming = new Map<string, GraphNode>();
  for (const n of data.nodes) incoming.set(n.id, n);
  for (const id of [...cache.keys()]) if (!incoming.has(id)) cache.delete(id);

  const neighbours = new Map<string, Set<string>>();
  const links: SimLink[] = [];
  const seen = new Set<string>();
  for (const l of data.links) {
    const s = incoming.get(l.source);
    const t = incoming.get(l.target);
    if (!s || !t || s === t) continue;
    const key = l.source < l.target ? `${l.source}|${l.target}|${l.layer}` : `${l.target}|${l.source}|${l.layer}`;
    if (seen.has(key)) continue;
    seen.add(key);
    links.push({ source: l.source, target: l.target, strength: l.strength, layerKey: linkLayer(l, data.web, s, t) });
    if (!neighbours.has(l.source)) neighbours.set(l.source, new Set());
    if (!neighbours.has(l.target)) neighbours.set(l.target, new Set());
    neighbours.get(l.source)!.add(l.target);
    neighbours.get(l.target)!.add(l.source);
  }

  // Denser webs get wider shells and smaller spheres so the centre never clogs.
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

  let viewerId: string | null = null;
  const fresh: SimNode[] = [];
  const nodes: SimNode[] = [];
  for (const n of data.nodes) {
    let node = cache.get(n.id);
    if (node) {
      Object.assign(node, n);
    } else {
      node = { ...n, __deg: 0, __r: 0 };
      cache.set(n.id, node);
      fresh.push(node);
    }
    node.__deg = neighbours.get(n.id)?.size ?? 0;
    node.__you = n.kind === 'person' && (n.id === data.viewerId || n.hop === 0) && (viewerId === null || viewerId === n.id);
    node.__r = shellRadius(n, node.__you, shell);
    if (node.__you) {
      viewerId = n.id;
      node.x = node.y = node.z = 0;
      node.fx = node.fy = node.fz = 0;
    } else if (node.fx !== undefined) {
      node.fx = node.fy = node.fz = undefined;
    }
    nodes.push(node);
  }

  // Seed new nodes on their hop shell, in the direction of a neighbour that is already placed, so
  // the first frame already shows the shell structure and expansions bloom out of their parent.
  fresh.sort((a, b) => (a.hop ?? 9) - (b.hop ?? 9));
  for (const node of fresh) {
    if (node.x !== undefined) continue;
    let ax = 0, ay = 0, az = 0, found = false;
    let bestHop = Infinity;
    for (const id of neighbours.get(node.id) ?? []) {
      const nb = cache.get(id);
      if (!nb || nb.x === undefined) continue;
      const len = Math.hypot(nb.x, nb.y ?? 0, nb.z ?? 0);
      if (len < 1) continue;
      const h = nb.hop ?? 8;
      if (h < bestHop) {
        bestHop = h;
        ax = nb.x / len; ay = (nb.y ?? 0) / len; az = (nb.z ?? 0) / len;
        found = true;
      }
    }
    // Uniform random direction, deterministic per id.
    const u = hash01(node.id, 1) * 2 - 1;
    const phi = hash01(node.id, 2) * Math.PI * 2;
    const s = Math.sqrt(1 - u * u);
    let dx = s * Math.cos(phi), dy = u, dz = s * Math.sin(phi);
    if (found) {
      const spread = node.kind === 'person' ? 0.55 : 0.3;
      dx = ax + dx * spread; dy = ay + dy * spread; dz = az + dz * spread;
      const len = Math.hypot(dx, dy, dz) || 1;
      dx /= len; dy /= len; dz /= len;
    }
    const r = node.__r * (0.96 + hash01(node.id, 3) * 0.08);
    node.x = dx * r; node.y = dy * r; node.z = dz * r;
  }

  let maxRadius = SHELL;
  for (const n of nodes) maxRadius = Math.max(maxRadius, n.__r);
  return {
    graph: { nodes, links },
    neighbours,
    custom: nodes.filter((n) => n.kind !== 'person' || n.id === viewerId),
    viewerId,
    maxRadius,
    relSize,
    linkAlpha: Math.max(0.45, Math.min(1, Math.sqrt(1400 / Math.max(links.length, 1)))),
  };
}

// ---------------------------------------------------------------- custom node objects

let haloTexture: THREE.Texture | null = null;
function getHaloTexture(): THREE.Texture {
  if (haloTexture) return haloTexture;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.35)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  haloTexture = new THREE.CanvasTexture(c);
  return haloTexture;
}
const noRaycast = () => {};

type ThemeFn = (pal: ThemePalette) => void;

function makeViewerObject(pal: ThemePalette): THREE.Object3D {
  const group = new THREE.Group();
  const coreMat = new THREE.MeshBasicMaterial();
  const ringMat = new THREE.MeshBasicMaterial();
  const haloMat = new THREE.SpriteMaterial({ map: getHaloTexture(), transparent: true, depthWrite: false });
  const core = new THREE.Mesh(new THREE.SphereGeometry(7, 24, 24), coreMat);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(12.5, 0.5, 8, 72), ringMat);
  const halo = new THREE.Sprite(haloMat);
  halo.scale.set(64, 64, 1);
  halo.raycast = noRaycast;
  group.add(core, ring, halo);
  const theme: ThemeFn = (p) => {
    // Dark: a white core inside an accent ring and an additive glow. Light: an accent core with a
    // soft, normally blended halo (additive blending vanishes on white).
    coreMat.color.set(p.mode === 'dark' ? '#FFFFFF' : p.accent);
    ringMat.color.set(p.accent);
    haloMat.color.set(p.accent);
    haloMat.blending = p.mode === 'dark' ? THREE.AdditiveBlending : THREE.NormalBlending;
    haloMat.opacity = p.mode === 'dark' ? 0.32 : 0.22;
    haloMat.needsUpdate = true;
  };
  theme(pal);
  group.userData.ring = ring;
  group.userData.theme = theme;
  return group;
}

function makeHubObject(node: GraphNode, pal: ThemePalette): THREE.Object3D {
  const layer = hubLayer(node.hubKind);
  let color = new THREE.Color(pal.layers[layer]);
  let dim = new THREE.Color(pal.dimNode);
  let dimmed = false;
  const r = hubRadius(node);
  const group = new THREE.Group();
  const cageMat = new THREE.MeshBasicMaterial({ color, wireframe: true });
  const coreMat = new THREE.MeshBasicMaterial({ color });
  group.add(new THREE.Mesh(new THREE.OctahedronGeometry(r), cageMat));
  group.add(new THREE.Mesh(new THREE.OctahedronGeometry(r * 0.28), coreMat));
  const paint = () => {
    cageMat.color.copy(dimmed ? dim : color);
    coreMat.color.copy(dimmed ? dim : color);
  };
  group.userData.spin = 0.12 + hash01(node.id, 7) * 0.1;
  group.userData.setDim = (d: boolean) => {
    if (d === dimmed) return;
    dimmed = d;
    paint();
  };
  group.userData.theme = ((p) => {
    color = new THREE.Color(p.layers[layer]);
    dim = new THREE.Color(p.dimNode);
    paint();
  }) satisfies ThemeFn;
  return group;
}

function makeClusterObject(node: GraphNode, pal: ThemePalette): THREE.Object3D {
  let base = new THREE.Color(pal.cluster);
  let dim = new THREE.Color(pal.dimNode);
  let dimmed = false;
  const group = new THREE.Group();
  const size = clusterRadius(node);
  const count = 64;
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const u = hash01(node.id, i * 3 + 11) * 2 - 1;
    const phi = hash01(node.id, i * 3 + 12) * Math.PI * 2;
    const rad = (size - 1) * Math.cbrt(hash01(node.id, i * 3 + 13));
    const s = Math.sqrt(1 - u * u);
    pos[i * 3] = s * Math.cos(phi) * rad;
    pos[i * 3 + 1] = u * rad;
    pos[i * 3 + 2] = s * Math.sin(phi) * rad;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dotMat = new THREE.PointsMaterial({
    color: base, size: 3.4, sizeAttenuation: true, map: getHaloTexture(), transparent: true, depthWrite: false, alphaTest: 0.05,
  });
  const dots = new THREE.Points(geo, dotMat);
  dots.raycast = noRaycast;
  const cageMat = new THREE.MeshBasicMaterial({ color: pal.muted, wireframe: true, transparent: true, opacity: 0.32 });
  group.add(dots, new THREE.Mesh(new THREE.IcosahedronGeometry(size, 1), cageMat));
  const paint = () => {
    dotMat.color.copy(dimmed ? dim : base);
    cageMat.opacity = dimmed ? 0.1 : 0.32;
  };
  group.userData.spin = -0.08;
  group.userData.setDim = (d: boolean) => {
    if (d === dimmed) return;
    dimmed = d;
    paint();
  };
  group.userData.theme = ((p) => {
    base = new THREE.Color(p.cluster);
    dim = new THREE.Color(p.dimNode);
    cageMat.color.set(p.muted);
    paint();
  }) satisfies ThemeFn;
  return group;
}

// ---------------------------------------------------------------- environment helpers

function detectWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';
function subscribeReduced(cb: () => void): () => void {
  const mq = window.matchMedia(REDUCED_QUERY);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}
const getReduced = () => window.matchMedia(REDUCED_QUERY).matches;
const getReducedServer = () => false;

class CanvasBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

interface LabelSpec {
  id: string;
  text: string;
  tone: 'you' | 'selected' | 'hover' | 'path' | 'uploader';
  sub?: string;
  /** Hubs and clusters hang their label below the node so it does not cover people's names. */
  below?: boolean;
}

type Controls = { autoRotate: boolean; autoRotateSpeed: number; enabled: boolean };
type FG = ForceGraphMethods<SimNode, SimLink>;
interface PathSegment { a: SimNode; b: SimNode; tube: THREE.Mesh; dots: THREE.Mesh[] }

// ---------------------------------------------------------------- component

export default function Web3DCanvas({
  data,
  selectedId = null,
  pathIds = EMPTY_IDS,
  hoveredId = null,
  highlightIds = EMPTY_IDS,
  colorBy = 'hop',
  onSelect,
  onHover,
  onBackgroundClick,
  ambient = false,
  autoRotate = true,
  recenterKey = 0,
  inset,
  onUnavailable,
  ariaLabel,
  className,
  style,
}: Web3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const fgRef = useRef<FG | undefined>(undefined);
  const labelEls = useRef(new Map<string, HTMLDivElement>());
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [webglOk] = useState(detectWebGL);
  const [crashed, setCrashed] = useState(false);
  const [localHover, setLocalHover] = useState<string | null>(null);
  const reduced = useSyncExternalStore(subscribeReduced, getReduced, getReducedServer);
  const pal = useThemePalette();
  const dark = pal.mode === 'dark';
  const mounted = size !== null && webglOk && !crashed;

  // Long-lived node objects, keyed by id. Mutated on purpose: the simulation owns x/y/z on them.
  const [cache] = useState(() => new Map<string, SimNode>());
  const sim = useMemo(() => reconcile(cache, data), [cache, data]);

  const pathKey = pathIds.join('>');
  const highlightKey = highlightIds.join('|');
  const effectiveHover = hoveredId ?? localHover;

  // The highlighted set plus the viewer; links inside it stay lit.
  const highlight = useMemo(() => {
    if (highlightIds.length === 0) return null;
    const set = new Set<string>(highlightIds);
    if (sim.viewerId) set.add(sim.viewerId);
    return set;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- highlightKey stands in for highlightIds
  }, [highlightKey, sim.viewerId]);

  // What stays lit while something is selected: the path, the selection and its neighbours.
  const relevant = useMemo(() => {
    if (!selectedId && pathIds.length === 0 && !highlight) return null;
    const set = new Set<string>(pathIds);
    if (highlight) for (const id of highlight) set.add(id);
    if (selectedId) {
      set.add(selectedId);
      // Neighbours stay lit for hubs (their members) and for people with a readable number of
      // contacts; a 500-contact fan would bury the path.
      const nb = sim.neighbours.get(selectedId);
      const isPerson = cache.get(selectedId)?.kind === 'person';
      if (nb && (!isPerson || nb.size <= 36 || pathIds.length === 0)) for (const id of nb) set.add(id);
    }
    if (sim.viewerId) set.add(sim.viewerId);
    return set;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- pathKey stands in for pathIds
  }, [selectedId, pathKey, sim, cache, highlight]);

  // Latest values for the animation loop and event handlers, without re-subscribing them.
  const live = useRef({ sim, relevant, reduced, ambient, selectedId, onSelect, onHover, onBackgroundClick, onUnavailable, size, inset, pal });
  useEffect(() => {
    live.current = { sim, relevant, reduced, ambient, selectedId, onSelect, onHover, onBackgroundClick, onUnavailable, size, inset, pal };
  });

  // ---- sizing
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0].contentRect;
      const w = Math.round(r.width), h = Math.round(r.height);
      if (w > 0 && h > 0) setSize((prev) => (prev && prev.w === w && prev.h === h ? prev : { w, h }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // ---- WebGL availability
  const reported = useRef(false);
  const reportUnavailable = useCallback((reason: string) => {
    if (reported.current) return;
    reported.current = true;
    live.current.onUnavailable?.(reason);
  }, []);
  useEffect(() => {
    if (!webglOk) reportUnavailable('WebGL is not available in this browser.');
  }, [webglOk, reportUnavailable]);

  // ---- accessors. Identity changes only when the selection changes, which re-colours in place.
  const linkAlpha = sim.linkAlpha;
  const nodeColor = useCallback(
    (n: object) => {
      const node = n as SimNode;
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
    },
    [relevant, selectedId, colorBy, pal],
  );
  const linkColor = useCallback(
    (l: object) => {
      const link = l as SimLink;
      const base = pal.layers[link.layerKey];
      if (relevant) {
        const s = endId(link.source), t = endId(link.target);
        const lit =
          (selectedId !== null && (s === selectedId || t === selectedId) && relevant.has(s) && relevant.has(t)) ||
          (highlight !== null && highlight.has(s) && highlight.has(t));
        return lit ? withAlpha(base, dark ? 0.62 : 0.7) : withAlpha(pal.dimLink, dark ? 0.35 : 0.5);
      }
      // Three alpha steps by strength keeps the material cache tiny. Light theme: thinner, softer threads.
      const a = dark
        ? link.strength >= 0.66 ? 0.62 : link.strength >= 0.33 ? 0.44 : 0.3
        : link.strength >= 0.66 ? 0.5 : link.strength >= 0.33 ? 0.4 : 0.3;
      return withAlpha(base, Math.round(a * linkAlpha * 100) / 100);
    },
    [relevant, selectedId, linkAlpha, highlight, pal, dark],
  );
  const nodeVal = useCallback((n: object) => personVal(n as SimNode), []);
  const nodeThreeObject = useCallback((n: object) => {
    const node = n as SimNode;
    const p = live.current.pal;
    let obj: THREE.Object3D | null = null;
    if (node.__you) obj = makeViewerObject(p);
    else if (node.kind === 'hub') obj = makeHubObject(node, p);
    else if (node.kind === 'cluster') obj = makeClusterObject(node, p);
    // Falsy -> the library draws its default sphere.
    return obj as unknown as THREE.Object3D;
  }, []);

  // ---- theme switch: recolour the custom objects in place (positions and the simulation are untouched)
  useEffect(() => {
    for (const n of sim.custom) (n.__threeObj?.userData.theme as ThemeFn | undefined)?.(pal);
  }, [pal, sim]);

  // ---- events
  const handleNodeClick = useCallback((n: object) => live.current.onSelect?.(n as SimNode), []);
  const handleNodeHover = useCallback((n: object | null) => {
    const node = n as SimNode | null;
    if (containerRef.current) containerRef.current.style.cursor = node ? 'pointer' : '';
    setLocalHover(node ? node.id : null);
    live.current.onHover?.(node);
  }, []);
  const handleBackgroundClick = useCallback(() => live.current.onBackgroundClick?.(), []);

  // ---- camera helpers
  /** How far back the camera must sit for a sphere of `radius` to fit the area not covered by panels. */
  const distanceFor = useCallback((radius: number) => {
    const cam = fgRef.current?.camera() as THREE.PerspectiveCamera | undefined;
    const s = live.current.size ?? { w: 1280, h: 800 };
    const i = live.current.inset ?? {};
    const freeW = Math.max(220, s.w - (i.left ?? 0) - (i.right ?? 0));
    const freeH = Math.max(220, s.h - (i.top ?? 0) - (i.bottom ?? 0));
    const fov = ((cam?.fov ?? 50) * Math.PI) / 180;
    return (radius / Math.tan(fov / 2)) * (s.h / Math.min(freeW, freeH));
  }, []);
  const fitDistance = useCallback(() => distanceFor(live.current.sim.maxRadius) * 1.08 + 40, [distanceFor]);
  const recenter = useCallback(
    (ms: number) => {
      const fg = fgRef.current;
      if (!fg) return;
      const cam = fg.camera();
      const d = fitDistance();
      const p = cam.position.clone();
      if (p.lengthSq() < 1) p.set(0, 0.22, 1);
      p.normalize().multiplyScalar(d);
      fg.cameraPosition({ x: p.x, y: p.y, z: p.z }, { x: 0, y: 0, z: 0 }, live.current.reduced ? 0 : ms);
    },
    [fitDistance],
  );

  // ---- one-time scene setup: forces, pixel ratio, context-loss handling
  useEffect(() => {
    const fg = fgRef.current;
    if (!mounted || !fg) return;
    fg.d3Force(
      'radial',
      forceRadial<SimNode>((n) => n.__r).strength((n) => (n.kind === 'hub' && n.hop === null ? 0 : 0.9)) as never,
    );
    fg.d3Force('center', null);
    const charge = fg.d3Force('charge');
    charge?.strength?.(-40);
    charge?.distanceMax?.(SHELL * 2);
    const link = fg.d3Force('link');
    link?.distance?.(48);
    link?.strength?.(0.05);

    // Flat, colour-true lighting: the hop ramp is a brightness code, so shading must not push
    // 1st-degree nodes past white (the library default lights overexpose them).
    const key = new THREE.DirectionalLight(0xffffff, 0.16 * Math.PI);
    key.position.set(0.4, 1, 0.6);
    fg.lights([new THREE.AmbientLight(0xffffff, 0.76 * Math.PI), key]);

    const renderer = fg.renderer();
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    renderer.setPixelRatio(ratio);
    fg.postProcessingComposer().setPixelRatio(ratio);
    fg.cameraPosition({ x: 0, y: 300, z: 1400 });

    const canvas = renderer.domElement;
    const onLost = (e: Event) => {
      e.preventDefault();
      reportUnavailable('The 3D view lost its graphics context.');
    };
    canvas.addEventListener('webglcontextlost', onLost);
    return () => {
      canvas.removeEventListener('webglcontextlost', onLost);
      fg.d3Force('radial', null);
    };
  }, [mounted, reportUnavailable]);

  // ---- no bloom: through the library's composer it washes a charcoal (non-black) panel out to grey,
  // even with an OutputPass. The dark theme's glow comes from the viewer halo and bright nodes instead.

  // ---- intro camera move (once, when the first people arrive)
  const introDone = useRef(false);
  const introAt = useRef(0);
  const lastFly = useRef('');
  const hasNodes = sim.graph.nodes.length > 0;
  useEffect(() => {
    const fg = fgRef.current;
    if (!mounted || !fg || !hasNodes || introDone.current) return;
    const t = window.setTimeout(() => {
      if (introDone.current) return;
      introDone.current = true;
      introAt.current = performance.now();
      if (lastFly.current) return; // a selection already took the camera
      const d = fitDistance();
      fg.cameraPosition({ x: 0, y: d * 0.22, z: d * 0.975 }, { x: 0, y: 0, z: 0 }, live.current.reduced ? 0 : 1800);
    }, 250);
    return () => window.clearTimeout(t);
  }, [mounted, hasNodes, fitDistance]);

  // ---- fly to the selection, or frame the whole path once it is known
  useEffect(() => {
    const fg = fgRef.current;
    if (!mounted || !fg || ambient) return;
    if (!selectedId) {
      if (lastFly.current) {
        lastFly.current = '';
        recenter(900);
      }
      return;
    }
    const key = `${selectedId}#${pathKey}`;
    if (lastFly.current === key) return;
    const node = cache.get(selectedId);
    if (!node || node.x === undefined) return;
    lastFly.current = key;
    introDone.current = true;
    const ms = reduced ? 0 : 1200;
    const pts = pathIds
      .map((id) => cache.get(id))
      .filter((n): n is SimNode => !!n && n.x !== undefined)
      .map((n) => new THREE.Vector3(n.x, n.y, n.z));
    if (pts.length >= 2) {
      // Frame the path side-on so the whole chain reads left to right.
      const centre = new THREE.Box3().setFromPoints(pts).getCenter(new THREE.Vector3());
      let radius = 40;
      for (const p of pts) radius = Math.max(radius, p.distanceTo(centre));
      const axis = pts[pts.length - 1].clone().sub(pts[0]);
      if (axis.lengthSq() < 1) axis.set(1, 0, 0);
      axis.normalize();
      const cam = fg.camera() as THREE.PerspectiveCamera;
      const view = cam.position.clone().sub(centre).normalize();
      const perp = view.clone().sub(axis.clone().multiplyScalar(view.dot(axis)));
      if (perp.lengthSq() < 0.01) perp.set(axis.y, -axis.x, 0.3);
      perp.normalize();
      const dir = perp.multiplyScalar(0.9).add(axis.multiplyScalar(0.3)).normalize();
      const dist = distanceFor(Math.max(radius, 70)) * 1.45 + 40;
      const pos = centre.clone().add(dir.multiplyScalar(dist));
      fg.cameraPosition({ x: pos.x, y: pos.y, z: pos.z }, { x: centre.x, y: centre.y, z: centre.z }, ms);
      return;
    }
    const len = Math.hypot(node.x, node.y ?? 0, node.z ?? 0);
    if (len < 1) {
      const d = fitDistance() * 0.6;
      fg.cameraPosition({ x: 0, y: d * 0.22, z: d * 0.975 }, { x: 0, y: 0, z: 0 }, ms);
    } else {
      const d = node.kind === 'hub' ? distanceFor(150) : distanceFor(60);
      const r = 1 + d / len;
      fg.cameraPosition(
        { x: node.x * r, y: (node.y ?? 0) * r, z: (node.z ?? 0) * r },
        { x: node.x, y: node.y ?? 0, z: node.z ?? 0 },
        ms,
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- pathKey stands in for pathIds
  }, [mounted, ambient, selectedId, pathKey, sim, reduced, recenter, distanceFor, fitDistance, cache]);

  // ---- frame a highlighted set (when nothing is selected, which would own the camera)
  const lastHighlight = useRef('');
  useEffect(() => {
    const fg = fgRef.current;
    if (!mounted || !fg || ambient) return;
    if (lastHighlight.current === highlightKey) return;
    if (selectedId) return; // try again once the selection clears
    const had = lastHighlight.current !== '';
    lastHighlight.current = highlightKey;
    if (!highlightKey) {
      if (had) recenter(900);
      return;
    }
    const pts = highlightIds
      .map((id) => cache.get(id))
      .filter((n): n is SimNode => !!n && n.x !== undefined)
      .map((n) => new THREE.Vector3(n.x, n.y, n.z));
    if (pts.length === 0) return;
    introDone.current = true;
    pts.push(new THREE.Vector3(0, 0, 0));
    const centre = new THREE.Box3().setFromPoints(pts).getCenter(new THREE.Vector3());
    let radius = 90;
    for (const p of pts) radius = Math.max(radius, p.distanceTo(centre));
    const cam = fg.camera();
    const dir = cam.position.clone().sub(centre);
    if (dir.lengthSq() < 1) dir.set(0, 0.22, 1);
    dir.normalize();
    const pos = centre.clone().add(dir.multiplyScalar(distanceFor(radius) * 1.2 + 40));
    fg.cameraPosition({ x: pos.x, y: pos.y, z: pos.z }, { x: centre.x, y: centre.y, z: centre.z }, reduced ? 0 : 1000);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- highlightKey stands in for highlightIds
  }, [mounted, ambient, highlightKey, selectedId, sim, reduced, recenter, distanceFor, cache]);

  // ---- refit when the web grows or shrinks (depth change, web switch) and nothing is selected
  const lastRadius = useRef(0);
  useEffect(() => {
    if (!mounted) return;
    const prev = lastRadius.current;
    lastRadius.current = sim.maxRadius;
    if (prev && prev !== sim.maxRadius && introDone.current && !selectedId && !ambient) recenter(900);
  }, [mounted, sim.maxRadius, selectedId, ambient, recenter]);

  // ---- explicit recenter
  const lastRecenter = useRef(recenterKey);
  useEffect(() => {
    if (lastRecenter.current === recenterKey) return;
    lastRecenter.current = recenterKey;
    recenter(800);
  }, [recenterKey, recenter]);

  // ---- idle auto-rotate through the orbit controls
  const idle = useRef(false);
  useEffect(() => {
    const fg = fgRef.current;
    const el = containerRef.current;
    if (!mounted || !fg || !el || ambient) return;
    const controls = fg.controls() as Controls;
    controls.autoRotateSpeed = 0.35;
    const apply = () => {
      controls.autoRotate = autoRotate && !reduced && !selectedId && idle.current;
    };
    let timer = window.setTimeout(() => {
      idle.current = true;
      apply();
    }, idle.current ? 0 : 3200);
    const wake = () => {
      idle.current = false;
      apply();
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        idle.current = true;
        apply();
      }, 8000);
    };
    apply();
    el.addEventListener('pointerdown', wake);
    el.addEventListener('wheel', wake, { passive: true });
    window.addEventListener('keydown', wake);
    return () => {
      window.clearTimeout(timer);
      controls.autoRotate = false;
      el.removeEventListener('pointerdown', wake);
      el.removeEventListener('wheel', wake);
      window.removeEventListener('keydown', wake);
    };
  }, [mounted, ambient, autoRotate, reduced, selectedId]);

  // ---- pause rendering when hidden or scrolled away
  useEffect(() => {
    const fg = fgRef.current;
    const el = containerRef.current;
    if (!mounted || !fg || !el) return;
    let onScreen = true;
    const sync = () => {
      if (onScreen && !document.hidden) fg.resumeAnimation();
      else fg.pauseAnimation();
    };
    const io = new IntersectionObserver((entries) => {
      onScreen = entries[0].isIntersecting;
      sync();
    });
    io.observe(el);
    document.addEventListener('visibilitychange', sync);
    return () => {
      io.disconnect();
      document.removeEventListener('visibilitychange', sync);
    };
  }, [mounted]);

  // ---- highlighted path: accent tubes drawn outward from the viewer, with particles flowing along them
  const segments = useRef<PathSegment[]>([]);
  const pathStart = useRef(0);
  const pathMats = useRef<{ tube: THREE.MeshBasicMaterial; dot: THREE.MeshBasicMaterial } | null>(null);
  useEffect(() => {
    pathMats.current?.tube.color.set(pal.accent);
    pathMats.current?.dot.color.set(pal.pathDot);
  }, [pal]);
  useEffect(() => {
    const fg = fgRef.current;
    if (!mounted || !fg) return;
    const nodes = pathIds.map((id) => cache.get(id)).filter((n): n is SimNode => !!n);
    if (nodes.length < 2) return;
    const group = new THREE.Group();
    const tubeGeo = new THREE.CylinderGeometry(0.9, 0.9, 1, 8, 1, false);
    tubeGeo.translate(0, 0.5, 0);
    tubeGeo.rotateX(Math.PI / 2);
    const dotGeo = new THREE.SphereGeometry(1.9, 10, 10);
    const tubeMat = new THREE.MeshBasicMaterial({ color: live.current.pal.accent });
    const dotMat = new THREE.MeshBasicMaterial({ color: live.current.pal.pathDot });
    pathMats.current = { tube: tubeMat, dot: dotMat };
    const segs: PathSegment[] = [];
    for (let i = 0; i < nodes.length - 1; i++) {
      const tube = new THREE.Mesh(tubeGeo, tubeMat);
      tube.raycast = noRaycast;
      tube.visible = false;
      group.add(tube);
      const dots: THREE.Mesh[] = [];
      if (!reduced) {
        for (let k = 0; k < 3; k++) {
          const dot = new THREE.Mesh(dotGeo, dotMat);
          dot.raycast = noRaycast;
          dot.visible = false;
          group.add(dot);
          dots.push(dot);
        }
      }
      segs.push({ a: nodes[i], b: nodes[i + 1], tube, dots });
    }
    fg.scene().add(group);
    segments.current = segs;
    pathStart.current = performance.now();
    return () => {
      segments.current = [];
      pathMats.current = null;
      fg.scene().remove(group);
      tubeGeo.dispose();
      dotGeo.dispose();
      tubeMat.dispose();
      dotMat.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- pathKey stands in for pathIds
  }, [mounted, pathKey, sim, reduced, cache]);

  // ---- labels (HTML overlay): you, selected, hovered, path and uploader nodes only
  const labels = useMemo<LabelSpec[]>(() => {
    if (ambient) return [];
    const out = new Map<string, LabelSpec>();
    const add = (id: string | null, tone: LabelSpec['tone']) => {
      if (!id || out.has(id)) return;
      const n = cache.get(id);
      if (!n) return;
      if (n.__you) {
        out.set(id, { id, tone: 'you', text: 'You' });
        return;
      }
      let sub: string | undefined;
      if (n.kind === 'cluster') sub = 'click to load more';
      else if (n.kind === 'hub') sub = n.size ? `${n.size.toLocaleString()} people` : n.hubKind;
      else if (tone === 'hover' || tone === 'selected') sub = n.position || n.company;
      const text = n.kind === 'cluster' && n.hiddenCount ? `+${n.hiddenCount.toLocaleString()} more` : n.label;
      out.set(id, { id, tone, text, sub, below: n.kind !== 'person' });
    };
    add(sim.viewerId, 'you');
    add(selectedId, 'selected');
    for (const id of pathIds) add(id, 'path');
    add(effectiveHover, 'hover');
    // Name the first few highlighted people so a lit set is readable without hovering.
    let named = 0;
    for (const id of highlightIds) {
      if (named >= 8) break;
      if (!out.has(id) && cache.get(id)?.kind === 'person') {
        add(id, 'path');
        named++;
      }
    }
    let uploaders = 0;
    for (const n of sim.graph.nodes) {
      if (uploaders >= 10) break;
      if (n.isUploader && n.kind === 'person' && n.hop !== 0 && !(relevant && !relevant.has(n.id))) {
        if (!out.has(n.id)) uploaders++;
        add(n.id, 'uploader');
      }
    }
    return [...out.values()];
    // eslint-disable-next-line react-hooks/exhaustive-deps -- pathKey stands in for pathIds
  }, [ambient, sim, selectedId, pathKey, effectiveHover, relevant, cache, highlightKey]);

  // ---- per-frame work: path animation, billboards, hub spin, label positions, ambient orbit
  useEffect(() => {
    if (!mounted) return;
    let raf = 0;
    let last = performance.now();
    const v = new THREE.Vector3();
    const shift = { x: 0, y: 0, ax: 0, ay: 0, w: 0, h: 0 };
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const fg = fgRef.current;
      const s = live.current;
      if (!fg || !s.size || document.hidden) return;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const cam = fg.camera() as THREE.PerspectiveCamera;

      // Slide the principal point so the web sits in the middle of the area the panels leave free.
      const ins = s.inset ?? {};
      const tx = ((ins.left ?? 0) - (ins.right ?? 0)) / 2;
      const ty = ((ins.top ?? 0) - (ins.bottom ?? 0)) / 2;
      const k = s.reduced ? 1 : Math.min(1, dt * 5);
      shift.x += (tx - shift.x) * k;
      shift.y += (ty - shift.y) * k;
      if (Math.abs(tx - shift.x) < 0.5) shift.x = tx;
      if (Math.abs(ty - shift.y) < 0.5) shift.y = ty;
      if (shift.x !== shift.ax || shift.y !== shift.ay || s.size.w !== shift.w || s.size.h !== shift.h) {
        shift.ax = shift.x; shift.ay = shift.y; shift.w = s.size.w; shift.h = s.size.h;
        if (shift.x === 0 && shift.y === 0) cam.clearViewOffset();
        else cam.setViewOffset(s.size.w, s.size.h, -shift.x, -shift.y, s.size.w, s.size.h);
      }

      if (s.ambient && !s.reduced && introDone.current && now - introAt.current > 2200) {
        // Navigation controls are off in ambient mode, so orbit by hand.
        const d = Math.hypot(cam.position.x, cam.position.z) || 1;
        const base = Math.atan2(cam.position.x, cam.position.z);
        const next = base + dt * 0.05;
        cam.position.x = Math.sin(next) * d;
        cam.position.z = Math.cos(next) * d;
        cam.lookAt(0, 0, 0);
      }

      for (const n of s.sim.custom) {
        const obj = n.__threeObj;
        if (!obj) continue;
        const ud = obj.userData as { ring?: THREE.Object3D; spin?: number; setDim?: (d: boolean) => void };
        if (ud.ring) {
          ud.ring.quaternion.copy(cam.quaternion);
          const pulse = s.reduced ? 1 : 1 + Math.sin(now / 900) * 0.05;
          ud.ring.scale.setScalar(pulse);
        }
        if (ud.spin && !s.reduced) obj.rotation.y += ud.spin * dt;
        ud.setDim?.(!!s.relevant && !s.relevant.has(n.id));
      }

      const segs = segments.current;
      if (segs.length) {
        const elapsed = now - pathStart.current;
        const per = s.reduced ? 0 : 240;
        for (let i = 0; i < segs.length; i++) {
          const seg = segs[i];
          a.set(seg.a.x ?? 0, seg.a.y ?? 0, seg.a.z ?? 0);
          b.set(seg.b.x ?? 0, seg.b.y ?? 0, seg.b.z ?? 0);
          const grow = per === 0 ? 1 : Math.max(0, Math.min(1, (elapsed - i * per) / per));
          const lenAB = a.distanceTo(b);
          seg.tube.visible = grow > 0 && lenAB > 0.5;
          // Keep the path a readable thickness on screen however far the camera pulls back.
          const thick = Math.max(1, Math.min(4, v.copy(a).add(b).multiplyScalar(0.5).distanceTo(cam.position) / 420));
          if (seg.tube.visible) {
            seg.tube.position.copy(a);
            seg.tube.lookAt(b);
            seg.tube.scale.set(thick, thick, lenAB * grow);
          }
          for (let k = 0; k < seg.dots.length; k++) {
            const dot = seg.dots[k];
            dot.visible = grow >= 1;
            if (!dot.visible) continue;
            const t = (now / 1500 + k / seg.dots.length) % 1;
            dot.position.lerpVectors(a, b, t);
            dot.scale.setScalar(thick);
          }
        }
      }

      const halfH = s.size.h / 2;
      const focal = halfH / Math.tan((cam.fov * Math.PI) / 360);
      for (const [id, el] of labelEls.current) {
        const n = cache.get(id);
        if (!n || n.x === undefined) {
          el.style.opacity = '0';
          continue;
        }
        v.set(n.x, n.y ?? 0, n.z ?? 0);
        const dist = v.distanceTo(cam.position);
        v.project(cam);
        if (v.z > 1 || v.z < -1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) {
          el.style.opacity = '0';
          continue;
        }
        const px = (v.x * 0.5 + 0.5) * s.size.w;
        const py = (-v.y * 0.5 + 0.5) * s.size.h;
        const lift = (nodeRadius(n, s.sim.relSize) / Math.max(dist, 1)) * focal + 8;
        el.style.opacity = '1';
        el.style.transform =
          el.dataset.below === '1'
            ? `translate3d(${px.toFixed(1)}px, ${(py + lift).toFixed(1)}px, 0) translate(-50%, 0)`
            : `translate3d(${px.toFixed(1)}px, ${(py - lift).toFixed(1)}px, 0) translate(-50%, -100%)`;
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [mounted, cache]);

  const setLabelEl = useCallback((id: string, el: HTMLDivElement | null) => {
    if (el) labelEls.current.set(id, el);
    else labelEls.current.delete(id);
  }, []);

  const nodeCount = sim.graph.nodes.length;
  return (
    <div
      ref={containerRef}
      className={className}
      role="img"
      aria-label={ariaLabel ?? `3D web of ${nodeCount.toLocaleString()} people and groups around you`}
      style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', background: pal.bg, ...style }}
    >
      {mounted && (
        <CanvasBoundary
          onError={() => {
            setCrashed(true);
            reportUnavailable('The 3D view could not start.');
          }}
        >
          <ForceGraph3D
            ref={fgRef as never}
            width={size.w}
            height={size.h}
            graphData={sim.graph}
            backgroundColor={pal.bg}
            showNavInfo={false}
            controlType="orbit"
            enableNodeDrag={false}
            enablePointerInteraction={!ambient}
            enableNavigationControls={!ambient}
            nodeRelSize={sim.relSize}
            nodeVal={nodeVal}
            nodeColor={nodeColor}
            nodeOpacity={0.95}
            nodeResolution={nodeCount > 1500 ? 6 : nodeCount > 700 ? 8 : 12}
            nodeThreeObject={nodeThreeObject}
            nodeLabel={noLabel}
            linkColor={linkColor}
            linkWidth={0}
            linkOpacity={dark ? 0.55 : 0.6}
            linkHoverPrecision={0}
            warmupTicks={reduced ? 80 : 20}
            cooldownTicks={reduced ? 0 : 140}
            cooldownTime={6000}
            d3AlphaDecay={0.04}
            d3VelocityDecay={0.35}
            onNodeClick={handleNodeClick}
            onNodeHover={handleNodeHover}
            onBackgroundClick={handleBackgroundClick}
          />
        </CanvasBoundary>
      )}
      {/* Vignette: the only gradient the design allows. */}
      <div
        aria-hidden
        style={{
          position: 'absolute', inset: 0, pointerEvents: 'none',
          background: `radial-gradient(ellipse at center, transparent ${dark ? 55 : 70}%, ${pal.bg} 100%)`,
        }}
      />
      <div aria-hidden style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }}>
        {labels.map((l) => (
          <div key={l.id} ref={(el) => setLabelEl(l.id, el)} data-below={l.below ? '1' : undefined} style={labelStyle(l.tone)}>
            <span>{l.text}</span>
            {l.sub && <span style={labelSubStyle}>{l.sub}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

const noLabel = () => '';

// Labels are HTML, so they read the theme tokens directly.
const labelBase: CSSProperties = {
  position: 'absolute', left: 0, top: 0, opacity: 0, willChange: 'transform',
  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1,
  padding: '3px 8px', borderRadius: 8, whiteSpace: 'nowrap', maxWidth: 240,
  font: '500 12px/16px var(--font-geist-sans, ui-sans-serif, system-ui, sans-serif)',
  color: 'var(--text)', background: 'color-mix(in srgb, var(--surface) 88%, transparent)', border: '1px solid var(--border)',
  boxShadow: 'var(--shadow-sm, none)',
  transition: 'opacity 160ms cubic-bezier(.2,.8,.2,1)',
};
const labelSubStyle: CSSProperties = { fontWeight: 400, fontSize: 11, lineHeight: '14px', color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 220 };
function labelStyle(tone: LabelSpec['tone']): CSSProperties {
  if (tone === 'you') {
    return {
      ...labelBase,
      font: '600 11px/14px var(--font-geist-mono, ui-monospace, monospace)',
      letterSpacing: '0.06em', textTransform: 'uppercase', color: '#FFFFFF',
      background: 'var(--accent)', border: '1px solid var(--accent)', borderRadius: 999, zIndex: 2,
    };
  }
  if (tone === 'selected') {
    return { ...labelBase, zIndex: 3, fontWeight: 600, background: 'var(--primary, var(--text))', color: 'var(--primary-ink, var(--bg))', border: '1px solid var(--primary, var(--text))' };
  }
  if (tone === 'uploader') {
    return { ...labelBase, color: 'var(--muted)', background: 'color-mix(in srgb, var(--panel, var(--bg)) 70%, transparent)', border: '1px solid transparent', boxShadow: 'none', padding: '2px 6px' };
  }
  if (tone === 'path') return { ...labelBase, zIndex: 1, border: '1px solid color-mix(in srgb, var(--accent) 45%, var(--border))' };
  return { ...labelBase, zIndex: tone === 'hover' ? 4 : 1 };
}
