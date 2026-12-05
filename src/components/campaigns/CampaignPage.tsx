'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { api, type Campaign, type CampaignDetail, type CampaignMatch, type CampaignScript } from '@/lib/api-client';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { AlertIcon, ArrowLeftIcon, CheckIcon } from '@/components/ui/icons';
import type { PersonId } from '@/lib/types';
import { CampaignsNav } from './CampaignsNav';
import { CopyButton, Meter, NicheChip, PathChain, Skeleton, Stat, firstName, pct, roleLine } from './bits';
import { Modal } from './Modal';
import { useViewer } from './useViewer';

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
    >
      <label htmlFor="intro-draft" className="label-caps">Your message to {match.mutual.name}</label>
      <textarea
        id="intro-draft"
        ref={area}
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={14}
        className="mt-2 w-full resize-y rounded-[6px] border border-border bg-surface-2 p-3 text-[15px] leading-[22px] text-text outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      />
      <p className="mt-3 text-[13px] leading-[18px] text-muted">
        Intro bonus on this campaign: <span className="text-text">{campaign.introBonus}</span>
      </p>
      <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button variant="ghost" onClick={() => setText(match.introDraft)} disabled={text === match.introDraft}>Reset</Button>
        <CopyButton text={text} label="Copy message" onFallback={() => area.current?.select()} />
      </div>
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

function ScriptView({ script, match, campaign }: { script: CampaignScript; match: CampaignMatch; campaign: Campaign }) {
  const partner = firstName(match.partner.name);
  return (
    <div className="animate-fade mt-4 rounded-[6px] border border-border bg-bg p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h4 className="label-caps">Two-person script</h4>
        <span className="num rounded-full border border-border px-2 py-0.5 text-[11px] uppercase tracking-[0.08em] text-muted">
          {script.source === 'ai' ? 'Written by AI' : 'Template'}
        </span>
      </div>
      <p className="mt-2 text-[13px] leading-[18px] text-muted">
        {script.source === 'ai' ? 'Written by AI from the brief and both of your backgrounds.' : 'Built from the brief and both of your backgrounds, without AI.'}{' '}
        {campaign.referenceNotes ? "It follows the structure the brand described. Nobody's video was watched or analysed." : 'No video was watched or analysed.'}
      </p>
      <div className="mt-5">
        <div className="label-caps">Hook</div>
        <p className="font-display mt-1 text-[22px] leading-[28px]">{script.hook}</p>
      </div>
      <div className="mt-5">
        <div className="label-caps">Beats</div>
        <ol className="mt-2 flex flex-col">
          {script.beats.map((b, i) => (
            <li key={i} className="flex gap-3 border-t border-border py-2.5 first:border-t-0">
              <span className="num w-5 shrink-0 text-[13px] text-muted">{String(i + 1).padStart(2, '0')}</span>
              <span>{b}</span>
            </li>
          ))}
        </ol>
      </div>
      <div className="mt-5">
        <div className="label-caps">Call to action</div>
        <p className="mt-1">{script.cta}</p>
      </div>
      <div className="mt-5 grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
        <Stat label="You">{script.roles.you}</Stat>
        <Stat label={partner}>{script.roles.partner}</Stat>
      </div>
      <div className="mt-5 flex justify-end">
        <CopyButton text={scriptAsText(script, partner)} label="Copy script" />
      </div>
    </div>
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
    if (script.state === 'ready') { setScript({ ...script, open: !script.open }); return; }
    setScript({ state: 'loading' });
    try {
      setScript({ state: 'ready', script: await api.campaignScript(campaign.id, viewerId, match.partner.id), open: true });
    } catch (err) {
      setScript({ state: 'error', message: err instanceof Error ? err.message : 'Could not write the script.' });
    }
  };

  return (
    <li className="panel p-5 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="num text-[13px] text-muted">{String(rank).padStart(2, '0')}</span>
            <h3 className="text-[17px] font-medium leading-[26px]">{match.partner.name}</h3>
            {match.partner.isUploader && (
              <span className="rounded-full border border-border px-2 py-0.5 text-[11px] leading-[14px] text-muted">On Weft</span>
            )}
          </div>
          {role && <p className="text-muted">{role}</p>}
        </div>
        <div className="shrink-0 text-right">
          <div className="label-caps mb-2">Match</div>
          <Meter value={match.score} label={`Match strength ${pct(match.score)} out of 100`} />
        </div>
      </div>

      <p className="mt-4 text-[15px] leading-[22px]">
        <span className="text-muted">One friend away, through </span>
        <span className="font-medium">{match.mutual.name}</span>
        {roleLine(match.mutual) && <span className="text-muted"> ({roleLine(match.mutual)})</span>}
      </p>
      <div className="mt-3"><PathChain path={match.path} /></div>

      <ul className="mt-4 flex flex-col gap-1.5">
        {match.reasons.map((r) => (
          <li key={r} className="flex gap-2 text-[13px] leading-[18px] text-muted">
            <CheckIcon className="mt-px shrink-0" />{r}
          </li>
        ))}
      </ul>

      <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <Button onClick={() => setIntro(true)}>Ask {mutual} for an intro</Button>
        <Button variant="ghost" onClick={getScript} aria-expanded={script.state === 'ready' ? script.open : undefined} disabled={script.state === 'loading'}>
          {script.state === 'loading' && <Spinner size={14} />}
          {script.state === 'ready' ? (script.open ? 'Hide the script' : 'Show the script') : script.state === 'loading' ? 'Writing the script' : 'Get the script'}
        </Button>
        <ButtonLink href={exploreHref} variant="quiet" prefetch={false} className="sm:ml-auto">See in web</ButtonLink>
      </div>

      {script.state === 'error' && (
        <p role="alert" className="mt-3 flex items-start gap-2 text-[13px] leading-[18px] text-danger"><AlertIcon className="mt-px shrink-0" />{script.message}</p>
      )}
      {script.state === 'ready' && script.open && <ScriptView script={script.script} match={match} campaign={campaign} />}
      {intro && <IntroDialog match={match} campaign={campaign} onClose={() => setIntro(false)} />}
    </li>
  );
}

/* ---------- brief ---------- */

function Brief({ detail }: { detail: CampaignDetail }) {
  const { campaign: c, fit } = detail;
  return (
    <aside className="lg:sticky lg:top-[88px] lg:self-start">
      <div className="flex items-center gap-3">
        <span className="label-caps truncate">{c.brand}</span>
        <NicheChip niche={c.niche} />
      </div>
      <h1 className="font-display mt-4 text-[36px] leading-[40px] tracking-[-0.015em] md:text-[44px] md:leading-[48px]">{c.title}</h1>
      <p className="mt-4 whitespace-pre-line text-[17px] leading-[26px] text-muted">{c.brief}</p>

      <div className="panel mt-6 grid gap-4 p-5 sm:grid-cols-2">
        <Stat label="Reward">{c.reward}</Stat>
        <Stat label="Intro bonus">{c.introBonus}</Stat>
        <p className="border-t border-border pt-3 text-[13px] leading-[18px] text-muted sm:col-span-2">
          The bonus is paid when you make the video with someone a mutual friend introduced. Every match on this page qualifies.
        </p>
      </div>

      {(c.referenceNotes || c.referenceUrl) && (
        <div className="panel mt-4 p-5">
          <div className="label-caps">The structure the brand wants</div>
          {c.referenceNotes && <p className="mt-2 whitespace-pre-line text-muted">{c.referenceNotes}</p>}
          {c.referenceUrl && (
            <a href={c.referenceUrl} target="_blank" rel="noreferrer noopener" className="mt-3 inline-block break-all text-[13px] underline decoration-border underline-offset-4 hover:decoration-text">
              Reference video
            </a>
          )}
          <p className="mt-3 text-[13px] leading-[18px] text-muted">These are the brand&apos;s own notes. Weft does not watch or analyse videos.</p>
        </div>
      )}

      <div className="panel mt-4 p-5">
        <div className="flex items-center justify-between gap-4">
          <div className="label-caps">Your fit</div>
          <Meter value={fit.score} label="Your fit, out of 100" />
        </div>
        <ul className="mt-3 flex flex-col gap-1.5">
          {fit.reasons.map((r) => <li key={r} className="text-[13px] leading-[18px] text-muted">{r}</li>)}
        </ul>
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
    <>
      <CampaignsNav viewer={viewer} />
      <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 pb-16 pt-6 md:px-6 md:pb-[72px] md:pt-8 lg:px-[72px]">
        <Link href={withViewer('/campaigns')} className="inline-flex min-h-10 items-center gap-2 text-[13px] text-muted transition-colors duration-[160ms] hover:text-text">
          <ArrowLeftIcon /> All campaigns
        </Link>

        {failed ? (
          <div role="alert" className="panel mt-6 flex flex-col items-start gap-4 p-6">
            <p className="flex items-start gap-2 text-danger"><AlertIcon className="mt-[3px] shrink-0" />{failed}</p>
            <div className="flex gap-3">
              <Button variant="ghost" size="sm" onClick={retry}>Try again</Button>
              <ButtonLink href={withViewer('/campaigns')} variant="quiet" size="sm">Back to campaigns</ButtonLink>
            </div>
          </div>
        ) : !detail ? (
          <div className="mt-6 grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]" aria-busy aria-label="Loading campaign">
            <div><Skeleton className="h-4 w-28" /><Skeleton className="mt-5 h-12 w-4/5" /><Skeleton className="mt-5 h-28 w-full" /><Skeleton className="mt-6 h-24 w-full" /></div>
            <div className="flex flex-col gap-4"><Skeleton className="h-56 w-full" /><Skeleton className="h-56 w-full" /></div>
          </div>
        ) : (
          <div className={`mt-6 grid gap-10 transition-opacity duration-[160ms] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-12 ${stale ? 'opacity-50' : ''}`} aria-busy={stale}>
            <Brief detail={detail} />
            <section aria-labelledby="matches-title" className="min-w-0">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2 id="matches-title" className="font-display text-[32px] leading-[36px] tracking-[-0.01em]">Your matches</h2>
                {viewerName && <p className="text-[13px] leading-[18px] text-muted">For {viewerName}. Each person fits the brief and is one friend away.</p>}
              </div>
              {detail.matches.length === 0 || !viewerId ? (
                <div className="panel mt-6 p-6">
                  <h3 className="text-[17px] font-medium leading-[26px]">No one a friend away fits yet.</h3>
                  <p className="mt-2 max-w-[520px] text-muted">
                    We only match you with people a real friend can introduce, so nobody is shown here until one exists. Grow your web:
                    add your LinkedIn or Instagram export, or ask a friend to add theirs.
                  </p>
                  <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                    <ButtonLink href="/upload" size="sm">Grow your web</ButtonLink>
                    <ButtonLink href={withViewer('/campaigns')} variant="ghost" size="sm">Try another campaign</ButtonLink>
                  </div>
                </div>
              ) : (
                <ol className="mt-6 flex flex-col gap-4">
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
        )}
      </main>
    </>
  );
}
