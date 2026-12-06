'use client';

import { useCallback, useEffect, useState } from 'react';
import { ADVERTISER_KEY, ApiError, api, readIdentity, writeIdentity, type Account, type AccountRoleChoice, type OnboardingData, type StoredIdentity } from '@/lib/api-client';
import { writeAdvertiser } from '@/components/brand/session';

export type AccountState =
  | { state: 'loading' }
  | { state: 'signed-out' }
  | { state: 'unavailable' }                  // Supabase keys missing on the server (503)
  | { state: 'error'; message: string }
  | { state: 'ready'; account: Account };

/* ---------- preview: try the whole flow without signing in (?preview=1); nothing is saved ---------- */

const PREVIEW_FLAG = 'weft.preview';
const PREVIEW_ACC = 'weft.preview.account';

export function isPreview(): boolean {
  if (typeof window === 'undefined') return false;
  // Preview only applies inside the setup pages; the rest of the app uses the real account.
  if (!window.location.pathname.startsWith('/onboarding')) return false;
  try {
    const sp = new URLSearchParams(window.location.search);
    if (sp.get('preview') === '0') { sessionStorage.removeItem(PREVIEW_FLAG); sessionStorage.removeItem(PREVIEW_ACC); sessionStorage.removeItem('weft.preview.started'); return false; }
    if (sp.has('preview')) {
      // Opening /onboarding?preview=1 starts a fresh preview.
      if (sessionStorage.getItem(PREVIEW_FLAG) !== '1' || (window.location.pathname === '/onboarding' && !sessionStorage.getItem('weft.preview.started'))) {
        sessionStorage.removeItem(PREVIEW_ACC);
        sessionStorage.setItem('weft.preview.started', '1');
      }
      sessionStorage.setItem(PREVIEW_FLAG, '1');
    }
    return sessionStorage.getItem(PREVIEW_FLAG) === '1';
  } catch { return false; }
}

/** The demo login (test / admin): a preview where every step can be skipped and nothing touches real data. */
export function isDemo(): boolean {
  try { return isPreview() && sessionStorage.getItem('weft.demo') === '1'; } catch { return false; }
}

function nextFor(a: Account): Account['next'] {
  if (a.onboarded) return a.role === 'advertiser' ? '/brand/dashboard' : '/home';
  return a.role === 'creator' ? '/onboarding/creator' : a.role === 'advertiser' ? '/onboarding/brand' : '/onboarding';
}
function previewGet(): Account {
  try {
    const raw = sessionStorage.getItem(PREVIEW_ACC);
    if (raw) return JSON.parse(raw) as Account;
  } catch { /* fall through */ }
  return { userId: 'preview', email: null, name: null, role: null, onboarded: false, onboarding: {}, member: null, advertiser: null, next: '/onboarding' };
}
function previewSet(p: Partial<Account>): Account {
  const a = { ...previewGet(), ...p };
  a.next = nextFor(a);
  try { sessionStorage.setItem(PREVIEW_ACC, JSON.stringify(a)); } catch { /* blocked */ }
  return a;
}

/** Account calls that work for real, or against a local copy in preview mode. */
/** One /api/account request at a time, shared by every component that asks within a second. */
let inflight: { at: number; p: Promise<Account> } | null = null;
function sharedAccount(): Promise<Account> {
  const now = Date.now();
  if (inflight && now - inflight.at < 1000) return inflight.p;
  const p = api.account();
  inflight = { at: now, p };
  p.catch(() => undefined).finally(() => { if (inflight?.p === p) window.setTimeout(() => { if (inflight?.p === p) inflight = null; }, 1000); });
  return p;
}

export const accountApi = {
  account: (): Promise<Account> => (isPreview() ? Promise.resolve(previewGet()) : sharedAccount()),
  setAccountRole: (role: AccountRoleChoice): Promise<Account> => (isPreview() ? Promise.resolve(previewSet({ role })) : api.setAccountRole(role)),
  saveOnboarding: (body: { data?: OnboardingData; done?: boolean }): Promise<Account> => {
    if (!isPreview()) return api.saveOnboarding(body);
    const cur = previewGet();
    return Promise.resolve(previewSet({ onboarding: { ...cur.onboarding, ...body.data }, onboarded: body.done ? true : cur.onboarded }));
  },
  linkMember: (id: StoredIdentity): Promise<Account> => (isPreview() ? Promise.resolve(previewSet({ member: id })) : api.linkMember(id)),
  resetAccount: (): Promise<Account> =>
    isPreview() ? Promise.resolve(previewSet({ role: null, onboarded: false, onboarding: {}, member: null, advertiser: null })) : api.resetAccount(),
  createAccountBrand: (b: { name: string; website?: string }): Promise<Account> =>
    isPreview() ? Promise.resolve(previewSet({ advertiser: { advertiserId: 'adv:preview', token: '', name: b.name } })) : api.createAccountBrand(b),
};

/** Copies the account's member / brand tokens into localStorage so every existing page keeps working. */
export function syncAccount(a: Account): void {
  if (isPreview()) {
    if (a.advertiser?.advertiserId === 'adv:preview') return;
  } else if (a.onboarded || !a.role) {
    // A finished account (or a brand-new one) owns what this browser shows: drop identities left over
    // from another account or from data that was deleted, so nobody sees someone else's web or brand.
    if (!a.member && readIdentity()) { writeIdentity(null); window.dispatchEvent(new Event('weft:viewer')); }
    if (!a.advertiser && hasStoredAdvertiser()) writeAdvertiser(null);
  }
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

function hasStoredAdvertiser(): boolean {
  try { return !!window.localStorage.getItem(ADVERTISER_KEY); } catch { return false; }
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
    accountApi.account()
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

/** Clears role and answers (uploads and brands are kept) so another flow can be tried. Returns false if cancelled. */
export async function restartOnboarding(): Promise<boolean> {
  if (!window.confirm('Restart onboarding? This clears your role and answers so you can try another flow. Your uploaded data and brand are kept.')) return false;
  await accountApi.resetAccount();
  writeIdentity(null);
  writeAdvertiser(null);
  window.dispatchEvent(new Event('weft:viewer'));
  announceAccount();
  return true;
}
