'use client';

import { useEffect, useRef } from 'react';
import type { WebId } from '@/lib/types';
import { IconCube, IconList, IconTarget } from './icons';
import { WEB_OPTIONS, webColor } from './meta';

interface Props {
  web: WebId;
  onWeb: (web: WebId) => void;
  view: '3d' | 'list';
  onView: (v: '3d' | 'list') => void;
  canUse3d: boolean;
  onRecenter: () => void;
  busy: boolean;
}

/** Floating bar over the canvas: the web switcher (a segmented control) and the view tools. */
export function TopBar({ web, onWeb, view, onView, canUse3d, onRecenter, busy }: Props) {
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
        <button
          type="button"
          className="wx-icon-btn"
          aria-pressed={view === 'list'}
          onClick={() => onView(view === 'list' ? '3d' : 'list')}
          disabled={view === 'list' && !canUse3d}
          title={view === 'list' ? 'Back to the 3D web' : 'Show as a list'}
          aria-label={view === 'list' ? 'Back to the 3D web' : 'Show as a list'}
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
