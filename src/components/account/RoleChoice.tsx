'use client';

import { ArrowRight, Check } from 'lucide-react';
import type { ComponentType } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { AccountRoleChoice } from '@/lib/api-client';
import { ButtonLink } from '@/components/ui';
import { cn } from '@/components/ui/cn';
import { AccountsUnavailable, ErrorLine, Loading, StepCard, StepTitle, ToneButton } from './OnboardingShell';
import { useAccount } from './useAccount';
import { accountApi } from './useAccount';
import { BusinessArt, CreatorArt, GlowCard } from './RoleArt';

const CHOICES: { role: AccountRoleChoice; title: string; body: string; points: string[]; Art: ComponentType<{ size?: number }>; glow: string; tick: string }[] = [
  {
    role: 'creator',
    title: "I'm a creator",
    body: 'Influencer, creator or anyone who posts.',
    points: ['Connect your social accounts', 'Get matched with collaborators one friend away', 'Join paid brand campaigns'],
    Art: CreatorArt,
    glow: '217 70 239',
    tick: 'text-fuchsia-500',
  },
  {
    role: 'advertiser',
    title: "I'm a business",
    body: 'A brand or company that wants creators.',
    points: ['Tell us about your business in one paste', 'See what could go viral in your niche', 'Fund campaigns creators join as teams'],
    Art: BusinessArt,
    glow: '59 130 246',
    tick: 'text-blue-500',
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
      const a = await accountApi.setAccountRole(role);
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
    <StepCard tone="lemon" width="wide">
      <StepTitle

        title={first ? <>Hi {first}, how will you use it?</> : 'How will you use it?'}
        sub="Pick one so we can set things up for you. You can change it until setup is done."
      />
      <div role="radiogroup" aria-label="Account type" className="mx-auto grid max-w-[820px] gap-4 sm:grid-cols-2">
        {CHOICES.map((c) => {
          const on = picked === c.role;
          return (
            <GlowCard
              key={c.role}
              role="radio"
              aria-checked={on}
              glow={c.glow}
              selected={on}
              onClick={() => setPicked(c.role)}
              className="flex flex-col p-7 sm:p-8"
            >
              <span className={cn('absolute right-6 top-6 grid size-6 place-items-center rounded-full border transition-colors duration-200',
                on ? 'border-transparent bg-[rgb(var(--glow))] text-white' : 'border-border-strong text-transparent')}>
                <Check size={14} strokeWidth={2.5} aria-hidden />
              </span>
              <span className="inline-block transition-transform duration-300 group-hover:rotate-[-4deg] group-hover:scale-[1.04]">
                <c.Art size={72} />
              </span>
              <span className="mt-6 text-[22px] font-semibold tracking-[-0.03em]">{c.title}</span>
              <span className="mt-1.5 text-[15px] leading-[1.5] text-muted">{c.body}</span>
              <ul className="mt-6 flex flex-col gap-3 border-t border-border pt-6 text-[14px] leading-[1.45] text-text/80">
                {c.points.map((p) => (
                  <li key={p} className="flex gap-2.5"><Check size={16} strokeWidth={2.25} className={cn('mt-px shrink-0', c.tick)} aria-hidden />{p}</li>
                ))}
              </ul>
            </GlowCard>
          );
        })}
      </div>
      {error && <div className="mx-auto mt-5 max-w-[820px]"><ErrorLine>{error}</ErrorLine></div>}
      <div className="mt-8 flex justify-center">
        <ToneButton className="min-w-[260px]" disabled={!picked || busy} onClick={() => picked && choose(picked)}>
          {busy ? 'Saving…' : picked ? `Continue as ${picked === 'creator' ? 'a creator' : 'a business'}` : 'Choose one to continue'}
          {!busy && picked && <ArrowRight size={17} strokeWidth={2} aria-hidden />}
        </ToneButton>
      </div>
    </StepCard>
  );
}
