'use client';

import { useMemo, useState } from 'react';
import type { GraphData, GraphNode, PersonId } from '@/lib/types';
import { hopBadgeStyle, ordinal, roleLine } from './meta';

interface Props {
  graph: GraphData;
  selectedId: string | null;
  notice: string | null;
  onPick: (id: PersonId, name?: string) => void;
  onHover: (id: string | null) => void;
}

const PAGE = 150;

/** 2D fallback: the same people grouped by distance. Also the screen-reader path to all data. */
export function ListView({ graph, selectedId, notice, onPick, onHover }: Props) {
  const [limits, setLimits] = useState<Record<string, number>>({});

  const { groups, via } = useMemo(() => {
    const byId = new Map<string, GraphNode>();
    for (const n of graph.nodes) byId.set(n.id, n);
    const adj = new Map<string, string[]>();
    for (const l of graph.links) {
      if (!adj.has(l.source)) adj.set(l.source, []);
      if (!adj.has(l.target)) adj.set(l.target, []);
      adj.get(l.source)!.push(l.target);
      adj.get(l.target)!.push(l.source);
    }
    // "via whom": a neighbour one step closer to you (or the shared hub).
    const viaMap = new Map<string, string>();
    for (const n of graph.nodes) {
      if (n.kind !== 'person' || !n.hop || n.hop < 2) continue;
      let best: GraphNode | undefined;
      for (const id of adj.get(n.id) ?? []) {
        const nb = byId.get(id);
        if (!nb || nb.kind === 'cluster') continue;
        if (nb.kind === 'person' && nb.hop !== null && nb.hop === n.hop - 1) {
          best = nb;
          break;
        }
        if (nb.kind === 'hub' && !best) best = nb;
      }
      if (best) viaMap.set(n.id, best.label);
    }
    const buckets = new Map<string, GraphNode[]>();
    for (const n of graph.nodes) {
      if (n.kind !== 'person' || n.hop === 0) continue;
      const key = n.hop === null || n.hop > 3 ? 'far' : String(n.hop);
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key)!.push(n);
    }
    for (const list of buckets.values()) list.sort((a, b) => b.val - a.val || a.label.localeCompare(b.label));
    const order = ['1', '2', '3', 'far'].filter((k) => buckets.has(k));
    return { groups: order.map((k) => ({ key: k, people: buckets.get(k)! })), via: viaMap };
  }, [graph]);

  return (
    <div className="wx-list" role="region" aria-label="People grouped by distance">
      {notice && <p className="wx-list-notice" role="status">{notice}</p>}
      {groups.length === 0 && <p className="wx-note">No people at this depth yet.</p>}
      {groups.map((g) => {
        const limit = limits[g.key] ?? PAGE;
        return (
          <section key={g.key}>
            <h2>
              <span>{g.key === 'far' ? 'Further out' : `${ordinal(Number(g.key))} degree`}</span>
              <span className="wx-mono">{g.people.length.toLocaleString()}</span>
            </h2>
            <ul>
              {g.people.slice(0, limit).map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    data-active={p.id === selectedId || undefined}
                    onClick={() => onPick(p.id, p.label)}
                    onMouseEnter={() => onHover(p.id)}
                    onMouseLeave={() => onHover(null)}
                  >
                    <span className="wx-hop" style={hopBadgeStyle(p.hop)}>{p.hop ?? '–'}</span>
                    <span className="wx-list-name">{p.label}</span>
                    <span className="wx-list-role">{roleLine(p)}</span>
                    <span className="wx-list-via">{via.has(p.id) ? `via ${via.get(p.id)}` : p.hop === 1 ? 'direct' : ''}</span>
                  </button>
                </li>
              ))}
            </ul>
            {g.people.length > limit && (
              <button type="button" className="wx-link wx-list-more" onClick={() => setLimits((l) => ({ ...l, [g.key]: limit + PAGE }))}>
                Show {Math.min(PAGE, g.people.length - limit)} more
              </button>
            )}
          </section>
        );
      })}
    </div>
  );
}
