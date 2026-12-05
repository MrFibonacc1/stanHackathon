'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import type { AccountRoleChoice } from '@/lib/api-client';
import { signInWithEmail, signInWithGoogle, signUpWithEmail } from '@/lib/supabase/browser';
import { AccountsUnavailable, ErrorLine, PATH_BG, StepCard, StepTitle, ToneButton, inputClass } from './OnboardingShell';
import { HelloScene } from './scenes';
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

  // Keep the colour of the path picked on the chooser.
  useEffect(() => {
    if (!role) return;
    document.documentElement.style.setProperty('--onb-bg', role === 'creator' ? PATH_BG.creator : PATH_BG.business);
    return () => { document.documentElement.style.removeProperty('--onb-bg'); };
  }, [role]);

  /** Signed in: load the account, apply a role picked on the landing page, then go where it says. */
  const finish = async () => {
    try {
      let a = await accountApi.account();
      if (role && !a.role) a = await accountApi.setAccountRole(role);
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
      <StepCard art={<HelloScene />} tone={role === 'advertiser' ? 'peach' : 'rose'}>
        <StepTitle title="Check your email" sub={`We sent a link to ${email}. Open it to finish creating your account.`} />
      </StepCard>
    );
  }

  const other = mode === 'signup' ? '/login' : '/signup';
  const withRole = (path: string) => (role ? `${path}?role=${role}` : path);
  const otherHref = withRole(other);
  const tab = (active: boolean) =>
    `flex h-9 flex-1 items-center justify-center rounded-full text-[14px] font-semibold transition-colors duration-150 ${active ? 'bg-white text-[#2B2B3A] shadow-sm dark:bg-bg dark:text-text' : 'text-muted hover:text-text'}`;

  return (
    <div className="flex w-full flex-col items-center">
      <StepCard art={<HelloScene />} tone={role === 'advertiser' ? 'peach' : role === 'creator' ? 'rose' : mode === 'signup' ? 'rose' : 'sky'}>
        <nav aria-label="Sign in or create an account" className="mx-auto mb-6 flex max-w-[300px] rounded-full bg-surface-2/80 p-1">
          <Link href={withRole('/login')} replace scroll={false} aria-current={mode === 'login' ? 'page' : undefined} className={tab(mode === 'login')}>Sign in</Link>
          <Link href={withRole('/signup')} replace scroll={false} aria-current={mode === 'signup' ? 'page' : undefined} className={tab(mode === 'signup')}>Create account</Link>
        </nav>
        <StepTitle
          title={mode === 'signup' ? 'Hey, nice to meet you!' : 'Welcome back!'}
          sub={mode === 'signup'
            ? `Join Stan Campaigns${role ? ` ${ROLE_COPY[role]}` : ''}. It takes about a minute.`
            : 'Sign in to pick up where you left off.'}
        />
        <button type="button" onClick={google} disabled={busy !== null}
          className="flex h-12 w-full items-center justify-center gap-2.5 rounded-full border-2 border-border bg-white text-[15px] font-semibold text-[#2B2B3A] transition-colors hover:bg-[#f7f7f7] disabled:opacity-50 dark:border-white/10">
          <GoogleMark />{busy === 'google' ? 'Opening Google…' : 'Continue with Google'}
        </button>
        <div className="my-5 flex items-center gap-3 text-[12px] text-faint">
          <span className="h-px flex-1 bg-border" />or<span className="h-px flex-1 bg-border" />
        </div>
        <form key={mode} onSubmit={submit} className="flex flex-col gap-3" noValidate>
          {mode === 'signup' && (
            <input aria-label="Your name" className={inputClass} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={80} placeholder="Your name" />
          )}
          <input aria-label="Email" className={inputClass} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required placeholder="Email" />
          <input aria-label="Password" className={inputClass} type="password" value={password} onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} required placeholder={mode === 'signup' ? 'Password (6+ characters)' : 'Password'} />
          {error && <ErrorLine>{error}</ErrorLine>}
          <ToneButton type="submit" disabled={busy !== null} className="mt-3 w-full">
            {busy === 'email' ? (mode === 'signup' ? 'Creating account…' : 'Signing in…') : mode === 'signup' ? 'Create account' : 'Sign in'}
          </ToneButton>
        </form>
        <p className="mt-5 text-center text-[14px] text-muted">
          {mode === 'signup' ? 'Already have an account? ' : 'New here? '}
          <Link href={otherHref} replace scroll={false} className="font-semibold text-text underline-offset-4 hover:underline">
            {mode === 'signup' ? 'Sign in' : 'Create an account'}
          </Link>
        </p>
      </StepCard>
      <p className="mt-5 text-center text-[13px] text-[#2B2B3A]/70 dark:text-faint">
        Just looking? <Link href="/explore?demo=1" className="font-semibold underline-offset-4 hover:underline">Try the demo</Link>, no account needed.
      </p>
    </div>
  );
}
