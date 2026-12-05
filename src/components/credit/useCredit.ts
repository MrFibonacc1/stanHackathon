'use client';

import { useEffect, useState } from 'react';
import { api, ApiError, type CreditBand, type CreditScore } from '@/lib/api-client';

/** Score range and the familiar 600 start for people with no history. */
export const CREDIT_MIN = 300;
export const CREDIT_MAX = 850;
export const CREDIT_START = 600;

/** Colour per band, built from theme tokens so it works in light and dark. */
export const BAND_STYLE: Record<CreditBand, { chip: string; ink: string; stroke: string }> = {
  New: { chip: 'bg-surface-2 text-muted', ink: 'text-muted', stroke: 'var(--muted)' },
  Building: { chip: 'bg-warning/12 text-warning', ink: 'text-warning', stroke: 'var(--warning)' },
  Good: { chip: 'bg-accent-soft text-accent', ink: 'text-accent', stroke: 'var(--accent)' },
  Great: { chip: 'bg-success/12 text-success', ink: 'text-success', stroke: 'var(--success)' },
  Excellent: { chip: 'bg-[color-mix(in_srgb,var(--l-company)_14%,transparent)] text-[var(--l-company)]', ink: 'text-[var(--l-company)]', stroke: 'var(--l-company)' },
};

export type CreditLoad =
  | { state: 'loading' }
  | { state: 'ready'; credit: CreditScore }
  /** 404: no score for this subject, or the credit route is not live yet. */
  | { state: 'missing' }
  | { state: 'error'; message: string };

const cache = new Map<string, Promise<CreditScore | null>>();
/** Set once the route itself answers 404 with no JSON body (not deployed yet), so badges stop asking. */
let routeMissing = false;

function fetchCredit(subject: string): Promise<CreditScore | null> {
  if (routeMissing) return Promise.resolve(null);
  let p = cache.get(subject);
  if (!p) {
    p = api.credit(subject).catch((err: unknown) => {
      if (err instanceof ApiError && err.status === 404) {
        if (err.message === 'Request failed (404)') routeMissing = true;
        return null;
      }
      cache.delete(subject);
      throw err;
    });
    cache.set(subject, p);
  }
  return p;
}

const EVENT = 'weft:credit';

/** Drops cached scores (all, or one subject) and tells every mounted badge to reload. */
export function refreshCredit(subject?: string) {
  if (subject) cache.delete(subject); else cache.clear();
  routeMissing = false;
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(EVENT, { detail: { subject } }));
}

export function useCredit(subject: string | null | undefined): CreditLoad & { reload: () => void } {
  const [load, setLoad] = useState<CreditLoad & { for?: string }>({ state: 'loading' });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const on = (e: Event) => {
      const s = (e as CustomEvent<{ subject?: string }>).detail?.subject;
      if (!s || s === subject) setTick((n) => n + 1);
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, [subject]);

  useEffect(() => {
    if (!subject) return;
    let alive = true;
    fetchCredit(subject)
      .then((c) => { if (alive) setLoad(c ? { state: 'ready', credit: c, for: subject } : { state: 'missing', for: subject }); })
      .catch((err: unknown) => { if (alive) setLoad({ state: 'error', message: err instanceof Error ? err.message : 'Could not load the credit score.', for: subject }); });
    return () => { alive = false; };
  }, [subject, tick]);

  const reload = () => refreshCredit(subject ?? undefined);
  if (!subject) return { state: 'missing', reload };
  if (load.for !== subject) return { state: 'loading', reload };
  return { ...load, reload };
}

/** Top factors by how much they move the score, biggest first. */
export function topFactors(c: CreditScore, n = 3) {
  return [...c.factors].sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect)).slice(0, n);
}

export const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${Math.abs(Math.round(n))}`;

export function creditHref(subject: string, viewer?: string | null) {
  const sp = new URLSearchParams({ person: subject });
  if (viewer) sp.set('viewer', viewer);
  return `/credit?${sp.toString()}`;
}
