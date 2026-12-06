'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ApiError, type Account, type OnboardingData } from '@/lib/api-client';
import { CampaignComposer } from '@/components/brand/NewCampaignPage';
import { AccountsUnavailable, ErrorLine, Loading, OnboardingShell, StepCard, StepNav, StepTitle, inputClass } from './OnboardingShell';
import { ShopScene } from './scenes';
import { accountApi, useAccount } from './useAccount';

/**
 * Brand onboarding, once per account: 1) a name for the account (a person or a team, not one company),
 * 2) the first campaign: paste what Claude says about the product, check the form, publish.
 * Each campaign names its own brand or product, so later campaigns can be for anything.
 */
const STEPS = ['You', 'First campaign'] as const;
const STEP_IDS = ['company', 'campaign'] as const;

type Answers = OnboardingData;

export function BrandSetup() {
  const acc = useAccount();
  const router = useRouter();
  const redirect =
    acc.state === 'signed-out' ? '/signup?role=advertiser'
    : acc.state === 'ready' && acc.account.role && acc.account.role !== 'advertiser' ? acc.account.next
    : acc.state === 'ready' && acc.account.onboarded ? '/brand/dashboard'
    : null;
  useEffect(() => { if (redirect) router.replace(redirect); }, [redirect, router]);

  if (acc.state === 'loading' || redirect) return <OnboardingShell theme="business"><Loading /></OnboardingShell>;
  if (acc.state === 'unavailable') return <OnboardingShell theme="business"><AccountsUnavailable /></OnboardingShell>;
  if (acc.state === 'error' || acc.state === 'signed-out') return <OnboardingShell theme="business"><ErrorLine>{acc.state === 'error' ? acc.message : 'Please sign in.'}</ErrorLine></OnboardingShell>;
  return <BrandFlow key={acc.account.userId} account={acc.account} onAccount={acc.set} />;
}

function BrandFlow({ account, onAccount }: { account: Account; onAccount: (a: Account) => void }) {
  const router = useRouter();
  const [data, setData] = useState<Answers>(() => account.onboarding as Answers);
  const [step, setStep] = useState<number>(() => (account.advertiser ? 1 : 0));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const patch = (p: Partial<Answers>) => setData((d) => ({ ...d, ...p }));

  /** Marks onboarding finished (once per account), then opens `to`. */
  const finish = async (to: string) => {
    setSaving(true);
    setError(null);
    try {
      await accountApi.saveOnboarding({ data: { ...data, step: 'campaign' } });
      await accountApi.saveOnboarding({ done: true });
      // Not handing the account back here: the page would redirect to the dashboard before `to` opens.
      router.replace(to);
    } catch (err) {
      setError(err instanceof ApiError && err.status === 409 ? 'Add your name first, then you can finish.' : err instanceof Error ? err.message : 'Could not save.');
      setSaving(false);
    }
  };

  const next = async (a: Account) => {
    onAccount(a);
    try { onAccount(await accountApi.saveOnboarding({ data: { ...data, step: STEP_IDS[1] } })); } catch { /* the step is only a resume hint */ }
    setStep(1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <OnboardingShell theme="business" steps={[...STEPS]} current={step} wide={step === 1}>
      {step === 0 && <NameStep account={account} data={data} patch={patch} onCreated={next} />}
      {step === 1 && account.advertiser && (
        <div className="flex w-full max-w-[920px] flex-col">
          <StepCard tone="peach" width="wide">
            <StepTitle
              eyebrow="Step 2 of 2"
              title="Your first campaign"
              sub="Ask Claude about the product, paste the answer, and we fill the form. Publish it and creators see it right away."
            />
            <div className="flex flex-col items-center gap-2">
              <button type="button" onClick={() => finish('/brand/dashboard')} disabled={saving}
                className="text-[14px] text-muted underline-offset-2 hover:text-text hover:underline disabled:opacity-50">
                Skip for now, I’ll make one later
              </button>
              {error && <ErrorLine>{error}</ErrorLine>}
            </div>
          </StepCard>
          <CampaignComposer
            session={account.advertiser}
            onCreated={(c) => finish(`/brand/campaigns?created=${encodeURIComponent(c.id)}`)}
          />
        </div>
      )}
    </OnboardingShell>
  );
}

/* ---------- 1. a name for the account ---------- */

function NameStep({ account, data, patch, onCreated }: { account: Account; data: Answers; patch: (p: Partial<Answers>) => void; onCreated: (a: Account) => void }) {
  const c = data.company ?? {};
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = (c.name ?? account.advertiser?.name ?? account.name ?? '').trim();

  const submit = async () => {
    if (name.length < 2) { setError('Add your name or your team’s name.'); return; }
    setBusy(true);
    setError(null);
    try {
      onCreated(await accountApi.createAccountBrand({ name: name.slice(0, 80) }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create your account.');
      setBusy(false);
    }
  };

  return (
    <StepCard art={<ShopScene />} tone="peach">
      <StepTitle eyebrow="Step 1 of 2" title="What should we call you?" sub="Your name or your team. Each campaign names its own brand or product, so you can run campaigns for anything." />
      <input aria-label="Your name or team" className={inputClass} value={c.name ?? (account.name ?? '')}
        onChange={(e) => patch({ company: { ...c, name: e.target.value.slice(0, 80) } })}
        onKeyDown={(e) => e.key === 'Enter' && submit()}
        placeholder="Alex, or Growth team" autoComplete="name" />
      <StepNav onNext={submit} saving={busy} disabled={name.length < 2} error={error} />
    </StepCard>
  );
}
