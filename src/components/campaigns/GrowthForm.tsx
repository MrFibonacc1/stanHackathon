'use client';

import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import {
  CAMPAIGN_CATEGORIES, api, type CampaignCategoryId, type CampaignPlatform, type GrowthCampaign, type GrowthCampaignRequest, type NicheProfile,
} from '@/lib/api-client';
import type { PersonId } from '@/lib/types';
import { Button, Spinner } from '@/components/ui';
import { AlertIcon, CheckIcon } from '@/components/ui/icons';
import { Skeleton, fieldClass } from './bits';
import { Motif } from './Cover';
import { PLATFORM_LABELS, PlatformIcon, errorMessage, isNotLive, tokenFor } from './growth';

const PLATFORM_IDS: CampaignPlatform[] = ['tiktok', 'instagram', 'youtube', 'x'];
const GOALS = ['Grow on TikTok', 'Grow on Instagram', 'Reach a new audience', 'Go viral once'];
const PARTNER_LIMITS = [3, 6, 12] as const;

const chipClass = (on: boolean) =>
  `inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
    on ? 'border-primary bg-primary text-primary-ink' : 'border-border bg-surface text-text hover:bg-surface-2'
  }`;

function Field({ label, hint, optional, children, htmlFor }: { label: string; hint?: ReactNode; optional?: boolean; children: ReactNode; htmlFor?: string }) {
  const L = htmlFor ? 'label' : 'span';
  return (
    <div className="flex flex-col gap-1.5">
      <L {...(htmlFor ? { htmlFor } : {})} className="text-[13px] font-medium leading-[18px] text-text">
        {label}{optional && <span className="font-normal text-faint"> · optional</span>}
      </L>
      {children}
      {hint && <p className="text-[12px] leading-[17px] text-muted">{hint}</p>}
    </div>
  );
}

/** "10K", "2.5k", "1m" or "12,000" as a whole number, else undefined. */
export function parseFollowers(v: string): number | undefined {
  const m = v.trim().toLowerCase().replace(/[\s,]/g, '').match(/^(\d+(?:\.\d+)?)([km])?$/);
  if (!m) return undefined;
  const n = Math.round(Number(m[1]) * (m[2] === 'k' ? 1e3 : m[2] === 'm' ? 1e6 : 1));
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

const STEPS = ['Reading your niche', 'Finding people who fit you', 'Checking who can introduce you', 'Writing ideas you can film together'];

/** Calm progress while the campaign is built. Steps advance on a timer; the last one waits for the server. */
function Building() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setStep((s) => Math.min(STEPS.length - 1, s + 1)), 1600);
    return () => clearInterval(t);
  }, []);
  return (
    <div role="status" aria-live="polite" className="py-2">
      <ol className="flex flex-col gap-3.5">
        {STEPS.map((s, i) => (
          <li key={s} className={`flex items-center gap-3 text-[15px] leading-[22px] transition-colors duration-300 ${i <= step ? 'text-text' : 'text-faint'}`}>
            <span className="grid size-6 shrink-0 place-items-center">
              {i < step ? <CheckIcon size={16} className="text-success" /> : i === step ? <Spinner size={15} /> : <span className="size-1.5 rounded-full bg-border-strong" />}
            </span>
            {s}
          </li>
        ))}
      </ol>
      <p className="mt-5 text-[13px] leading-[19px] text-muted">This takes a few seconds. Everyone we suggest is someone you know or one friend away.</p>
    </div>
  );
}

type Phase = { state: 'form' } | { state: 'building' } | { state: 'error'; message: string } | { state: 'off' };

export function GrowthForm({ viewer, onCreated, onCancel }: {
  viewer: PersonId; onCreated: (g: GrowthCampaign) => void; onCancel: () => void;
}) {
  const uid = useId();
  const [profile, setProfile] = useState<NicheProfile | null | undefined>(undefined);
  const [category, setCategory] = useState<CampaignCategoryId | null>(null);
  const [picking, setPicking] = useState(false);
  const [goal, setGoal] = useState('');
  const [target, setTarget] = useState('');
  const [onlyNew, setOnlyNew] = useState(false);
  const [platforms, setPlatforms] = useState<CampaignPlatform[]>([]);
  const [limit, setLimit] = useState<number>(6);
  const [meet, setMeet] = useState<'online' | 'in_person' | 'either'>('online');
  const [location, setLocation] = useState('');
  const [plan, setPlan] = useState('');
  const [phase, setPhase] = useState<Phase>({ state: 'form' });

  // A detected niche prefills the category; without one, the server picks from the viewer's web.
  useEffect(() => {
    let alive = true;
    api.nicheProfile(viewer)
      .then((p) => {
        if (!alive) return;
        setProfile(p ?? null);
        if (p?.main) setCategory(p.main.niche);
      })
      .catch(() => { if (alive) setProfile(null); });
    return () => { alive = false; };
  }, [viewer]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (phase.state === 'building') return;
    setPhase({ state: 'building' });
    const g = goal.trim().slice(0, 200);
    const followerGoal = parseFollowers(target);
    const body: GrowthCampaignRequest = {
      viewer,
      ...(tokenFor(viewer) ? { token: tokenFor(viewer) } : {}),
      ...(category ? { category } : {}),
      ...(g ? { goal: g } : {}),
      ...(platforms.length ? { platforms } : {}),
      ...(followerGoal ? { followerGoal } : {}),
      meet,
      ...(meet !== 'online' && location.trim() ? { location: location.trim().slice(0, 80) } : {}),
      ...(plan.trim() ? { plan: plan.trim().slice(0, 600) } : {}),
      reach: onlyNew ? 'new' : 'any',
      partnerLimit: limit,
    };
    try {
      onCreated(await api.createGrowthCampaign(body));
    } catch (err) {
      setPhase(isNotLive(err) ? { state: 'off' } : { state: 'error', message: errorMessage(err, 'Could not build the campaign.') });
    }
  };

  if (phase.state === 'building') return <Building />;
  if (phase.state === 'off') {
    return (
      <div role="status" className="flex flex-col items-start gap-4">
        <p className="text-[15px] leading-[23px] text-text">Growth campaigns are being switched on.</p>
        <p className="text-[14px] leading-[21px] text-muted">Matching and collab ideas are not live on this server yet. Your choices are kept here, so try again in a minute.</p>
        <div className="flex gap-2">
          <Button onClick={() => setPhase({ state: 'form' })}>Back to the form</Button>
          <Button variant="secondary" onClick={onCancel}>Close</Button>
        </div>
      </div>
    );
  }

  const id = (k: string) => `${uid}-${k}`;
  const badTarget = target.trim() !== '' && parseFollowers(target) === undefined;
  const detected = profile?.main ?? null;

  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      <Field label="Your niche" hint={detected && !picking ? 'Detected from your posts. We look for people in it or next to it.' : 'We look for people in it or next to it.'}>
        {profile === undefined ? (
          <Skeleton className="h-[52px] w-full" />
        ) : detected && !picking ? (
          <div className="flex items-center gap-3 rounded-[12px] border border-border bg-surface-2/60 px-3.5 py-2.5">
            <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-[9px] bg-surface text-text ring-1 ring-inset ring-border">
              <Motif group={category ?? detected.niche} size={16} strokeWidth={1.75} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[14px] font-medium leading-[19px] text-text">
                {CAMPAIGN_CATEGORIES.find((c) => c.id === category)?.label ?? detected.label}
              </div>
              {detected.subNiche && category === detected.niche && (
                <div className="truncate text-[12px] leading-[17px] text-muted">{detected.subNiche}</div>
              )}
            </div>
            <Button type="button" variant="quiet" size="sm" onClick={() => setPicking(true)}>Change</Button>
          </div>
        ) : (
          <div role="radiogroup" aria-label="Niche" className="flex flex-wrap gap-1.5">
            <button type="button" role="radio" aria-checked={category === null} onClick={() => setCategory(null)} className={chipClass(category === null)}>
              {category === null && <CheckIcon size={13} />}Pick from my web
            </button>
            {CAMPAIGN_CATEGORIES.map((c) => {
              const on = category === c.id;
              return (
                <button key={c.id} type="button" role="radio" aria-checked={on} onClick={() => setCategory(c.id)} className={chipClass(on)}>
                  {on && <CheckIcon size={13} />}{c.label}
                </button>
              );
            })}
          </div>
        )}
      </Field>

      <Field label="Goal" optional htmlFor={id('goal')}>
        <input id={id('goal')} className={fieldClass} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="Grow on TikTok" maxLength={120} />
        <div className="flex flex-wrap gap-1.5">
          {GOALS.map((g) => (
            <button key={g} type="button" aria-pressed={goal === g} onClick={() => setGoal(goal === g ? '' : g)} className={chipClass(goal === g)}>{g}</button>
          ))}
        </div>
      </Field>

      <div className="grid gap-5">
        <Field label="Follower target" optional htmlFor={id('target')}>
          <input id={id('target')} className={fieldClass} value={target} onChange={(e) => setTarget(e.target.value)} placeholder="10K" maxLength={12} inputMode="text"
            aria-invalid={badTarget} aria-describedby={badTarget ? id('target-err') : undefined} />
          {badTarget && <p id={id('target-err')} className="text-[12px] leading-[17px] text-danger">Use a number like 10K or 2500.</p>}
        </Field>
      </div>

      <Field label="How you will meet" hint="People can filter by this on Discover.">
        <div className="flex flex-col gap-2">
          <div role="radiogroup" aria-label="How you will meet" className="grid h-10 grid-cols-3 rounded-[12px] border border-border bg-surface-2 p-1">
            {([['online', 'Online'], ['in_person', 'In person'], ['either', 'Either']] as const).map(([v, label]) => (
              <button key={v} type="button" role="radio" aria-checked={meet === v} onClick={() => setMeet(v)}
                className={`rounded-[9px] text-[13px] transition-colors ${meet === v ? 'bg-surface font-medium text-text shadow-sm' : 'text-muted hover:text-text'}`}>{label}</button>
            ))}
          </div>
          {meet !== 'online' && (
            <input aria-label="Location" className={fieldClass} value={location} onChange={(e) => setLocation(e.target.value)} placeholder="City or area (defaults to yours)" maxLength={80} />
          )}
        </div>
      </Field>

      <Field label="The plan" optional htmlFor={id('plan')} hint="What you want to make together and how often. Shown on Discover.">
        <textarea id={id('plan')} className={`${fieldClass} min-h-[84px] resize-y py-2.5`} value={plan} onChange={(e) => setPlan(e.target.value.slice(0, 600))} placeholder="Two short collabs a week: taste tests and recipe swaps." />
      </Field>

      <Field label="Platforms" optional hint="Ideas are shaped for these. Leave empty for any.">
        <div className="flex flex-wrap gap-1.5">
          {PLATFORM_IDS.map((p) => {
            const on = platforms.includes(p);
            return (
              <button key={p} type="button" aria-pressed={on} onClick={() => setPlatforms(on ? platforms.filter((x) => x !== p) : [...platforms, p])} className={chipClass(on)}>
                <PlatformIcon platform={p} size={14} />{PLATFORM_LABELS[p]}
              </button>
            );
          })}
        </div>
      </Field>

      <Field label="How many people to match">
        <div role="radiogroup" aria-label="How many people to match" className="flex flex-wrap gap-1.5">
          {PARTNER_LIMITS.map((n) => (
            <button key={n} type="button" role="radio" aria-checked={limit === n} onClick={() => setLimit(n)} className={chipClass(limit === n)}>
              Up to {n}
            </button>
          ))}
        </div>
      </Field>

      <label className="flex cursor-pointer items-start justify-between gap-4 rounded-[12px] bg-surface-2 px-3.5 py-3">
        <span className="min-w-0">
          <span className="block text-[14px] font-medium leading-[20px] text-text">Only people one friend away</span>
          <span className="block text-[13px] leading-[19px] text-muted">
            {onlyNew ? 'New faces only: everyone needs an intro from a mutual friend.' : 'People you already know are included too. Every intro is real either way.'}
          </span>
        </span>
        <input type="checkbox" role="switch" checked={onlyNew} onChange={(e) => setOnlyNew(e.target.checked)} className="peer sr-only" />
        <span aria-hidden className={`relative mt-0.5 h-6 w-10 shrink-0 rounded-full transition-colors duration-150 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent ${onlyNew ? 'bg-accent' : 'bg-border-strong'}`}>
          <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow-sm transition-[left] duration-150 ${onlyNew ? 'left-[18px]' : 'left-0.5'}`} />
        </span>
      </label>

      {phase.state === 'error' && (
        <p role="alert" className="flex items-start gap-2 text-[13px] leading-[18px] text-danger"><AlertIcon className="mt-px shrink-0" />{phase.message}</p>
      )}

      <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
        <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={badTarget}>{phase.state === 'error' ? 'Try again' : 'Find my matches'}</Button>
      </div>
    </form>
  );
}
