'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { GraphData, GraphNode, PathResult, PersonId } from '@/lib/types';
import { avatarStyle, initials } from '@/components/explorer/meta';
import { GroupCards, ViewHint } from './GroupCards';
import { buildModel, composeRing, groupCount, groupTitle, RING_NAMES, type Group, type Lite } from './model';
import './webviews.css';

export interface RingsProps {
  graph: GraphData;
  selectedId: string | null;
  /** The path to the selected person (warmest or shortest, as the person panel shows). */
  path: PathResult | null;
  highlightIds: string[];
  hoveredId: string | null;
  viewerName: string;
  maxHops: 1 | 2 | 3;
  onPick: (id: PersonId, name?: string) => void;
  onDraft: (person: Lite, via?: Lite) => void;
  onClear: () => void;
  onDeeper: () => void;
}

interface Item {
  key: string;
  ring: number;
  node?: GraphNode;
  group?: Group;
  size: number;
  /** Room for the name under the dot. */
  lw?: number;
  ids: string[];
  pref: number;
  angle: number;
  x: number;
  y: number;
}

const TAU = Math.PI * 2;
const TOP = -Math.PI / 2;
const wrap = (a: number) => ((a % TAU) + TAU) % TAU;
const circDist = (a: number, b: number) => {
  const d = Math.abs(wrap(a) - wrap(b));
  return Math.min(d, TAU - d);
};
const circMean = (as: number[]): number | null => {
  if (!as.length) return null;
  let s = 0;
  let c = 0;
  for (const a of as) {
    s += Math.sin(a);
    c += Math.cos(a);
  }
  return Math.atan2(s, c);
};
function hashAngle(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return ((h >>> 0) / 4294967295) * TAU;
}
const FACE = { 1: 44, 2: 34, 3: 30 } as Record<number, number>;
const bubbleSize = (count: number, ring: number) => Math.round(Math.min(68, Math.max(36, 26 + 9 * Math.log2(count + 1))) * (ring === 1 ? 1 : 0.94));

/** Smooth curve through points (Catmull-Rom as cubic Béziers). */
function curve(pts: { x: number; y: number }[]): string {
  if (pts.length < 2) return '';
  if (pts.length === 2) {
    const [a, b] = pts;
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    return `M${a.x},${a.y} Q${mx - dy * 0.14},${my + dx * 0.14} ${b.x},${b.y}`;
  }
  let d = `M${pts[0].x},${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C${c1x},${c1y} ${c2x},${c2y} ${p2.x},${p2.y}`;
  }
  return d;
}

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      setSize((s) => (Math.abs(s.w - width) < 1 && Math.abs(s.h - height) < 1 ? s : { w: width, h: height }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/** You in the middle, three quiet rings, a handful of faces and group bubbles on each. */
export function Rings({ graph, selectedId, path, highlightIds, hoveredId, viewerName, maxHops, onPick, onDraft, onClear, onDeeper }: RingsProps) {
  const model = useMemo(() => buildModel(graph), [graph]);
  const [stageRef, { w, h }] = useSize<HTMLDivElement>();
  const [openKey, setOpenKey] = useState<string | null>(null);

  const layout = useMemo(() => {
    if (w < 40 || h < 40) return null;
    const cx = w / 2;
    const cy = h / 2 + 6;
    const R = Math.max(110, Math.min(w / 2 - (w < 520 ? 22 : 44), h / 2 - 34));
    const k = Math.min(1, Math.max(0.74, R / 330)); // smaller dots on small stages
    // Outer rings with nobody on them give their room to the inner ones.
    const t2 = model.total(2);
    const t3 = model.total(3);
    const radii = t3 === 0 && t2 <= 3 ? [0, R * 0.52, R * 0.8, R * 0.98] : t3 === 0 ? [0, R * 0.42, R * 0.76, R * 0.98] : R < 260 ? [0, R * 0.42, R * 0.72, R * 0.98] : [0, R * 0.37, R * 0.69, R * 0.98];
    const items: Item[] = [];
    const angleOfPerson = new Map<string, number>();
    const gaps: number[] = [0];
    for (const ring of [1, 2, 3]) {
      const r = radii[ring];
      const gap = Math.min(1.4, 132 / r); // room for the ring label at the top
      gaps.push(gap);
      const arc = (TAU - gap) * r;
      const spacing = (ring === 1 ? 84 : ring === 2 ? 88 : 92) * Math.max(k, 0.92);
      const cap = Math.max(ring === 1 ? 4 : 3, Math.min(ring === 1 ? 12 : 14, Math.floor(arc / spacing)));
      const { faces, groups } = composeRing(model, ring, cap);
      const ringItems: Item[] = [];
      for (const n of faces) {
        const v = model.via.get(n.id);
        const pref = angleOfPerson.get(v?.id ?? '') ?? hashAngle(model.groupOf.get(n.id)?.key ?? n.id);
        ringItems.push({ key: n.id, ring, node: n, size: Math.round(FACE[ring] * k), ids: [n.id], pref, angle: 0, x: 0, y: 0 });
      }
      for (const g of groups) {
        const vias = g.people.slice(0, 60).map((p) => angleOfPerson.get(model.via.get(p.id)?.id ?? '')).filter((a): a is number => a !== undefined);
        const pref = g.kind === 'more' ? TOP - gap / 2 - 0.2 : circMean(vias) ?? hashAngle(g.key);
        ringItems.push({ key: `${g.key}|${ring}`, ring, group: g, size: Math.round((g.people.length === 0 ? 36 : bubbleSize(groupCount(g), ring)) * k), ids: g.people.map((p) => p.id), pref, angle: 0, x: 0, y: 0 });
      }
      // Even slots round the ring (leaving the top for the label); keep the order that best matches
      // each item's preferred angle so groups sit near the friends who open them.
      const n = ringItems.length;
      const a0 = TOP + gap / 2;
      const step = (TAU - gap) / Math.max(1, n);
      const slots = Array.from({ length: n }, (_, i) => a0 + (i + 0.5) * step);
      if (n === 1 && ring > 1 && circDist(ringItems[0].pref, TOP) > gap / 2 + 0.2) {
        ringItems[0].angle = ringItems[0].pref;
      } else if (ring === 1) {
        ringItems.forEach((it, i) => (it.angle = slots[i]));
      } else {
        const sorted = [...ringItems].sort((a, b) => wrap(a.pref - a0) - wrap(b.pref - a0));
        let bestK = 0;
        let bestCost = Infinity;
        for (let k = 0; k < n; k++) {
          let cost = 0;
          for (let i = 0; i < n; i++) cost += circDist(sorted[i].pref, slots[(i + k) % n]);
          if (cost < bestCost) {
            bestCost = cost;
            bestK = k;
          }
        }
        sorted.forEach((it, i) => (it.angle = slots[(i + bestK) % n]));
      }
      const lw = Math.round(Math.max(56, Math.min(116, step * r - 8)));
      for (const it of ringItems) {
        it.lw = lw;
        it.x = cx + Math.cos(it.angle) * r;
        it.y = cy + Math.sin(it.angle) * r;
        for (const id of it.ids) angleOfPerson.set(id, it.angle);
        items.push(it);
      }
    }
    return { cx, cy, R, k, radii, items, angleOfPerson };
  }, [w, h, model]);

  // ---- the selected path: faces for everyone on it (even those tucked into a group), one smooth curve
  const focus = useMemo(() => {
    if (!layout) return null;
    const people = path?.found ? path.people.map((p) => ({ id: p.id, name: p.name })) : selectedId && !selectedId.startsWith('hub:') && selectedId !== model.viewer?.id ? [{ id: model.viewer?.id ?? '', name: '' }, { id: selectedId, name: model.byId.get(selectedId)?.label ?? '' }] : [];
    if (people.length < 2) return null;
    const faceAt = new Map(layout.items.filter((i) => i.node).map((i) => [i.node!.id, i]));
    const groupAt = new Map<string, Item>();
    for (const it of layout.items) if (it.group) for (const id of it.ids) groupAt.set(id, it);
    const pts: { x: number; y: number }[] = [{ x: layout.cx, y: layout.cy }];
    const extra: { id: string; name: string; ring: number; x: number; y: number; node?: GraphNode }[] = [];
    const on = new Set<string>();
    let lastAngle = TOP + 0.6;
    people.slice(1).forEach((p, i) => {
      const node = model.byId.get(p.id);
      const face = faceAt.get(p.id);
      if (face) {
        pts.push({ x: face.x, y: face.y });
        on.add(face.key);
        lastAngle = face.angle;
        return;
      }
      // Along a route, each step sits one ring further out, so the curve reads outward.
      const hop = node?.hop ?? i + 1;
      const ring = Math.min(3, Math.max(1, path?.found ? Math.max(hop, i + 1) : hop));
      const g = groupAt.get(p.id);
      const r = layout.radii[ring];
      // Beside the group bubble they belong to when it is on that ring, else straight out from the last step.
      const a = g && g.ring === ring ? g.angle + (g.size / 2 + FACE[ring] / 2 + 4) / r : lastAngle;
      const x = layout.cx + Math.cos(a) * r;
      const y = layout.cy + Math.sin(a) * r;
      lastAngle = a;
      pts.push({ x, y });
      extra.push({ id: p.id, name: node?.label ?? p.name, ring, x, y, node });
    });
    return { d: path?.found ? curve(pts) : '', extra, on, ids: new Set(people.map((p) => p.id)) };
  }, [layout, path, selectedId, model]);

  const highlight = useMemo(() => new Set(highlightIds), [highlightIds]);
  const openGroup = openKey ? layout?.items.find((i) => i.key === openKey)?.group ?? null : null;
  const hasFocus = !!focus;
  const hasHighlight = !hasFocus && highlight.size > 0;
  const viewer = model.viewer;
  const pathActive = !!focus?.d;

  const ringLabel = (ring: number) => {
    const total = model.total(ring);
    return total ? `${RING_NAMES[ring]} · ${total.toLocaleString()}` : RING_NAMES[ring];
  };

  return (
    <div className="wv wv-rings-wrap" data-cards={openGroup ? '' : undefined}>
      <div
        ref={stageRef}
        className="wv-stage"
        data-focus={pathActive || undefined}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClear();
        }}
      >
        <ViewHint view="rings" />
        <span className="wv-legend" aria-hidden><span className="wv-legend-dot" />On Stan Campaigns</span>
        {layout && (
          <>
            <svg className="wv-svg" width={w} height={h} aria-hidden>
              {[1, 2, 3].map((r) => (
                <circle key={r} cx={layout.cx} cy={layout.cy} r={layout.radii[r]} className="wv-ring" data-empty={model.total(r) === 0 || undefined} />
              ))}
              {focus?.d && <path key={focus.d} d={focus.d} className="wv-path" pathLength={1} />}
            </svg>
            {[1, 2, 3].map((r) => (
              <span key={r} className="wv-ring-label" style={{ left: layout.cx, top: layout.cy - layout.radii[r] }}>
                {ringLabel(r)}
              </span>
            ))}
            <button
              type="button"
              className="wv-you"
              style={{ left: layout.cx, top: layout.cy, '--s': `${Math.round(52 * layout.k)}px` } as React.CSSProperties}
              onClick={() => viewer && onPick(viewer.id, viewer.label)}
              aria-label={`You, ${viewerName}`}
            >
              <span className="wv-dot" aria-hidden>{initials(viewerName)}</span>
              <span className="wv-name">You</span>
            </button>
            {layout.items.map((it, i) => {
              const on = hasFocus ? focus!.on.has(it.key) : hasHighlight ? it.ids.some((id) => highlight.has(id)) : true;
              const hover = !!hoveredId && it.ids.includes(hoveredId);
              const delay = { '--d': `${it.ring * 90 + i * 14}ms`, left: it.x, top: it.y, '--s': `${it.size}px`, '--lw': `${it.lw ?? 112}px` } as React.CSSProperties;
              if (it.node) {
                const n = it.node;
                const sel = n.id === selectedId;
                return (
                  <button
                    key={it.key}
                    type="button"
                    className="wv-face"
                    data-ring={it.ring}
                    data-dim={!on || undefined}
                    data-on={(hasFocus && on) || sel || undefined}
                    data-hover={hover || undefined}
                    data-member={n.isUploader || undefined}
                    style={delay}
                    onClick={() => onPick(n.id, n.label)}
                    aria-label={`${n.label}${n.company ? `, ${n.company}` : ''}, ${RING_NAMES[it.ring]}${n.isUploader ? ', on Stan Campaigns' : ''}`}
                    title={[n.label, [n.position, n.company].filter(Boolean).join(' · ')].filter(Boolean).join('\n')}
                  >
                    <span className="wv-dot" style={avatarStyle(n.hop)} aria-hidden>{initials(n.label)}</span>
                    <span className="wv-name">{it.ring === 3 ? n.label : n.label.split(' ')[0]}</span>
                  </button>
                );
              }
              const g = it.group!;
              const deeper = g.kind === 'more' && g.people.length === 0 && it.ring > maxHops;
              const count = groupCount(g);
              return (
                <button
                  key={it.key}
                  type="button"
                  className="wv-bubble"
                  data-ring={it.ring}
                  data-more={g.kind === 'more' || undefined}
                  data-dim={!on || undefined}
                  data-open={openKey === it.key || undefined}
                  data-hover={hover || undefined}
                  style={delay}
                  onClick={() => (deeper ? onDeeper() : setOpenKey(openKey === it.key ? null : it.key))}
                  aria-label={deeper ? `${count.toLocaleString()} more further out. Load them.` : `${groupTitle(g)}. Show everyone.`}
                  aria-expanded={deeper ? undefined : openKey === it.key}
                  title={deeper ? 'Load the next ring' : `${groupTitle(g)}: show everyone`}
                >
                  <span className="wv-dot" aria-hidden>
                    {g.kind === 'more' ? `+${count >= 1000 ? `${(count / 1000).toFixed(count >= 10000 ? 0 : 1)}k` : count}` : count >= 1000 ? `${(count / 1000).toFixed(1)}k` : count}
                  </span>
                  <span className="wv-name">{g.kind === 'more' ? (deeper ? 'Load more' : 'Others') : g.label}</span>
                </button>
              );
            })}
            {focus?.extra.map((p) => (
              <button
                key={`x-${p.id}`}
                type="button"
                className="wv-face"
                data-ring={p.ring}
                data-on
                data-extra
                style={{ left: p.x, top: p.y, '--s': `${FACE[p.ring]}px`, '--d': '0ms' } as React.CSSProperties}
                onClick={() => onPick(p.id, p.name)}
                aria-label={p.name}
                title={p.name}
              >
                <span className="wv-dot" style={avatarStyle(p.node?.hop ?? p.ring)} aria-hidden>{initials(p.name)}</span>
                <span className="wv-name">{p.name}</span>
              </button>
            ))}
          </>
        )}
      </div>
      {openGroup && (
        <GroupCards
          key={openKey}
          group={openGroup}
          model={model}
          selectedId={selectedId}
          onClose={() => setOpenKey(null)}
          onPick={onPick}
          onDraft={onDraft}
          onDeeper={openGroup.hop > maxHops ? onDeeper : undefined}
        />
      )}
    </div>
  );
}

export default Rings;
