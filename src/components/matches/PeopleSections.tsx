'use client';

import { BadgeCheck, Check, Clock, MessageSquareQuote, UserPlus, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api, type PersonLite, type Vouch } from '@/lib/api-client';
import type { PersonId } from '@/lib/types';
import { Button, Spinner } from '@/components/ui';
import { cn } from '@/components/ui/cn';
import { Monogram, cardClass, roleLine } from '@/components/campaigns/bits';
import { memberToken } from '@/components/campaigns/teamUtil';

type Circle = Awaited<ReturnType<typeof api.circle>>;
type MeetList = Awaited<ReturnType<typeof api.meetList>>;
type ReviewRequests = Awaited<ReturnType<typeof api.reviewRequests>>;

const fmtDay = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

function Empty({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className={cn(cardClass, 'flex flex-col items-start gap-1.5 p-6')}>
      <p className="text-[16px] font-semibold">{title}</p>
      <p className="max-w-[520px] text-[14px] leading-[21px] text-muted">{children}</p>
    </div>
  );
}

/** Reviews about one person, written by people who really know them. */
export function Reviews({ vouches, className }: { vouches: Vouch[]; className?: string }) {
  const notes = vouches.filter((v) => v.note);
  if (notes.length === 0) return null;
  return (
    <ul className={cn('flex flex-col gap-2', className)}>
      {notes.slice(0, 3).map((v) => (
        <li key={v.id} className="rounded-[12px] bg-surface-2/70 px-3.5 py-2.5">
          <p className="text-[14px] leading-[20px]">“{v.note}”</p>
          <p className="mt-1 text-[12px] text-muted">{v.from.name}{v.createdAt ? ` · ${fmtDay(v.createdAt)}` : ''}</p>
        </li>
      ))}
    </ul>
  );
}

/* ---------- Your circle ---------- */

export function CircleSection({ viewerId }: { viewerId: PersonId }) {
  const [data, setData] = useState<Circle | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    api.circle(viewerId, memberToken(viewerId))
      .then((d) => { if (alive) setData(d); })
      .catch((e: unknown) => { if (alive) setErr(e instanceof Error ? e.message : 'Could not load your circle.'); });
    return () => { alive = false; };
  }, [viewerId]);

  if (err) return <Empty title="Your circle didn’t load">{err}</Empty>;
  if (!data) return <Loading />;
  if (data.people.length === 0) {
    return <Empty title="No verified relationships yet">People show up here after you do a campaign together, or once they accept your request to meet.</Empty>;
  }
  return (
    <ol className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {data.people.map((c) => (
        <li key={c.person.id} className={cn(cardClass, 'p-5')}>
          <div className="flex items-start gap-3.5">
            <Monogram name={c.person.name} person={c.person} size={44} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-[16px] font-semibold">{c.person.name}</h3>
                <span className="inline-flex items-center gap-1 rounded-full bg-success/12 px-2 py-0.5 text-[11.5px] font-medium text-success"><BadgeCheck size={12} aria-hidden />Verified</span>
              </div>
              {roleLine(c.person) && <p className="truncate text-[13px] text-muted">{roleLine(c.person)}</p>}
            </div>
            {c.campaignsTogether > 0 && (
              <div className="shrink-0 text-right">
                <p className="font-mono text-[22px] font-semibold leading-none tabular-nums">{c.campaignsTogether}</p>
                <p className="mt-1 text-[11px] text-muted">{c.campaignsTogether === 1 ? 'campaign' : 'campaigns'} together</p>
              </div>
            )}
          </div>
          <ul className="mt-3 flex flex-wrap gap-1.5">
            {c.reasons.map((r) => <li key={r} className="rounded-full border border-border px-2.5 py-1 text-[12px] text-muted">{r}</li>)}
            {typeof c.avgRating === 'number' && <li className="rounded-full border border-border px-2.5 py-1 text-[12px] text-muted">Rated {c.avgRating.toFixed(1)} / 5</li>}
          </ul>
          <Reviews vouches={c.vouches} className="mt-3" />
        </li>
      ))}
    </ol>
  );
}

/* ---------- Want to meet ---------- */

export function useMeetList(viewerId: PersonId | null) {
  const [data, setData] = useState<MeetList | null>(null);
  const reload = useCallback(() => {
    if (!viewerId) return;
    api.meetList(viewerId, memberToken(viewerId)).then(setData, () => setData({ wanted: [], incoming: [] }));
  }, [viewerId]);
  useEffect(() => { reload(); }, [reload]);
  return { data, reload, setData };
}

/** "Want to meet" button for a match card: adds them to your list; they're a friend once they accept. */
export function WantToMeetButton({ viewerId, person, status, onChange }: {
  viewerId: PersonId; person: PersonLite; status?: 'pending' | 'accepted' | 'declined'; onChange: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (status === 'accepted') return <span className="inline-flex h-10 items-center gap-1.5 text-[14px] font-medium text-success"><Check size={15} aria-hidden />Friends</span>;
  if (status === 'pending') return <span className="inline-flex h-10 items-center gap-1.5 text-[14px] text-muted"><Clock size={15} aria-hidden />Waiting for {person.name.split(' ')[0]}</span>;
  return (
    <span className="inline-flex flex-col">
      <Button variant="secondary" disabled={busy} onClick={async () => {
        setBusy(true); setErr(null);
        try { await api.wantToMeet({ viewer: viewerId, token: memberToken(viewerId), target: person.id }); onChange(); }
        catch (e) { setErr(e instanceof Error ? e.message : 'Could not add them.'); }
        finally { setBusy(false); }
      }}>
        {busy ? <Spinner size={14} /> : <UserPlus size={15} aria-hidden />}Want to meet
      </Button>
      {err && <span role="alert" className="mt-1 text-[12px] text-danger">{err}</span>}
    </span>
  );
}

export function MeetSection({ viewerId, list, onChange }: { viewerId: PersonId; list: MeetList | null; onChange: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  if (!list) return <Loading />;
  const respond = async (id: string, accept: boolean) => {
    setBusy(id);
    try { await api.respondMeet({ viewer: viewerId, token: memberToken(viewerId), id, accept }); onChange(); }
    finally { setBusy(null); }
  };
  const remove = async (target: PersonId) => {
    setBusy(target);
    try { await api.removeMeet({ viewer: viewerId, token: memberToken(viewerId), target }); onChange(); }
    finally { setBusy(null); }
  };
  return (
    <div className="flex flex-col gap-8">
      {list.incoming.length > 0 && (
        <section>
          <h3 className="text-[13px] font-medium text-muted">Want to meet you <span className="font-mono">{list.incoming.length}</span></h3>
          <ul className="mt-2 flex flex-col divide-y divide-border rounded-[14px] border border-border">
            {list.incoming.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <Monogram name={r.from.name} person={r.from} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-medium">{r.from.name}</p>
                  <p className="truncate text-[12.5px] text-muted">{r.via ? `Through ${r.via.name} · ` : ''}{fmtDay(r.at)}{r.note ? ` · “${r.note}”` : ''}</p>
                </div>
                <Button size="sm" onClick={() => respond(r.id, true)} disabled={!!busy}>{busy === r.id ? <Spinner size={13} /> : <Check size={14} aria-hidden />}Accept</Button>
                <Button size="sm" variant="ghost" onClick={() => respond(r.id, false)} disabled={!!busy}>Decline</Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <h3 className="text-[13px] font-medium text-muted">Your list <span className="font-mono">{list.wanted.length}</span></h3>
        {list.wanted.length === 0 ? (
          <p className="mt-2 text-[14px] text-muted">Press “Want to meet” on anyone in Matches. They’re added once they accept.</p>
        ) : (
          <ul className="mt-2 flex flex-col divide-y divide-border rounded-[14px] border border-border">
            {list.wanted.map((w) => (
              <li key={w.person.id} className="flex items-center gap-3 px-4 py-3">
                <Monogram name={w.person.name} person={w.person} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-medium">{w.person.name}</p>
                  <p className="text-[12.5px] text-muted">{w.via ? `Through ${w.via.name} · ` : ''}Added {fmtDay(w.at)}</p>
                </div>
                <span className={cn('rounded-full px-2.5 py-1 text-[12px] font-medium', w.status === 'accepted' ? 'bg-success/12 text-success' : w.status === 'declined' ? 'bg-surface-2 text-muted' : 'bg-warning/12 text-warning')}>
                  {w.status === 'accepted' ? 'Friends' : w.status === 'declined' ? 'Not now' : 'Waiting'}
                </span>
                {w.status !== 'accepted' && (
                  <button type="button" onClick={() => remove(w.person.id)} disabled={!!busy} aria-label={`Remove ${w.person.name}`} className="grid size-8 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-text"><X size={15} /></button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/* ---------- Reviews: ask the friend in the middle, and answer requests ---------- */

/** "Ask Maya what she thinks": the mutual friend reviews this person for you. */
export function AskReviewButton({ viewerId, introducer, about }: { viewerId: PersonId; introducer: PersonLite; about: PersonLite }) {
  const [state, setState] = useState<'idle' | 'busy' | 'sent' | 'error'>('idle');
  const [msg, setMsg] = useState<string | null>(null);
  if (state === 'sent') return <span className="inline-flex h-10 items-center gap-1.5 text-[13px] text-muted"><Check size={14} aria-hidden />Asked {introducer.name.split(' ')[0]}</span>;
  return (
    <span className="inline-flex flex-col">
    <Button variant="ghost" disabled={state === 'busy'} title={msg ?? `Ask ${introducer.name} to tell you what ${about.name} is like`}
      onClick={async () => {
        setState('busy');
        try { await api.requestReview({ viewer: viewerId, token: memberToken(viewerId), introducer: introducer.id, about: about.id }); setState('sent'); }
        catch (e) { setState('error'); setMsg(e instanceof Error ? e.message : null); }
      }}>
      {state === 'busy' ? <Spinner size={14} /> : <MessageSquareQuote size={15} aria-hidden />}
      {state === 'error' ? 'Try again' : `Ask ${introducer.name.split(' ')[0]} for a review`}
    </Button>
    {msg && <span role="alert" className="mt-1 max-w-[260px] text-[12px] text-danger">{msg}</span>}
    </span>
  );
}

export function useReviewRequests(viewerId: PersonId | null) {
  const [data, setData] = useState<ReviewRequests | null>(null);
  const reload = useCallback(() => {
    if (!viewerId) return;
    api.reviewRequests(viewerId, memberToken(viewerId)).then(setData, () => setData({ incoming: [] }));
  }, [viewerId]);
  useEffect(() => { reload(); }, [reload]);
  return { data, reload };
}

export function ReviewsToGive({ viewerId, data, onDone }: { viewerId: PersonId; data: ReviewRequests | null; onDone: () => void }) {
  if (!data) return <Loading />;
  if (data.incoming.length === 0) return <Empty title="No reviews to write">When a friend asks what you think of someone you know, it shows up here.</Empty>;
  return (
    <ul className="flex flex-col gap-3">
      {data.incoming.map((r) => <ReviewForm key={r.id} viewerId={viewerId} from={r.from} about={r.about} onDone={onDone} />)}
    </ul>
  );
}

function ReviewForm({ viewerId, from, about, onDone }: { viewerId: PersonId; from: PersonLite; about: PersonLite; onDone: () => void }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const send = async () => {
    setBusy(true); setErr(null);
    try { await api.vouch({ viewer: viewerId, token: memberToken(viewerId), about: about.id, note: note.trim() }); onDone(); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Could not send the review.'); setBusy(false); }
  };
  return (
    <li className={cn(cardClass, 'p-5')}>
      <p className="text-[14px]"><span className="font-medium">{from.name}</span> wants to know what you think of <span className="font-medium">{about.name}</span>.</p>
      <textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 280))} rows={3} placeholder={`Is ${about.name.split(' ')[0]} reliable? What are they like to work with?`}
        className="mt-3 w-full resize-y rounded-[12px] border border-border bg-transparent px-3.5 py-2.5 text-[14px] outline-none focus:border-accent" />
      <div className="mt-2 flex items-center gap-3">
        <Button size="sm" onClick={send} disabled={busy || note.trim().length < 10}>{busy && <Spinner size={13} />}Send review</Button>
        <span className="text-[12px] text-faint">{note.length}/280 · {about.name.split(' ')[0]} and {from.name.split(' ')[0]} can both see it</span>
        {err && <span role="alert" className="text-[12px] text-danger">{err}</span>}
      </div>
    </li>
  );
}

function Loading() {
  return <div className="flex items-center gap-2 py-8 text-[14px] text-muted"><Spinner size={14} />Loading…</div>;
}
