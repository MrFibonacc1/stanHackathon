'use client';

import {
  ArrowLeft, ArrowRight, BadgeDollarSign, Check, Clapperboard, Handshake, MapPin, Pencil, Plus, Rocket, Sparkles, TrendingUp, Users,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { ApiError, CAMPAIGN_CATEGORIES, api, type Account, type OnboardingData } from '@/lib/api-client';
import { Button, Spinner } from '@/components/ui';
import { cn } from '@/components/ui/cn';
import { UploadFlow, type UploadFound } from '@/components/upload/UploadFlow';
import { readInstagramExport, MAX_POSTS } from '@/components/niche/instagramImport';
import { AccountsUnavailable, ErrorLine, Loading, OnboardingShell, StepTitle, selectClass } from './OnboardingShell';
import { QUESTIONS, STYLES, score, type PersonalityResult, type Style } from './personality';
import { useAccount } from './useAccount';

const STEPS = ['Connect', 'Your profile', 'Your goals', 'Personality'] as const;
const STEP_IDS = ['connect', 'review', 'goals', 'personality'] as const;

const GOALS: { label: string; Icon: typeof Rocket }[] = [
  { label: 'Paid brand campaigns', Icon: BadgeDollarSign },
  { label: 'Collaborators to film with', Icon: Clapperboard },
  { label: 'Grow my followers', Icon: TrendingUp },
  { label: 'Friends in my niche', Icon: Users },
  { label: 'Learn what goes viral', Icon: Sparkles },
  { label: 'Long-term brand deals', Icon: Handshake },
];

type Answers = OnboardingData & {
  headline?: string;
  connections?: number;
  followers?: number;
  following?: number;
  topics?: string[];
  nicheSummary?: string;
  nicheSource?: 'detected' | 'picked';
  lookingFor?: string[];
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
  const [data, setData] = useState<Answers>(() => {
    const saved = account.onboarding as Answers;
    return { ...saved, name: saved.name ?? account.name ?? '' };
  });
  const [step, setStep] = useState<number>(() => {
    const at = STEP_IDS.indexOf(((account.onboarding as Answers).step ?? 'connect') as (typeof STEP_IDS)[number]);
    // Older saves used other step names; without a linked web always start at Connect.
    return !account.member ? 0 : at < 0 ? 1 : at;
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const patch = (p: Partial<Answers>) => setData((d) => ({ ...d, ...p }));

  const save = async (to: number | 'done', extra: Partial<Answers> = {}) => {
    setSaving(true);
    setError(null);
    try {
      const next = { ...data, ...extra };
      let a: Account = await api.saveOnboarding({ data: { ...next, goals: next.lookingFor, step: to === 'done' ? 'personality' : STEP_IDS[to] } });
      if (to === 'done') {
        a = await api.saveOnboarding({ done: true });
        onAccount(a);
        router.replace('/explore');
        return;
      }
      onAccount(a);
      setData(next);
      setStep(to);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err instanceof ApiError && err.status === 409 ? 'Connect an account first, then you can finish.' : err instanceof Error ? err.message : 'Could not save.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <OnboardingShell steps={[...STEPS]} current={step} wide={step === 0}>
      {step === 0 && (
        <ConnectStep
          account={account}
          name={data.name}
          onFound={(a, found) => { onAccount(a); return save(1, found); }}
          onNext={() => save(1)}
          saving={saving}
          error={error}
        />
      )}
      {step === 1 && <ReviewStep data={data} patch={patch} onBack={() => setStep(0)} onNext={() => save(2)} saving={saving} error={error} />}
      {step === 2 && <GoalsStep data={data} patch={patch} onBack={() => setStep(1)} onNext={() => save(3)} saving={saving} error={error} />}
      {step === 3 && (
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
    <div className="mx-auto mt-10 max-w-[600px]">
      {error && <div className="mb-4"><ErrorLine>{error}</ErrorLine></div>}
      <div className="flex items-center gap-2">
        {onBack && <Button variant="ghost" size="lg" className="rounded-full" onClick={onBack}><ArrowLeft size={16} aria-hidden />Back</Button>}
        <div className="ml-auto flex items-center gap-2">
          {extra}
          <Button size="lg" className="h-12 rounded-full px-7" onClick={onNext} disabled={disabled || saving}>
            {saving ? 'Saving…' : nextLabel}{!saving && <ArrowRight size={17} strokeWidth={1.75} aria-hidden />}
          </Button>
        </div>
      </div>
    </div>
  );
}

const fmt = (n?: number) => (typeof n === 'number' ? (n >= 10_000 ? `${Math.round(n / 1000)}K` : n.toLocaleString()) : null);

/* ---------- 1. connect: we read everything we can from the files ---------- */

function ConnectStep({ account, name, onFound, onNext, saving, error }: {
  account: Account; name?: string; onFound: (a: Account, found: Partial<Answers>) => Promise<void>; onNext: () => void; saving: boolean; error: string | null;
}) {
  const [phase, setPhase] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);

  const handle = async (id: { uploaderId: string; deleteToken: string; name: string }, f: UploadFound) => {
    setLinkError(null);
    setPhase('Linking your account');
    let a: Account;
    try { a = await api.linkMember(id); }
    catch (err) { setPhase(null); setLinkError(err instanceof Error ? err.message : 'Linking failed. Try again.'); throw err; }

    const found: Partial<Answers> = {
      name: id.name,
      headline: f.headline,
      city: f.location,
      handles: { instagram: f.instagram, linkedin: f.linkedin },
      connections: f.connections,
      followers: f.followers,
      following: f.following,
      topics: f.topics?.slice(0, 8),
    };
    // Read the niche from their own Instagram posts, when the export has them.
    if (f.instagramFiles.length) {
      try {
        setPhase('Reading your posts to find your niche');
        const { posts } = await readInstagramExport(f.instagramFiles);
        if (posts.length) {
          const n = await api.analyzeNiche(id.uploaderId, id.deleteToken, { posts: posts.slice(0, MAX_POSTS), bio: f.headline });
          found.niche = n.main.niche;
          found.nicheSummary = n.summary;
          found.nicheSource = 'detected';
        }
      } catch { /* the niche can be picked on the next step */ }
    }
    setPhase('Building your profile');
    await onFound(a, found);
  };

  if (account.member) {
    return (
      <>
        <StepTitle eyebrow="Step 1 of 4" title="You're connected" sub={`Your web is linked as ${account.member.name}. Next, check what we found.`} />
        <Nav onNext={onNext} saving={saving} error={error} />
      </>
    );
  }

  return (
    <>
      <StepTitle
        eyebrow="Step 1 of 4"
        title="Connect your accounts"
        sub="Drop your LinkedIn and Instagram exports. We fill in your profile, find your niche and map your people, so you don't have to type it all."
      />
      {phase ? (
        <div className="mx-auto flex max-w-[420px] flex-col items-center gap-3 py-16 text-center">
          <Spinner size={22} />
          <p className="text-[16px] font-medium">{phase}…</p>
          <p className="text-[14px] text-muted">This takes a few seconds.</p>
        </div>
      ) : (
        <UploadFlow defaultName={name} onUploaded={handle} />
      )}
      {(linkError || error) && <div className="mx-auto mt-4 max-w-[600px]"><ErrorLine>{linkError ?? error}</ErrorLine></div>}
    </>
  );
}

/* ---------- 2. review: confirm what we found, fix anything ---------- */

function EditableLine({ value, placeholder, onChange, className, label }: { value?: string; placeholder: string; onChange: (v: string) => void; className?: string; label: string }) {
  const [editing, setEditing] = useState(!value);
  return editing ? (
    <input
      aria-label={label}
      autoFocus={!!value}
      value={value ?? ''}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value.slice(0, 80))}
      onBlur={() => value && setEditing(false)}
      onKeyDown={(e) => e.key === 'Enter' && value && setEditing(false)}
      className={cn('w-full rounded-md border border-border bg-transparent px-2 py-1 outline-none focus:border-accent', className)}
    />
  ) : (
    <button type="button" onClick={() => setEditing(true)} className={cn('group flex w-fit max-w-full items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-surface-2', className)} aria-label={`Edit ${label}`}>
      <span className="truncate">{value}</span>
      <Pencil size={13} className="shrink-0 text-faint opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
    </button>
  );
}

function ReviewStep({ data, patch, onBack, onNext, saving, error }: { data: Answers; patch: (p: Partial<Answers>) => void; onBack: () => void; onNext: () => void; saving: boolean; error: string | null }) {
  const [adding, setAdding] = useState<null | 'tiktok' | 'youtube'>(null);
  const h = data.handles ?? {};
  const niche = CAMPAIGN_CATEGORIES.find((c) => c.id === data.niche);
  const stats = [
    { label: 'LinkedIn connections', value: fmt(data.connections) },
    { label: 'Instagram followers', value: fmt(data.followers) },
    { label: 'Following', value: fmt(data.following) },
  ].filter((s) => s.value);
  const ok = (data.name ?? '').trim().length >= 2 && !!data.niche;
  const initial = (data.name ?? '?').trim().slice(0, 1).toUpperCase();

  return (
    <>
      <StepTitle eyebrow="Step 2 of 4" title="Here's what we found" sub="Tap anything to fix it. This is your profile on Stan Campaigns." />
      <div className="mx-auto max-w-[600px] overflow-hidden rounded-[24px] border border-border bg-surface">
        <div className="h-20 bg-gradient-to-r from-fuchsia-500/50 via-violet-500/40 to-sky-500/40" />
        <div className="px-6 pb-6 sm:px-8">
          <div className="-mt-10 grid size-20 place-items-center rounded-full border-4 border-surface bg-accent text-[30px] font-semibold text-white">{initial}</div>
          <EditableLine label="name" value={data.name} placeholder="Your name" onChange={(v) => patch({ name: v })} className="-ml-2 mt-3 text-[24px] font-semibold tracking-[-0.03em]" />
          <EditableLine label="headline" value={data.headline} placeholder="Add a one-line bio" onChange={(v) => patch({ headline: v })} className="-ml-2 text-[15px] text-muted" />
          <div className="-ml-2 flex items-center text-[14px] text-muted">
            <MapPin size={14} className="ml-2 shrink-0" aria-hidden />
            <EditableLine label="city" value={data.city} placeholder="Add your city" onChange={(v) => patch({ city: v })} className="text-[14px]" />
          </div>

          {stats.length > 0 && (
            <dl className="mt-5 grid grid-cols-3 gap-2 rounded-[16px] bg-surface-2/60 p-4">
              {stats.map((s) => (
                <div key={s.label}><dd className="font-mono text-[20px] font-medium">{s.value}</dd><dt className="mt-0.5 text-[12px] text-muted">{s.label}</dt></div>
              ))}
            </dl>
          )}

          <div className="mt-5 rounded-[16px] border border-border p-4">
            <div className="flex items-center gap-2 text-[13px] text-muted">
              <Sparkles size={14} className="text-accent" aria-hidden />
              {data.nicheSource === 'detected' ? 'Your niche, read from your posts' : 'Your niche'}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <select aria-label="Your niche" value={data.niche ?? ''} onChange={(e) => patch({ niche: e.target.value, nicheSource: 'picked' })} className={cn(selectClass, 'h-10 w-auto min-w-[180px] rounded-full font-medium')}>
                <option value="">Pick your niche</option>
                {CAMPAIGN_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
              {niche && data.nicheSummary && <p className="min-w-0 flex-1 text-[13px] text-muted">{data.nicheSummary}</p>}
            </div>
            {data.topics && data.topics.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {data.topics.map((t) => <span key={t} className="rounded-full bg-surface-2 px-2.5 py-1 text-[12px] text-muted">{t}</span>)}
              </div>
            )}
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2">
            {h.instagram && <span className="inline-flex h-9 items-center gap-1.5 rounded-full bg-surface-2 px-3 text-[13px]"><Check size={14} className="text-success" aria-hidden />@{h.instagram}</span>}
            {h.linkedin && <span className="inline-flex h-9 items-center gap-1.5 rounded-full bg-surface-2 px-3 text-[13px]"><Check size={14} className="text-success" aria-hidden />LinkedIn</span>}
            {h.tiktok && <span className="inline-flex h-9 items-center gap-1.5 rounded-full bg-surface-2 px-3 text-[13px]"><Check size={14} className="text-success" aria-hidden />TikTok @{h.tiktok}</span>}
            {h.youtube && <span className="inline-flex h-9 items-center gap-1.5 rounded-full bg-surface-2 px-3 text-[13px]"><Check size={14} className="text-success" aria-hidden />YouTube @{h.youtube}</span>}
            {adding ? (
              <input
                autoFocus
                aria-label={`Your ${adding} handle`}
                placeholder={`@your ${adding === 'tiktok' ? 'TikTok' : 'YouTube'}`}
                className="h-9 w-48 rounded-full border border-accent bg-transparent px-3 text-[13px] outline-none"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') { const v = e.currentTarget.value.replace(/^@/, '').trim().slice(0, 80); if (v) patch({ handles: { ...h, [adding]: v } }); setAdding(null); }
                  if (e.key === 'Escape') setAdding(null);
                }}
                onBlur={(e) => { const v = e.currentTarget.value.replace(/^@/, '').trim().slice(0, 80); if (v) patch({ handles: { ...h, [adding]: v } }); setAdding(null); }}
              />
            ) : (
              <>
                {!h.tiktok && <button type="button" onClick={() => setAdding('tiktok')} className="inline-flex h-9 items-center gap-1 rounded-full border border-dashed border-border-strong px-3 text-[13px] text-muted hover:text-text"><Plus size={14} aria-hidden />TikTok</button>}
                {!h.youtube && <button type="button" onClick={() => setAdding('youtube')} className="inline-flex h-9 items-center gap-1 rounded-full border border-dashed border-border-strong px-3 text-[13px] text-muted hover:text-text"><Plus size={14} aria-hidden />YouTube</button>}
              </>
            )}
          </div>
        </div>
      </div>
      <Nav onBack={onBack} onNext={onNext} nextLabel="Looks right" disabled={!ok} saving={saving} error={error} />
      {!ok && <p className="mx-auto mt-2 max-w-[600px] text-right text-[12px] text-faint">Pick your niche to continue.</p>}
    </>
  );
}

/* ---------- 3. goals: one question, big tiles ---------- */

function GoalsStep({ data, patch, onBack, onNext, saving, error }: { data: Answers; patch: (p: Partial<Answers>) => void; onBack: () => void; onNext: () => void; saving: boolean; error: string | null }) {
  const picked = data.lookingFor ?? [];
  const toggle = (g: string) => patch({ lookingFor: picked.includes(g) ? picked.filter((x) => x !== g) : [...picked, g] });
  return (
    <>
      <StepTitle eyebrow="Step 3 of 4" title="What brings you here?" sub="Pick all that fit. We use it to choose your campaigns and people." />
      <div className="mx-auto grid max-w-[640px] grid-cols-2 gap-3 sm:grid-cols-3">
        {GOALS.map(({ label, Icon }) => {
          const on = picked.includes(label);
          return (
            <button
              key={label}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(label)}
              className={cn(
                'relative flex flex-col items-start gap-4 rounded-[20px] border p-5 text-left transition-[border-color,box-shadow,background-color] duration-200',
                on ? 'border-accent bg-accent/[0.08] shadow-[0_0_28px_-8px_var(--accent)]' : 'border-border bg-surface hover:border-border-strong hover:shadow-[0_0_24px_-12px_var(--accent)]',
              )}
            >
              <span className={cn('grid size-10 place-items-center rounded-xl transition-colors', on ? 'bg-accent text-white' : 'bg-surface-2 text-text')}>
                <Icon size={19} strokeWidth={1.75} aria-hidden />
              </span>
              <span className="text-[15px] font-medium leading-[1.3]">{label}</span>
              {on && <Check size={16} strokeWidth={2.5} className="absolute right-4 top-4 text-accent" aria-hidden />}
            </button>
          );
        })}
      </div>
      <Nav onBack={onBack} onNext={onNext} disabled={picked.length === 0} saving={saving} error={error} />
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
      <StepTitle eyebrow="Step 4 of 4 · optional" title="Your creator personality" sub="Six quick questions. We use it to pair you with people who complement you. Skip it if you like." />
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

