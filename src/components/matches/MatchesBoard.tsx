'use client';

import { useEffect, useRef, useState } from 'react';
import { api, type PersonMatch, type SharedKind } from '@/lib/api-client';
import { AppShell } from '@/components/shell';
import { Badge, Button, ButtonLink, EmptyState, PillButton, Spinner } from '@/components/ui';
import { AlertIcon, InstagramIcon, LinkedInIcon } from '@/components/ui/icons';
import {
  CopyButton, Meter, Monogram, PageHeader, PathChain, Pill, Skeleton, UsersIcon, WebIcon,
  cardClass, fieldClass, pageClass, pct, roleLine,
} from '@/components/campaigns/bits';
import { Modal } from '@/components/campaigns/Modal';
import { useViewer } from '@/components/campaigns/useViewer';
import { CreditBadge } from '@/components/credit/CreditBadge';
import { ArchetypePill } from '@/components/personality/Personality';
import { AskIntroDialog } from '@/components/intros/AskIntroDialog';
import { VouchedBy } from '@/components/intros/Vouches';
import { IntroStateLink } from '@/components/intros/IntroState';
import { useIntroWith } from '@/components/intros/useOutgoingIntros';
import { firstName as shownFirst } from '@/components/intros/shared';
import type { PersonId } from '@/lib/types';
import { cn } from '@/components/ui/cn';
import { AskReviewButton, CircleSection, MeetSection, ReviewsToGive, WantToMeetButton, useMeetList, useReviewRequests } from './PeopleSections';
import { MatchPrefsButton, PrefHits } from './MatchPrefsButton';

export const KIND_LABELS: Record<SharedKind, string> = {
  school: 'School', company: 'Company', past_company: 'Past company', degree: 'Degree', field: 'Field',
  topic: 'Instagram topic', follows: 'Both follow', niche: 'Niche',
};
const FILTERS: SharedKind[] = ['school', 'company', 'past_company', 'degree', 'niche', 'topic', 'follows', 'field'];

/* ---------- pieces ---------- */

function Platforms({ platforms }: { platforms: PersonMatch['platforms'] }) {
  return (
    <>
      {platforms.includes('linkedin') && (
        <Badge tone="outline" className="h-5 gap-1 px-2 text-[11px]"><LinkedInIcon size={12} className="text-l-linkedin" />LinkedIn</Badge>
      )}
      {platforms.includes('instagram') && (
        <Badge tone="outline" className="h-5 gap-1 px-2 text-[11px]"><InstagramIcon size={12} className="text-l-ig-followers" />Instagram</Badge>
      )}
    </>
  );
}

type Draft = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; text: string };

function IntroDialog({ match, viewerId, onClose }: { match: PersonMatch; viewerId: PersonId; onClose: () => void }) {
  const [draft, setDraft] = useState<Draft>({ state: 'loading' });
  const [text, setText] = useState('');
  const area = useRef<HTMLTextAreaElement>(null);
  const via = match.via;
  const to = via ?? match.person;

  useEffect(() => {
    let alive = true;
    api.draft({ viewer: viewerId, target: match.person.id, introducer: via?.id, kind: via ? 'intro_request' : 'direct' })
      .then((r) => { if (alive) { setDraft({ state: 'ready', text: r.text }); setText(r.text); } })
      .catch((err: unknown) => { if (alive) setDraft({ state: 'error', message: err instanceof Error ? err.message : 'Could not write the message.' }); });
    return () => { alive = false; };
  }, [viewerId, match.person.id, via]);

  return (
    <Modal
      title={via ? <>Ask {shownFirst(via.name)} for an intro</> : <>Say hello to {shownFirst(match.person.name)}</>}
      subtitle={<>Edit it, copy it, and send it wherever you already talk. Stan Campaigns never sends messages for you.</>}
      onClose={onClose}
      wide
      footer={draft.state === 'ready' ? (
        <>
          <Button variant="secondary" onClick={() => setText(draft.text)} disabled={text === draft.text}>Reset</Button>
          <CopyButton text={text} label="Copy message" onFallback={() => area.current?.select()} />
        </>
      ) : undefined}
    >
      <div className="flex items-center gap-3 rounded-[12px] bg-surface-2 px-3.5 py-3">
        <Monogram name={to.name} person={to} size={32} tone={via ? 'solid' : 'soft'} />
        <div className="min-w-0 text-[13px] leading-[18px]">
          <div className="truncate font-medium text-text">To {to.name}</div>
          <div className="truncate text-muted">{via ? `Your mutual friend with ${match.person.name}` : roleLine(match.person) ?? 'Direct message'}</div>
        </div>
      </div>
      {draft.state === 'loading' && <p className="mt-6 flex items-center gap-2 text-[14px] text-muted"><Spinner size={14} /> Writing the message</p>}
      {draft.state === 'error' && <p role="alert" className="mt-6 flex items-start gap-2 text-[14px] text-danger"><AlertIcon className="mt-[3px] shrink-0" />{draft.message}</p>}
      {draft.state === 'ready' && (
        <>
          <label htmlFor="match-draft" className="mt-5 block text-[13px] font-medium leading-[18px]">Your message</label>
          <textarea
            id="match-draft"
            ref={area}
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={12}
            className={`${fieldClass} mt-1.5 resize-y`}
          />
        </>
      )}
    </Modal>
  );
}

function MatchCard({ match, viewerId, rank, meetStatus, onMeetChange }: { match: PersonMatch; viewerId: PersonId; rank: number; meetStatus?: 'pending' | 'accepted' | 'declined'; onMeetChange: () => void }) {
  const [intro, setIntro] = useState(false);
  const [asking, setAsking] = useState(false);
  const canAsk = match.hop !== null && match.hop >= 1;
  const introState = useIntroWith(canAsk ? viewerId : null, match.person.id);
  const role = roleLine(match.person);
  const exploreHref = `/explore?viewer=${encodeURIComponent(viewerId)}&focus=${encodeURIComponent(match.person.id)}`;
  return (
    <li className={`${cardClass} min-w-0 p-5 sm:p-6`}>
      <div className="flex items-start gap-3.5">
        <Monogram name={match.person.name} person={match.person} size={44} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><h3 className="text-[17px] font-semibold leading-[24px] tracking-[-0.01em]">{match.person.name}</h3><span className="font-mono text-[12px] text-accent sm:hidden">{pct(match.score)} match</span>{match.person.isUploader && <CreditBadge subject={match.person.id} viewer={viewerId} />}<ArchetypePill person={match.person.id} /></div>
          {role && <p className="line-clamp-2 text-[14px] leading-[20px] text-muted">{role}</p>}
          {match.location && <p className="text-[12.5px] text-muted">{match.location}{match.sameCity ? ' · Near you' : ''}</p>}
          <PrefHits hits={match.prefHits} className="mt-1" />
          <div className="mt-2 flex flex-wrap gap-1.5"><Platforms platforms={match.platforms} /></div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5 max-sm:hidden">
          <span className="font-mono text-[11px] text-faint">#{rank}</span>
          <Meter value={match.score} label={`Match strength ${pct(match.score)} out of 100`} />
        </div>
      </div>

      <ul className="mt-4 flex flex-wrap gap-1.5" aria-label="What you share">
        {match.shared.map((t) => (
          <li key={`${t.kind}|${t.label}`}>
            <Pill className="max-w-full" title={t.inferred ? 'Guessed from their job, not their own education' : undefined}><span className="text-muted">{t.inferred ? `${KIND_LABELS[t.kind]} (likely)` : KIND_LABELS[t.kind]}</span><span className="truncate font-medium">{t.label}</span></Pill>
          </li>
        ))}
      </ul>

      <p className="mt-4 text-[14px] leading-[21px] text-muted">{match.reason}</p>
      {match.path && match.via && <div className="mt-3"><PathChain path={match.path} /></div>}
      {match.person.isUploader && <VouchedBy person={match.person.id} personName={match.person.name} viewerId={viewerId} canVouch={match.hop === 1} className="mt-3" />}

      <div className="mt-5 flex flex-col gap-2 border-t border-border pt-4 sm:flex-row sm:flex-wrap sm:items-center">
        {match.person.isUploader && <WantToMeetButton viewerId={viewerId} person={match.person} status={meetStatus} onChange={onMeetChange} />}
        {match.via?.isUploader && match.person.isUploader && <AskReviewButton viewerId={viewerId} introducer={match.via} about={match.person} />}
        {canAsk && (introState
          ? <IntroStateLink state={introState} viewerId={viewerId} />
          : <Button onClick={() => setAsking(true)}>{match.via ? `Ask ${shownFirst(match.via.name)} for an intro` : 'Ask for an intro'}</Button>)}
        <Button variant={canAsk ? 'secondary' : 'primary'} onClick={() => setIntro(true)}>{match.via ? `Draft a note to ${shownFirst(match.via.name)}` : 'Draft a message'}</Button>
        <ButtonLink href={exploreHref} variant="ghost" prefetch={false} className="sm:ml-auto"><WebIcon /> See in web</ButtonLink>
      </div>
      {intro && <IntroDialog match={match} viewerId={viewerId} onClose={() => setIntro(false)} />}
      {asking && <AskIntroDialog viewerId={viewerId} target={match.person} via={match.via ?? null} onClose={() => setAsking(false)} />}
    </li>
  );
}

/** Small on/off switch with its label. */
function Switch({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: string }) {
  return (
    <label className="inline-flex min-h-10 cursor-pointer select-none items-center gap-2.5 self-start text-[14px] text-text">
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span
        aria-hidden
        className="relative h-[22px] w-[38px] shrink-0 rounded-full bg-surface-3 transition-colors duration-150 peer-checked:bg-primary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent"
      >
        <span className={`absolute left-[3px] top-[3px] size-4 rounded-full bg-surface shadow-[0_1px_2px_rgba(0,0,0,.2)] transition-transform duration-150 ${checked ? 'translate-x-4' : ''}`} />
      </span>
      {children}
    </label>
  );
}

/* ---------- page ---------- */

export function MatchesFallback() {
  return (
    <AppShell active="matches" title="People to meet">
      <div className={pageClass} aria-busy aria-label="Loading matches">
        <Skeleton className="h-12 w-2/3 max-w-[480px]" />
        <Skeleton className="mt-4 h-5 w-full max-w-[560px]" />
        <Skeleton className="mt-10 h-48 w-full rounded-[16px]" />
      </div>
    </AppShell>
  );
}

type Load =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ready'; items: PersonMatch[]; forKey: string };

export function MatchesBoard() {
  const viewer = useViewer();
  const { viewerId, viewerName, status } = viewer;
  const [kind, setKind] = useState<SharedKind | null>(null);
  const [reachableOnly, setReachableOnly] = useState(false);
  const [mode, setMode] = useState<'online' | 'local'>('online');
  const [tab, setTab] = useState<'circle' | 'matches' | 'meet' | 'reviews'>('matches');
  const meet = useMeetList(status === 'ready' ? viewerId : null);
  const reviews = useReviewRequests(status === 'ready' ? viewerId : null);
  const meetStatus = new Map((meet.data?.wanted ?? []).map((w) => [w.person.id, w.status] as const));
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);

  const key = status === 'ready' && viewerId ? `${viewerId}|${kind ?? ''}|${reachableOnly ? 1 : 0}|${mode}` : null;
  useEffect(() => {
    if (key === null || !viewerId) return;
    let alive = true;
    api.matches(viewerId, { kind: kind ?? undefined, reachableOnly, mode, limit: 30 })
      .then((items) => { if (alive) setLoad({ state: 'ready', items, forKey: key }); })
      .catch((err: unknown) => { if (alive) setLoad({ state: 'error', message: err instanceof Error ? err.message : 'Could not load matches.' }); });
    return () => { alive = false; };
  }, [key, viewerId, kind, reachableOnly, mode, attempt]);

  const failed = status === 'error' ? viewer.error : load.state === 'error' ? load.message : null;
  const stale = load.state === 'ready' && key !== null && load.forKey !== key;
  const retry = () => { setLoad({ state: 'loading' }); if (status === 'error') viewer.retry(); else setAttempt((n) => n + 1); };

  return (
    <AppShell active="matches" title="People to meet">
      <div className={pageClass}>
        <PageHeader
          title="People you should meet"
          sub={<>Your verified circle, the people we think you’d click with, and who you want to meet.{viewerName ? ` Shown for ${viewerName}.` : ''}</>}
        />

        {status === 'ready' && viewerId && (
          <div role="tablist" aria-label="People" className="mt-6 flex gap-1 overflow-x-auto border-b border-border">
            {([
              ['circle', 'Your circle', null],
              ['matches', 'Matches for you', null],
              ['meet', 'Want to meet', meet.data ? meet.data.incoming.length || null : null],
              ['reviews', 'Reviews to give', reviews.data ? reviews.data.incoming.length || null : null],
            ] as const).map(([id, label, n]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                className={cn('relative -mb-px flex h-11 shrink-0 items-center gap-1.5 px-3 text-[14px] font-medium', tab === id ? 'text-text' : 'text-muted hover:text-text')}>
                {label}
                {n ? <span className="grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1.5 text-[11px] font-semibold text-white">{n}</span> : null}
                {tab === id && <span aria-hidden className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-text" />}
              </button>
            ))}
          </div>
        )}
        {status === 'ready' && viewerId && tab === 'circle' && <div className="mt-6"><CircleSection viewerId={viewerId} /></div>}
        {status === 'ready' && viewerId && tab === 'meet' && <div className="mt-6"><MeetSection viewerId={viewerId} list={meet.data} onChange={meet.reload} /></div>}
        {status === 'ready' && viewerId && tab === 'reviews' && <div className="mt-6"><ReviewsToGive viewerId={viewerId} data={reviews.data} onDone={reviews.reload} /></div>}
        {(tab === 'matches' || status !== 'ready') && (<>

        <div className="mt-6 flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex w-fit rounded-full bg-surface-2 p-1" role="radiogroup" aria-label="Where to match">
            {([['online', 'Online'], ['local', 'Near me']] as const).map(([id, label]) => (
              <button key={id} type="button" role="radio" aria-checked={mode === id} onClick={() => setMode(id)}
                className={cn('h-9 rounded-full px-4 text-[14px] font-medium transition-colors', mode === id ? 'bg-surface text-text shadow-sm' : 'text-muted hover:text-text')}>{label}</button>
            ))}
          </div>
          {viewerId && <MatchPrefsButton viewerId={viewerId} onSaved={() => { setLoad({ state: 'loading' }); setAttempt((n) => n + 1); }} />}
          </div>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0" role="group" aria-label="Filter by what you share">
            <PillButton size="sm" selected={kind === null} onClick={() => setKind(null)}>Anything</PillButton>
            {FILTERS.map((k) => (
              <PillButton key={k} size="sm" selected={kind === k} onClick={() => setKind(kind === k ? null : k)}>{KIND_LABELS[k]}</PillButton>
            ))}
          </div>
          <Switch checked={reachableOnly} onChange={setReachableOnly}>Only people reachable through a friend</Switch>
        </div>

        {status === 'empty' && (
          <div className="mt-6">
            <EmptyState
              icon={<UsersIcon size={20} />}
              title="No webs yet"
              actions={<ButtonLink href="/upload" size="sm">Build your web</ButtonLink>}
            >
              No one has added a web yet. Add yours to see who you should meet.
            </EmptyState>
          </div>
        )}

        <section aria-label="Your matches" aria-busy={load.state === 'loading' || stale} className="@container mt-6">
          {failed ? (
            <div role="alert">
              <EmptyState
                icon={<AlertIcon size={20} />}
                title="Matches did not load"
                actions={<Button variant="secondary" size="sm" onClick={retry}>Try again</Button>}
              >
                {failed}
              </EmptyState>
            </div>
          ) : status === 'empty' ? null : load.state !== 'ready' || !viewerId ? (
            <ul className="grid gap-4 @4xl:grid-cols-2" aria-label="Loading matches">
              {[0, 1, 2, 3].map((i) => (
                <li key={i} className={`${cardClass} p-6`}>
                  <div className="flex items-center gap-3"><Skeleton className="size-11 rounded-full" /><Skeleton className="h-5 w-1/3" /></div>
                  <Skeleton className="mt-5 h-7 w-2/3" /><Skeleton className="mt-4 h-12 w-full" />
                </li>
              ))}
            </ul>
          ) : load.items.length === 0 ? (
            <EmptyState
              icon={<UsersIcon size={20} />}
              title={mode === 'local' ? 'No one near you yet' : `No matches ${kind || reachableOnly ? 'for this filter' : 'yet'}`}
              actions={
                <div className="flex flex-wrap justify-center gap-2">
                  <ButtonLink href="/upload" size="sm">Grow your web</ButtonLink>
                  {(kind || reachableOnly) && <Button variant="secondary" size="sm" onClick={() => { setKind(null); setReachableOnly(false); }}>Clear filters</Button>}
                </div>
              }
            >
              Matches come only from things you both really share. Add your LinkedIn or Instagram export, or ask a friend to add theirs.
            </EmptyState>
          ) : (
            <ol className={`grid grid-cols-1 items-start gap-4 transition-opacity duration-150 @4xl:grid-cols-2 ${stale ? 'opacity-50' : ''}`}>
              {load.items.map((m, i) => <MatchCard key={`${load.forKey}|${m.person.id}`} match={m} viewerId={viewerId} rank={i + 1} meetStatus={meetStatus.get(m.person.id)} onMeetChange={meet.reload} />)}
            </ol>
          )}
        </section>
        </>)}
      </div>
    </AppShell>
  );
}
