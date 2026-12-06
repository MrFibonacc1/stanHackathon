'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import type { AccountRoleChoice } from '@/lib/api-client';
import { signInWithEmail, signInWithGoogle, signUpWithEmail } from '@/lib/supabase/browser';
import { AlertCircle, MailCheck } from 'lucide-react';
import { Button, ButtonLink, Input, Spinner } from '@/components/ui';
import { accountError, announceAccount, syncAccount } from './useAccount';
import { accountApi } from './useAccount';

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7Z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1Z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9Z" />
    </svg>
  );
}

const ROLE_COPY: Record<AccountRoleChoice, string> = { creator: 'as a creator', advertiser: 'as a business' };

export function AuthForm({ mode }: { mode: 'login' | 'signup' }) {
  const router = useRouter();
  const sp = useSearchParams();
  const roleParam = sp.get('role');
  const role: AccountRoleChoice | null = roleParam === 'creator' || roleParam === 'advertiser' ? roleParam : null;
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'email' | 'google' | null>(null);
  const [error, setError] = useState<string | null>(sp.get('error'));
  const [checkEmail, setCheckEmail] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  const nextAfter = role ? `/onboarding?role=${role}` : '/onboarding';

  /** Signed in: load the account, then go where it says (new accounts pick creator or business themselves). */
  const finish = async () => {
    try {
      const a = await accountApi.account();
      syncAccount(a);
      announceAccount();
      router.replace(a.next);
    } catch (err) {
      const s = accountError(err);
      if (s.state === 'unavailable') setUnavailable(true);
      else setError(s.state === 'error' ? s.message : 'Signed in, but your account did not load. Try again.');
      setBusy(null);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    // Demo login (test / admin): a fresh walk through setup every time. No account, nothing is saved.
    if (email.trim().toLowerCase() === 'test' && password === 'admin') {
      try { ['weft.preview', 'weft.preview.account', 'weft.preview.started'].forEach((k) => sessionStorage.removeItem(k)); sessionStorage.setItem('weft.demo', '1'); } catch { /* blocked */ }
      setBusy('email');
      router.replace('/onboarding?preview=1');
      return;
    }
    if (!email.trim() || password.length < 6) {
      setError(password.length < 6 ? 'Use a password with at least 6 characters.' : 'Add your email.');
      return;
    }
    setBusy('email');
    setError(null);
    try {
      if (mode === 'signup') {
        const { data, error: err } = await signUpWithEmail(email.trim(), password, name.trim() || undefined);
        if (err) throw err;
        if (!data.session) { setCheckEmail(true); setBusy(null); return; }
      } else {
        const { error: err } = await signInWithEmail(email.trim(), password);
        if (err) throw err;
      }
      await finish();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Something went wrong.';
      if (/not configured/i.test(msg)) setUnavailable(true);
      else setError(msg);
      setBusy(null);
    }
  };

  const google = async () => {
    setBusy('google');
    setError(null);
    try {
      const { error: err } = await signInWithGoogle(nextAfter);
      if (err) throw err;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in did not start.';
      if (/not configured/i.test(msg)) setUnavailable(true);
      else setError(msg);
      setBusy(null);
    }
  };

  if (unavailable) {
    return (
      <div className="text-center">
        <h2 className="text-[22px] font-semibold tracking-[-0.02em]">Accounts aren&apos;t set up yet</h2>
        <p className="mt-2 text-[14px] text-muted">Sign-in is switched off on this server for now. You can still try everything with the demo.</p>
        <div className="mt-5 flex justify-center gap-2"><ButtonLink href="/explore?demo=1">Try the demo</ButtonLink></div>
      </div>
    );
  }

  if (checkEmail) {
    return (
      <div className="text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-full bg-accent/10 text-accent"><MailCheck size={22} aria-hidden /></span>
        <h2 className="mt-4 text-[22px] font-semibold tracking-[-0.02em]">Check your email</h2>
        <p className="mt-2 text-[14px] text-muted">We sent a link to {email}. Open it to finish creating your account.</p>
      </div>
    );
  }

  const withRole = (path: string) => (role ? `${path}?role=${role}` : path);
  const tab = (active: boolean) =>
    `flex h-8 flex-1 items-center justify-center rounded-full text-[13px] font-medium transition-colors duration-150 ${active ? 'bg-surface text-text shadow-sm' : 'text-muted hover:text-text'}`;

  return (
    <div className="flex flex-col">
      <nav aria-label="Sign in or create an account" className="flex rounded-full bg-surface-2 p-1">
        <Link href={withRole('/login')} replace scroll={false} aria-current={mode === 'login' ? 'page' : undefined} className={tab(mode === 'login')}>Sign in</Link>
        <Link href={withRole('/signup')} replace scroll={false} aria-current={mode === 'signup' ? 'page' : undefined} className={tab(mode === 'signup')}>Create account</Link>
      </nav>
      <h2 id="auth-title" className="mt-6 text-[24px] font-semibold tracking-[-0.025em]">{mode === 'signup' ? 'Create your account' : 'Welcome back'}</h2>
      <p className="mt-1 text-[14px] text-muted">
        {mode === 'signup' ? `Join Stan Match${role ? ` ${ROLE_COPY[role]}` : ''}. It takes about a minute.` : 'Sign in to pick up where you left off.'}
      </p>

      <button type="button" onClick={google} disabled={busy !== null}
        className="mt-6 flex h-11 w-full items-center justify-center gap-2.5 rounded-md border border-border bg-surface text-[14px] font-medium text-text transition-colors hover:bg-surface-2 disabled:opacity-50">
        {busy === 'google' ? <Spinner size={15} /> : <GoogleMark />}{busy === 'google' ? 'Opening Google…' : 'Continue with Google'}
      </button>
      <div className="my-5 flex items-center gap-3 text-[12px] text-faint">
        <span className="h-px flex-1 bg-border" />or with email<span className="h-px flex-1 bg-border" />
      </div>

      <form key={mode} onSubmit={submit} className="flex flex-col gap-3" noValidate>
        {mode === 'signup' && <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={80} placeholder="Your name" />}
        <Input label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required placeholder="you@example.com" autoFocus />
        <Input label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)}
          autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} required placeholder={mode === 'signup' ? '6+ characters' : ''} />
        {error && <p role="alert" className="flex items-start gap-2 text-[13px] leading-[18px] text-danger"><AlertCircle size={15} className="mt-px shrink-0" aria-hidden />{error}</p>}
        <Button type="submit" disabled={busy !== null} className="mt-2 w-full">
          {busy === 'email' && <Spinner size={14} />}
          {busy === 'email' ? (mode === 'signup' ? 'Creating account…' : 'Signing in…') : mode === 'signup' ? 'Create account' : 'Sign in'}
        </Button>
      </form>

      <p className="mt-5 text-center text-[13px] text-muted">
        Just looking? <Link href="/explore?demo=1" className="font-medium text-text underline-offset-4 hover:underline">Try the demo</Link>, no account needed.
      </p>
    </div>
  );
}
