'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Spinner } from '@/components/ui';
import { accountApi, syncAccount } from './useAccount';

/** A Supabase session cookie is present, so the account check is worth waiting for. */
function hasSessionCookie(): boolean {
  try { return /(?:^|;\s*)sb-[^=]*-auth-token/.test(document.cookie); } catch { return false; }
}

/**
 * Signed in? Go straight to where the account belongs (dashboard or the next setup step).
 * `?landing=1` keeps the page (handy for showing the landing while signed in).
 * While the check runs for someone who looks signed in, a quiet cover hides the page so it doesn't flash.
 */
export function SignedInRedirect() {
  const router = useRouter();
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('landing')) return;
    const likely = hasSessionCookie();
    if (!likely) return;
    let alive = true;
    const cover = window.setTimeout(() => alive && setChecking(true), 0);
    accountApi.account()
      .then((a) => {
        if (!alive) return;
        syncAccount(a);
        router.replace(a.next);
      })
      .catch(() => { if (alive) setChecking(false); });
    return () => { alive = false; window.clearTimeout(cover); };
  }, [router]);

  if (!checking) return null;
  return (
    <div className="fixed inset-0 z-[100] grid place-items-center bg-bg" aria-busy aria-label="Opening your account">
      <span className="flex items-center gap-2 text-[14px] text-muted"><Spinner size={16} />Opening your account…</span>
    </div>
  );
}
