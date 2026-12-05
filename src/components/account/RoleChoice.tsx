'use client';

import { ArrowRight, Building2, Sparkles } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { api, type AccountRoleChoice } from '@/lib/api-client';
import { Button, ButtonLink } from '@/components/ui';
import { cn } from '@/components/ui/cn';
import { AccountsUnavailable, ErrorLine, Loading, StepTitle } from './OnboardingShell';
import { useAccount } from './useAccount';

const CHOICES: { role: AccountRoleChoice; title: string; body: string; points: string[]; Icon: typeof Sparkles }[] = [
  {
    role: 'creator',
    title: "I'm a creator",
    body: 'Influencer, creator or anyone who posts.',
    points: ['Connect your social accounts', 'Get matched with collaborators one friend away', 'Join paid brand campaigns'],
    Icon: Sparkles,
  },
  {
    role: 'advertiser',
    title: "I'm a business",
    body: 'A brand or company that wants creators.',
    points: ['Tell us about your business in one paste', 'See what could go viral in your niche', 'Fund campaigns creators join as teams'],
    Icon: Building2,
  },
];

/** /onboarding: pick a role once, then go to that role's flow. */
export function RoleChoice() {
  const router = useRouter();
  const acc = useAccount();
  const pre = useSearchParams().get('role');
  const [picked, setPicked] = useState<AccountRoleChoice | null>(pre === 'creator' || pre === 'advertiser' ? pre : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const auto = useRef(false);

  const choose = async (role: AccountRoleChoice) => {
    setBusy(true);
    setError(null);
    try {
      const a = await api.setAccountRole(role);
      acc.set(a);
      router.replace(role === 'creator' ? '/onboarding/creator' : '/onboarding/brand');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save that.');
      setBusy(false);
    }
  };

  // Role already chosen (or picked on the landing page): skip this screen.
  useEffect(() => {
    if (acc.state !== 'ready' || auto.current) return;
    const a = acc.account;
    if (a.onboarded || a.role) { auto.current = true; router.replace(a.next === '/onboarding' ? (a.role === 'creator' ? '/onboarding/creator' : '/onboarding/brand') : a.next); return; }
    if (picked && pre) { auto.current = true; const r = picked; void Promise.resolve().then(() => choose(r)); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acc.state]);

  if (acc.state === 'loading') return <Loading />;
  if (acc.state === 'unavailable') return <AccountsUnavailable />;
  if (acc.state === 'signed-out') {
    return (
      <div className="text-center">
        <StepTitle title="Sign in to continue" sub="Create an account or sign in to set up your profile." />
        <div className="flex justify-center gap-2"><ButtonLink href="/signup">Create account</ButtonLink><ButtonLink href="/login" variant="secondary">Sign in</ButtonLink></div>
      </div>
    );
  }
  if (acc.state === 'error') return <ErrorLine>{acc.message}</ErrorLine>;

  const first = acc.account.name?.split(/\s+/)[0];
  return (
    <>
      <StepTitle eyebrow="Step 1" title={first ? `Welcome, ${first}. Who are you?` : 'Who are you?'} sub="This picks the right setup for you. You can change it until setup is done." />
      <div role="radiogroup" aria-label="Account type" className="grid gap-3 sm:grid-cols-2">
        {CHOICES.map((c) => {
          const on = picked === c.role;
          return (
            <button
              key={c.role}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setPicked(c.role)}
              className={cn(
                'flex flex-col rounded-lg border bg-surface p-5 text-left shadow-sm transition-[border-color,box-shadow] duration-150',
                on ? 'border-accent shadow-[0_0_0_3px_color-mix(in_srgb,var(--accent)_25%,transparent)]' : 'border-border hover:border-border-strong',
              )}
            >
              <span className={cn('grid size-10 place-items-center rounded-md', on ? 'bg-accent text-white' : 'bg-surface-2 text-text')}>
                <c.Icon size={20} strokeWidth={1.75} aria-hidden />
              </span>
              <span className="mt-4 text-[18px] font-semibold tracking-[-0.02em]">{c.title}</span>
              <span className="mt-1 text-[14px] text-muted">{c.body}</span>
              <ul className="mt-4 flex flex-col gap-1.5 text-[13px] leading-[19px] text-muted">
                {c.points.map((p) => <li key={p} className="flex gap-2"><span className="mt-[7px] size-1 shrink-0 rounded-full bg-current" />{p}</li>)}
              </ul>
            </button>
          );
        })}
      </div>
      {error && <div className="mt-4"><ErrorLine>{error}</ErrorLine></div>}
      <Button size="lg" className="mt-6 w-full" disabled={!picked || busy} onClick={() => picked && choose(picked)}>
        {busy ? 'Saving…' : 'Continue'}{!busy && <ArrowRight size={17} strokeWidth={1.75} aria-hidden />}
      </Button>
    </>
  );
}
