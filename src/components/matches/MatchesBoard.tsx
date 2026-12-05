'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { api, type PersonMatch, type SharedKind } from '@/lib/api-client';
import { Button, ButtonLink } from '@/components/ui/Button';
import { ToggleChip } from '@/components/ui/Chip';
import { Spinner } from '@/components/ui/Spinner';
import { AlertIcon, ChevronDownIcon, InstagramIcon, LinkedInIcon } from '@/components/ui/icons';
import { CopyButton, Meter, Skeleton, firstName, pct, roleLine } from '@/components/campaigns/bits';
import { Modal } from '@/components/campaigns/Modal';
import { useViewer, type ViewerState } from '@/components/campaigns/useViewer';
import type { PathResult, PersonId } from '@/lib/types';

export const KIND_LABELS: Record<SharedKind, string> = {
  school: 'School', company: 'Company', past_company: 'Past company', degree: 'Degree', field: 'Field',
  topic: 'Instagram topic', follows: 'Both follow', niche: 'Niche',
};
const FILTERS: SharedKind[] = ['school', 'company', 'past_company', 'degree', 'niche', 'topic', 'follows', 'field'];

/* ---------- nav ---------- */

function MatchesNav({ viewer }: { viewer: ViewerState }) {
  const { uploaders, viewerId, myId, setViewer, withViewer } = viewer;
  return (
    <header className="sticky top-0 z-30 h-14 border-b border-border bg-bg">
      <nav aria-label="Main" className="mx-auto flex h-full max-w-[1280px] items-center justify-between gap-3 px-4 md:px-6 lg:px-[72px]">
        <div className="flex min-w-0 items-center gap-4 sm:gap-6">
          <Link href="/" className="font-display text-[22px] leading-none" aria-label="Weft, home">Weft</Link>
          <Link href={withViewer('/matches')} className="text-[13px] text-text">Matches</Link>
          <Link href={withViewer('/explore')} className="text-[13px] text-muted hover:text-text">Web</Link>
        </div>
        {uploaders.length > 0 && viewerId && (
          <label className="relative flex min-w-0 items-center gap-2 text-[13px] text-muted">
            <span className="hidden shrink-0 sm:inline">View as</span>
            <span className="relative min-w-0">
              <select
                aria-label="View matches as"
                value={viewerId}
                onChange={(e) => setViewer(e.target.value)}
                className="h-9 w-full max-w-[150px] cursor-pointer appearance-none truncate rounded-full border border-border bg-surface pl-3 pr-8 text-[13px] text-text sm:max-w-[220px]"
              >
                {uploaders.map((u) => (
                  <option key={u.id} value={u.id}>{u.name}{u.id === myId ? ' (you)' : u.isSeed ? ' · demo' : ''}</option>
                ))}
              </select>
              <ChevronDownIcon className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted" />
            </span>
          </label>
        )}
      </nav>
    </header>
  );
}

/* ---------- pieces ---------- */

/** You -> friend(s) -> them, as a plain list that wraps on phones. */
function FriendChain({ path }: { path: PathResult }) {
  return (
    <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] leading-[18px]" aria-label="How you are linked">
      {path.people.map((p, i) => (
        <li key={p.id} className="flex items-center gap-2">
          {i > 0 && <span aria-hidden className="text-muted">→</span>}
          <span className={i === 0 ? 'text-muted' : 'font-medium'}>{i === 0 ? 'You' : p.name}</span>
          {i > 0 && <span className="text-muted">({path.steps[i - 1]?.label})</span>}
        </li>
      ))}
    </ol>
  );
}

function Platforms({ platforms }: { platforms: PersonMatch['platforms'] }) {
  return (
    <span className="flex items-center gap-1.5 text-muted">
      {platforms.includes('linkedin') && <LinkedInIcon aria-label="On LinkedIn" />}
      {platforms.includes('instagram') && <InstagramIcon aria-label="On Instagram" />}
    </span>
  );
}

type Draft = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; text: string };

function IntroDialog({ match, viewerId, onClose }: { match: PersonMatch; viewerId: PersonId; onClose: () => void }) {
  const [draft, setDraft] = useState<Draft>({ state: 'loading' });
  const [text, setText] = useState('');
  const area = useRef<HTMLTextAreaElement>(null);
  const via = match.via;

  useEffect(() => {
    let alive = true;
    api.draft({ viewer: viewerId, target: match.person.id, introducer: via?.id, kind: via ? 'intro_request' : 'direct' })
      .then((r) => { if (alive) { setDraft({ state: 'ready', text: r.text }); setText(r.text); } })
      .catch((err: unknown) => { if (alive) setDraft({ state: 'error', message: err instanceof Error ? err.message : 'Could not write the message.' }); });
    return () => { alive = false; };
  }, [viewerId, match.person.id, via]);

  return (
    <Modal
      title={via ? <>Ask {firstName(via.name)} for an intro</> : <>Say hello to {firstName(match.person.name)}</>}
      subtitle={<>Edit it, copy it, and send it wherever you already talk. Weft never sends messages for you.</>}
      onClose={onClose}
      wide
    >
      {draft.state === 'loading' && <p className="flex items-center gap-2 text-muted"><Spinner size={14} /> Writing the message</p>}
      {draft.state === 'error' && <p role="alert" className="flex items-start gap-2 text-danger"><AlertIcon className="mt-[3px] shrink-0" />{draft.message}</p>}
      {draft.state === 'ready' && (
        <>
          <label htmlFor="match-draft" className="label-caps">{via ? `Your message to ${via.name}` : `Your message to ${match.person.name}`}</label>
          <textarea
            id="match-draft"
            ref={area}
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={12}
            className="mt-2 w-full resize-y rounded-[6px] border border-border bg-surface-2 p-3 text-[15px] leading-[22px] text-text"
          />
          <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button variant="ghost" onClick={() => setText(draft.text)} disabled={text === draft.text}>Reset</Button>
            <CopyButton text={text} label="Copy message" onFallback={() => area.current?.select()} />
          </div>
        </>
      )}
    </Modal>
  );
}

function MatchCard({ match, viewerId, rank }: { match: PersonMatch; viewerId: PersonId; rank: number }) {
  const [intro, setIntro] = useState(false);
  const role = roleLine(match.person);
  const exploreHref = `/explore?viewer=${encodeURIComponent(viewerId)}&focus=${encodeURIComponent(match.person.id)}`;
  return (
    <li className="panel p-5 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="num text-[13px] text-muted">{String(rank).padStart(2, '0')}</span>
            <h3 className="text-[17px] font-medium leading-[26px]">{match.person.name}</h3>
            <Platforms platforms={match.platforms} />
          </div>
          {role && <p className="text-muted">{role}</p>}
        </div>
        <div className="shrink-0 text-right">
          <div className="label-caps mb-2">Match</div>
          <Meter value={match.score} label={`Match strength ${pct(match.score)} out of 100`} />
        </div>
      </div>

      <ul className="mt-4 flex flex-wrap gap-2" aria-label="What you share">
        {match.shared.map((t) => (
          <li key={`${t.kind}|${t.label}`} className="inline-flex h-7 items-center gap-1.5 rounded-[6px] border border-border px-2.5 text-[12px] leading-none">
            <span className="text-muted">{KIND_LABELS[t.kind]}</span>
            <span>{t.label}</span>
          </li>
        ))}
      </ul>

      <p className="mt-4 text-[15px] leading-[22px]">{match.reason}</p>
      {match.path && match.via && <div className="mt-3 rounded-[6px] border border-border bg-bg p-3"><FriendChain path={match.path} /></div>}

      <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <Button onClick={() => setIntro(true)}>{match.via ? `Ask ${firstName(match.via.name)} for an intro` : 'Ask for an intro'}</Button>
        <ButtonLink href={exploreHref} variant="quiet" prefetch={false} className="sm:ml-auto">See in web</ButtonLink>
      </div>
      {intro && <IntroDialog match={match} viewerId={viewerId} onClose={() => setIntro(false)} />}
    </li>
  );
}

/* ---------- page ---------- */

export function MatchesFallback() {
  return (
    <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 pt-10 md:px-6 lg:px-[72px]" aria-busy aria-label="Loading matches">
      <Skeleton className="h-10 w-2/3" />
      <Skeleton className="mt-6 h-40 w-full" />
    </main>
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
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);

  const key = status === 'ready' && viewerId ? `${viewerId}|${kind ?? ''}|${reachableOnly ? 1 : 0}` : null;
  useEffect(() => {
    if (key === null || !viewerId) return;
    let alive = true;
    api.matches(viewerId, { kind: kind ?? undefined, reachableOnly, limit: 30 })
      .then((items) => { if (alive) setLoad({ state: 'ready', items, forKey: key }); })
      .catch((err: unknown) => { if (alive) setLoad({ state: 'error', message: err instanceof Error ? err.message : 'Could not load matches.' }); });
    return () => { alive = false; };
  }, [key, viewerId, kind, reachableOnly, attempt]);

  const failed = status === 'error' ? viewer.error : load.state === 'error' ? load.message : null;
  const stale = load.state === 'ready' && key !== null && load.forKey !== key;
  const retry = () => { setLoad({ state: 'loading' }); if (status === 'error') viewer.retry(); else setAttempt((n) => n + 1); };

  return (
    <>
      <MatchesNav viewer={viewer} />
      <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 pb-16 pt-10 md:px-6 md:pb-[72px] md:pt-16 lg:px-[72px]">
        <header>
          <p className="num text-[12px] tracking-[0.08em] text-muted">MATCHES</p>
          <h1 className="font-display mt-4 text-[40px] leading-[44px] md:text-[56px] md:leading-[60px]">People you should meet</h1>
          <p className="mt-4 max-w-[600px] text-[17px] leading-[26px] text-muted">
            People who share your school, work, interests or the accounts you follow, across LinkedIn and Instagram.
            {viewerName ? ` Shown for ${viewerName}.` : ''}
          </p>
        </header>

        <div className="mt-8 flex flex-col gap-4">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by what you share">
            <ToggleChip selected={kind === null} onClick={() => setKind(null)}>Anything</ToggleChip>
            {FILTERS.map((k) => (
              <ToggleChip key={k} selected={kind === k} onClick={() => setKind(kind === k ? null : k)}>{KIND_LABELS[k]}</ToggleChip>
            ))}
          </div>
          <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 self-start text-[13px]">
            <input type="checkbox" checked={reachableOnly} onChange={(e) => setReachableOnly(e.target.checked)} className="size-4 accent-[var(--accent)]" />
            Only people reachable through a friend
          </label>
        </div>

        {status === 'empty' && (
          <div className="panel mt-8 flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-muted">No one has added a web yet. Add yours to see who you should meet.</p>
            <ButtonLink href="/upload" size="sm" className="shrink-0">Build your web</ButtonLink>
          </div>
        )}

        <section aria-label="Your matches" aria-busy={load.state === 'loading' || stale} className="mt-8">
          {failed ? (
            <div role="alert" className="panel flex flex-col items-start gap-4 p-6">
              <p className="flex items-start gap-2 text-danger"><AlertIcon className="mt-[3px] shrink-0" />{failed}</p>
              <Button variant="ghost" size="sm" onClick={retry}>Try again</Button>
            </div>
          ) : status === 'empty' ? null : load.state !== 'ready' || !viewerId ? (
            <ul className="flex flex-col gap-4" aria-label="Loading matches">
              {[0, 1, 2].map((i) => <li key={i} className="panel p-6"><Skeleton className="h-5 w-1/3" /><Skeleton className="mt-4 h-16 w-full" /></li>)}
            </ul>
          ) : load.items.length === 0 ? (
            <div className="panel p-6">
              <h2 className="text-[17px] font-medium leading-[26px]">No matches {kind || reachableOnly ? 'for this filter' : 'yet'}.</h2>
              <p className="mt-2 max-w-[520px] text-muted">
                Matches come only from things you both really share. Add your LinkedIn or Instagram export, or ask a friend to add theirs.
              </p>
              <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                <ButtonLink href="/upload" size="sm">Grow your web</ButtonLink>
                {(kind || reachableOnly) && <Button variant="ghost" size="sm" onClick={() => { setKind(null); setReachableOnly(false); }}>Clear filters</Button>}
              </div>
            </div>
          ) : (
            <ol className={`flex flex-col gap-4 transition-opacity duration-[160ms] ${stale ? 'opacity-50' : ''}`}>
              {load.items.map((m, i) => <MatchCard key={`${load.forKey}|${m.person.id}`} match={m} viewerId={viewerId} rank={i + 1} />)}
            </ol>
          )}
        </section>
      </main>
    </>
  );
}
