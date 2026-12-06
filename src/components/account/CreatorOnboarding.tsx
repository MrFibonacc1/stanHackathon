'use client';

import {
  BadgeDollarSign, Check, Clapperboard, Handshake, MapPin, Pencil, Plus, Rocket, Sparkles, TrendingUp, Users,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ApiError, CAMPAIGN_CATEGORIES, api, type Account, type OnboardingData } from '@/lib/api-client';
import { Spinner } from '@/components/ui';
import { cn } from '@/components/ui/cn';
import type { UploadFound } from '@/components/upload/UploadFlow';
import { QuickConnect } from './QuickConnect';
import { ConnectScene, GoalsScene } from './scenes';
import { readInstagramExport, MAX_POSTS } from '@/components/niche/instagramImport';
import { AccountsUnavailable, ErrorLine, Loading, OnboardingShell, PickTile, StepCard, StepNav, StepTitle } from './OnboardingShell';
import { PersonalityStep, type PersonalitySummary } from './PersonalityStep';
import { useAccount } from './useAccount';
import { accountApi, isDemo } from './useAccount';

const STEPS = ['Connect', 'Your profile', 'Your goals', 'Personality'] as const;

const NICHE_EMOJI: Record<string, string> = {
  gaming: '🎮', food: '🍜', beauty: '💄', fitness: '💪', tech: '💻', finance: '💸', comedy: '😂', music: '🎵',
  pets: '🐶', motivation: '🔥', fashion: '👗', travel: '✈️', education: '📚',
};
const brand = { instagram: '#E1306C', linkedin: '#0A66C2', tiktok: '#111', youtube: '#FF0000' };
const STEP_IDS = ['connect', 'review', 'goals', 'personality'] as const;

const GOALS: { label: string; Icon: typeof Rocket }[] = [
  { label: 'Brand campaigns', Icon: BadgeDollarSign },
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
  personality?: PersonalitySummary | null;
};

export function CreatorOnboarding() {
  const acc = useAccount();
  const router = useRouter();
  const redirect =
    acc.state === 'signed-out' ? '/signup?role=creator'
    : acc.state === 'ready' && acc.account.role && acc.account.role !== 'creator' ? acc.account.next
    : acc.state === 'ready' && acc.account.onboarded ? '/home'
    : null;
  useEffect(() => { if (redirect) router.replace(redirect); }, [redirect, router]);

  if (acc.state === 'loading' || redirect) return <OnboardingShell theme="creator"><Loading /></OnboardingShell>;
  if (acc.state === 'unavailable') return <OnboardingShell theme="creator"><AccountsUnavailable /></OnboardingShell>;
  if (acc.state === 'error' || acc.state === 'signed-out') return <OnboardingShell theme="creator"><ErrorLine>{acc.state === 'error' ? acc.message : 'Please sign in.'}</ErrorLine></OnboardingShell>;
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
      let a: Account = await accountApi.saveOnboarding({ data: { ...next, goals: next.lookingFor, step: to === 'done' ? 'personality' : STEP_IDS[to] } });
      if (to === 'done') {
        a = await accountApi.saveOnboarding({ done: true });
        onAccount(a);
        router.replace('/home');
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
    <OnboardingShell theme="creator" steps={[...STEPS]} current={step} wide={step === 0}>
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
          member={account.member}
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

const fmt = (n?: number) => (typeof n === 'number' ? (n >= 10_000 ? `${Math.round(n / 1000)}K` : n.toLocaleString()) : null);

/* ---------- 1. connect: we read everything we can from the files ---------- */

function ConnectStep({ account, name, onFound, onNext, saving, error }: {
  account: Account; name?: string; onFound: (a: Account, found: Partial<Answers>) => Promise<void>; onNext: () => void; saving: boolean; error: string | null;
}) {
  const [demo] = useState(isDemo);
  const [phase, setPhase] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);

  const handle = async (id: { uploaderId: string; deleteToken: string; name: string }, f: UploadFound) => {
    setLinkError(null);
    setPhase('Linking your account');
    let a: Account;
    // The upload can take a moment to reach every server copy: retry a "not found" / "does not match" twice.
    const linkWithRetry = async (): Promise<Account> => {
      for (let i = 0; ; i++) {
        try { return await accountApi.linkMember(id); }
        catch (err) {
          const retryable = err instanceof ApiError && (err.status === 404 || err.status === 403) && i < 2;
          if (!retryable) throw err;
          await new Promise((r) => window.setTimeout(r, 1500 * (i + 1)));
        }
      }
    };
    try { a = await linkWithRetry(); }  // preview-safe: in demo this only updates the local copy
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
    if (!found.niche && found.topics?.length) {
      const words = found.topics.join(' ').toLowerCase();
      const hit = CAMPAIGN_CATEGORIES.find((c) => words.includes(c.id) || words.includes(c.label.toLowerCase().split(' ')[0]));
      if (hit) { found.niche = hit.id; found.nicheSource = 'detected'; }
    }
    setPhase('Building your profile');
    await onFound(a, found);
  };

  if (account.member && !demo) {
    return (
      <StepCard art={<ConnectScene />} tone="rose">
        <StepTitle eyebrow="Step 1 of 4" title="You're connected" sub={`Your web is linked as ${account.member.name}. Next, check what we found.`} />
        <StepNav onNext={onNext} saving={saving} error={error} />
      </StepCard>
    );
  }

  return (
    <StepCard art={<ConnectScene />} tone="rose">
      <StepTitle
        eyebrow="Step 1 of 4"
        title="Connect your accounts"
        sub="Drop your exports. We fill in your profile and find your niche, so you don't type a thing."
      />
      {phase ? (
        <div className="mx-auto flex max-w-[420px] flex-col items-center gap-3 py-16 text-center">
          <Spinner size={22} />
          <p className="text-[16px] font-medium">{phase}…</p>
          <p className="text-[14px] text-muted">This takes a few seconds.</p>
        </div>
      ) : (
        <QuickConnect defaultName={name} onDone={handle} />
      )}
      {demo && !phase && (
        <div className="mt-3 flex justify-center">
          <button type="button" onClick={onNext} disabled={saving} className="text-[14px] font-medium text-muted underline-offset-4 hover:text-text hover:underline">Skip for now</button>
        </div>
      )}
      {(linkError || error) && <div className="mt-4"><ErrorLine>{linkError ?? error}</ErrorLine></div>}
    </StepCard>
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

function PlatformDot({ c, label }: { c: string; label: string }) {
  return <span aria-hidden className="grid size-6 place-items-center rounded-full text-[10px] font-bold text-white" style={{ background: c }}>{label}</span>;
}

function ReviewStep({ data, patch, onBack, onNext, saving, error }: { data: Answers; patch: (p: Partial<Answers>) => void; onBack: () => void; onNext: () => void; saving: boolean; error: string | null }) {
  const [demo] = useState(isDemo);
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
    <StepCard tone="rose" width="mid">
      <StepTitle eyebrow="Step 2 of 4" title="Here's what we found" sub="Tap anything to fix it. This is your profile on Stan Match." />
      {/* who you are */}
      <div className="flex items-center gap-4">
        <span className="grid size-14 shrink-0 place-items-center rounded-full bg-[linear-gradient(135deg,#FF7AB6,#8B5CF6_55%,#3BA3F5)] text-[22px] font-semibold text-white shadow-[0_8px_20px_-8px_#8B5CF6]">{initial}</span>
        <div className="min-w-0 flex-1">
          <EditableLine label="name" value={data.name} placeholder="Your name" onChange={(v) => patch({ name: v })} className="-ml-2 text-[20px] font-semibold tracking-[-0.02em]" />
          <EditableLine label="headline" value={data.headline} placeholder="Add a one-line bio" onChange={(v) => patch({ headline: v })} className="-ml-2 text-[14px] text-muted" />
          <div className="-ml-2 flex items-center text-[13px] text-muted">
            <MapPin size={13} className="ml-2 shrink-0" aria-hidden />
            <EditableLine label="city" value={data.city} placeholder="Add your city" onChange={(v) => patch({ city: v })} className="text-[13px]" />
          </div>
        </div>
      </div>

      {/* numbers */}
      {stats.length > 0 && (
        <dl className="mt-5 flex flex-wrap gap-2">
          {stats.map((s) => (
            <div key={s.label} className="flex items-baseline gap-1.5 rounded-full bg-[color-mix(in_oklab,var(--tone-deep)_12%,transparent)] px-4 py-2">
              <dd className="text-[15px] font-bold tabular-nums text-[var(--tone-deep)] dark:text-[color-mix(in_oklab,var(--tone-deep)_70%,white)]">{s.value}</dd>
              <dt className="text-[13px] text-muted">{s.label}</dt>
            </div>
          ))}
        </dl>
      )}

      {/* niche */}
      <div className="mt-6 border-t border-border pt-5">
        <p className="flex items-center gap-1.5 text-[13px] font-medium text-muted">
          <Sparkles size={14} className="text-[var(--tone-deep)]" aria-hidden />
          {data.nicheSource === 'detected' ? 'Your niche, read from your posts' : 'Pick your niche'}
        </p>
        <div id="niche" role="radiogroup" aria-label="Your niche" className="mt-3 flex flex-wrap gap-2">
          {CAMPAIGN_CATEGORIES.map((c) => {
            const on = data.niche === c.id;
            return (
              <button key={c.id} type="button" role="radio" aria-checked={on} onClick={() => patch({ niche: c.id, nicheSource: 'picked' })}
                className={cn('inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium transition-[background-color,color,box-shadow] duration-150',
                  on ? 'bg-[var(--tone-deep)] text-white shadow-[0_8px_20px_-10px_var(--tone-deep)]' : 'bg-surface-2/70 hover:bg-surface-2')}>
                <span aria-hidden>{NICHE_EMOJI[c.id] ?? '✨'}</span>{c.label}
              </button>
            );
          })}
        </div>
        {niche && data.nicheSummary && <p className="mt-2 text-[13px] leading-[1.5] text-muted">{data.nicheSummary}</p>}
        {data.topics && data.topics.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {data.topics.map((t) => <span key={t} className="rounded-full bg-[color-mix(in_oklab,var(--tone-deep)_10%,transparent)] px-3 py-1 text-[12px] text-[var(--tone-deep)] dark:text-[color-mix(in_oklab,var(--tone-deep)_65%,white)]">#{t}</span>)}
          </div>
        )}
      </div>

      {/* accounts */}
      <div className="mt-6 border-t border-border pt-5">
        <p className="text-[13px] font-medium text-muted">Your accounts</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {h.instagram && <span className="inline-flex h-9 items-center gap-2 rounded-full bg-surface-2/70 pl-1.5 pr-3.5 text-[13px] font-medium"><PlatformDot c="linear-gradient(45deg,#FFB34D,#FF3D7F 55%,#8B5CF6)" label="IG" />@{h.instagram}<Check size={14} className="text-success" aria-hidden /></span>}
          {h.linkedin && <span className="inline-flex h-9 items-center gap-2 rounded-full bg-surface-2/70 pl-1.5 pr-3.5 text-[13px] font-medium"><PlatformDot c={brand.linkedin} label="in" />LinkedIn<Check size={14} className="text-success" aria-hidden /></span>}
          {h.tiktok && <span className="inline-flex h-9 items-center gap-2 rounded-full bg-surface-2/70 pl-1.5 pr-3.5 text-[13px] font-medium"><PlatformDot c={brand.tiktok} label="♪" />@{h.tiktok}<Check size={14} className="text-success" aria-hidden /></span>}
          {h.youtube && <span className="inline-flex h-9 items-center gap-2 rounded-full bg-surface-2/70 pl-1.5 pr-3.5 text-[13px] font-medium"><PlatformDot c={brand.youtube} label="▶" />@{h.youtube}<Check size={14} className="text-success" aria-hidden /></span>}
          {adding ? (
            <input
              autoFocus
              aria-label={`Your ${adding} handle`}
              placeholder={`@your ${adding === 'tiktok' ? 'TikTok' : 'YouTube'}`}
              className="h-9 w-48 rounded-full border-2 border-[var(--tone-deep)] bg-transparent px-3.5 text-[13px] outline-none"
              onKeyDown={(e) => {
                if (e.key === 'Enter') { const v = e.currentTarget.value.replace(/^@/, '').trim().slice(0, 80); if (v) patch({ handles: { ...h, [adding]: v } }); setAdding(null); }
                if (e.key === 'Escape') setAdding(null);
              }}
              onBlur={(e) => { const v = e.currentTarget.value.replace(/^@/, '').trim().slice(0, 80); if (v) patch({ handles: { ...h, [adding]: v } }); setAdding(null); }}
            />
          ) : (
            <>
              {!h.tiktok && <button type="button" onClick={() => setAdding('tiktok')} className="inline-flex h-9 items-center gap-2 rounded-full pl-1.5 pr-3 text-[13px] text-muted ring-1 ring-inset ring-border hover:text-text"><PlatformDot c={brand.tiktok} label="♪" /><Plus size={13} aria-hidden />TikTok</button>}
              {!h.youtube && <button type="button" onClick={() => setAdding('youtube')} className="inline-flex h-9 items-center gap-2 rounded-full pl-1.5 pr-3 text-[13px] text-muted ring-1 ring-inset ring-border hover:text-text"><PlatformDot c={brand.youtube} label="▶" /><Plus size={13} aria-hidden />YouTube</button>}
            </>
          )}
        </div>
      </div>
      <StepNav onBack={onBack} onNext={onNext} nextLabel="Looks right" disabled={!ok && !demo} hint="Pick your niche to continue." saving={saving} error={error} />
    </StepCard>
  );
}

/* ---------- 3. goals: one question, big tiles ---------- */

function GoalsStep({ data, patch, onBack, onNext, saving, error }: { data: Answers; patch: (p: Partial<Answers>) => void; onBack: () => void; onNext: () => void; saving: boolean; error: string | null }) {
  const [demo] = useState(isDemo);
  const picked = data.lookingFor ?? [];
  const toggle = (g: string) => patch({ lookingFor: picked.includes(g) ? picked.filter((x) => x !== g) : [...picked, g] });
  return (
    <StepCard art={<GoalsScene />} tone="rose" width="mid">
      <StepTitle eyebrow="Step 3 of 4" title="What brings you here?" sub="Pick all that fit. We use it to choose your campaigns and people." />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {GOALS.map(({ label, Icon }) => (
          <PickTile key={label} on={picked.includes(label)} onClick={() => toggle(label)} icon={<Icon size={20} strokeWidth={1.75} aria-hidden />} label={label} />
        ))}
      </div>
      <StepNav onBack={onBack} onNext={onNext} disabled={picked.length === 0 && !demo} saving={saving} error={error} />
    </StepCard>
  );
}
