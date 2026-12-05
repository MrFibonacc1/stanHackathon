'use client';

import { ChevronDown, LayoutDashboard, LogOut, RotateCcw, Rocket } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { signOut } from '@/lib/supabase/browser';
import { cn } from '@/components/ui/cn';
import { announceAccount, restartOnboarding, useAccount } from './useAccount';

/** Landing header: Sign in / Get started when signed out; name + menu when signed in. */
export function AccountMenu({ pillClass = 'lp-pill h-10 px-4 text-[15px] md:h-11 md:px-5 md:text-[16px]', linkClass }: { pillClass?: string; linkClass?: string }) {
  const acc = useAccount();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);

  if (acc.state !== 'ready') {
    return (
      <>
        <Link href="/login" className={cn('hidden h-10 rounded-pill px-3 py-2 text-[15px] leading-6 sm:inline-block', linkClass ?? 'text-[var(--lp-body)] hover:text-[var(--lp-text)]')}>Sign in</Link>
        <Link href="/signup" className={pillClass}>Get started</Link>
      </>
    );
  }

  const a = acc.account;
  const label = a.name || a.email || 'Account';
  const dash = a.role === 'advertiser' ? '/brand/dashboard' : '/home';
  const item = 'flex items-center gap-2 rounded-md px-3 py-2 text-[14px] text-text hover:bg-surface-2';

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex h-10 items-center gap-2 rounded-full border border-border bg-surface pl-1.5 pr-3 text-[14px] text-text hover:bg-surface-2"
      >
        <span className="grid size-7 place-items-center rounded-full bg-accent text-[12px] font-semibold text-white">{label.slice(0, 1).toUpperCase()}</span>
        <span className="hidden max-w-[140px] truncate sm:inline">{label}</span>
        <ChevronDown size={14} aria-hidden />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-12 z-50 w-56 rounded-lg border border-border bg-surface p-1.5 shadow-md">
          <p className="truncate px-3 pb-2 pt-1.5 text-[12px] text-muted">{a.email}</p>
          <Link role="menuitem" href={dash} className={item} onClick={() => setOpen(false)}><LayoutDashboard size={15} aria-hidden />Dashboard</Link>
          {!a.onboarded && (
            <Link role="menuitem" href={a.next} className={item} onClick={() => setOpen(false)}><Rocket size={15} aria-hidden />Finish setup</Link>
          )}
          <button role="menuitem" type="button" className={cn(item, 'w-full')}
            onClick={async () => { setOpen(false); try { if (await restartOnboarding()) router.push('/onboarding'); } catch (err) { window.alert(err instanceof Error ? err.message : 'Could not restart.'); } }}>
            <RotateCcw size={15} aria-hidden />Restart onboarding
          </button>
          <button
            role="menuitem"
            type="button"
            className={cn(item, 'w-full')}
            onClick={async () => { setOpen(false); await signOut().catch(() => undefined); announceAccount(); router.push('/'); }}
          >
            <LogOut size={15} aria-hidden />Sign out
          </button>
        </div>
      )}
    </div>
  );
}

/** App sidebar: a slim account row (sign in, or setup + sign out). Hidden when accounts are off. */
export function SidebarAccount() {
  const acc = useAccount();
  const router = useRouter();
  if (acc.state === 'signed-out') {
    return (
      <div className="flex items-center gap-2 px-2 py-1.5 text-[13px]">
        <Link href="/login" className="text-muted hover:text-text">Sign in</Link>
        <span className="text-faint">·</span>
        <Link href="/signup" className="font-medium text-accent hover:underline">Create account</Link>
      </div>
    );
  }
  if (acc.state !== 'ready') return null;
  const a = acc.account;
  return (
    <div className="flex items-center gap-2 px-2 py-1.5 text-[13px]">
      <span className="min-w-0 flex-1 truncate text-muted" title={a.email ?? undefined}>{a.name || a.email}</span>
      {!a.onboarded && <Link href={a.next} className="font-medium text-accent hover:underline">Finish setup</Link>}
      {a.onboarded && (
        <button type="button" title="Clear your role and answers to try another flow" className="text-muted hover:text-text"
          onClick={async () => { try { if (await restartOnboarding()) router.push('/onboarding'); } catch (err) { window.alert(err instanceof Error ? err.message : 'Could not restart.'); } }}>
          Restart
        </button>
      )}
    </div>
  );
}

/** "Sign out" row for the sidebar Settings menu; nothing when signed out. */
export function SignOutItem({ onDone }: { onDone?: () => void }) {
  const acc = useAccount();
  const router = useRouter();
  if (acc.state !== 'ready') return null;
  return (
    <button type="button" role="menuitem"
      className="flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-[14px] font-medium text-danger hover:bg-surface-2"
      onClick={async () => { onDone?.(); await signOut().catch(() => undefined); announceAccount(); router.push('/'); }}>
      <LogOut size={17} strokeWidth={1.75} aria-hidden />Sign out
    </button>
  );
}
