'use client';

import { ArrowRight, ExternalLink, Info, Pencil, RefreshCw } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { CAMPAIGN_CATEGORIES, api, type AdvertiserSession, type BusinessProfile, type CampaignCategoryId } from '@/lib/api-client';
import { Badge, Button, Card, Input } from '@/components/ui';
import { Field, InlineError, Notice, areaClass, selectClass } from './bits';
import { classify, tok, type Failure } from './session';

export const categoryLabel = (id: string | undefined) => CAMPAIGN_CATEGORIES.find((c) => c.id === id)?.label ?? id ?? 'Uncategorised';

const splitList = (s: string) => s.split(/\s*[,\n]\s*/).map((x) => x.trim()).filter(Boolean).slice(0, 20);

function safeUrl(u: string): string | null {
  try {
    const url = new URL(u);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Step 3: what we learned. Every field can be corrected; edits are kept when the learner runs again. */
export function ReviewStep({ session, profile, onSaved, onRelearn, onNext, onFailure }: {
  session: AdvertiserSession;
  profile: BusinessProfile;
  onSaved: (p: BusinessProfile) => void;
  onRelearn: () => void;
  onNext: () => void;
  onFailure: (f: Failure) => void;
}) {
  const [editing, setEditing] = useState(false);
  // The notice below already says research did not run, so drop the server's note saying the same.
  const notes = profile.researched ? profile.researchNotes : profile.researchNotes.filter((n) => !/research (did|was) not run/i.test(n));

  return (
    <div className="mt-8 flex flex-col gap-5">
      <Card className="sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="label-caps">Business profile</p>
            <h2 className="mt-1.5 text-[22px] font-semibold tracking-[-0.02em]">{profile.name}</h2>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Badge tone="solid">{categoryLabel(profile.category)}</Badge>
              {profile.subNiche && <Badge>{profile.subNiche}</Badge>}
              <Badge tone={profile.researched ? 'success' : 'outline'}>{profile.researched ? 'Researched on the web' : 'From your description'}</Badge>
            </div>
          </div>
          {!editing && (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
                <Pencil size={14} strokeWidth={1.75} aria-hidden />Edit
              </Button>
              <Button variant="ghost" size="sm" onClick={onRelearn}>
                <RefreshCw size={14} strokeWidth={1.75} aria-hidden />Learn again
              </Button>
            </div>
          )}
        </div>

        {editing ? (
          <EditForm session={session} profile={profile} onCancel={() => setEditing(false)} onSaved={(p) => { onSaved(p); setEditing(false); }} onFailure={onFailure} />
        ) : (
          <dl className="mt-6 grid gap-x-8 gap-y-5 sm:grid-cols-2">
            <Item label="What it offers">{profile.valueProp}</Item>
            <Item label="Audience">{profile.audience}</Item>
            <Item label="Keywords"><Tags items={profile.keywords} /></Item>
            <Item label="Alternatives and competitors"><Tags items={profile.alternatives} /></Item>
          </dl>
        )}
      </Card>

      {(notes.length > 0 || profile.sources.length > 0) ? (
        <Card className="sm:p-7">
          <p className="label-caps">Research</p>
          {notes.length > 0 && (
            <ul className="mt-3 flex list-disc flex-col gap-2 pl-5 text-[14px] leading-[21px] text-text marker:text-faint">
              {notes.map((n, i) => <li key={i}>{n}</li>)}
            </ul>
          )}
          {profile.sources.length > 0 && (
            <>
              <p className="mt-5 text-[13px] font-medium">Sources</p>
              <ul className="mt-2 flex flex-col gap-1.5">
                {profile.sources.map((s, i) => {
                  const href = safeUrl(s.url);
                  return (
                    <li key={i} className="min-w-0 text-[14px] leading-5">
                      {href ? (
                        <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex max-w-full items-center gap-1.5 text-accent hover:underline">
                          <span className="truncate">{s.title || href}</span>
                          <ExternalLink size={13} strokeWidth={1.75} aria-hidden className="shrink-0" />
                        </a>
                      ) : (
                        <span className="text-muted">{s.title}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </Card>
      ) : null}

      {!profile.researched && (
        <Notice icon={<Info />}>
          Research not run (no AI key on the server), built from what you told us. Edit anything that looks off.
        </Notice>
      )}

      <div className="flex flex-wrap items-center justify-end gap-3">
        <Button size="lg" onClick={onNext} disabled={editing}>
          See viral features
          <ArrowRight size={17} strokeWidth={1.75} aria-hidden />
        </Button>
      </div>
    </div>
  );
}

function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className="mt-1 text-[15px] leading-[23px] text-text">{children || <span className="text-faint">Not set</span>}</dd>
    </div>
  );
}

function Tags({ items }: { items: string[] }) {
  if (!items.length) return <span className="text-faint">None yet</span>;
  return (
    <span className="flex flex-wrap gap-1.5">
      {items.map((k) => <Badge key={k} className="max-w-full"><span className="truncate">{k}</span></Badge>)}
    </span>
  );
}

function EditForm({ session, profile, onCancel, onSaved, onFailure }: {
  session: AdvertiserSession;
  profile: BusinessProfile;
  onCancel: () => void;
  onSaved: (p: BusinessProfile) => void;
  onFailure: (f: Failure) => void;
}) {
  const [category, setCategory] = useState<CampaignCategoryId>(profile.category);
  const [subNiche, setSubNiche] = useState(profile.subNiche);
  const [audience, setAudience] = useState(profile.audience);
  const [valueProp, setValueProp] = useState(profile.valueProp);
  const [keywords, setKeywords] = useState(profile.keywords.join(', '));
  const [alternatives, setAlternatives] = useState(profile.alternatives.join(', '));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      // Send only what changed: the server marks every field it receives as edited by hand
      // (kept on re-learn), so untouched fields must stay free for the learner to update.
      const draft = {
        category,
        subNiche: subNiche.trim(),
        audience: audience.trim(),
        valueProp: valueProp.trim(),
        keywords: splitList(keywords),
        alternatives: splitList(alternatives),
      };
      const patch = Object.fromEntries(
        Object.entries(draft).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(profile[k as keyof typeof draft])),
      ) as Partial<typeof draft>;
      onSaved(Object.keys(patch).length ? await api.updateBusinessProfile(session.advertiserId, tok(session), patch) : profile);
    } catch (err) {
      const f = await classify(err, 'Could not save your changes.');
      if (f.kind === 'error') setError(f.message);
      else onFailure(f);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="mt-6 flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Category">
          {(id) => (
            <select id={id} value={category} onChange={(e) => setCategory(e.target.value as CampaignCategoryId)} className={selectClass}>
              {CAMPAIGN_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          )}
        </Field>
        <Input label="Sub-niche" value={subNiche} onChange={(e) => setSubNiche(e.target.value)} maxLength={80} />
      </div>
      <Field label="What it offers">
        {(id) => <textarea id={id} value={valueProp} onChange={(e) => setValueProp(e.target.value)} rows={2} maxLength={400} className={`${areaClass} resize-y`} />}
      </Field>
      <Field label="Audience">
        {(id) => <textarea id={id} value={audience} onChange={(e) => setAudience(e.target.value)} rows={2} maxLength={300} className={`${areaClass} resize-y`} />}
      </Field>
      <Input label="Keywords" hint="Separate with commas." value={keywords} onChange={(e) => setKeywords(e.target.value)} />
      <Input label="Alternatives and competitors" hint="Separate with commas." value={alternatives} onChange={(e) => setAlternatives(e.target.value)} />
      {error && <InlineError>{error}</InlineError>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</Button>
        <Button variant="ghost" onClick={onCancel} disabled={busy}>Cancel</Button>
      </div>
    </form>
  );
}
