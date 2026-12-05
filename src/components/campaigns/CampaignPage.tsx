'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { api, type Campaign, type CampaignDetail, type CampaignMatch, type CampaignScript } from '@/lib/api-client';
import { AppShell } from '@/components/shell';
import { Button, ButtonLink, EmptyState, Spinner } from '@/components/ui';
import { AlertIcon, ArrowLeftIcon } from '@/components/ui/icons';
import type { PersonId } from '@/lib/types';
import {
  CopyButton, Meter, Monogram, NicheChip, PathChain, Reasons, ScriptIcon, Skeleton, SmallLabel, SparkIcon, Stat, UsersIcon, WebIcon,
  cardClass, fieldClass, firstName, pageClass, pct, roleLine,
} from './bits';
import { Cover } from './Cover';
import { groupLabel, groupOf, money } from './discoverData';
import { Modal } from './Modal';
import { CampaignTrends } from './trending';
import { useViewer } from './useViewer';
import { TeamCard } from './TeamCard';
import { CreditBadge } from '@/components/credit/CreditBadge';

/* ---------- intro draft ---------- */

function IntroDialog({ match, campaign, onClose }: { match: CampaignMatch; campaign: Campaign; onClose: () => void }) {
  const [text, setText] = useState(match.introDraft);
  const area = useRef<HTMLTextAreaElement>(null);
  return (
    <Modal
      title={<>Ask {firstName(match.mutual.name)} for an intro</>}
      subtitle={<>To {match.partner.name}, for {campaign.brand}. Edit it, copy it, and send it wherever you two already talk. Weft never sends messages for you.</>}
      onClose={onClose}
      wide
      footer={
        <>
          <Button variant="secondary" onClick={() => setText(match.introDraft)} disabled={text === match.introDraft}>Reset</Button>
          <CopyButton text={text} label="Copy message" onFallback={() => area.current?.select()} />
        </>
      }
    >
      <div className="flex items-center gap-3 rounded-[12px] bg-surface-2 px-3.5 py-3">
        <Monogram name={match.mutual.name} size={32} tone="solid" />
        <div className="min-w-0 text-[13px] leading-[18px]">
          <div className="truncate font-medium text-text">To {match.mutual.name}</div>
          <div className="truncate text-muted">{roleLine(match.mutual) ?? 'Your mutual friend'}</div>
        </div>
      </div>
      <label htmlFor="intro-draft" className="mt-5 block text-[13px] font-medium leading-[18px]">Your message</label>
      <textarea
        id="intro-draft"
        ref={area}
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={12}
        className={`${fieldClass} mt-1.5 resize-y`}
      />
      <p className="mt-3 flex items-start gap-2 text-[13px] leading-[18px] text-muted">
        <SparkIcon size={13} className="mt-[2px] shrink-0 text-accent" />
        <span>Intro bonus on this campaign: <span className="font-medium text-text">{campaign.introBonus}</span></span>
      </p>
    </Modal>
  );
}

/* ---------- script ---------- */

function scriptAsText(s: CampaignScript, partnerName: string): string {
  return [
    `HOOK\n${s.hook}`,
    `BEATS\n${s.beats.map((b, i) => `${i + 1}. ${b}`).join('\n')}`,
    `CALL TO ACTION\n${s.cta}`,
    `WHO DOES WHAT\nYou: ${s.roles.you}\n${partnerName}: ${s.roles.partner}`,
  ].join('\n\n');
}

function ScriptDialog({ script, match, campaign, onClose }: { script: CampaignScript; match: CampaignMatch; campaign: Campaign; onClose: () => void }) {
  const partner = firstName(match.partner.name);
  return (
    <Modal
      title="Two-person script"
      subtitle={<>
        For you and {match.partner.name}, for {campaign.brand}.{' '}
        {script.source === 'ai' ? 'Written by AI from the brief and both of your backgrounds.' : 'Built from the brief and both of your backgrounds, without AI.'}{' '}
        {campaign.referenceNotes ? "It follows the structure the brand described. Nobody's video was watched or analysed." : 'No video was watched or analysed.'}
      </>}
      onClose={onClose}
      wide
      footer={<CopyButton text={scriptAsText(script, partner)} label="Copy script" />}
    >
      <span className="inline-flex h-6 items-center rounded-full bg-surface-2 px-2.5 font-mono text-[11px] uppercase tracking-[0.06em] text-muted">
        {script.source === 'ai' ? 'Written by AI' : 'Template'}
      </span>
      <div className="mt-5">
        <SmallLabel>Hook</SmallLabel>
        <p className="mt-1.5 text-[20px] font-semibold leading-[27px] tracking-[-0.02em]">{script.hook}</p>
      </div>
      <div className="mt-6">
        <SmallLabel>Beats</SmallLabel>
        <ol className="mt-2 flex flex-col">
          {script.beats.map((b, i) => (
            <li key={i} className="flex gap-3 border-t border-border py-3 text-[14px] leading-[21px] first:border-t-0 first:pt-1">
              <span className="w-6 shrink-0 pt-px font-mono text-[12px] text-faint">{String(i + 1).padStart(2, '0')}</span>
              <span>{b}</span>
            </li>
          ))}
        </ol>
      </div>
      <div className="mt-4">
        <SmallLabel>Call to action</SmallLabel>
        <p className="mt-1.5 text-[14px] leading-[21px]">{script.cta}</p>
      </div>
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <div className="rounded-[12px] bg-surface-2 p-4"><Stat label="You">{script.roles.you}</Stat></div>
        <div className="rounded-[12px] bg-surface-2 p-4"><Stat label={partner}>{script.roles.partner}</Stat></div>
      </div>
    </Modal>
  );
}

/* ---------- one match ---------- */

type ScriptState = { state: 'idle' } | { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; script: CampaignScript; open: boolean };

function MatchCard({ match, campaign, viewerId, rank, exploreHref }: {
  match: CampaignMatch; campaign: Campaign; viewerId: PersonId; rank: number; exploreHref: string;
}) {
  const [intro, setIntro] = useState(false);
  const [script, setScript] = useState<ScriptState>({ state: 'idle' });
  const role = roleLine(match.partner);
  const mutual = firstName(match.mutual.name);

  const getScript = async () => {
    if (script.state === 'loading') return;
    if (script.state === 'ready') { setScript({ ...script, open: true }); return; }
    setScript({ state: 'loading' });
    try {
      setScript({ state: 'ready', script: await api.campaignScript(campaign.id, viewerId, match.partner.id), open: true });
    } catch (err) {
      setScript({ state: 'error', message: err instanceof Error ? err.message : 'Could not write the script.' });
    }
  };

  return (
    <li className={`${cardClass} min-w-0 p-5 sm:p-6`}>
      <div className="flex items-start gap-3.5">
        <Monogram name={match.partner.name} size={44} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="text-[17px] font-semibold leading-[24px] tracking-[-0.01em]">{match.partner.name}</h3>
            {match.partner.isUploader && (
              <span className="inline-flex h-5 items-center rounded-full bg-surface-2 px-2 text-[11px] font-medium leading-none text-muted">On Weft</span>
            )}
            {match.partner.isUploader && <CreditBadge subject={match.partner.id} viewer={viewerId} />}
          </div>
          {role && <p className="line-clamp-2 text-[14px] leading-[20px] text-muted">{role}</p>}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <span className="font-mono text-[11px] text-faint">#{rank}</span>
          <Meter value={match.score} label={`Match strength ${pct(match.score)} out of 100`} />
        </div>
      </div>

      <p className="mt-5 text-[14px] leading-[20px]">
        <span className="text-muted">One friend away, through </span>
        <span className="font-medium">{match.mutual.name}</span>
        {roleLine(match.mutual) && <span className="text-muted"> · {roleLine(match.mutual)}</span>}
      </p>
      <div className="mt-3"><PathChain path={match.path} /></div>

      <Reasons items={match.reasons} className="mt-4" />

      <div className="mt-5 flex flex-col gap-2 border-t border-border pt-4 sm:flex-row sm:flex-wrap sm:items-center">
        <Button onClick={() => setIntro(true)}>Ask {mutual} for an intro</Button>
        <Button variant="secondary" onClick={getScript} disabled={script.state === 'loading'}>
          {script.state === 'loading' ? <Spinner size={14} /> : <ScriptIcon />}
          {script.state === 'loading' ? 'Writing the script' : script.state === 'ready' ? 'Open the script' : 'Get the script'}
        </Button>
        <ButtonLink href={exploreHref} variant="ghost" prefetch={false} className="sm:ml-auto"><WebIcon /> See in web</ButtonLink>
      </div>

      {script.state === 'error' && (
        <p role="alert" className="mt-3 flex items-start gap-2 text-[13px] leading-[18px] text-danger"><AlertIcon className="mt-px shrink-0" />{script.message}</p>
      )}
      {script.state === 'ready' && script.open && (
        <ScriptDialog script={script.script} match={match} campaign={campaign} onClose={() => setScript({ ...script, open: false })} />
      )}
      {intro && <IntroDialog match={match} campaign={campaign} onClose={() => setIntro(false)} />}
    </li>
  );
}

/* ---------- brief ---------- */

function fmtDay(iso: string) {
  // A bare YYYY-MM-DD is a calendar day: read it as local time, not UTC midnight.
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T00:00:00` : iso);
  // A picked day stored as UTC midnight is that calendar day, not the local evening before.
  const timeZone = /T00:00:00(\.000)?Z$/.test(iso) ? 'UTC' : undefined;
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone });
}

const STATUS_STYLE = { active: 'bg-success/12 text-success', paused: 'bg-warning/12 text-warning', completed: 'bg-surface-2 text-muted' } as const;

function Brief({ detail }: { detail: CampaignDetail }) {
  const { campaign: c, fit } = detail;
  return (
    <aside className="flex flex-col gap-4 xl:sticky xl:top-6 xl:self-start">
      <div className={`${cardClass} p-5 sm:p-6`}>
        <div className="flex items-center gap-3">
          <Monogram name={c.brand} size={44} tone="square" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[15px] font-semibold leading-[20px]">{c.brand}</div>
            <div className="mt-0.5"><NicheChip niche={c.niche} /></div>
          </div>
        </div>
        <h2 className="mt-5 text-[13px] font-medium leading-[18px] text-muted">The brief</h2>
        <p className="mt-1.5 whitespace-pre-line text-[15px] leading-[23px]">{c.brief}</p>

        <div className="mt-5 grid gap-4 rounded-[12px] bg-surface-2 p-4 sm:grid-cols-2 xl:grid-cols-1">
          <Stat label="Reward" mono>{c.reward}</Stat>
          <Stat label="Intro bonus"><span className="font-medium text-accent">{c.introBonus}</span></Stat>
          {c.payoutModel && (
            <Stat label="How earnings work">
              {c.payoutModel === 'fixed_per_creator'
                ? <>Fixed{typeof c.fixedPerCreator === 'number' ? <> · <span className="font-mono text-[14px]">{money(c.fixedPerCreator)}</span> per creator</> : ' per creator'}</>
                : <>Per 1,000 views{typeof c.ratePer1k === 'number' ? <> · <span className="font-mono text-[14px]">${c.ratePer1k.toFixed(2)}</span></> : ''}</>}
            </Stat>
          )}
          {c.deadline && <Stat label="Deadline">{fmtDay(c.deadline)}</Stat>}
          {typeof c.minCreditScore === 'number' && <Stat label="Weft credit needed"><span className="font-mono text-[14px]">{c.minCreditScore}+</span></Stat>}
        </div>
        <p className="mt-3 text-[12px] leading-[17px] text-muted">
          The bonus is earned when you make the video with someone a mutual friend introduced. Every match on this page qualifies.
        </p>
      </div>

      {(c.referenceNotes || c.referenceUrl) && (
        <div className={`${cardClass} p-5 sm:p-6`}>
          <h2 className="text-[13px] font-medium leading-[18px] text-muted">The structure the brand wants</h2>
          {c.referenceNotes && <p className="mt-2 whitespace-pre-line text-[14px] leading-[21px]">{c.referenceNotes}</p>}
          {c.referenceUrl && (
            <a href={c.referenceUrl} target="_blank" rel="noreferrer noopener" className="mt-3 inline-block break-all text-[13px] text-accent underline-offset-4 hover:underline">
              Reference video ↗
            </a>
          )}
          <p className="mt-3 text-[12px] leading-[17px] text-faint">These are the brand&apos;s own notes. Weft does not watch or analyse videos.</p>
        </div>
      )}

      <div className={`${cardClass} p-5 sm:p-6`}>
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-[13px] font-medium leading-[18px] text-muted">Your fit</h2>
          <Meter value={fit.score} label="Your fit, out of 100" wide />
        </div>
        <Reasons items={fit.reasons} className="mt-3" />
      </div>
    </aside>
  );
}

/* ---------- page ---------- */

type Load =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ready'; detail: CampaignDetail; forKey: string };

export function CampaignPage() {
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(params.id ?? '');
  const viewer = useViewer();
  const { viewerId, viewerName, status, withViewer } = viewer;
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);

  const who = status === 'ready' ? viewerId : status === 'empty' ? '' : null;
  const key = who === null ? null : `${id}|${who}`;
  useEffect(() => {
    if (who === null || key === null) return;
    let alive = true;
    api.campaign(id, who)
      .then((detail) => { if (alive) setLoad({ state: 'ready', detail, forKey: key }); })
      .catch((err: unknown) => { if (alive) setLoad({ state: 'error', message: err instanceof Error ? err.message : 'Could not load this campaign.' }); });
    return () => { alive = false; };
  }, [id, who, key, attempt]);

  const failed = status === 'error' ? viewer.error : load.state === 'error' ? load.message : null;
  const stale = load.state === 'ready' && key !== null && load.forKey !== key;
  const retry = () => { setLoad({ state: 'loading' }); if (status === 'error') viewer.retry(); else setAttempt((n) => n + 1); };
  const detail = load.state === 'ready' ? load.detail : null;

  return (
    <AppShell active="campaigns" title={detail?.campaign.brand ?? 'Campaign'}>
      <div className={pageClass}>
        <Link href={withViewer('/campaigns')} className="-ml-2 inline-flex h-9 items-center gap-1.5 rounded-full px-2 text-[13px] text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-text">
          <ArrowLeftIcon /> All campaigns
        </Link>

        {failed ? (
          <div role="alert" className="mt-6">
            <EmptyState
              icon={<AlertIcon size={20} />}
              title="This campaign did not load"
              actions={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button variant="secondary" size="sm" onClick={retry}>Try again</Button>
                  <ButtonLink href={withViewer('/campaigns')} variant="ghost" size="sm">Back to campaigns</ButtonLink>
                </div>
              }
            >
              {failed}
            </EmptyState>
          </div>
        ) : !detail ? (
          <div aria-busy aria-label="Loading campaign">
            <Skeleton className="mt-6 h-12 w-3/4 max-w-[560px]" /><Skeleton className="mt-4 h-5 w-1/2 max-w-[360px]" />
            <div className="mt-10 grid gap-8 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
              <Skeleton className="h-80 w-full rounded-[16px]" />
              <div className="flex flex-col gap-4"><Skeleton className="h-64 w-full rounded-[16px]" /><Skeleton className="h-64 w-full rounded-[16px]" /></div>
            </div>
          </div>
        ) : (
          <div className={`transition-opacity duration-150 ${stale ? 'opacity-50' : ''}`} aria-busy={stale}>
            <header className="mt-4">
              <Cover campaign={detail.campaign} className="mb-6 h-[150px] rounded-[24px] sm:h-[200px]" />
              {detail.campaign.status && (
                <span className={`mb-3 inline-flex h-6 items-center rounded-full px-2.5 text-[12px] font-medium capitalize ${STATUS_STYLE[detail.campaign.status] ?? STATUS_STYLE.active}`}>{detail.campaign.status}</span>
              )}
              <h1 className="max-w-[820px] text-[32px] font-bold leading-[36px] tracking-[-0.035em] sm:text-[44px] sm:leading-[48px] lg:text-[52px] lg:leading-[56px]">
                {detail.campaign.title}
              </h1>
              <p className="mt-3 text-[15px] leading-[23px] text-muted sm:text-[16px]">
                {detail.campaign.brand} · {groupLabel(groupOf(detail.campaign))} · <span className="font-mono text-[14px] text-text">{detail.campaign.reward}</span>
                {typeof detail.campaign.budget === 'number' && (
                  <span className="font-mono text-[14px]"> · {money(detail.campaign.budget)} budget</span>
                )}
              </p>
            </header>

            <CampaignTrends campaign={detail.campaign} />

            <div className="mt-8 grid gap-8 xl:mt-10 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] xl:gap-10">
              <Brief detail={detail} />
              <div className="flex min-w-0 flex-col gap-10">
              {viewerId && <TeamCard key={`${detail.campaign.id}|${viewerId}`} campaign={detail.campaign} viewerId={viewerId} viewerName={viewerName} />}
              <section aria-labelledby="matches-title" className="min-w-0">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <h2 id="matches-title" className="text-[22px] font-semibold leading-[28px] tracking-[-0.025em]">
                    Your matches{detail.matches.length > 0 && viewerId ? <span className="ml-2 font-mono text-[15px] font-normal text-faint">{detail.matches.length}</span> : null}
                  </h2>
                  {viewerName && <p className="text-[13px] leading-[18px] text-muted">For {viewerName}. Each fits the brief and is one friend away.</p>}
                </div>
                {detail.matches.length === 0 || !viewerId ? (
                  <div className="mt-5">
                    <EmptyState
                      icon={<UsersIcon size={20} />}
                      title="No one a friend away fits yet"
                      actions={
                        <div className="flex flex-wrap justify-center gap-2">
                          <ButtonLink href="/upload" size="sm">Grow your web</ButtonLink>
                          <ButtonLink href={withViewer('/campaigns')} variant="secondary" size="sm">Try another campaign</ButtonLink>
                        </div>
                      }
                    >
                      We only match you with people a real friend can introduce, so nobody is shown until one exists. Grow your web: add your LinkedIn or Instagram export, or ask a friend to add theirs.
                    </EmptyState>
                  </div>
                ) : (
                  <ol className="mt-5 flex flex-col gap-4">
                    {detail.matches.map((m, i) => (
                      <MatchCard
                        key={`${load.state === 'ready' ? load.forKey : ''}|${m.partner.id}`}
                        match={m}
                        campaign={detail.campaign}
                        viewerId={viewerId}
                        rank={i + 1}
                        exploreHref={`/explore?viewer=${encodeURIComponent(viewerId)}&focus=${encodeURIComponent(m.partner.id)}`}
                      />
                    ))}
                  </ol>
                )}
              </section>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
