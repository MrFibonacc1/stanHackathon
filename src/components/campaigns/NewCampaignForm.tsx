'use client';

import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { api, type Campaign, type NewCampaign } from '@/lib/api-client';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Spinner } from '@/components/ui/Spinner';
import { AlertIcon } from '@/components/ui/icons';
import { FIELDS } from '@/lib/taxonomy';
import type { FieldId, PersonId } from '@/lib/types';

const boxClass =
  'w-full rounded-[6px] border border-border bg-surface-2 px-3 py-2.5 text-[15px] leading-[22px] text-text outline-none ' +
  'transition-colors duration-[160ms] hover:border-faint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

function Field({ label, hint, children, id }: { label: string; hint?: ReactNode; children: ReactNode; id: string }) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-[13px] font-medium leading-[18px] text-text">{label}</label>
      {children}
      {hint && <p className="text-[13px] leading-[18px] text-muted">{hint}</p>}
    </div>
  );
}

/** The advertiser's side: post a campaign. It is matched against everyone's web right away. */
export function NewCampaignForm({ createdBy, onCreated, onCancel }: {
  createdBy: PersonId | null; onCreated: (c: Campaign) => void; onCancel: () => void;
}) {
  const uid = useId();
  const [brand, setBrand] = useState('');
  const [title, setTitle] = useState('');
  const [niche, setNiche] = useState<FieldId>('creator_media');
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

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <Input label="Brand" value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Second Crack Coffee" maxLength={60} required />
        <Field label="Niche" id={`${uid}-niche`} hint="We match people whose work sits in or next to it.">
          <select id={`${uid}-niche`} value={niche} onChange={(e) => setNiche(e.target.value as FieldId)} className={`${boxClass} h-11 py-0`}>
            {FIELDS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>
        </Field>
      </div>
      <Input label="Campaign title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="A neighbourhood, one pour at a time" maxLength={100} required />
      <Field label="Brief" id={`${uid}-brief`} hint="What the video should show, and what it must not claim.">
        <textarea id={`${uid}-brief`} value={brief} onChange={(e) => setBrief(e.target.value)} rows={4} maxLength={1500} required minLength={20} className={`${boxClass} resize-y`} />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Input label="Reward" value={reward} onChange={(e) => setReward(e.target.value)} placeholder="$150 per approved video" maxLength={80} required />
        <Input label="Intro bonus" value={introBonus} onChange={(e) => setIntroBonus(e.target.value)} placeholder="+$50 when made with someone a friend introduced" maxLength={120} required
          hint="Paid when the two people were introduced by a mutual friend." />
      </div>
      <Input label="Reference video link (optional)" type="url" value={referenceUrl} onChange={(e) => setReferenceUrl(e.target.value)} placeholder="https://" maxLength={400}
        hint="Shown to creators as a link. We do not watch or analyse it." />
      <Field label="What makes that video work (optional)" id={`${uid}-notes`} hint="Describe its structure step by step. The script follows your steps in order.">
        <textarea id={`${uid}-notes`} value={referenceNotes} onChange={(e) => setReferenceNotes(e.target.value)} rows={3} maxLength={1200} className={`${boxClass} resize-y`}
          placeholder="1. Cold open on the problem. 2. …" />
      </Field>
      {error && (
        <p role="alert" className="flex items-start gap-2 text-[13px] leading-[18px] text-danger"><AlertIcon className="mt-px shrink-0" />{error}</p>
      )}
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={busy}>{busy && <Spinner size={14} />} Post campaign</Button>
      </div>
    </form>
  );
}
