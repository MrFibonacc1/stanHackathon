'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiError, api, writeIdentity, type Account } from '@/lib/api-client';
import { writeAdvertiser } from '@/components/brand/session';

export type AccountState =
  | { state: 'loading' }
  | { state: 'signed-out' }
  | { state: 'unavailable' }                  // Supabase keys missing on the server (503)
  | { state: 'error'; message: string }
  | { state: 'ready'; account: Account };

/** Copies the account's member / brand tokens into localStorage so every existing page keeps working. */
export function syncAccount(a: Account): void {
  if (a.member) {
    writeIdentity(a.member);
    window.dispatchEvent(new Event('weft:viewer'));
  }
  if (a.advertiser) writeAdvertiser(a.advertiser);
}

export function accountError(err: unknown): AccountState {
  if (err instanceof ApiError && err.status === 401) return { state: 'signed-out' };
  if (err instanceof ApiError && err.status === 503) return { state: 'unavailable' };
  if (err instanceof Error && /not configured/i.test(err.message)) return { state: 'unavailable' };
  return { state: 'error', message: err instanceof Error ? err.message : 'Could not load your account.' };
}

const EVENT = 'weft:account';
/** Tell every mounted useAccount to reload (after sign-in, sign-out, or a change). */
export const announceAccount = () => window.dispatchEvent(new Event(EVENT));

export function useAccount(): AccountState & { reload: () => void; set: (a: Account) => void } {
  const [s, setS] = useState<AccountState>({ state: 'loading' });
  const [n, setN] = useState(0);
  const reload = useCallback(() => setN((x) => x + 1), []);
  const set = useCallback((a: Account) => { syncAccount(a); setS({ state: 'ready', account: a }); }, []);

  useEffect(() => {
    let alive = true;
    api.account()
      .then((a) => { if (alive) { syncAccount(a); setS({ state: 'ready', account: a }); } })
      .catch((err: unknown) => { if (alive) setS(accountError(err)); });
    return () => { alive = false; };
  }, [n]);

  useEffect(() => {
    window.addEventListener(EVENT, reload);
    return () => window.removeEventListener(EVENT, reload);
  }, [reload]);

  return { ...s, reload, set };
}
