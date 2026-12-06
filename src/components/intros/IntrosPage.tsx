'use client';

import { Check, Handshake, Inbox, Mail, Send, ShieldCheck, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { api, type IntroAction, type IntroInbox, type IntroRequest, type PersonLite } from '@/lib/api-client';
import type { PersonId } from '@/lib/types';
import { AppShell } from '@/components/shell';
import { Avatar, Badge, Button, ButtonLink, EmptyState, Spinner, cn, type BadgeTone } from '@/components/ui';
import { AlertIcon } from '@/components/ui/icons';
import { PageHeader, Skeleton, cardClass, fieldClass, pageClass } from '@/components/campaigns/bits';
import { useViewer } from '@/components/campaigns/useViewer';
import { rememberIntro } from './useOutgoingIntros';
import { NOTE_MAX, STATUS_LABEL, displayName, errMessage, firstName, tokenFor, usd } from './shared';

type Role = NonNullable<IntroRequest['myRole']>;

const STATUS_TONE: Record<IntroRequest['status'], BadgeTone> = {
  awaiting_introducer: 'warning',
  awaiting_target: 'warning',
  accepted: 'success',
  declined: 'neutral',
  withdrawn: 'neutral',
};

/** Open and waiting on this viewer's answer. */
function needsMe(r: IntroRequest, role: Role): boolean {
  return (role === 'introducer' && r.status === 'awaiting_introducer') || (role === 'target' && r.status === 'awaiting_target');
}

/* ---------- pieces ---------- */

function PathRow({ intro, viewerId }: { intro: IntroRequest; viewerId: PersonId }) {
  const people: PersonLite[] = intro.path.length >= 2
    ? intro.path
    : [intro.requester, ...(intro.introducer ? [intro.introducer] : []), intro.target];
  return (
    <ol className="flex min-w-0 flex-wrap items-center gap-y-1.5 text-[12.5px] leading-4" aria-label="Path">
      {people.map((p, i) => {
        const you = p.id === viewerId;
        return (
          <li key={`${p.id}-${i}`} className="flex min-w-0 items-center">
            {i > 0 && <span aria-hidden className="mx-1.5 h-px w-4 shrink-0 bg-accent" />}
            <span className={cn('flex min-w-0 items-center gap-1.5 rounded-pill py-0.5 pl-0.5 pr-2', you ? 'bg-accent-soft text-accent' : 'bg-surface-2 text-text')}>
              <Avatar name={p.name} person={p} size={20} you={you} className={you ? 'ring-0' : undefined} />
              <span className="max-w-[10rem] truncate font-medium">{you ? 'You' : p.name}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

type StepState = 'done' | 'now' | 'later' | 'stopped';

function Timeline({ intro, viewerId }: { intro: IntroRequest; viewerId: PersonId }) {
  const name = (p: PersonLite) => (p.id === viewerId ? 'You' : firstName(p.name));
  // "Omar accepts" but "You accept".
  const will = (p: PersonLite, verb: string) => (p.id === viewerId ? verb : `${verb}s`);
  const s = intro.status;
  const steps: { key: string; label: string; state: StepState; extra?: string }[] = [
    { key: 'ask', label: `${name(intro.requester)} asked`, state: 'done' },
  ];
  if (intro.introducer) {
    // Newer records say who declined; older ones fall back to a guess from what the mutual left behind.
    const declinedByIntroducer = s === 'declined' && (intro.declinedBy ? intro.declinedBy === intro.introducer.id : !intro.approvedAt && !intro.introducerNote && !intro.vouched && !intro.inviteCode);
    const passed = !!intro.approvedAt || s === 'awaiting_target' || s === 'accepted' || (s === 'declined' && !declinedByIntroducer) || !!intro.introducerNote || intro.vouched || !!intro.inviteCode;
    steps.push({
      key: 'approve',
      label: `${name(intro.introducer)} ${passed ? 'approved' : s === 'declined' ? 'declined' : will(intro.introducer, 'approve')}`,
      state: passed ? 'done' : s === 'awaiting_introducer' ? 'now' : s === 'declined' ? 'stopped' : 'later',
      extra: intro.vouched ? 'vouched' : undefined,
    });
  }
  const introducerPassed = steps.length === 1 || steps[1].state === 'done';
  steps.push({
    key: 'accept',
    label: `${name(intro.target)} ${s === 'accepted' ? 'accepted' : s === 'declined' && introducerPassed ? 'declined' : will(intro.target, 'accept')}`,
    state: s === 'accepted' ? 'done' : s === 'awaiting_target' ? 'now' : s === 'declined' && introducerPassed ? 'stopped' : 'later',
  });
  if (s === 'withdrawn') steps.push({ key: 'withdrawn', label: `${name(intro.requester)} withdrew`, state: 'stopped' });

  return (
    <ol className="flex flex-wrap items-center gap-x-1 gap-y-2 text-[12.5px] leading-4" aria-label="Status">
      {steps.map((st, i) => (
        <li key={st.key} className="flex items-center gap-1">
          {i > 0 && <span aria-hidden className="mx-1 text-faint">→</span>}
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-pill px-2 py-1',
              st.state === 'done' && 'bg-success/10 text-success',
              st.state === 'now' && 'bg-warning/12 text-warning',
              st.state === 'later' && 'text-faint',
              st.state === 'stopped' && 'bg-surface-2 text-muted line-through decoration-faint',
            )}
          >
            {st.state === 'done' && <Check size={12} strokeWidth={2.5} aria-hidden />}
            {st.state === 'stopped' && <X size={12} strokeWidth={2.5} aria-hidden />}
            {st.label}
            {st.extra && (
              <span className="ml-0.5 inline-flex items-center gap-0.5 font-medium">
                <ShieldCheck size={12} strokeWidth={2.2} aria-hidden /> {st.extra}
              </span>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}

function Quote({ who, children }: { who: string; children: string }) {
  return (
    <figure className="rounded-md bg-surface-2 px-3.5 py-2.5">
      <blockquote className="text-[14px] leading-[20px] text-text">“{children}”</blockquote>
      <figcaption className="mt-1 text-[12px] text-muted">{who}</figcaption>
    </figure>
  );
}

function IntroCard({ intro, viewerId, onChanged }: { intro: IntroRequest; viewerId: PersonId; onChanged: (r: IntroRequest) => void }) {
  const role: Role = intro.myRole ?? (intro.requester.id === viewerId ? 'requester' : intro.introducer?.id === viewerId ? 'introducer' : 'target');
  const [vouch, setVouch] = useState(true);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<IntroAction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requesterFirst = firstName(intro.requester.name);
  const open = intro.status === 'awaiting_introducer' || intro.status === 'awaiting_target';
  const mine = needsMe(intro, role);

  const act = async (action: IntroAction) => {
    setBusy(action);
    setError(null);
    try {
      const next = await api.respondIntro(intro.id, {
        viewer: viewerId,
        token: tokenFor(viewerId),
        action,
        ...(role === 'introducer' && action === 'approve' ? { vouch, note: note.trim() ? note.trim().slice(0, NOTE_MAX) : undefined } : {}),
      });
      onChanged({ ...next, myRole: next.myRole ?? role });
    } catch (e) {
      setError(errMessage(e, 'Could not save your answer. Try again.'));
    } finally {
      setBusy(null);
    }
  };

  const headline =
    role === 'introducer' ? <>{displayName(intro.requester.name)} wants to meet {displayName(intro.target.name)}</>
    : role === 'target' ? <>{displayName(intro.requester.name)} wants to meet you</>
    : <>You asked to meet {displayName(intro.target.name)}</>;
  const waitingOn = intro.status === 'awaiting_introducer' ? intro.introducer : intro.status === 'awaiting_target' ? intro.target : null;
  const statusLabel = mine ? 'Waiting on you' : waitingOn ? `Waiting on ${firstName(waitingOn.name)}` : STATUS_LABEL[intro.status];
  const myIncentive = role === 'introducer' ? intro.incentive.introducerUsd : role === 'target' ? intro.incentive.targetUsd : 0;
  // The engine writes these to the requester ("connected to you"); name them for everyone else,
  // and the person being introduced reads their own name as "you".
  const whyFor = (w: string) => {
    if (role === 'requester') return w;
    const named = w.replace(/\byou\b/g, requesterFirst);
    return role === 'target' && intro.target.name ? named.split(intro.target.name).join('you') : named;
  };
  const accepted = intro.status === 'accepted';
  const targetFirst = firstName(intro.target.name);

  return (
    <li className={`${cardClass} min-w-0 p-5`}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <h3 className="min-w-0 text-[16px] font-semibold leading-[22px] tracking-[-0.01em]">{headline}</h3>
        <Badge tone={STATUS_TONE[intro.status]} className="shrink-0">{statusLabel}</Badge>
      </div>
      <div className="mt-3"><PathRow intro={intro} viewerId={viewerId} /></div>

      {intro.why.length > 0 && (
        <ul className="mt-3 flex flex-col gap-0.5 text-[13px] leading-[19px] text-muted" aria-label="Why this path">
          {intro.why.slice(0, 3).map((w) => (
            <li key={w}>· {whyFor(w)}</li>
          ))}
        </ul>
      )}

      {(intro.note || intro.introducerNote) && (
        <div className="mt-3 flex flex-col gap-2">
          {intro.note && <Quote who={intro.requester.id === viewerId ? 'Your note' : `${requesterFirst}'s note`}>{intro.note}</Quote>}
          {intro.introducerNote && intro.introducer && (
            <Quote who={intro.introducer.id === viewerId ? 'Your note' : `${firstName(intro.introducer.name)}'s note`}>{intro.introducerNote}</Quote>
          )}
        </div>
      )}

      <div className="mt-4"><Timeline intro={intro} viewerId={viewerId} /></div>

      {intro.inviteCode && (
        <p className="mt-3 flex items-center gap-1.5 text-[13px] text-muted">
          <Mail size={14} aria-hidden className="shrink-0" />
          {firstName(intro.target.name)} was not on Stan Campaigns, so {intro.introducer ? firstName(intro.introducer.name) : 'the mutual'} sent an invite.
          <Link href={`/join/${encodeURIComponent(intro.inviteCode)}`} className="font-medium text-text underline underline-offset-2 hover:text-accent" prefetch={false}>
            Invite page
          </Link>
        </p>
      )}

      {intro.introducer && intro.status !== 'declined' && intro.status !== 'withdrawn' && (
        <p className="mt-3 text-[12.5px] leading-[18px] text-faint">
          {accepted
            ? role === 'requester'
              ? <>Earned: {usd(intro.incentive.introducerUsd)} for {firstName(intro.introducer.name)}, {usd(intro.incentive.targetUsd)} for {targetFirst}</>
              : <>Earned: {usd(myIncentive)} for you</>
            : role === 'requester'
              ? <>If {targetFirst} accepts: {usd(intro.incentive.introducerUsd)} for {firstName(intro.introducer.name)}, {usd(intro.incentive.targetUsd)} for {targetFirst}</>
              : <>{usd(myIncentive)} for you if {role === 'introducer' ? `${targetFirst} accepts` : 'you accept'}</>}
          {accepted ? ' (estimated)' : intro.incentive.final ? '' : ' · placeholder, not final'}
        </p>
      )}

      {open && (mine || role === 'requester') && (
        <div className="mt-4 border-t border-border pt-4">
          {role === 'introducer' && (
            <div className="mb-3 flex flex-col gap-3">
              <label className="flex cursor-pointer items-start gap-2.5 text-[14px] leading-[20px]">
                <input type="checkbox" checked={vouch} onChange={(e) => setVouch(e.target.checked)} className="mt-[3px] size-4 accent-[var(--accent)]" />
                <span>
                  <span className="font-medium">Vouch for {requesterFirst}</span>
                  <span className="text-muted">: reliable, good to work with</span>
                </span>
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="flex items-baseline justify-between text-[13px] font-medium text-muted">
                  <span>A note for {firstName(intro.target.name)} · optional</span>
                  <span className="num text-[11.5px] text-faint">{note.length}/{NOTE_MAX}</span>
                </span>
                <textarea
                  value={note}
                  maxLength={NOTE_MAX}
                  rows={2}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={`e.g. ${requesterFirst} and I worked together, you two should talk.`}
                  className={`${fieldClass} resize-none text-[14px]`}
                />
              </label>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {role === 'introducer' && (
              <>
                <Button size="sm" onClick={() => act('approve')} disabled={!!busy}>
                  {busy === 'approve' ? <Spinner size={13} label="Saving" /> : <Check size={15} aria-hidden />} Approve
                </Button>
                <Button size="sm" variant="secondary" onClick={() => act('decline')} disabled={!!busy}>
                  {busy === 'decline' && <Spinner size={13} label="Saving" />} Decline
                </Button>
              </>
            )}
            {role === 'target' && (
              <>
                <Button size="sm" onClick={() => act('accept')} disabled={!!busy}>
                  {busy === 'accept' ? <Spinner size={13} label="Saving" /> : <Check size={15} aria-hidden />} Accept
                </Button>
                <Button size="sm" variant="secondary" onClick={() => act('decline')} disabled={!!busy}>
                  {busy === 'decline' && <Spinner size={13} label="Saving" />} Decline
                </Button>
              </>
            )}
            {role === 'requester' && (
              <Button size="sm" variant="secondary" onClick={() => act('withdraw')} disabled={!!busy}>
                {busy === 'withdraw' && <Spinner size={13} label="Saving" />} Withdraw
              </Button>
            )}
          </div>
          {error && (
            <p role="alert" className="mt-3 flex items-start gap-2 text-[13px] leading-[19px] text-danger">
              <AlertIcon className="mt-[2px] shrink-0" /> {error}
            </p>
          )}
        </div>
      )}
    </li>
  );
}

function EarningsCard({ earned }: { earned: IntroInbox['earned'] }) {
  return (
    <aside className={`${cardClass} p-5`} aria-label="Intro rewards">
      <div className="flex items-center gap-2 text-[13px] font-medium text-muted">
        <Handshake size={16} strokeWidth={1.9} aria-hidden /> Intro rewards
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-3">
        <div>
          <dt className="text-[12px] text-muted">Pending</dt>
          <dd className="num text-[24px] font-semibold leading-8 tracking-[-0.02em]">{usd(earned.pendingUsd)}</dd>
        </div>
        <div>
          <dt className="text-[12px] text-muted">Earned</dt>
          <dd className="num text-[24px] font-semibold leading-8 tracking-[-0.02em]">{usd(earned.earnedUsd)}</dd>
        </div>
      </dl>
      <p className="mt-2 text-[12px] leading-[17px] text-faint">
        For making intros and accepting them.{earned.final ? '' : ' Placeholder amounts, not final.'}
      </p>
    </aside>
  );
}

function Section({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <section className="mt-8" aria-label={title}>
      <h2 className="mb-3 flex items-baseline gap-2 text-[18px] font-semibold tracking-[-0.015em]">
        {title} <span className="num text-[13px] font-normal text-faint">{count}</span>
      </h2>
      {children}
    </section>
  );
}

/* ---------- page ---------- */

export function IntrosFallback() {
  return (
    <AppShell active="intros" title="Intros">
      <div className={pageClass} aria-busy aria-label="Loading intros">
        <Skeleton className="h-12 w-1/2 max-w-[360px]" />
        <Skeleton className="mt-4 h-5 w-full max-w-[520px]" />
        <Skeleton className="mt-10 h-40 w-full rounded-[16px]" />
      </div>
    </AppShell>
  );
}

type Load = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; inbox: IntroInbox; forKey: string };

const DEMO_FIRST = ['Maya', 'Mateo', 'Omar', 'Priya', 'Daniel', 'Sofia', 'Lena', 'Zoe'];

/** Try each side of an intro: act as a demo persona (seed personas need no key), then come back to "Me". */
function DemoActAs({ viewer }: { viewer: ReturnType<typeof useViewer> }) {
  const { uploaders, viewerId, myId, setViewer } = viewer;
  const demo = DEMO_FIRST.map((f) => uploaders.find((u) => u.isSeed && u.name.split(/\s+/)[0] === f)).filter((u): u is NonNullable<typeof u> => !!u);
  if (!demo.length) return null;
  const acting = demo.find((u) => u.id === viewerId && u.id !== myId);
  const maya = demo.find((u) => u.name.startsWith('Maya'));
  const omar = demo.find((u) => u.name.startsWith('Omar'));
  return (
    <div className="mb-6 rounded-[16px] border border-dashed border-border-strong bg-surface-2/50 p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-[13px] font-semibold">{acting ? `Demo: acting as ${acting.name.split(/\s+/)[0]}` : 'Try each side:'}</span>
        {myId && (
          <button type="button" onClick={() => setViewer(myId)} aria-pressed={viewerId === myId}
            className={cn('h-8 rounded-full px-3 text-[13px] font-medium', viewerId === myId ? 'bg-text text-bg' : 'bg-surface hover:bg-surface-3')}>Me</button>
        )}
        {demo.map((u) => (
          <button key={u.id} type="button" onClick={() => setViewer(u.id)} aria-pressed={viewerId === u.id}
            className={cn('h-8 rounded-full px-3 text-[13px] font-medium', viewerId === u.id ? 'bg-accent text-white' : 'bg-surface hover:bg-surface-3')}>
            {u.name.split(/\s+/)[0]}
          </button>
        ))}
      </div>
      <p className="mt-2 text-[12px] leading-[1.5] text-muted">
        Demo: as Maya,{' '}
        {maya && omar ? <a className="text-accent underline-offset-2 hover:underline" href={`/explore?viewer=${encodeURIComponent(maya.id)}&focus=${encodeURIComponent(omar.id)}`}>ask Omar for an intro</a> : 'ask Omar for an intro'}
        {' '}via Mateo → switch to Mateo, approve and vouch → switch to Omar, accept.
      </p>
    </div>
  );
}

export function IntrosPage() {
  const viewer = useViewer();
  const { viewerId, viewerName, status } = viewer;
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);

  const key = status === 'ready' && viewerId ? viewerId : null;
  useEffect(() => {
    if (!key) return;
    let alive = true;
    api.intros(key, tokenFor(key))
      .then((inbox) => { if (alive) setLoad({ state: 'ready', inbox, forKey: key }); })
      .catch((e: unknown) => { if (alive) setLoad({ state: 'error', message: errMessage(e, 'Could not load your intros.') }); });
    return () => { alive = false; };
  }, [key, attempt]);

  const failed = status === 'error' ? viewer.error : load.state === 'error' ? load.message : null;
  const ready = load.state === 'ready' && load.forKey === key && viewerId ? load.inbox : null;
  const retry = () => { setLoad({ state: 'loading' }); if (status === 'error') viewer.retry(); else setAttempt((n) => n + 1); };

  // Swap the changed request in place, then refresh the counts quietly.
  const changed = (r: IntroRequest) => {
    if (key && r.requester.id === key) rememberIntro(key, r);
    setLoad((l) => {
      if (l.state !== 'ready') return l;
      const swap = (list: IntroRequest[]) => list.map((x) => (x.id === r.id ? { ...r, myRole: x.myRole ?? r.myRole } : x));
      return { ...l, inbox: { ...l.inbox, outgoing: swap(l.inbox.outgoing), toApprove: swap(l.inbox.toApprove), incoming: swap(l.inbox.incoming) } };
    });
    if (key) api.intros(key, tokenFor(key)).then((inbox) => setLoad({ state: 'ready', inbox, forKey: key })).catch(() => {});
  };

  const withRole = (list: IntroRequest[], role: Role) => list.map((r) => ({ ...r, myRole: r.myRole ?? role }));
  const theirs = ready ? [...withRole(ready.toApprove, 'introducer'), ...withRole(ready.incoming, 'target')] : [];
  const waiting = theirs.filter((r) => needsMe(r, r.myRole!));
  const earlier = theirs.filter((r) => !needsMe(r, r.myRole!));
  const sent = ready ? withRole(ready.outgoing, 'requester') : [];

  const list = (items: IntroRequest[]) => (
    <ul className="grid grid-cols-1 gap-3">
      {items.map((r) => <IntroCard key={`${r.id}|${r.status}`} intro={r} viewerId={viewerId!} onChanged={changed} />)}
    </ul>
  );

  return (
    <AppShell active="intros" title="Intros">
      <div className={pageClass}>
        <DemoActAs viewer={viewer} />
        <PageHeader
          title="Intros"
          sub={<>Warm intros through people you both know. The mutual approves first, then the other person decides.{viewerName ? ` Shown for ${viewerName}.` : ''}</>}
          action={<ButtonLink href={viewerId ? `/ask?viewer=${encodeURIComponent(viewerId)}` : '/ask'} variant="secondary">Find someone to meet</ButtonLink>}
        />

        {failed ? (
          <div role="alert" className="mt-8">
            <EmptyState icon={<AlertIcon size={20} />} title="Intros did not load" actions={<Button variant="secondary" size="sm" onClick={retry}>Try again</Button>}>
              {failed}
            </EmptyState>
          </div>
        ) : status === 'empty' ? (
          <EmptyState className="mt-6" icon={<Inbox />} title="No webs yet" actions={<ButtonLink href="/upload" size="sm">Build your web</ButtonLink>}>
            Add your data to ask for intros.
          </EmptyState>
        ) : !ready ? (
          <div className="mt-8 grid gap-3" aria-busy aria-label="Loading intros">
            {[0, 1].map((i) => <Skeleton key={i} className="h-40 w-full rounded-[16px]" />)}
          </div>
        ) : (
          <div className="mt-2 grid items-start gap-x-6 lg:grid-cols-[minmax(0,1fr)_280px]">
            <div className="min-w-0">
              <Section title="Waiting on you" count={waiting.length}>
                {waiting.length ? list(waiting) : <p className="text-[14px] text-muted">Nothing needs your answer right now.</p>}
              </Section>
              <Section title="Sent" count={sent.length}>
                {sent.length ? list(sent) : (
                  <EmptyState
                    icon={<Send />}
                    title="No requests yet"
                    actions={<ButtonLink href={viewerId ? `/ask?viewer=${encodeURIComponent(viewerId)}` : '/ask'} size="sm">Ask Stan who to meet</ButtonLink>}
                  >
                    Find someone in Ask Stan or People to meet, then tap “Ask for an intro”.
                  </EmptyState>
                )}
              </Section>
              {earlier.length > 0 && (
                <Section title="Other intros" count={earlier.length}>{list(earlier)}</Section>
              )}
            </div>
            <div className="mt-8 lg:sticky lg:top-4">
              <EarningsCard earned={ready.earned} />
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
