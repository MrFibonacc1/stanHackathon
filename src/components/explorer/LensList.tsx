'use client';

import { useMemo } from 'react';
import type { LensInfo } from '@/lib/api-client';
import type { GraphData, GraphNode, LensId, PersonId } from '@/lib/types';
import { avatarStyle, initials } from './meta';

interface Props {
  lens: LensId;
  info: LensInfo | undefined;
  /** The web on screen; its `lens` holds the ranking once the lens has loaded. */
  graph: GraphData | null;
  loading: boolean;
  limit: number;
  selectedId: string | null;
  onPick: (id: PersonId, name?: string) => void;
  onHover: (id: string | null) => void;
  onClear: () => void;
}

/** The ranked people behind the active lens, best first. A click selects them in the web. */
export function LensList({ lens, info, graph, loading, limit, selectedId, onPick, onHover, onClear }: Props) {
  const ranked = graph?.lens?.id === lens ? graph.lens.ranked : null;
  const nodes = useMemo(() => {
    const m = new Map<string, GraphNode>();
    for (const n of graph?.nodes ?? []) m.set(n.id, n);
    return m;
  }, [graph]);
  const title = info?.label ?? graph?.lens?.label ?? 'Ranked';

  return (
    <section className="wx-section wx-lens-list" aria-label={`${title}, ranked`}>
      <div className="wx-label-row">
        <h2 className="wx-lens-title">
          {title}
          {ranked && <span className="wx-mono"> · top {Math.min(limit, ranked.length)}</span>}
        </h2>
        <button type="button" className="wx-link" onClick={onClear} title="Show everyone again">
          Everyone
        </button>
      </div>
      {info?.note && <p className="wx-note">{info.note}</p>}
      {loading || (!ranked && !graph) ? (
        <div className="wx-skel-list" role="status" aria-label="Loading the ranking">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="wx-skel" style={{ height: 44 }} />
          ))}
        </div>
      ) : !ranked ? (
        <p className="wx-note wx-panel-empty">This ranking is not available yet.</p>
      ) : ranked.length === 0 ? (
        <div className="wx-panel-empty">
          <p className="wx-note">No one fits this lens{graph && graph.web !== 'all' ? ' in this web' : ''} yet. Try another web or clear the fields.</p>
        </div>
      ) : (
        <ol className="wx-rank-list">
          {ranked.map((r) => {
            const n = nodes.get(r.id);
            const name = n?.label ?? r.id;
            const line = n ? [n.position, n.company].filter(Boolean).join(' · ') : '';
            return (
              <li key={r.id}>
                <button
                  type="button"
                  className="wx-rank-row"
                  data-active={selectedId === r.id || undefined}
                  onClick={() => onPick(r.id, name)}
                  onMouseEnter={() => onHover(r.id)}
                  onMouseLeave={() => onHover(null)}
                  onFocus={() => onHover(r.id)}
                  onBlur={() => onHover(null)}
                  title="Show in the web and light the path"
                >
                  <span className="wx-mono wx-rank-num">{r.rank}</span>
                  <span className="wx-avatar wx-avatar-sm" style={avatarStyle(n?.hop)} aria-hidden>
                    {initials(name)}
                  </span>
                  <span className="wx-step-text">
                    <span>{name}</span>
                    {line && <span>{line}</span>}
                    <span className="wx-mono wx-rank-value">{r.valueLabel}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
