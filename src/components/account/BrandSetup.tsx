'use client';

import { ArrowLeft, ArrowRight, Check, Clapperboard, Megaphone, Rocket, ShoppingBag, Smartphone, Sparkles, TrendingUp } from 'lucide-react';
import { cn } from '@/components/ui/cn';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { ApiError, CAMPAIGN_CATEGORIES, api, type Account, type BusinessProfile, type OnboardingData } from '@/lib/api-client';
import { Button, Input, Spinner, ToggleChip } from '@/components/ui';
import { CopyButton } from '@/components/campaigns/bits';
import { AccountsUnavailable, ErrorLine, Loading, OnboardingShell, StepTitle, textareaClass } from './OnboardingShell';
import { useAccount } from './useAccount';

const STEPS = ['Your business', 'Connect your business', 'What you want'] as const;
const STEP_IDS = ['company', 'learn', 'wants'] as const;

const GOALS: { label: string; Icon: typeof Sparkles }[] = [
  { label: 'Brand awareness', Icon: Megaphone },
  { label: 'Sales', Icon: ShoppingBag },
  { label: 'App installs', Icon: Smartphone },
  { label: 'UGC for our ads', Icon: Clapperboard },
  { label: 'Launch a product', Icon: Rocket },
  { label: 'Grow our socials', Icon: TrendingUp },
];
const BUDGETS = ['Under $1K', '$1K–$5K', '$5K–$20K', '$20K+'];

/** The prompt a business pastes into Claude (or any AI chat that knows them). */
export const BUSINESS_PROMPT = `I'm setting up my business on Stan Campaigns, a platform that matches brands with creators for video campaigns. Using everything you know about my business (and our past chats or files), write a detailed brief with these sections:

1. Business name and website
2. What we do, in plain words (2–3 sentences)
3. Products or services, with prices if known
4. Who our customers are (age, interests, where they are)
5. What makes us different from competitors (name the competitors)
6. Our brand voice and tone
7. What we want from creators (type of videos, goals)
8. Anything creators must avoid
9. Our niche and the topics our audience follows

Write it as plain text I can copy and paste.`;

type Answers = OnboardingData & {
  businessBrief?: string;
  goalsBrand?: string[];
  targetNiches?: string[];
  creatorSizes?: string[];
  platforms?: string[];
  budget?: string;
  requirements?: string;
};

export function BrandSetup() {
  const acc = useAccount();
  const router = useRouter();
  const redirect =
    acc.state === 'signed-out' ? '/signup?role=advertiser'
    : acc.state === 'ready' && acc.account.role && acc.account.role !== 'advertiser' ? acc.account.next
    : acc.state === 'ready' && acc.account.onboarded ? '/brand/dashboard'
    : null;
  useEffect(() => { if (redirect) router.replace(redirect); }, [redirect, router]);

  if (acc.state === 'loading' || redirect) return <OnboardingShell><Loading /></OnboardingShell>;
  if (acc.state === 'unavailable') return <OnboardingShell><AccountsUnavailable /></OnboardingShell>;
  if (acc.state === 'error' || acc.state === 'signed-out') return <OnboardingShell><ErrorLine>{acc.state === 'error' ? acc.message : 'Please sign in.'}</ErrorLine></OnboardingShell>;
  return <BrandFlow key={acc.account.userId} account={acc.account} onAccount={acc.set} />;
}

function BrandFlow({ account, onAccount }: { account: Account; onAccount: (a: Account) => void }) {
  const router = useRouter();
  const acc = { set: onAccount };
  const [data, setData] = useState<Answers>(() => {
    const saved = account.onboarding as Answers;
    return saved;
  });
  const [step, setStep] = useState<number>(() => {
    const at = STEP_IDS.indexOf(((account.onboarding as Answers).step ?? 'company') as (typeof STEP_IDS)[number]);
    return account.advertiser ? Math.max(1, at) : 0;
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = step;
  const patch = (p: Partial<Answers>) => setData((d) => ({ ...d, ...p }));

  const save = async (to: number | 'done', extra: Partial<Answers> = {}) => {
    setSaving(true);
    setError(null);
    try {
      const next = { ...data, ...extra };
      let a: Account = await api.saveOnboarding({ data: { ...next, step: to === 'done' ? 'wants' : STEP_IDS[to] } });
      if (to === 'done') {
        a = await api.saveOnboarding({ done: true });
        acc.set(a);
        router.replace('/brand/dashboard');
        return;
      }
      acc.set(a);
      setData(next);
      setStep(to);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err instanceof ApiError && err.status === 409 ? 'Add your business first, then you can finish.' : err instanceof Error ? err.message : 'Could not save.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <OnboardingShell steps={[...STEPS]} current={current} wide={current === 1}>
      {current === 0 && <CompanyStep account={account} data={data} patch={patch} onCreated={(a) => { acc.set(a); void save(1); }} />}
      {current === 1 && <LearnStep account={account} data={data} patch={patch} onBack={() => setStep(0)} onNext={(extra) => save(2, extra)} saving={saving} error={error} />}
      {current === 2 && <WantsStep data={data} patch={patch} onBack={() => setStep(1)} onNext={() => save('done')} saving={saving} error={error} />}
    </OnboardingShell>
  );
}

/* ---------- bits ---------- */

const card = 'flex flex-col gap-5 rounded-lg border border-border bg-surface p-5 shadow-sm sm:p-7';
const toggle = (list: string[] | undefined, v: string) => (list?.includes(v) ? list.filter((x) => x !== v) : [...(list ?? []), v]);

function Group({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-[13px] font-medium leading-[18px]">{label}</legend>
      {hint && <p className="-mt-1 text-[13px] text-muted">{hint}</p>}
      <div className="mt-1 flex flex-wrap gap-2">{children}</div>
    </fieldset>
  );
}

function Nav({ onBack, onNext, nextLabel = 'Continue', disabled, saving, error }: {
  onBack?: () => void; onNext: () => void; nextLabel?: string; disabled?: boolean; saving?: boolean; error?: string | null;
}) {
  return (
    <div className="mt-8">
      {error && <div className="mb-4"><ErrorLine>{error}</ErrorLine></div>}
      <div className="flex items-center gap-2">
        {onBack && <Button variant="ghost" size="lg" onClick={onBack}><ArrowLeft size={16} aria-hidden />Back</Button>}
        <Button size="lg" className="ml-auto" onClick={onNext} disabled={disabled || saving}>
          {saving ? 'Saving…' : nextLabel}{!saving && <ArrowRight size={17} strokeWidth={1.75} aria-hidden />}
        </Button>
      </div>
    </div>
  );
}

/* ---------- 1. company ---------- */

function CompanyStep({ account, data, patch, onCreated }: { account: Account; data: Answers; patch: (p: Partial<Answers>) => void; onCreated: (a: Account) => void }) {
  const c = data.company ?? {};
  const setC = (p: Partial<NonNullable<Answers['company']>>) => patch({ company: { ...c, ...p } });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = (c.name ?? account.advertiser?.name ?? '').trim();

  const submit = async () => {
    if (name.length < 2) { setError('Add your business name.'); return; }
    setBusy(true);
    setError(null);
    try {
      onCreated(await api.createAccountBrand({ name: name.slice(0, 80), website: c.website?.trim() || undefined }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create your business.');
      setBusy(false);
    }
  };

  return (
    <>
      <StepTitle eyebrow="Step 1 of 3" title="Tell us about your business" sub="Just the basics. Next you'll connect the details in one paste." />
      <div className={card}>
        <Input label="Business name" value={c.name ?? ''} onChange={(e) => setC({ name: e.target.value.slice(0, 120) })} placeholder="Northline Coffee" autoComplete="organization" required />
        <Input label="Website (optional)" value={c.website ?? ''} onChange={(e) => setC({ website: e.target.value.slice(0, 120) })} placeholder="northline.coffee" inputMode="url" autoComplete="url" />
      </div>
      <Nav onNext={submit} saving={busy} disabled={name.length < 2} error={error} />
    </>
  );
}

/* ---------- 2. connect via an AI prompt ---------- */

function LearnStep({ account, data, patch, onBack, onNext, saving, error }: {
  account: Account; data: Answers; patch: (p: Partial<Answers>) => void; onBack: () => void; onNext: (extra: Partial<Answers>) => void; saving: boolean; error: string | null;
}) {
  const [learning, setLearning] = useState(false);
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [learnError, setLearnError] = useState<string | null>(null);
  const brief = data.businessBrief ?? '';
  const ok = brief.trim().length >= 40;
  const adv = account.advertiser;

  const learn = async () => {
    if (!adv) return;
    setLearning(true);
    setLearnError(null);
    try {
      const site = data.company?.website?.trim();
      const p = await api.learnBusiness(adv.advertiserId, adv.token || undefined, { description: brief.trim().slice(0, 2000), website: site || undefined });
      setProfile(p);
      if (!data.targetNiches?.length) patch({ targetNiches: [p.category] });
    } catch (err) {
      setLearnError(err instanceof Error ? `We saved your brief but could not read it yet (${err.message}). You can continue.` : 'We saved your brief. You can continue.');
    } finally {
      setLearning(false);
    }
  };

  const extra = { company: { ...data.company, description: brief.trim().slice(0, 2000) } };

  return (
    <>
      <StepTitle
        eyebrow="Step 2 of 3"
        title="Connect your business"
        sub="The fastest way: ask Claude (or any AI you use for work) about your business, then paste its answer here. We read it and learn what you do."
      />
      <div className="grid gap-4 md:grid-cols-2">
        <section className={card}>
          <div className="flex items-center gap-2">
            <span className="grid size-7 place-items-center rounded-full bg-accent text-[13px] font-semibold text-white">1</span>
            <h2 className="text-[16px] font-semibold">Copy this prompt</h2>
          </div>
          <pre className="max-h-[300px] overflow-auto whitespace-pre-wrap rounded-md bg-surface-2 p-4 font-mono text-[12px] leading-[18px] text-muted">{BUSINESS_PROMPT}</pre>
          <div className="flex flex-wrap items-center gap-2">
            <CopyButton text={BUSINESS_PROMPT} label="Copy prompt" />
            <a href="https://claude.ai/new" target="_blank" rel="noreferrer noopener" className="text-[13px] text-accent underline-offset-4 hover:underline">Open Claude ↗</a>
          </div>
        </section>
        <section className={card}>
          <div className="flex items-center gap-2">
            <span className="grid size-7 place-items-center rounded-full bg-accent text-[13px] font-semibold text-white">2</span>
            <h2 className="text-[16px] font-semibold">Paste the answer</h2>
          </div>
          <textarea
            aria-label="Your business brief"
            rows={11}
            value={brief}
            onChange={(e) => { patch({ businessBrief: e.target.value.slice(0, 12000) }); setProfile(null); }}
            className={textareaClass}
            placeholder="Paste the whole answer here…"
          />
          <Button variant="secondary" onClick={learn} disabled={!ok || learning || !adv}>
            {learning ? <Spinner size={14} /> : <Sparkles size={15} aria-hidden />}{learning ? 'Reading your business…' : 'Read it'}
          </Button>
        </section>
      </div>

      {profile && (
        <div className="mt-4 rounded-lg border border-accent/40 bg-accent/5 p-5">
          <p className="font-mono text-[12px] uppercase tracking-[0.08em] text-muted">What we learned</p>
          <p className="mt-2 text-[15px] leading-[23px]">{profile.valueProp}</p>
          <dl className="mt-3 grid gap-2 text-[13px] sm:grid-cols-2">
            <div><dt className="text-muted">Niche</dt><dd>{CAMPAIGN_CATEGORIES.find((c) => c.id === profile.category)?.label ?? profile.category} · {profile.subNiche}</dd></div>
            <div><dt className="text-muted">Audience</dt><dd>{profile.audience}</dd></div>
          </dl>
        </div>
      )}
      {learnError && <div className="mt-4"><ErrorLine>{learnError}</ErrorLine></div>}
      <Nav onBack={onBack} onNext={() => onNext(extra)} disabled={!ok || learning} saving={saving} error={error} />
      {!ok && <p className="mt-2 text-right text-[12px] text-faint">Paste a few lines about your business to continue.</p>}
    </>
  );
}

/* ---------- 3. what you want ---------- */

function WantsStep({ data, patch, onBack, onNext, saving, error }: { data: Answers; patch: (p: Partial<Answers>) => void; onBack: () => void; onNext: () => void; saving: boolean; error: string | null }) {
  const ok = (data.goalsBrand?.length ?? 0) > 0 && (data.targetNiches?.length ?? 0) > 0;
  return (
    <>
      <StepTitle eyebrow="Step 3 of 3" title="What do you want from creators?" sub="Pick your goals. We filled in your niche from what you told us." />
      <div className="mx-auto grid max-w-[640px] grid-cols-2 gap-3 sm:grid-cols-3">
        {GOALS.map(({ label, Icon }) => {
          const on = !!data.goalsBrand?.includes(label);
          return (
            <button key={label} type="button" aria-pressed={on}
              onClick={() => patch({ goalsBrand: toggle(data.goalsBrand, label), goals: toggle(data.goalsBrand, label) })}
              className={cn('relative flex flex-col items-start gap-4 rounded-[20px] border p-5 text-left transition-[border-color,box-shadow,background-color] duration-200',
                on ? 'border-accent bg-accent/[0.08] shadow-[0_0_28px_-8px_var(--accent)]' : 'border-border bg-surface hover:border-border-strong hover:shadow-[0_0_24px_-12px_var(--accent)]')}>
              <span className={cn('grid size-10 place-items-center rounded-xl transition-colors', on ? 'bg-accent text-white' : 'bg-surface-2 text-text')}>
                <Icon size={19} strokeWidth={1.75} aria-hidden />
              </span>
              <span className="text-[15px] font-medium leading-[1.3]">{label}</span>
              {on && <Check size={16} strokeWidth={2.5} className="absolute right-4 top-4 text-accent" aria-hidden />}
            </button>
          );
        })}
      </div>
      <div className="mx-auto mt-8 flex max-w-[640px] flex-col gap-6">
        <Group label="Creator niches">
          {CAMPAIGN_CATEGORIES.map((c) => <ToggleChip key={c.id} selected={!!data.targetNiches?.includes(c.id)} onClick={() => patch({ targetNiches: toggle(data.targetNiches, c.id) })}>{c.label}</ToggleChip>)}
        </Group>
        <Group label="Monthly budget (optional)">
          {BUDGETS.map((b) => <ToggleChip key={b} selected={data.budget === b} onClick={() => patch({ budget: data.budget === b ? undefined : b })}>{b}</ToggleChip>)}
        </Group>
      </div>
      <Nav onBack={onBack} onNext={onNext} nextLabel="Finish" disabled={!ok} saving={saving} error={error} />
      {!ok && <p className="mx-auto mt-2 max-w-[600px] text-right text-[12px] text-faint">Pick at least one goal and one niche.</p>}
    </>
  );
}
