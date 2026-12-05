'use client';

import { ArrowRight } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { AccountRoleChoice } from '@/lib/api-client';
import { cn } from '@/components/ui/cn';
import { AccountsUnavailable, ErrorLine, Loading } from './OnboardingShell';
import { CreatorScene, ExploreScene, ShopScene, TONES, type Tone } from './scenes';
import { accountApi, useAccount } from './useAccount';

type Choice = { id: AccountRoleChoice | 'explore'; tag: string; title: string; body: string; cta: string; art: ReactNode; tone: Tone };

const CHOICES: Choice[] = [
  { id: 'creator', tag: 'Creators', title: "I'm a creator", body: 'Meet collaborators one friend away and join paid brand campaigns.', cta: 'Start creating', art: <CreatorScene />, tone: 'rose' },
  { id: 'explore', tag: 'Just looking', title: 'Just exploring', body: 'Look around a demo first. No account needed.', cta: 'Take a look', art: <ExploreScene />, tone: 'sky' },
  { id: 'advertiser', tag: 'Businesses', title: "I'm a business", body: 'Tell us about your business and fund campaigns creators love.', cta: 'Find creators', art: <ShopScene />, tone: 'peach' },
];

function ChoiceCard({ c, busy, onPick }: { c: Choice; busy: boolean; onPick: () => void }) {
  const t = TONES[c.tone];
  return (
    <button
      type="button"
      onClick={onPick}
      disabled={busy}
      style={{ '--tone-bg': t.bg, '--tone-btn': t.btn, '--tone-ink': t.ink, '--tone-deep': t.deep } as CSSProperties}
      className="group flex h-[560px] w-[260px] shrink-0 flex-col overflow-hidden rounded-[30px] bg-white text-left shadow-[0_18px_40px_-22px_rgba(120,80,0,0.45)] transition-[transform,box-shadow] duration-300 ease-out hover:-translate-y-1 hover:shadow-[0_28px_50px_-20px_rgba(120,80,0,0.5)] disabled:opacity-70"
    >
      {/* top half: the picture */}
      <span className="relative flex h-1/2 shrink-0 flex-col items-center bg-[var(--tone-bg)]">
        <span className="pt-4 text-[12px] font-medium text-[#1f1f2b]/45">{c.tag}</span>
        <span className="flex w-full flex-1 items-center overflow-hidden">
          <span className="block w-full scale-[1.18] transition-transform duration-500 group-hover:scale-[1.25]">{c.art}</span>
        </span>
      </span>
      {/* bottom half: the words */}
      <span className="flex flex-1 flex-col items-center px-6 pb-7 pt-7 text-center">
        <span className="text-[22px] font-bold leading-[1.15] tracking-[-0.03em] text-[#1f1f2b]">{c.title}</span>
        <span className="mt-2.5 text-[14px] leading-[1.5] text-[#6b6b78]">{c.body}</span>
        <span className="mt-auto inline-flex h-11 items-center gap-2 rounded-full bg-[var(--tone-btn)] px-7 text-[14px] font-semibold text-[var(--tone-ink)] transition-colors duration-200 group-hover:bg-[var(--tone-deep)] group-hover:text-white">
          {c.cta}<ArrowRight size={15} strokeWidth={2.25} aria-hidden className="transition-transform duration-200 group-hover:translate-x-0.5" />
        </span>
      </span>
    </button>
  );
}

/** /onboarding: three cards. Creators and businesses start their setup; explorers go to the demo web. */
export function RoleChoice() {
  const router = useRouter();
  const acc = useAccount();
  const pre = useSearchParams().get('role');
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
    if (pre === 'creator' || pre === 'advertiser') { auto.current = true; const r = pre; void Promise.resolve().then(() => choose(r)); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acc.state]);

  if (acc.state === 'loading') return <Loading />;
  if (acc.state === 'unavailable') return <AccountsUnavailable />;

  const signedIn = acc.state === 'ready';
  const pick = (c: Choice) => {
    if (c.id === 'explore') { router.push('/explore?demo=1'); return; }
    if (!signedIn) { router.push(`/signup?role=${c.id}`); return; }
    void choose(c.id);
  };
  const first = signedIn ? acc.account.name?.split(/\s+/)[0] : null;

  return (
    <div className="w-full max-w-[1040px]">
      <div className="mx-auto mb-10 max-w-[560px] text-center">
        <h1 className="text-[34px] font-bold leading-[1.08] tracking-[-0.04em] text-[#1f1f2b] [text-wrap:balance] sm:text-[44px]">
          {first ? `Hi ${first}! What brings you here?` : 'What brings you here?'}
        </h1>
        <p className="mt-3 text-[16px] leading-[1.5] text-[#1f1f2b]/70">Pick one. You can change it later.</p>
      </div>
      <div className="flex flex-wrap justify-center gap-6">
        {CHOICES.map((c) => <ChoiceCard key={c.id} c={c} busy={busy} onPick={() => pick(c)} />)}
      </div>
      {(error || acc.state === 'error') && (
        <div className={cn('mx-auto mt-6 max-w-[520px] rounded-full bg-white px-4 py-2')}><ErrorLine>{error ?? (acc.state === 'error' ? acc.message : '')}</ErrorLine></div>
      )}
    </div>
  );
}
