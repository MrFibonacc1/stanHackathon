'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { CheckIcon } from '@/components/ui/icons';
import { FIELD_LABELS } from '@/lib/taxonomy';
import type { FieldId, PathResult } from '@/lib/types';

export const pct = (score: number) => Math.round(Math.max(0, Math.min(1, score)) * 100);
export const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;
export function roleLine(p: { position?: string; company?: string }): string | null {
  if (p.position && p.company) return `${p.position} at ${p.company}`;
  return p.position || p.company || null;
}

export function NicheChip({ niche }: { niche: FieldId }) {
  return (
    <span className="inline-flex h-7 shrink-0 items-center gap-2 rounded-[6px] border border-border px-2.5 text-[12px] leading-none text-text">
      <span aria-hidden className="size-2 rounded-full bg-l-field" />
      {FIELD_LABELS[niche] ?? niche}
    </span>
  );
}

/** Thin 0..100 meter with its number. Neutral colour: lime stays reserved for the path and the main action. */
export function Meter({ value, label }: { value: number; label: string }) {
  const v = pct(value);
  return (
    <div className="flex items-center gap-3" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={v}>
      <span className="relative h-[3px] w-16 overflow-hidden rounded-full bg-border">
        <span className="absolute inset-y-0 left-0 rounded-full bg-text" style={{ width: `${v}%` }} />
      </span>
      <span className="num text-[13px] leading-none">{v}</span>
    </div>
  );
}

export function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="label-caps">{label}</div>
      <div className="mt-1 text-[15px] leading-[22px]">{children}</div>
    </div>
  );
}

/** You -> mutual friend -> partner, drawn as the lime thread. Stacks on phones. */
export function PathChain({ path }: { path: PathResult }) {
  const [you, mutual, partner] = path.people;
  if (!you || !mutual || !partner) return null;
  const labels = path.steps.map((s) => s.label);
  const dots = ['#fff', 'var(--hop-1)', 'var(--hop-2)'];
  const names = ['You', mutual.name, partner.name];
  return (
    <div className="rounded-[6px] border border-border bg-bg p-3 sm:p-4">
      {/* Phones and screen readers: a short vertical thread. */}
      <ol className="sm:sr-only">
        {names.map((name, i) => (
          <li key={i} className="relative flex gap-3 pb-3 last:pb-0">
            {i < 2 && <span aria-hidden className="absolute bottom-0 left-[5px] top-3 w-0.5 bg-accent" />}
            <span aria-hidden className="relative mt-[4px] size-3 shrink-0 rounded-full border-2 border-bg" style={{ background: dots[i], boxShadow: '0 0 0 1px var(--accent)' }} />
            <span className="min-w-0">
              <span className="block text-[13px] font-medium leading-[18px]">{name}</span>
              {i > 0 && <span className="block text-[12px] leading-[16px] text-muted">{labels[i - 1]}</span>}
            </span>
          </li>
        ))}
      </ol>
      {/* Wider screens: the same chain on one line. */}
      <div aria-hidden className="hidden grid-cols-[auto_minmax(48px,1fr)_auto_minmax(48px,1fr)_auto] items-center gap-x-2 gap-y-2 sm:grid">
        {names.map((_, i) => (
          <span key={`d${i}`} className="contents">
            <span className="size-3 justify-self-center rounded-full border-2 border-bg" style={{ background: dots[i], boxShadow: '0 0 0 1px var(--accent)' }} />
            {i < 2 && <span className="h-0.5 rounded-full bg-accent" />}
          </span>
        ))}
        {names.map((name, i) => (
          <span key={`n${i}`} className="contents">
            <span className={`max-w-[150px] justify-self-center truncate text-[13px] leading-[18px] ${i === 1 ? "font-medium" : ""}`}>{name}</span>
            {i < 2 && <span className="truncate text-center text-[12px] leading-[16px] text-muted">{labels[i]}</span>}
          </span>
        ))}
      </div>
    </div>
  );
}

export function CopyButton({ text, label = 'Copy', onFallback }: { text: string; label?: string; onFallback?: () => void }) {
  const [state, setState] = useState<'idle' | 'ok' | 'fail'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const copy = async () => {
    let next: 'ok' | 'fail' = 'ok';
    try { await navigator.clipboard.writeText(text); } catch { next = 'fail'; onFallback?.(); }
    setState(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState('idle'), 2200);
  };
  return (
    <Button onClick={copy} aria-live="polite">
      {state === 'ok' ? <><CheckIcon /> Copied</> : state === 'fail' ? 'Select the text and copy' : label}
    </Button>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden className={`animate-pulse rounded-[6px] bg-surface-2 ${className}`} />;
}
