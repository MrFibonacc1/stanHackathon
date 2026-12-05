'use client';

import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { api, type Campaign, type NewCampaign } from '@/lib/api-client';
import { Button, Spinner } from '@/components/ui';
import { AlertIcon, CheckIcon } from '@/components/ui/icons';
import { FIELDS } from '@/lib/taxonomy';
import type { FieldId, PersonId } from '@/lib/types';
import { fieldClass } from './bits';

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
export function NewCampaignForm({ createdBy, onCreated, onCancel, initialNiche }: {
  createdBy: PersonId | null; onCreated: (c: Campaign) => void; onCancel: () => void;
  /** Preselected niche, e.g. when coming from a trending video. */
  initialNiche?: FieldId;
}) {
  const uid = useId();
  const [brand, setBrand] = useState('');
  const [title, setTitle] = useState('');
  const [niche, setNiche] = useState<FieldId>(initialNiche ?? 'creator_media');
  const [brief, setBrief] = useState('');
  const [reward, setReward] = useState('');
  const [introBonus, setIntroBonus] = useState('');
  const [referenceUrl, setReferenceUrl] = useState('');
  const [referenceNotes, setReferenceNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const body: NewCampaign = {
      brand, title, niche, brief, reward, introBonus,
      ...(referenceUrl.trim() ? { referenceUrl: referenceUrl.trim() } : {}),
      ...(referenceNotes.trim() ? { referenceNotes } : {}),
      ...(createdBy ? { createdBy } : {}),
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
        <Field label="Niche" hint="We match people whose work sits in or next to it.">
          <div role="radiogroup" aria-label="Niche" className="flex flex-wrap gap-1.5">
            {FIELDS.map((f) => {
              const on = niche === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setNiche(f.id)}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                    on ? 'border-primary bg-primary text-primary-ink' : 'border-border bg-surface text-text hover:bg-surface-2'
                  }`}
                >
                  {on && <CheckIcon size={13} />}
                  {f.label}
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

      <Section title="Pay">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Reward" id={id('reward')}>
            <input id={id('reward')} className={`${fieldClass} font-mono text-[14px]`} value={reward} onChange={(e) => setReward(e.target.value)} placeholder="$150 per approved video" maxLength={80} required />
          </Field>
          <Field label="Intro bonus" id={id('bonus')} hint="Paid when the two people were introduced by a mutual friend.">
            <input id={id('bonus')} className={`${fieldClass} font-mono text-[14px]`} value={introBonus} onChange={(e) => setIntroBonus(e.target.value)} placeholder="+$50 with a friend's intro" maxLength={120} required />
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
        <Button type="submit" disabled={busy}>{busy && <Spinner size={14} />} Post campaign</Button>
      </div>
    </form>
  );
}
