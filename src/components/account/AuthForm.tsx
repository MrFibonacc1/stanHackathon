'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { api, type AccountRoleChoice } from '@/lib/api-client';
import { signInWithEmail, signInWithGoogle, signUpWithEmail } from '@/lib/supabase/browser';
import { Button, Input } from '@/components/ui';
import { AccountsUnavailable, ErrorLine, StepTitle } from './OnboardingShell';
import { accountError, announceAccount, syncAccount } from './useAccount';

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

  /** Signed in: load the account, apply a role picked on the landing page, then go where it says. */
  const finish = async () => {
    try {
      let a = await api.account();
      if (role && !a.role) a = await api.setAccountRole(role);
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

  if (unavailable) return <AccountsUnavailable />;

  if (checkEmail) {
    return (
      <div className="py-6 text-center">
        <h1 className="text-[30px] font-semibold tracking-[-0.04em]">Check your email</h1>
        <p className="mt-2 text-[14px] leading-[21px] text-muted">We sent a link to {email}. Open it to finish creating your account.</p>
      </div>
    );
  }

  const other = mode === 'signup' ? '/login' : '/signup';
  const withRole = (path: string) => (role ? `${path}?role=${role}` : path);
  const otherHref = withRole(other);
  const tab = (active: boolean) =>
    `flex h-9 flex-1 items-center justify-center rounded-full text-[14px] font-medium transition-colors duration-150 ${active ? 'bg-bg text-text shadow-sm' : 'text-muted hover:text-text'}`;

  return (
    <>
      <nav aria-label="Sign in or create an account" className="mx-auto mb-8 flex max-w-[320px] rounded-full bg-surface-2 p-1">
        <Link href={withRole('/login')} replace scroll={false} aria-current={mode === 'login' ? 'page' : undefined} className={tab(mode === 'login')}>Sign in</Link>
        <Link href={withRole('/signup')} replace scroll={false} aria-current={mode === 'signup' ? 'page' : undefined} className={tab(mode === 'signup')}>Create account</Link>
      </nav>
      <StepTitle
        title={mode === 'signup' ? 'Create your account' : 'Welcome back'}
        sub={mode === 'signup'
          ? `Join Stan Campaigns${role ? ` ${ROLE_COPY[role]}` : ''}. Next you'll tell us a bit about you.`
          : 'Sign in to pick up where you left off.'}
      />
      <div className="mx-auto max-w-[420px]">
        <Button variant="secondary" size="lg" className="h-12 w-full rounded-full" onClick={google} disabled={busy !== null}>
          <GoogleMark />{busy === 'google' ? 'Opening Google…' : 'Continue with Google'}
        </Button>
        <div className="my-5 flex items-center gap-3 text-[12px] text-faint">
          <span className="h-px flex-1 bg-border" />or with email<span className="h-px flex-1 bg-border" />
        </div>
        <form key={mode} onSubmit={submit} className="flex animate-rise flex-col gap-4" noValidate>
          {mode === 'signup' && (
            <Input label="Your name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={80} placeholder="Maya Chen" />
          )}
          <Input label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required placeholder="you@example.com" />
          <Input
            label="Password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            required
            hint={mode === 'signup' ? 'At least 6 characters.' : undefined}
          />
          {error && <ErrorLine>{error}</ErrorLine>}
          <Button type="submit" size="lg" className="mt-2 h-12 w-full rounded-full" disabled={busy !== null}>
            {busy === 'email' ? (mode === 'signup' ? 'Creating account…' : 'Signing in…') : mode === 'signup' ? 'Create account' : 'Sign in'}
          </Button>
        </form>
      </div>
      <p className="mt-5 text-center text-[14px] text-muted">
        {mode === 'signup' ? 'Already have an account? ' : 'New to Stan Campaigns? '}
        <Link href={otherHref} className="font-medium text-text underline-offset-4 hover:underline">
          {mode === 'signup' ? 'Sign in' : 'Create an account'}
        </Link>
      </p>
      <p className="mt-2 text-center text-[13px] text-faint">
        Just looking? <Link href="/explore?demo=1" className="underline-offset-4 hover:text-text hover:underline">Try the demo</Link>, no account needed.
      </p>
    </>
  );
}
