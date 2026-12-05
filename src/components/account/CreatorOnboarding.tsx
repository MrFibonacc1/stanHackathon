'use client';

import { ArrowLeft, ArrowRight, Check, Link2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { ApiError, CAMPAIGN_CATEGORIES, api, type Account, type OnboardingData } from '@/lib/api-client';
import { Button, Input, ToggleChip } from '@/components/ui';
import { cn } from '@/components/ui/cn';
import { UploadFlow } from '@/components/upload/UploadFlow';
import { AccountsUnavailable, ErrorLine, Loading, OnboardingShell, StepTitle, selectClass, textareaClass } from './OnboardingShell';
import { QUESTIONS, STYLES, score, type PersonalityResult, type Style } from './personality';
import { useAccount } from './useAccount';

const STEPS = ['About you', 'What you want', 'Connect', 'Personality'] as const;
const STEP_IDS = ['profile', 'goals', 'connect', 'personality'] as const;

const GOALS = ['Paid brand campaigns', 'Collaborators to film with', 'Grow my followers', 'Friends in my niche', 'Learn what goes viral', 'Long-term brand deals'];
const FORMATS = ['Short videos', 'Long videos', 'Photos and carousels', 'Live streams', 'Podcasts'];
const PLATFORMS = ['TikTok', 'Instagram', 'YouTube', 'LinkedIn', 'X'];
const SIZES = ['Under 1K', '1K–10K', '10K–100K', '100K–1M', '1M+'];

type Answers = OnboardingData & {
  lookingFor?: string[];
  formats?: string[];
  platforms?: string[];
  audienceSize?: string;
  about?: string;
  personality?: PersonalityResult | null;
};

export function CreatorOnboarding() {
  const acc = useAccount();
  const router = useRouter();
  const redirect =
    acc.state === 'signed-out' ? '/signup?role=creator'
    : acc.state === 'ready' && acc.account.role && acc.account.role !== 'creator' ? acc.account.next
    : acc.state === 'ready' && acc.account.onboarded ? '/explore'
    : null;
  useEffect(() => { if (redirect) router.replace(redirect); }, [redirect, router]);

  if (acc.state === 'loading' || redirect) return <OnboardingShell><Loading /></OnboardingShell>;
  if (acc.state === 'unavailable') return <OnboardingShell><AccountsUnavailable /></OnboardingShell>;
  if (acc.state === 'error' || acc.state === 'signed-out') return <OnboardingShell><ErrorLine>{acc.state === 'error' ? acc.message : 'Please sign in.'}</ErrorLine></OnboardingShell>;
  return <CreatorFlow key={acc.account.userId} account={acc.account} onAccount={acc.set} />;
}

function CreatorFlow({ account, onAccount }: { account: Account; onAccount: (a: Account) => void }) {
  const router = useRouter();
  const acc = { set: onAccount };
  const [data, setData] = useState<Answers>(() => {
    const saved = account.onboarding as Answers;
    return { ...saved, name: saved.name ?? account.name ?? '' };
  });
  const [step, setStep] = useState<number>(() => {
    const at = STEP_IDS.indexOf(((account.onboarding as Answers).step ?? 'profile') as (typeof STEP_IDS)[number]);
    return at < 0 ? 0 : at;
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = step;
  const patch = (p: Partial<Answers>) => setData((d) => ({ ...d, ...p }));

  /** Saves this step's answers and moves to `to` (or finishes). */
  const save = async (to: number | 'done', extra: Partial<Answers> = {}) => {
    setSaving(true);
    setError(null);
    try {
      const next = { ...data, ...extra };
      const stepId = to === 'done' ? 'personality' : STEP_IDS[to];
      let a: Account = await api.saveOnboarding({ data: { ...next, step: stepId } });
      if (to === 'done') {
        a = await api.saveOnboarding({ done: true });
        acc.set(a);
        router.replace('/explore');
        return;
      }
      acc.set(a);
      setData(next);
      setStep(to);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err instanceof ApiError && err.status === 409 ? 'Connect your accounts first, then you can finish.' : err instanceof Error ? err.message : 'Could not save.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <OnboardingShell steps={[...STEPS]} current={current} wide={current === 2}>
      {current === 0 && <ProfileStep data={data} patch={patch} onNext={() => save(1)} saving={saving} error={error} />}
      {current === 1 && <GoalsStep data={data} patch={patch} onBack={() => setStep(0)} onNext={() => save(2)} saving={saving} error={error} />}
      {current === 2 && <ConnectStep account={account} name={data.name} onBack={() => setStep(1)} onNext={() => save(3)} onLinked={acc.set} saving={saving} error={error} />}
      {current === 3 && (
        <PersonalityStep
          initial={data.personality ?? null}
          onBack={() => setStep(2)}
          onSkip={() => save('done')}
          onDone={(r) => save('done', { personality: r })}
          saving={saving}
          error={error}
        />
      )}
    </OnboardingShell>
  );
}

/* ---------- shared bits ---------- */

function Nav({ onBack, onNext, nextLabel = 'Continue', disabled, saving, error, extra }: {
  onBack?: () => void; onNext: () => void; nextLabel?: string; disabled?: boolean; saving?: boolean; error?: string | null; extra?: ReactNode;
}) {
  return (
    <div className="mt-8">
      {error && <div className="mb-4"><ErrorLine>{error}</ErrorLine></div>}
      <div className="flex items-center gap-2">
        {onBack && <Button variant="ghost" size="lg" onClick={onBack}><ArrowLeft size={16} aria-hidden />Back</Button>}
        <div className="ml-auto flex items-center gap-2">
          {extra}
          <Button size="lg" onClick={onNext} disabled={disabled || saving}>
            {saving ? 'Saving…' : nextLabel}{!saving && <ArrowRight size={17} strokeWidth={1.75} aria-hidden />}
          </Button>
        </div>
      </div>
    </div>
  );
}

function Group({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-[13px] font-medium leading-[18px]">{label}</legend>
      {hint && <p className="-mt-1 text-[13px] text-muted">{hint}</p>}
      <div className="mt-1 flex flex-wrap gap-2">{children}</div>
    </fieldset>
  );
}

const toggle = (list: string[] | undefined, v: string) => (list?.includes(v) ? list.filter((x) => x !== v) : [...(list ?? []), v]);

/* ---------- 1. about you ---------- */

function ProfileStep({ data, patch, onNext, saving, error }: { data: Answers; patch: (p: Partial<Answers>) => void; onNext: () => void; saving: boolean; error: string | null }) {
  const h = data.handles ?? {};
  const setH = (k: keyof NonNullable<Answers['handles']>, v: string) => patch({ handles: { ...h, [k]: v.replace(/^@/, '').slice(0, 80) } });
  const ok = (data.name ?? '').trim().length >= 2 && !!data.niche;
  return (
    <>
      <StepTitle eyebrow="Creator · 1 of 4" title="Tell us about you" sub="This goes on your profile and helps us match you." />
      <div className="flex flex-col gap-5 rounded-lg border border-border bg-surface p-5 shadow-sm sm:p-7">
        <Input label="Your name" value={data.name ?? ''} onChange={(e) => patch({ name: e.target.value.slice(0, 80) })} autoComplete="name" required />
        <Input label="City (optional)" value={data.city ?? ''} onChange={(e) => patch({ city: e.target.value.slice(0, 80) })} placeholder="Toronto" autoComplete="address-level2" />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="niche" className="text-[13px] font-medium">Your niche</label>
          <select id="niche" value={data.niche ?? ''} onChange={(e) => patch({ niche: e.target.value })} className={selectClass}>
            <option value="">Pick one</option>
            {CAMPAIGN_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </div>
        <Group label="Audience size">
          {SIZES.map((s) => <ToggleChip key={s} selected={data.audienceSize === s} onClick={() => patch({ audienceSize: s })}>{s}</ToggleChip>)}
        </Group>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Instagram" prefix="@" value={h.instagram ?? ''} onChange={(e) => setH('instagram', e.target.value)} />
          <Input label="TikTok" prefix="@" value={h.tiktok ?? ''} onChange={(e) => setH('tiktok', e.target.value)} />
          <Input label="YouTube" prefix="@" value={h.youtube ?? ''} onChange={(e) => setH('youtube', e.target.value)} />
          <Input label="LinkedIn" value={h.linkedin ?? ''} onChange={(e) => setH('linkedin', e.target.value)} placeholder="linkedin.com/in/you" />
        </div>
      </div>
      <Nav onNext={onNext} disabled={!ok} saving={saving} error={error} />
      {!ok && <p className="mt-2 text-right text-[12px] text-faint">Name and niche are required.</p>}
    </>
  );
}

/* ---------- 2. what you want ---------- */

function GoalsStep({ data, patch, onBack, onNext, saving, error }: { data: Answers; patch: (p: Partial<Answers>) => void; onBack: () => void; onNext: () => void; saving: boolean; error: string | null }) {
  const ok = (data.lookingFor?.length ?? 0) > 0;
  return (
    <>
      <StepTitle eyebrow="Creator · 2 of 4" title="What are you looking for?" sub="We use this to pick campaigns and people for you." />
      <div className="flex flex-col gap-6 rounded-lg border border-border bg-surface p-5 shadow-sm sm:p-7">
        <Group label="I want…" hint="Pick all that fit.">
          {GOALS.map((g) => <ToggleChip key={g} selected={!!data.lookingFor?.includes(g)} onClick={() => patch({ lookingFor: toggle(data.lookingFor, g), goals: toggle(data.lookingFor, g) })}>{g}</ToggleChip>)}
        </Group>
        <Group label="Where you post">
          {PLATFORMS.map((p) => <ToggleChip key={p} selected={!!data.platforms?.includes(p)} onClick={() => patch({ platforms: toggle(data.platforms, p) })}>{p}</ToggleChip>)}
        </Group>
        <Group label="What you make">
          {FORMATS.map((f) => <ToggleChip key={f} selected={!!data.formats?.includes(f)} onClick={() => patch({ formats: toggle(data.formats, f) })}>{f}</ToggleChip>)}
        </Group>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="about" className="text-[13px] font-medium">Anything else? (optional)</label>
          <textarea id="about" rows={3} value={data.about ?? ''} onChange={(e) => patch({ about: e.target.value.slice(0, 600) })} className={textareaClass}
            placeholder="Brands I love, topics I won't do, who I'd love to film with…" />
        </div>
      </div>
      <Nav onBack={onBack} onNext={onNext} disabled={!ok} saving={saving} error={error} />
    </>
  );
}

/* ---------- 3. connect ---------- */

function ConnectStep({ account, name, onBack, onNext, onLinked, saving, error }: {
  account: Account; name?: string; onBack: () => void; onNext: () => void; onLinked: (a: Account) => void; saving: boolean; error: string | null;
}) {
  const [linkError, setLinkError] = useState<string | null>(null);
  const linked = !!account.member;
  return (
    <>
      <StepTitle eyebrow="Creator · 3 of 4" title="Connect your accounts" sub="Add your LinkedIn and Instagram exports. This builds your web of people, so we can find collaborators one friend away." />
      {linked ? (
        <div className="flex items-center gap-3 rounded-lg border border-border bg-surface p-5 shadow-sm">
          <span className="grid size-10 place-items-center rounded-full bg-success/15 text-success"><Check size={18} aria-hidden /></span>
          <div className="min-w-0 flex-1">
            <p className="font-medium">Your web is connected</p>
            <p className="text-[13px] text-muted">Linked as {account.member?.name}. You can add more later from “Add your data”.</p>
          </div>
          <Link href="/niche" target="_blank" className="hidden items-center gap-1.5 text-[13px] text-accent hover:underline sm:inline-flex"><Link2 size={14} aria-hidden />Check your niche</Link>
        </div>
      ) : (
        <>
          <UploadFlow
            defaultName={name}
            onUploaded={async (id) => {
              setLinkError(null);
              try { onLinked(await api.linkMember(id)); }
              catch (err) { setLinkError(err instanceof Error ? err.message : 'Uploaded, but linking to your account failed. Try again.'); throw err; }
            }}
          />
          {linkError && <div className="mt-4"><ErrorLine>{linkError}</ErrorLine></div>}
        </>
      )}
      <Nav onBack={onBack} onNext={onNext} disabled={!linked} saving={saving} error={error} />
      {!linked && <p className="mt-2 text-right text-[12px] text-faint">Connect at least one account to continue.</p>}
    </>
  );
}

/* ---------- 4. personality (optional) ---------- */

function PersonalityStep({ initial, onBack, onSkip, onDone, saving, error }: {
  initial: PersonalityResult | null; onBack: () => void; onSkip: () => void; onDone: (r: PersonalityResult) => void; saving: boolean; error: string | null;
}) {
  const [answers, setAnswers] = useState<Record<string, Style>>(initial?.answers ?? {});
  const complete = QUESTIONS.every((q) => answers[q.id]);
  const result = complete ? score(answers) : null;
  return (
    <>
      <StepTitle eyebrow="Creator · 4 of 4 · Optional" title="Your creator personality" sub="Six quick questions. We use it to pair you with people who complement you. Skip it if you like." />
      <ol className="flex flex-col gap-4">
        {QUESTIONS.map((q, i) => (
          <li key={q.id} className="rounded-lg border border-border bg-surface p-5 shadow-sm">
            <p className="text-[15px] font-medium"><span className="mr-2 font-mono text-[12px] text-faint">{String(i + 1).padStart(2, '0')}</span>{q.text}</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label={q.text}>
              {q.options.map((o) => {
                const on = answers[q.id] === o.style;
                return (
                  <button key={o.label} type="button" role="radio" aria-checked={on} onClick={() => setAnswers((a) => ({ ...a, [q.id]: o.style }))}
                    className={cn('rounded-md border px-3.5 py-2.5 text-left text-[14px] transition-colors duration-150',
                      on ? 'border-accent bg-accent/10 text-text' : 'border-border hover:border-border-strong hover:bg-surface-2/60')}>
                    {o.label}
                  </button>
                );
              })}
            </div>
          </li>
        ))}
      </ol>
      {result && (
        <div className="mt-6 rounded-lg border border-accent/40 bg-accent/5 p-5">
          <p className="font-mono text-[12px] uppercase tracking-[0.08em] text-muted">You are</p>
          <p className="mt-1 text-[22px] font-semibold tracking-[-0.02em]">{result.name}</p>
          <p className="mt-1 text-[14px] text-muted">{STYLES[result.style].line} Pairs well with {STYLES[result.pairsWith].name}.</p>
        </div>
      )}
      <Nav
        onBack={onBack}
        onNext={() => result && onDone(result)}
        nextLabel="Finish"
        disabled={!result}
        saving={saving}
        error={error}
        extra={<Button variant="ghost" size="lg" onClick={onSkip} disabled={saving}>Skip</Button>}
      />
    </>
  );
}

