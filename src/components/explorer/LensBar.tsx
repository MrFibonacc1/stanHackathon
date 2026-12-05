'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { LensInfo } from '@/lib/api-client';
import type { LensId } from '@/lib/types';
import { IconCheck, IconChevron } from './icons';
import { LENS_LIMITS, type LensLimit } from './meta';

interface Props {
  /** null while loading; the list when the server answered. */
  lenses: LensInfo[] | null;
  /** Set when the lenses route is missing or failed: the picker shows disabled. */
  unavailable: string | null;
  lens: LensId | null;
  onLens: (lens: LensId | null) => void;
  limit: LensLimit;
  onLimit: (n: LensLimit) => void;
}

/** "Show: Everyone / Most compatible / …" — a compact dropdown next to the web switcher. */
export function LensBar({ lenses, unavailable, lens, onLens, limit, onLimit }: Props) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const current = lens ? lenses?.find((l) => l.id === lens) : undefined;
  const label = unavailable ? 'Coming soon' : lens ? current?.label ?? 'Lens' : 'Everyone';

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    // Focus the active option so arrow keys work straight away.
    wrapRef.current?.querySelector<HTMLElement>('[role="menuitemradio"][aria-checked="true"]')?.focus();
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  const choose = (id: LensId | null) => {
    onLens(id);
    setOpen(false);
  };
  const onMenuKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault(); // keep the selection in the web
      e.stopPropagation();
      setOpen(false);
      wrapRef.current?.querySelector<HTMLElement>('.wx-lens-btn')?.focus();
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...(wrapRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]:not(:disabled)') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
  };

  return (
    <div ref={wrapRef} className="wx-lens" data-open={open || undefined}>
      <button
        type="button"
        className="wx-lens-btn wx-glass"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        disabled={!!unavailable || !lenses}
        data-active={lens ? true : undefined}
        title={unavailable ?? (current?.description || 'Show a ranked collection instead of everyone')}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="wx-lens-show">Show</span>
        <span className="wx-lens-label">{lenses || unavailable ? label : 'Everyone'}</span>
        {lens && !unavailable && <span className="wx-mono wx-lens-top">{limit}</span>}
        <IconChevron className="wx-lens-chev" style={{ transform: open ? 'rotate(180deg)' : 'none' }} />
      </button>
      {open && lenses && (
        <div id={menuId} className="wx-lens-menu" role="menu" aria-label="Show" onKeyDown={onMenuKey}>
          <button type="button" role="menuitemradio" aria-checked={lens === null} className="wx-lens-item" onClick={() => choose(null)}>
            <span className="wx-lens-item-head">
              <span>Everyone</span>
              {lens === null && <IconCheck />}
            </span>
            <span className="wx-lens-desc">The whole web, filtered by depth and fields.</span>
          </button>
          {lenses.map((l) => (
            <button
              key={l.id}
              type="button"
              role="menuitemradio"
              aria-checked={lens === l.id}
              className="wx-lens-item"
              disabled={l.count === 0}
              title={l.count === 0 ? 'No one to rank here yet' : undefined}
              onClick={() => choose(l.id)}
            >
              <span className="wx-lens-item-head">
                <span>{l.label}</span>
                {lens === l.id ? <IconCheck /> : <span className="wx-mono wx-lens-count">{l.count.toLocaleString()}</span>}
              </span>
              <span className="wx-lens-desc">{l.description}</span>
              {l.note && <span className="wx-lens-note">{l.note}</span>}
            </button>
          ))}
          <div className="wx-lens-foot">
            <span className="wx-label">Show top</span>
            <div className="wx-viewseg" role="radiogroup" aria-label="How many people">
              {LENS_LIMITS.map((n) => (
                <button key={n} type="button" role="radio" aria-checked={limit === n} data-active={limit === n || undefined} onClick={() => onLimit(n)}>
                  {n}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
