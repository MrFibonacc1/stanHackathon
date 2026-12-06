'use client';

import { useEffect, useRef } from 'react';
import type { WebId } from '@/lib/types';
import { IconColumns, IconCube, IconList, IconRings, IconTarget } from './icons';
import { WEB_OPTIONS, webColor } from './meta';

export type CanvasView = 'rings' | 'columns' | '2d' | '3d';
export type ExplorerView = CanvasView | 'list';

const VIEWS: { id: CanvasView; label: string; title: string; icon?: React.ReactNode }[] = [
  { id: 'rings', label: 'Rings', title: 'Rings: you in the middle, the closest people round you', icon: <IconRings /> },
  { id: 'columns', label: 'Columns', title: 'Columns: routes from you to the people you want to reach', icon: <IconColumns /> },
  { id: '2d', label: '2D', title: 'Flat web: fastest, best for large webs' },
  { id: '3d', label: '3D', title: '3D web' },
];

interface Props {
  web: WebId;
  /** Webs not to offer (Followers / Following before Instagram data is added). */
  hidden?: WebId[];
  onWeb: (web: WebId) => void;
  view: ExplorerView;
  /** The canvas view the list button returns to. */
  canvasView: CanvasView;
  onView: (v: ExplorerView) => void;
  canUse3d: boolean;
  onRecenter: () => void;
  busy: boolean;
  /** The lens picker, shown before the web switcher. */
  lens?: React.ReactNode;
}

/** Floating bar over the canvas: the web switcher (a segmented control) and the view tools. */
export function TopBar({ web, onWeb, hidden, view, canvasView, onView, canUse3d, onRecenter, busy, lens }: Props) {
  const rowRef = useRef<HTMLDivElement>(null);
  // Keep the chosen web visible when the switcher scrolls (narrow screens, deep links).
  useEffect(() => {
    const row = rowRef.current;
    const el = row?.querySelector<HTMLElement>('[data-active]');
    if (!row || !el) return;
    const left = el.offsetLeft - row.offsetLeft;
    if (left < row.scrollLeft || left + el.offsetWidth > row.scrollLeft + row.clientWidth) {
      row.scrollTo({ left: left - (row.clientWidth - el.offsetWidth) / 2 });
    }
  }, [web]);
  return (
    <div className="wx-top">
      {lens}
      <div className="wx-webs-wrap wx-glass">
        <div ref={rowRef} className="wx-webs" role="radiogroup" aria-label="Web type">
          {WEB_OPTIONS.filter((w) => !hidden?.includes(w.id)).map((w) => (
            <button
              key={w.id}
              type="button"
              role="radio"
              aria-checked={web === w.id}
              className="wx-web"
              data-active={web === w.id || undefined}
              style={{ '--wc': webColor(w.id) } as React.CSSProperties}
              onClick={() => onWeb(w.id)}
              title={`Show ${w.long}`}
            >
              {w.id !== 'all' && <span className="wx-dot" />}
              {w.label}
            </button>
          ))}
        </div>
        <span className="wx-busy" data-on={busy || undefined} aria-hidden />
      </div>
      <div className="wx-tools wx-glass">
        <div className="wx-viewseg" role="radiogroup" aria-label="Web view">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              role="radio"
              aria-checked={view === v.id}
              aria-label={v.icon ? v.label : undefined}
              data-active={view === v.id || undefined}
              data-word={v.icon ? '' : undefined}
              disabled={v.id === '3d' && !canUse3d}
              onClick={() => onView(v.id)}
              title={v.id === '3d' && !canUse3d ? '3D is not available on this device' : v.title}
            >
              {v.icon}
              {v.icon ? <span>{v.label}</span> : v.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="wx-icon-btn"
          aria-pressed={view === 'list'}
          onClick={() => onView(view === 'list' ? canvasView : 'list')}
          title={view === 'list' ? 'Back to the web' : 'Show as a list'}
          aria-label={view === 'list' ? 'Back to the web' : 'Show as a list'}
        >
          {view === 'list' ? <IconCube /> : <IconList />}
        </button>
        {(view === '2d' || view === '3d') && (
          <button type="button" className="wx-icon-btn" onClick={onRecenter} title="Recenter" aria-label="Recenter the web">
            <IconTarget />
          </button>
        )}
      </div>
    </div>
  );
}
