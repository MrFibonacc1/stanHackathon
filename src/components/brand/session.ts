'use client';

import { useMemo, useSyncExternalStore } from 'react';
import { ADVERTISER_KEY, ApiError, api, type AdvertiserSession } from '@/lib/api-client';

/* ---------- the brand session kept in this browser (no passwords, no card details) ---------- */

const EVENT = 'weft:advertiser';
// Fallback for browsers that block storage: the last written value.
let memo: string | null = null;

function parse(raw: string | null): AdvertiserSession | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<AdvertiserSession>;
    if (typeof v.advertiserId !== 'string' || !v.advertiserId) return null;
    return { advertiserId: v.advertiserId, token: typeof v.token === 'string' ? v.token : '', name: typeof v.name === 'string' ? v.name : 'Your brand' };
  } catch {
    return null;
  }
}

function readRaw(): string | null {
  try {
    return window.localStorage.getItem(ADVERTISER_KEY);
  } catch {
    return null;
  }
}

export function writeAdvertiser(s: AdvertiserSession | null): void {
  try {
    if (s) window.localStorage.setItem(ADVERTISER_KEY, JSON.stringify(s));
    else window.localStorage.removeItem(ADVERTISER_KEY);
  } catch {
    /* storage unavailable: the session lives for this page only */
  }
  memo = s ? JSON.stringify(s) : null;
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener('storage', cb);
  };
}

/** Raw string snapshot (stable across renders), parsed by the hook. `undefined` on the server. */
function snapshot(): string | null {
  return readRaw() ?? memo;
}

/**
 * The saved brand session. `undefined` while rendering on the server (not known yet),
 * `null` when this browser has none.
 */
export function useAdvertiser(): AdvertiserSession | null | undefined {
  const raw = useSyncExternalStore(subscribe, snapshot, () => undefined);
  // Parse once per stored string so the object is stable between renders (safe as an effect dependency).
  return useMemo(() => (raw === undefined ? undefined : parse(raw)), [raw]);
}

/** Token to send: empty means none (the demo brand). */
export const tok = (s: AdvertiserSession) => s.token || undefined;

/* ---------- errors ---------- */

export type Failure =
  | { kind: 'offline' }           // the brand routes are not switched on yet (404 on the list route)
  | { kind: 'gone' }              // this brand no longer exists
  | { kind: 'denied' }            // the saved token is not accepted
  | { kind: 'error'; message: string };

export const errorText = (err: unknown, fallback: string) => (err instanceof Error && err.message ? err.message : fallback);

/**
 * Turns an API error into something the page can explain. A 404 is ambiguous (route missing or brand
 * missing), so the list route is probed once to tell them apart.
 */
export async function classify(err: unknown, fallback: string): Promise<Failure> {
  if (err instanceof ApiError) {
    if (err.status === 401 || err.status === 403) return { kind: 'denied' };
    if (err.status === 404) {
      try {
        await api.advertisers();
        return { kind: 'gone' };
      } catch (probe) {
        if (probe instanceof ApiError && probe.status === 404) return { kind: 'offline' };
        return { kind: 'error', message: errorText(probe, fallback) };
      }
    }
  }
  return { kind: 'error', message: errorText(err, fallback) };
}

/** True when the error is a plain "route not found" from a call we know exists only once the backend lands. */
export const isMissingRoute = (err: unknown) => err instanceof ApiError && err.status === 404;

/* ---------- money ---------- */

const usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const usd2 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const compactNum = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

export function money(n: number | undefined | null): string {
  if (n === undefined || n === null || !Number.isFinite(n)) return '$0';
  return Number.isInteger(Math.round(n * 100) / 100) ? usd0.format(n) : usd2.format(n);
}
export const money2 = (n: number) => usd2.format(Number.isFinite(n) ? n : 0);
export const compact = (n: number) => compactNum.format(Math.round(n));
