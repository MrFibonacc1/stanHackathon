'use client';

import { useId, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import {
  CAMPAIGN_CATEGORIES, api, type Campaign, type CampaignCategoryId, type CampaignPlatform, type NewCampaign,
} from '@/lib/api-client';
import { Button, Spinner } from '@/components/ui';
import { AlertIcon, CheckIcon } from '@/components/ui/icons';
import type { PersonId } from '@/lib/types';
import { fieldClass } from './bits';
import { CoverPicker, type CoverValue } from './CoverPicker';
import { tokenFor } from './growth';

function Field({ label, hint, optional, children, id }: { label: string; hint?: ReactNode; optional?: boolean; children: ReactNode; id?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      {id ? (
        <label htmlFor={id} className="text-[13px] font-medium leading-[18px] text-text">
          {label}{optional && <span className="font-normal text-faint"> · optional</span>}
        </label>
      ) : (
        <span className="text-[13px] font-medium leading-[18px] text-text">{label}</span>
      )}
      {children}
      {hint && <p className="text-[12px] leading-[17px] text-muted">{hint}</p>}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="mb-4 text-[12px] font-medium uppercase leading-[16px] tracking-[0.06em] text-faint">{title}</legend>
      {children}
    </fieldset>
  );
}

/** The advertiser's side: post a campaign. It is matched against everyone's web right away. */
const PLATFORM_OPTIONS: { id: CampaignPlatform; label: string }[] = [
  { id: 'tiktok', label: 'TikTok' }, { id: 'instagram', label: 'Instagram' }, { id: 'youtube', label: 'YouTube' }, { id: 'x', label: 'X' },
];

const chipClass = (on: boolean) =>
  `inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
    on ? 'border-primary bg-primary text-primary-ink' : 'border-border bg-surface text-text hover:bg-surface-2'
  }`;

/** A positive number from a text field, or undefined when empty or invalid. */
function num(v: string): number | undefined {
  const n = Number(v.replace(/[$,\s]/g, ''));
  return v.trim() && Number.isFinite(n) && n > 0 ? n : undefined;
}

export function NewCampaignForm({ createdBy, onCreated, onCancel, initialCategory }: {
  createdBy: PersonId | null; onCreated: (c: Campaign) => void; onCancel: () => void;
  /** Preselected category, e.g. when coming from a trending video. */
  initialCategory?: CampaignCategoryId;
}) {
  const uid = useId();
  const [brand, setBrand] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<CampaignCategoryId>(initialCategory ?? CAMPAIGN_CATEGORIES[0].id);
  const [budget, setBudget] = useState('');
  const [ratePer1k, setRatePer1k] = useState('');
  const [platforms, setPlatforms] = useState<CampaignPlatform[]>([]);
  const [brief, setBrief] = useState('');
  const [reward, setReward] = useState('');
  const [introBonus, setIntroBonus] = useState('');
  const [referenceUrl, setReferenceUrl] = useState('');
  const [referenceNotes, setReferenceNotes] = useState('');
  const [cover, setCover] = useState<CoverValue | null>(null);
  const [coverBusy, setCoverBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const niche = CAMPAIGN_CATEGORIES.find((c) => c.id === category)?.field ?? 'creator_media';
  const identity = useMemo(() => (createdBy ? { viewer: createdBy, token: tokenFor(createdBy) } : null), [createdBy]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || coverBusy) return;
    setBusy(true);
    setError(null);
    const b = num(budget);
    const r = num(ratePer1k);
    const body: NewCampaign = {
      brand, title, niche, category, brief, reward, introBonus,
      ...(b !== undefined ? { budget: b } : {}),
      ...(r !== undefined ? { ratePer1k: r } : {}),
      ...(platforms.length ? { platforms } : {}),
      ...(referenceUrl.trim() ? { referenceUrl: referenceUrl.trim() } : {}),
      ...(referenceNotes.trim() ? { referenceNotes } : {}),
      ...(createdBy ? { createdBy } : {}),
      ...(cover ? { coverUrl: cover.coverUrl, coverSource: cover.coverSource } : {}),
    };
    try {
      onCreated(await api.createCampaign(body));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not post the campaign.');
      setBusy(false);
    }
  };

  const id = (k: string) => `${uid}-${k}`;

  return (
    <form onSubmit={submit} className="flex flex-col gap-7">
      <Section title="The campaign">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Brand" id={id('brand')}>
            <input id={id('brand')} className={fieldClass} value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Second Crack Coffee" maxLength={60} required />
          </Field>
          <Field label="Campaign title" id={id('title')}>
            <input id={id('title')} className={fieldClass} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="A neighbourhood, one pour at a time" maxLength={100} required />
          </Field>
        </div>
        <Field label="Category" hint="Where it shows on the discover page. We match people whose work sits in or next to it.">
          <div role="radiogroup" aria-label="Category" className="flex flex-wrap gap-1.5">
            {CAMPAIGN_CATEGORIES.map((c) => {
              const on = category === c.id;
              return (
                <button key={c.id} type="button" role="radio" aria-checked={on} onClick={() => setCategory(c.id)} className={chipClass(on)}>
                  {on && <CheckIcon size={13} />}
                  {c.label}
                </button>
              );
            })}
          </div>
        </Field>
        <Field label="Platforms" optional>
          <div role="group" aria-label="Platforms" className="flex flex-wrap gap-1.5">
            {PLATFORM_OPTIONS.map((p) => {
              const on = platforms.includes(p.id);
              return (
                <button key={p.id} type="button" aria-pressed={on} className={chipClass(on)}
                  onClick={() => setPlatforms((list) => (on ? list.filter((x) => x !== p.id) : [...list, p.id]))}>
                  {on && <CheckIcon size={13} />}
                  {p.label}
                </button>
              );
            })}
          </div>
        </Field>
        <Field label="Brief" id={id('brief')} hint="What the video should show, and what it must not claim.">
          <textarea id={id('brief')} value={brief} onChange={(e) => setBrief(e.target.value)} rows={4} maxLength={1500} required minLength={20} className={`${fieldClass} resize-y`}
            placeholder="Show a morning routine built around our beans…" />
        </Field>
      </Section>

      <Section title="Cover image">
        <CoverPicker
          value={cover}
          onChange={setCover}
          onBusyChange={setCoverBusy}
          identity={identity}
          brand={brand}
          category={category}
          niche={niche}
        />
      </Section>

      <Section title="Pay">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Reward" id={id('reward')}>
            <input id={id('reward')} className={`${fieldClass} font-mono text-[14px]`} value={reward} onChange={(e) => setReward(e.target.value)} placeholder="$1.50 per 1,000 views" maxLength={80} required />
          </Field>
          <Field label="Intro bonus" id={id('bonus')} hint="An estimated bonus when the two people were introduced by a mutual friend.">
            <input id={id('bonus')} className={`${fieldClass} font-mono text-[14px]`} value={introBonus} onChange={(e) => setIntroBonus(e.target.value)} placeholder="+$50 with a friend's intro" maxLength={120} required />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Total budget, USD" optional id={id('budget')}>
            <input id={id('budget')} inputMode="decimal" className={`${fieldClass} font-mono text-[14px]`} value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="12000" maxLength={12} />
          </Field>
          <Field label="Rate per 1,000 views, USD" optional id={id('rate')}>
            <input id={id('rate')} inputMode="decimal" className={`${fieldClass} font-mono text-[14px]`} value={ratePer1k} onChange={(e) => setRatePer1k(e.target.value)} placeholder="1.50" maxLength={8} />
          </Field>
        </div>
      </Section>

      <Section title="Reference">
        <Field label="Reference video link" optional id={id('url')} hint="Shown to creators as a link. We do not watch or analyse it.">
          <input id={id('url')} type="url" className={fieldClass} value={referenceUrl} onChange={(e) => setReferenceUrl(e.target.value)} placeholder="https://" maxLength={400} />
        </Field>
        <Field label="What makes that video work" optional id={id('notes')} hint="Describe its structure step by step. The script follows your steps in order.">
          <textarea id={id('notes')} value={referenceNotes} onChange={(e) => setReferenceNotes(e.target.value)} rows={3} maxLength={1200} className={`${fieldClass} resize-y`}
            placeholder="1. Cold open on the problem. 2. …" />
        </Field>
      </Section>

      {error && (
        <p role="alert" className="flex items-start gap-2 rounded-[12px] bg-danger/10 px-3.5 py-2.5 text-[13px] leading-[18px] text-danger">
          <AlertIcon className="mt-px shrink-0" />{error}
        </p>
      )}
      <div className="sticky bottom-0 -mx-5 -mb-5 flex flex-col-reverse bg-surface gap-2 border-t border-border px-5 py-4 sm:-mx-7 sm:-mb-7 sm:flex-row sm:items-center sm:justify-end sm:px-7">
        <Button variant="secondary" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={busy || coverBusy}>{busy && <Spinner size={14} />} {coverBusy ? 'Finishing the cover…' : 'Post campaign'}</Button>
      </div>
    </form>
  );
}
