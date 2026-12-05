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
const TIMEFRAMES = ['2 weeks', '30 days', '90 days'] as const;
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

/** "Grow on TikTok, reach 10K followers in 30 days": the contract has one free-text goal, so the parts are joined. */
function composeGoal(goal: string, target: string, timeframe: string | null): string {
  const t = target.replace(/[\s,]/g, '');
  const g = goal.trim();
  const rest = [t ? `reach ${t} followers` : '', timeframe ? `in ${timeframe}` : ''].filter(Boolean).join(' ');
  const out = g && rest ? `${g}, ${rest}` : g || rest;
  return (out.charAt(0).toUpperCase() + out.slice(1)).slice(0, 200);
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
  const [timeframe, setTimeframe] = useState<string | null>(null);
  const [platforms, setPlatforms] = useState<CampaignPlatform[]>([]);
  const [limit, setLimit] = useState<number>(6);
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
    const g = composeGoal(goal, target, timeframe);
    const body: GrowthCampaignRequest = {
      viewer,
      ...(tokenFor(viewer) ? { token: tokenFor(viewer) } : {}),
      ...(category ? { category } : {}),
      ...(g ? { goal: g } : {}),
      ...(platforms.length ? { platforms } : {}),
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
  const preview = composeGoal(goal, target, timeframe);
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

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Follower target" optional htmlFor={id('target')}>
          <input id={id('target')} className={fieldClass} value={target} onChange={(e) => setTarget(e.target.value)} placeholder="10K" maxLength={12} inputMode="text" />
        </Field>
        <Field label="Timeframe" optional>
          <div role="radiogroup" aria-label="Timeframe" className="flex flex-wrap gap-1.5">
            {TIMEFRAMES.map((t) => (
              <button key={t} type="button" role="radio" aria-checked={timeframe === t} onClick={() => setTimeframe(timeframe === t ? null : t)} className={chipClass(timeframe === t)}>
                {t}
              </button>
            ))}
          </div>
        </Field>
      </div>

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

      <p className="rounded-[12px] bg-surface-2 px-3.5 py-3 text-[13px] leading-[19px] text-muted">
        Only people you know or can reach through one friend are matched, so every intro is real.
        {preview && <> Goal sent as <span className="text-text">&ldquo;{preview}&rdquo;</span>.</>}
      </p>

      {phase.state === 'error' && (
        <p role="alert" className="flex items-start gap-2 text-[13px] leading-[18px] text-danger"><AlertIcon className="mt-px shrink-0" />{phase.message}</p>
      )}

      <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
        <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>
        <Button type="submit">{phase.state === 'error' ? 'Try again' : 'Find my matches'}</Button>
      </div>
    </form>
  );
}
