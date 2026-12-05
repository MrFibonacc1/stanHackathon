'use client';

import { ArrowRight, Building2, Check, Sparkles } from 'lucide-react';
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
      <StepTitle
        eyebrow="Welcome to Stan Campaigns"
        title={first ? <>Hi {first}, how will you use it?</> : 'How will you use it?'}
        sub="Pick one so we can set things up for you. You can change it until setup is done."
      />
      <div role="radiogroup" aria-label="Account type" className="mx-auto grid max-w-[820px] gap-4 sm:grid-cols-2">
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
                'group relative flex flex-col rounded-[22px] border p-7 text-left transition-[border-color,box-shadow,background-color,transform] duration-200 sm:p-8',
                on
                  ? 'border-accent bg-accent/[0.06] shadow-[0_0_0_4px_color-mix(in_srgb,var(--accent)_22%,transparent)]'
                  : 'border-border bg-surface hover:-translate-y-0.5 hover:border-border-strong hover:shadow-md',
              )}
            >
              <span className={cn('absolute right-6 top-6 grid size-6 place-items-center rounded-full border transition-colors',
                on ? 'border-accent bg-accent text-white' : 'border-border-strong text-transparent')}>
                <Check size={14} strokeWidth={2.5} aria-hidden />
              </span>
              <span className={cn('grid size-12 place-items-center rounded-2xl transition-colors', on ? 'bg-accent text-white' : 'bg-surface-2 text-text')}>
                <c.Icon size={22} strokeWidth={1.75} aria-hidden />
              </span>
              <span className="mt-6 text-[22px] font-semibold tracking-[-0.03em]">{c.title}</span>
              <span className="mt-1.5 text-[15px] leading-[1.5] text-muted">{c.body}</span>
              <ul className="mt-6 flex flex-col gap-3 border-t border-border pt-6 text-[14px] leading-[1.45] text-text/80">
                {c.points.map((p) => (
                  <li key={p} className="flex gap-2.5"><Check size={16} strokeWidth={2} className="mt-px shrink-0 text-accent" aria-hidden />{p}</li>
                ))}
              </ul>
            </button>
          );
        })}
      </div>
      {error && <div className="mx-auto mt-5 max-w-[820px]"><ErrorLine>{error}</ErrorLine></div>}
      <div className="mt-10 flex justify-center">
        <Button size="lg" className="h-12 min-w-[240px] rounded-full px-8 text-[16px]" disabled={!picked || busy} onClick={() => picked && choose(picked)}>
          {busy ? 'Saving…' : picked ? `Continue as ${picked === 'creator' ? 'a creator' : 'a business'}` : 'Choose one to continue'}
          {!busy && picked && <ArrowRight size={17} strokeWidth={1.75} aria-hidden />}
        </Button>
      </div>
    </>
  );
}
