'use client';

import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from './cn';

export interface SelectOption<T extends string> { value: T; label: string; hint?: string; icon?: ReactNode }

/**
 * A styled dropdown (replaces the browser's own <select>). Keyboard: arrows move, Enter picks,
 * Escape closes, typing a letter jumps to the first option that starts with it.
 */
export function Select<T extends string>({ value, onChange, options, label, placeholder, className, size = 'md', active, align = 'left', disabled, id: buttonId }: {
  /** For a <label htmlFor>. */
  id?: string;
  value: T;
  onChange: (v: T) => void;
  options: SelectOption<T>[];
  /** Accessible name. */
  label: string;
  placeholder?: string;
  className?: string;
  size?: 'sm' | 'md';
  /** Draw as "on" (e.g. a filter that is not on its default). */
  active?: boolean;
  align?: 'left' | 'right';
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const wrap = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const cur = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', down);
    return () => document.removeEventListener('pointerdown', down);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    list.current?.querySelector<HTMLElement>(`[data-i="${hi}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [open, hi]);

  const show = () => { setHi(Math.max(0, options.findIndex((o) => o.value === value))); setOpen(true); };
  const pick = (v: T) => { onChange(v); setOpen(false); };
  const key = (e: KeyboardEvent) => {
    if (disabled) return;
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); show(); }
      return;
    }
    if (e.key === 'Escape') { e.preventDefault(); setOpen(false); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setHi((i) => Math.min(options.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((i) => Math.max(0, i - 1)); }
    else if (e.key === 'Home') { e.preventDefault(); setHi(0); }
    else if (e.key === 'End') { e.preventDefault(); setHi(options.length - 1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); const o = options[hi]; if (o) pick(o.value); }
    else if (e.key === 'Tab') setOpen(false);
    else if (e.key.length === 1) {
      const k = e.key.toLowerCase();
      const at = options.findIndex((o, i) => i > hi && o.label.toLowerCase().startsWith(k));
      const first = at >= 0 ? at : options.findIndex((o) => o.label.toLowerCase().startsWith(k));
      if (first >= 0) setHi(first);
    }
  };

  return (
    <div ref={wrap} className={cn('relative inline-block', className)}>
      <button id={buttonId} type="button" disabled={disabled} aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? id : undefined} aria-label={`${label}: ${cur?.label ?? placeholder ?? ''}`}
        onClick={() => (open ? setOpen(false) : show())} onKeyDown={key}
        className={cn('inline-flex w-full items-center gap-2 rounded-full border bg-surface text-left font-medium transition-colors disabled:opacity-50',
          size === 'sm' ? 'h-9 pl-3 pr-2.5 text-[13px]' : 'h-10 pl-3.5 pr-3 text-[14px]',
          active ? 'border-text' : 'border-border hover:border-muted', open && 'border-accent')}>
        {cur?.icon}
        <span className={cn('min-w-0 flex-1 truncate', !cur && 'text-muted')}>{cur?.label ?? placeholder}</span>
        <ChevronDown size={15} aria-hidden className={cn('shrink-0 text-muted transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <ul ref={list} id={id} role="listbox" aria-label={label} tabIndex={-1}
          className={cn('absolute top-full z-50 mt-1.5 max-h-[300px] min-w-full w-max max-w-[min(320px,calc(100vw-32px))] overflow-y-auto rounded-[14px] border border-border bg-surface p-1 shadow-md animate-[fade_120ms_ease-out_both]', align === 'right' ? 'right-0' : 'left-0')}>
          {options.map((o, i) => {
            const on = o.value === value;
            return (
              <li key={o.value} role="option" aria-selected={on} data-i={i}
                onPointerEnter={() => setHi(i)} onClick={() => pick(o.value)}
                className={cn('flex cursor-pointer items-center gap-2 rounded-[10px] px-2.5 py-2 text-[13.5px]', i === hi && 'bg-surface-2')}>
                {o.icon}
                <span className="min-w-0 flex-1">
                  <span className={cn('block truncate', on && 'font-semibold')}>{o.label}</span>
                  {o.hint && <span className="block truncate text-[12px] text-muted">{o.hint}</span>}
                </span>
                {on && <Check size={15} aria-hidden className="shrink-0 text-accent" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
