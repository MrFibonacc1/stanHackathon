'use client';

// The flat (canvas 2D) web. Same props as the 3D canvas, built for large webs: links and nodes are
// painted in a few batched passes per frame, the layout freezes once it settles, and nothing is
// redrawn while the web is still (force-graph's autoPauseRedraw). Loaded through ./Web2D.tsx only.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import ForceGraph2D, { type ForceGraphMethods } from 'react-force-graph-2d';
import { forceRadial } from 'd3-force-3d';
import type { GraphData, GraphNode } from '@/lib/types';
import { getReduced, getReducedServer, subscribeReduced } from './device';
import { labelStyle, labelSubStyle } from './labelStyle';
import { hubLayer, withAlpha, type LayerKey } from './palette';
import {
  EMPTY_IDS, LARGE_WEB, SHELL, buildLinks, crowding, hash01, highlightSet, hubRadius, clusterRadius, isYou, labelFor, linkAlphaFor,
  linkRgba, nodeFill, nodeRadius, personVal, pickLabels, relevantSet, shellRadius, type BaseNode, type LabelSpec,
} from './shared';
import { useThemePalette } from './useThemePalette';
import type { Web3DProps } from './Web3DCanvas';

export type Web2DProps = Web3DProps;

type SimNode = BaseNode & { vx?: number; vy?: number; fx?: number; fy?: number };
interface SimLink {
  source: string | SimNode;
  target: string | SimNode;
  s: string;
  t: string;
  layerKey: LayerKey;
  strength: number;
}
interface SimGraph {
  graph: { nodes: SimNode[]; links: SimLink[] };
  neighbours: Map<string, Set<string>>;
  viewerId: string | null;
  relSize: number;
  linkAlpha: number;
}

/** Same idea as the 3D reconcile: node objects (and their x/y) survive web switches and expansions. */
function reconcile(cache: Map<string, SimNode>, data: GraphData): SimGraph {
  const incoming = new Map<string, GraphNode>();
  for (const n of data.nodes) incoming.set(n.id, n);
  for (const id of [...cache.keys()]) if (!incoming.has(id)) cache.delete(id);
  const built = buildLinks(data, incoming);
  const neighbours = built.neighbours;
  const links: SimLink[] = built.links.map((l) => ({ source: l.source, target: l.target, s: l.source, t: l.target, layerKey: l.layerKey, strength: l.strength }));
  const { shell, relSize } = crowding(data);
  // A flat ring has far less room than a sphere shell: spread the rings out more.
  const ring = shell * 1.25;

  let viewerId: string | null = null;
  const fresh: SimNode[] = [];
  const nodes: SimNode[] = [];
  for (const n of data.nodes) {
    let node = cache.get(n.id);
    if (node) Object.assign(node, n);
    else {
      node = { ...n, __deg: 0, __r: 0 };
      cache.set(n.id, node);
      fresh.push(node);
    }
    node.__deg = neighbours.get(n.id)?.size ?? 0;
    node.__you = isYou(n, data, viewerId);
    node.__r = shellRadius(n, node.__you, ring);
    if (node.__you) {
      viewerId = n.id;
      node.x = node.y = 0;
      node.fx = node.fy = 0;
    } else if (node.fx !== undefined) {
      node.fx = node.fy = undefined;
    }
    nodes.push(node);
  }
  // Seed new nodes on their ring, near a placed neighbour, so the first frame already reads.
  fresh.sort((a, b) => (a.hop ?? 9) - (b.hop ?? 9));
  for (const node of fresh) {
    if (node.x !== undefined) continue;
    let angle = hash01(node.id, 2) * Math.PI * 2;
    let bestHop = Infinity;
    for (const id of neighbours.get(node.id) ?? []) {
      const nb = cache.get(id);
      if (!nb || nb.x === undefined || (Math.abs(nb.x) < 1 && Math.abs(nb.y ?? 0) < 1)) continue;
      const h = nb.hop ?? 8;
      if (h < bestHop) {
        bestHop = h;
        angle = Math.atan2(nb.y ?? 0, nb.x) + (hash01(node.id, 4) - 0.5) * (node.kind === 'person' ? 0.9 : 0.4);
      }
    }
    const r = node.__r * (0.94 + hash01(node.id, 3) * 0.12);
    node.x = Math.cos(angle) * r;
    node.y = Math.sin(angle) * r;
  }
  return { graph: { nodes, links }, neighbours, viewerId, relSize, linkAlpha: linkAlphaFor(links.length) };
}

type FG = ForceGraphMethods<SimNode, SimLink>;
type Bucket = { color: string; nodes: SimNode[] };

const noop = () => {};
const replaceMode = () => 'replace';

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

let fontFamily = '';
function uiFont(): string {
  if (!fontFamily) fontFamily = getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif';
  return fontFamily;
}

/** Labels that always show, whatever the zoom: you, the selection and the path. */
const ALWAYS: LabelSpec['tone'][] = ['you', 'selected', 'path'];
const LABEL_ZOOM = 0.5;

export default function Web2DCanvas({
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
  recenterKey = 0,
  inset,
  ariaLabel,
  className,
  style,
}: Web2DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const fgRef = useRef<FG | undefined>(undefined);
  const hoverEl = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const reduced = useSyncExternalStore(subscribeReduced, getReduced, getReducedServer);
  const pal = useThemePalette();

  const [cache] = useState(() => new Map<string, SimNode>());
  const sim = useMemo(() => reconcile(cache, data), [cache, data]);
  const nodeCount = sim.graph.nodes.length;
  const large = nodeCount > LARGE_WEB;

  const pathKey = pathIds.join('>');
  const highlightKey = highlightIds.join('|');
  const highlight = useMemo(
    () => highlightSet(highlightIds, sim.viewerId),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- highlightKey stands in for highlightIds
    [highlightKey, sim.viewerId],
  );
  const relevant = useMemo(
    () => relevantSet(selectedId, pathIds, highlight, sim.neighbours, (id) => cache.get(id)?.kind, sim.viewerId),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- pathKey stands in for pathIds
    [selectedId, pathKey, sim, cache, highlight],
  );

  const live = useRef({ sim, onSelect, onHover, onBackgroundClick, size, inset, reduced, hoveredId });
  useEffect(() => {
    live.current = { sim, onSelect, onHover, onBackgroundClick, size, inset, reduced, hoveredId };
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
  const mounted = size !== null;

  // ---- what to paint, grouped by colour so each group is one fill() / stroke()
  const linkBuckets = useMemo(() => {
    const map = new Map<string, SimLink[]>();
    for (const l of sim.graph.links) {
      const c = linkRgba(pal, l.layerKey, l.strength, l.s, l.t, relevant, highlight, selectedId, sim.linkAlpha);
      let arr = map.get(c);
      if (!arr) map.set(c, (arr = []));
      arr.push(l);
    }
    // Dimmed threads first, lit ones on top.
    const dim = withAlpha(pal.dimLink, 1).replace(/,1\)$/, ',');
    const rank = (c: string) => (c.startsWith(dim) ? 0 : 1);
    return [...map.entries()].map(([color, links]) => ({ color, links })).sort((a, b) => rank(a.color) - rank(b.color));
  }, [sim, pal, relevant, highlight, selectedId]);

  const nodeBuckets = useMemo(() => {
    const people = new Map<string, SimNode[]>();
    const hubs = new Map<string, SimNode[]>();
    const clusters: SimNode[] = [];
    let you: SimNode | null = null;
    for (const n of sim.graph.nodes) {
      if (n.__you) {
        you = n;
        continue;
      }
      if (n.kind === 'cluster') {
        clusters.push(n);
        continue;
      }
      const target = n.kind === 'hub' ? hubs : people;
      const dim = relevant && !relevant.has(n.id);
      const c = n.kind === 'hub' ? (dim ? pal.dimNode : pal.layers[hubLayer(n.hubKind)]) : nodeFill(pal, n, relevant, selectedId, colorBy);
      let arr = target.get(c);
      if (!arr) target.set(c, (arr = []));
      arr.push(n);
    }
    const toList = (m: Map<string, SimNode[]>): Bucket[] => {
      const list = [...m.entries()].map(([color, nodes]) => ({ color, nodes }));
      // Dim nodes underneath everything else.
      return list.sort((a, b) => (a.color === pal.dimNode ? -1 : b.color === pal.dimNode ? 1 : 0));
    };
    return { people: toList(people), hubs: toList(hubs), clusters, you };
  }, [sim, pal, relevant, selectedId, colorBy]);

  const pathNodes = useMemo(
    () => pathIds.map((id) => cache.get(id)).filter((n): n is SimNode => !!n),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- pathKey stands in for pathIds
    [pathKey, sim, cache],
  );

  const labels = useMemo<LabelSpec[]>(
    () => (ambient ? [] : pickLabels((id) => cache.get(id), sim.graph.nodes, sim.viewerId, selectedId, pathIds, highlightIds, relevant)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- pathKey/highlightKey stand in for the arrays
    [ambient, sim, selectedId, pathKey, relevant, cache, highlightKey],
  );

  // ---- painting
  const relSize = sim.relSize;
  const paintPre = useCallback(
    (ctx: CanvasRenderingContext2D, k: number) => {
      ctx.lineCap = 'round';
      ctx.lineWidth = (pal.mode === 'dark' ? 0.7 : 0.8) / k;
      for (const b of linkBuckets) {
        ctx.strokeStyle = b.color;
        ctx.beginPath();
        for (const l of b.links) {
          const s = l.source as SimNode, t = l.target as SimNode;
          if (s.x === undefined || t.x === undefined) continue;
          ctx.moveTo(s.x, s.y ?? 0);
          ctx.lineTo(t.x, t.y ?? 0);
        }
        ctx.stroke();
      }
      if (pathNodes.length >= 2) {
        ctx.beginPath();
        ctx.moveTo(pathNodes[0].x ?? 0, pathNodes[0].y ?? 0);
        for (let i = 1; i < pathNodes.length; i++) ctx.lineTo(pathNodes[i].x ?? 0, pathNodes[i].y ?? 0);
        ctx.strokeStyle = pal.accent;
        ctx.lineWidth = 3 / k;
        ctx.stroke();
        // Marching dashes along the path: the 2D take on the 3D view's flowing beads.
        ctx.setLineDash([2 / k, 12 / k]);
        ctx.lineDashOffset = live.current.reduced ? 0 : -performance.now() / 45 / k;
        ctx.strokeStyle = pal.pathDot;
        ctx.lineWidth = 3.4 / k;
        ctx.stroke();
        ctx.setLineDash([]);
      }
    },
    [linkBuckets, pathNodes, pal],
  );

  const paintPost = useCallback(
    (ctx: CanvasRenderingContext2D, k: number) => {
      const minR = 1.3 / k;
      for (const b of nodeBuckets.people) {
        ctx.fillStyle = b.color;
        ctx.beginPath();
        for (const n of b.nodes) {
          if (n.x === undefined) continue;
          const r = Math.max(minR, nodeRadius(n, relSize) * 0.8);
          ctx.moveTo(n.x + r, n.y ?? 0);
          ctx.arc(n.x, n.y ?? 0, r, 0, Math.PI * 2);
        }
        ctx.fill();
      }
      // Hubs: small rounded squares in their layer colour.
      for (const b of nodeBuckets.hubs) {
        ctx.fillStyle = b.color;
        ctx.beginPath();
        for (const n of b.nodes) {
          if (n.x === undefined) continue;
          const r = Math.max(2 / k, hubRadius(n) * 0.55);
          roundRect(ctx, n.x - r, (n.y ?? 0) - r, r * 2, r * 2, r * 0.4);
        }
        ctx.fill();
      }
      // Clusters: a dashed ring ("more people in here").
      if (nodeBuckets.clusters.length) {
        ctx.setLineDash([3 / k, 3 / k]);
        ctx.lineWidth = 1.2 / k;
        for (const n of nodeBuckets.clusters) {
          if (n.x === undefined) continue;
          const dim = relevant && !relevant.has(n.id);
          ctx.strokeStyle = dim ? pal.dimNode : pal.muted;
          ctx.fillStyle = withAlpha(dim ? pal.dimNode : pal.cluster, 0.18);
          ctx.beginPath();
          ctx.arc(n.x, n.y ?? 0, clusterRadius(n) * 0.7, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.setLineDash([]);
      }
      // The selection gets a ring so it reads at any zoom.
      const sel = selectedId ? cache.get(selectedId) : undefined;
      if (sel && sel.x !== undefined && !sel.__you) {
        ctx.beginPath();
        ctx.arc(sel.x, sel.y ?? 0, Math.max(minR, nodeRadius(sel, relSize) * 0.8) + 4 / k, 0, Math.PI * 2);
        ctx.strokeStyle = pal.accent;
        ctx.lineWidth = 2 / k;
        ctx.stroke();
      }
      // You: an accent dot with a soft halo.
      const you = nodeBuckets.you;
      if (you && you.x !== undefined) {
        ctx.beginPath();
        ctx.arc(you.x, you.y ?? 0, 15, 0, Math.PI * 2);
        ctx.fillStyle = withAlpha(pal.accent, pal.mode === 'dark' ? 0.2 : 0.14);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(you.x, you.y ?? 0, 7, 0, Math.PI * 2);
        ctx.fillStyle = pal.accent;
        ctx.fill();
        ctx.lineWidth = 2 / k;
        ctx.strokeStyle = pal.mode === 'dark' ? '#FFFFFF' : pal.bg;
        ctx.stroke();
      }

      // Labels: pills in screen-space size. Names beyond you, the selection and the path only
      // appear once zoomed in enough to read them.
      const fs = 12 / k;
      ctx.font = `500 ${fs}px ${uiFont()}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const l of labels) {
        if (k < LABEL_ZOOM && !ALWAYS.includes(l.tone)) continue;
        const n = cache.get(l.id);
        if (!n || n.x === undefined) continue;
        const text = l.tone === 'you' ? 'YOU' : l.text;
        const w = ctx.measureText(text).width + 14 / k;
        const h = 20 / k;
        const r = n.__you ? 15 : Math.max(minR, nodeRadius(n, relSize) * (n.kind === 'hub' ? 0.55 : 0.8));
        const cy = l.below ? (n.y ?? 0) + r + 6 / k + h / 2 : (n.y ?? 0) - r - 6 / k - h / 2;
        let fill = withAlpha(pal.surface, 0.9), ink = pal.text, stroke: string | null = pal.border;
        if (l.tone === 'you') { fill = pal.accent; ink = '#FFFFFF'; stroke = null; }
        else if (l.tone === 'selected') { fill = pal.text; ink = pal.bg; stroke = null; }
        else if (l.tone === 'uploader') { fill = withAlpha(pal.bg, 0.75); ink = pal.muted; stroke = null; }
        else if (l.tone === 'path') stroke = withAlpha(pal.accent, 0.5);
        ctx.beginPath();
        roundRect(ctx, n.x - w / 2, cy - h / 2, w, h, l.tone === 'you' ? h / 2 : 7 / k);
        ctx.fillStyle = fill;
        ctx.fill();
        if (stroke) {
          ctx.strokeStyle = stroke;
          ctx.lineWidth = 1 / k;
          ctx.stroke();
        }
        ctx.fillStyle = ink;
        ctx.fillText(text, n.x, cy + 0.5 / k);
      }
    },
    [nodeBuckets, labels, pal, relSize, relevant, selectedId, cache],
  );

  const pointerArea = useCallback(
    (n: SimNode, color: string, ctx: CanvasRenderingContext2D, k: number) => {
      if (n.x === undefined) return;
      const base = n.__you ? 9 : n.kind === 'hub' ? hubRadius(n) * 0.6 : n.kind === 'cluster' ? clusterRadius(n) * 0.7 : nodeRadius(n, relSize) * 0.8;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(n.x, n.y ?? 0, Math.max(base, 4 / k) + 1 / k, 0, Math.PI * 2);
      ctx.fill();
    },
    [relSize],
  );
  const nodeVal = useCallback((n: object) => personVal(n as SimNode), []);

  // ---- forces (2D): rings by hop around you, light repulsion, soft links
  useEffect(() => {
    const fg = fgRef.current;
    if (!mounted || !fg) return;
    fg.d3Force('radial', forceRadial<SimNode>((n) => n.__r).strength((n) => (n.kind === 'hub' && n.hop === null ? 0 : 0.85)) as never);
    fg.d3Force('center', null);
    const charge = fg.d3Force('charge');
    charge?.strength?.(large ? -18 : -30);
    charge?.distanceMax?.(SHELL * 1.6);
    charge?.theta?.(1.1);
    const link = fg.d3Force('link');
    link?.distance?.(40);
    link?.strength?.(0.04);
    fg.d3ReheatSimulation();
    return () => {
      fg.d3Force('radial', null);
    };
  }, [mounted, large]);

  // ---- camera: fit a set of nodes inside the area the panels leave free
  const offset = useCallback(() => {
    const i = live.current.inset ?? {};
    return { dx: ((i.left ?? 0) - (i.right ?? 0)) / 2, dy: ((i.top ?? 0) - (i.bottom ?? 0)) / 2 };
  }, []);
  const fit = useCallback(
    (nodes: SimNode[], ms: number, minRadius = 60, maxZoom = 4, pad = 24) => {
      const fg = fgRef.current;
      const s = live.current.size;
      if (!fg || !s || nodes.length === 0) return;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const n of nodes) {
        if (n.x === undefined) continue;
        x0 = Math.min(x0, n.x); x1 = Math.max(x1, n.x);
        y0 = Math.min(y0, n.y ?? 0); y1 = Math.max(y1, n.y ?? 0);
      }
      if (!isFinite(x0)) return;
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      const bw = Math.max(x1 - x0, minRadius * 2), bh = Math.max(y1 - y0, minRadius * 2);
      const i = live.current.inset ?? {};
      const freeW = Math.max(200, s.w - (i.left ?? 0) - (i.right ?? 0) - pad * 2);
      const freeH = Math.max(200, s.h - (i.top ?? 0) - (i.bottom ?? 0) - pad * 2);
      const k = Math.min(maxZoom, freeW / bw, freeH / bh);
      const { dx, dy } = offset();
      const t = live.current.reduced ? 0 : ms;
      fg.zoom(k, t);
      fg.centerAt(cx - dx / k, cy - dy / k, t);
    },
    [offset],
  );
  const fitAll = useCallback((ms: number) => fit(live.current.sim.graph.nodes, ms), [fit]);

  // Frame the whole web as soon as it is laid out, then once more when the layout settles.
  const framed = useRef(false);
  const lastFly = useRef('');
  const lastHighlight = useRef('');
  useEffect(() => {
    if (!mounted || framed.current || nodeCount === 0) return;
    framed.current = true;
    fitAll(0);
  }, [mounted, nodeCount, fitAll]);
  // Refit once the layout settles, unless someone already moved the view.
  const userMoved = useRef(false);
  const handleEngineStop = useCallback(() => {
    if (!lastFly.current && !userMoved.current && !lastHighlight.current) fitAll(500);
  }, [fitAll]);
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const on = () => {
      userMoved.current = true;
    };
    el.addEventListener('pointerdown', on);
    el.addEventListener('wheel', on, { passive: true });
    return () => {
      el.removeEventListener('pointerdown', on);
      el.removeEventListener('wheel', on);
    };
  }, []);

  // ---- fly to the selection / frame the path
  useEffect(() => {
    const fg = fgRef.current;
    if (!mounted || !fg || ambient) return;
    if (!selectedId) {
      if (lastFly.current) {
        lastFly.current = '';
        fitAll(700);
      }
      return;
    }
    const key = `${selectedId}#${pathKey}`;
    if (lastFly.current === key) return;
    const node = cache.get(selectedId);
    if (!node || node.x === undefined) return;
    lastFly.current = key;
    if (pathNodes.length >= 2) fit(pathNodes, 800, 70, 3, 90); // room for the name pills
    else {
      const nb = node.kind === 'hub' ? [...(sim.neighbours.get(node.id) ?? [])].map((id) => cache.get(id)).filter((n): n is SimNode => !!n) : [];
      fit([node, ...nb], 800, node.kind === 'hub' ? 90 : 45, 3, 70);
    }
  }, [mounted, ambient, selectedId, pathKey, pathNodes, sim, cache, fit, fitAll]);

  // ---- frame a highlighted set while nothing is selected
  useEffect(() => {
    if (!mounted || ambient || selectedId || lastHighlight.current === highlightKey) return;
    const had = lastHighlight.current !== '';
    lastHighlight.current = highlightKey;
    if (!highlightKey) {
      if (had) fitAll(700);
      return;
    }
    const nodes = highlightIds.map((id) => cache.get(id)).filter((n): n is SimNode => !!n);
    if (sim.viewerId && cache.get(sim.viewerId)) nodes.push(cache.get(sim.viewerId)!);
    fit(nodes, 800, 90, 3);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- highlightKey stands in for highlightIds
  }, [mounted, ambient, highlightKey, selectedId, sim, cache, fit, fitAll]);

  // ---- explicit recenter
  const lastRecenter = useRef(recenterKey);
  useEffect(() => {
    if (lastRecenter.current === recenterKey) return;
    lastRecenter.current = recenterKey;
    fitAll(600);
  }, [recenterKey, fitAll]);

  // ---- panels opening or closing: slide the view so the same point stays in the free area
  const lastOffset = useRef<{ dx: number; dy: number } | null>(null);
  const insetKey = `${inset?.top ?? 0}|${inset?.right ?? 0}|${inset?.bottom ?? 0}|${inset?.left ?? 0}`;
  useEffect(() => {
    const fg = fgRef.current;
    if (!mounted || !fg) return;
    const o = offset();
    const prev = lastOffset.current;
    lastOffset.current = o;
    if (!prev || (prev.dx === o.dx && prev.dy === o.dy)) return;
    const k = fg.zoom();
    const c = fg.centerAt();
    fg.centerAt(c.x - (o.dx - prev.dx) / k, c.y - (o.dy - prev.dy) / k, live.current.reduced ? 0 : 300);
  }, [mounted, insetKey, offset]);

  // ---- pause when the tab is hidden or the canvas is off screen
  useEffect(() => {
    const fg = fgRef.current;
    const el = containerRef.current;
    if (!mounted || !fg || !el) return;
    let onScreen = true;
    const sync = () => (onScreen && !document.hidden ? fg.resumeAnimation() : fg.pauseAnimation());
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

  // ---- hover: one HTML label, placed by hand (no React render, no canvas redraw)
  const hoverNode = useRef<SimNode | null>(null);
  const placeHover = useCallback(() => {
    const el = hoverEl.current;
    const fg = fgRef.current;
    const n = hoverNode.current;
    if (!el) return;
    if (!n || !fg || n.x === undefined) {
      el.style.opacity = '0';
      return;
    }
    const p = fg.graph2ScreenCoords(n.x, n.y ?? 0);
    const k = fg.zoom();
    const r = (n.__you ? 15 : nodeRadius(n, relSize) * 0.8) * k + 8;
    el.style.opacity = '1';
    el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${(p.y - r).toFixed(1)}px, 0) translate(-50%, -100%)`;
  }, [relSize]);
  const showHover = useCallback(
    (n: SimNode | null) => {
      const el = hoverEl.current;
      hoverNode.current = n;
      if (el && n) {
        const spec = labelFor(n, 'hover');
        (el.firstChild as HTMLElement).textContent = spec.text;
        const sub = el.lastChild as HTMLElement;
        sub.textContent = spec.sub ?? '';
        sub.style.display = spec.sub ? '' : 'none';
      }
      placeHover();
    },
    [placeHover],
  );
  const labelIds = useMemo(() => new Set(labels.map((l) => l.id)), [labels]);
  const handleNodeHover = useCallback(
    (n: SimNode | null) => {
      if (containerRef.current) containerRef.current.style.cursor = n ? 'pointer' : '';
      // Skip the hover label when the node already carries a readable label on the canvas.
      const labelled = !!n && labelIds.has(n.id) && (fgRef.current?.zoom() ?? 1) >= LABEL_ZOOM;
      showHover(labelled ? null : n);
      live.current.onHover?.(n);
    },
    [showHover, labelIds],
  );
  // A row hovered in a list elsewhere.
  useEffect(() => {
    if (!mounted) return;
    showHover(hoveredId ? cache.get(hoveredId) ?? null : null);
  }, [mounted, hoveredId, cache, showHover]);

  const handleNodeClick = useCallback((n: SimNode) => live.current.onSelect?.(n), []);
  const handleBackgroundClick = useCallback(() => live.current.onBackgroundClick?.(), []);

  const animatePath = pathNodes.length >= 2 && !reduced;
  return (
    <div
      ref={containerRef}
      className={className}
      role="img"
      aria-label={ariaLabel ?? `Web of ${nodeCount.toLocaleString()} people and groups around you`}
      style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', background: pal.bg, ...style }}
    >
      {mounted && (
        <ForceGraph2D
          ref={fgRef as never}
          width={size.w}
          height={size.h}
          graphData={sim.graph}
          backgroundColor={pal.bg}
          nodeRelSize={relSize}
          nodeVal={nodeVal}
          nodeLabel={noLabel}
          nodeCanvasObjectMode={replaceMode}
          nodeCanvasObject={noop}
          nodePointerAreaPaint={pointerArea as never}
          linkVisibility={false}
          onRenderFramePre={paintPre}
          onRenderFramePost={paintPost}
          autoPauseRedraw={!animatePath}
          enableNodeDrag={!large && !ambient}
          enablePointerInteraction={!ambient}
          enableZoomInteraction={!ambient}
          enablePanInteraction={!ambient}
          minZoom={0.05}
          maxZoom={12}
          warmupTicks={reduced ? 120 : large ? 15 : 20}
          cooldownTicks={reduced ? 0 : large ? 120 : 160}
          cooldownTime={5000}
          d3AlphaDecay={0.045}
          d3VelocityDecay={0.4}
          onEngineStop={handleEngineStop}
          onNodeClick={handleNodeClick as never}
          onNodeHover={handleNodeHover as never}
          onBackgroundClick={handleBackgroundClick}
          onZoom={placeHover}
        />
      )}
      <div aria-hidden style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }}>
        {!ambient && (
          <div ref={hoverEl} style={labelStyle('hover')}>
            <span />
            <span style={labelSubStyle} />
          </div>
        )}
      </div>
    </div>
  );
}

const noLabel = () => '';
