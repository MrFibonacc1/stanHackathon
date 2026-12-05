'use client';

import { useEffect, useRef } from 'react';
import type { WebId } from '@/lib/types';
import { IconCube, IconList, IconTarget } from './icons';
import { WEB_OPTIONS, webColor } from './meta';

export type ExplorerView = '2d' | '3d' | 'list';

interface Props {
  web: WebId;
  onWeb: (web: WebId) => void;
  view: ExplorerView;
  /** The canvas view the list button returns to. */
  canvasView: '2d' | '3d';
  onView: (v: ExplorerView) => void;
  canUse3d: boolean;
  onRecenter: () => void;
  busy: boolean;
  /** The lens picker, shown before the web switcher. */
  lens?: React.ReactNode;
}

/** Floating bar over the canvas: the web switcher (a segmented control) and the view tools. */
export function TopBar({ web, onWeb, view, canvasView, onView, canUse3d, onRecenter, busy, lens }: Props) {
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
          {WEB_OPTIONS.map((w) => (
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
          {(['2d', '3d'] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={view === v}
              data-active={view === v || undefined}
              disabled={v === '3d' && !canUse3d}
              onClick={() => onView(v)}
              title={v === '2d' ? 'Flat web: fastest, best for large webs' : canUse3d ? '3D web' : '3D is not available on this device'}
            >
              {v.toUpperCase()}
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
        <button type="button" className="wx-icon-btn" onClick={onRecenter} disabled={view === 'list'} title="Recenter" aria-label="Recenter the web">
          <IconTarget />
        </button>
      </div>
    </div>
  );
}
