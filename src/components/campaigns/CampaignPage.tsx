'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { api, type Campaign, type CampaignDetail, type CampaignMatch, type CampaignScript } from '@/lib/api-client';
import { AppShell } from '@/components/shell';
import { BrandAppShell } from '@/components/brand/BrandAppShell';
import { Button, ButtonLink, EmptyState, Spinner } from '@/components/ui';
import { AlertIcon, ArrowLeftIcon } from '@/components/ui/icons';
import type { PersonId } from '@/lib/types';
import {
  CopyButton, Meter, Monogram, NicheChip, PathChain, Reasons, ScriptIcon, Skeleton, SmallLabel, SparkIcon, Stat, UsersIcon, WebIcon,
  cardClass, fieldClass, firstName, pageClass, pct, roleLine,
} from './bits';
import { CampaignDetails, CampaignTop, MoneyCard, TopMatches } from './CampaignOverview';
import { Modal } from './Modal';
import { usePlaybook } from './playbook/data';
import { HooksTab, PlaybookFrame, TemplatesTab, VideosTab, WorksTab } from './playbook/Playbook';
import { cn } from '@/components/ui/cn';
import { useViewer } from './useViewer';
import { TeamCard } from './TeamCard';
import { GroupStrip } from './GroupStrip';
import { CampaignVideo } from './CampaignVideo';
import { CreditBadge } from '@/components/credit/CreditBadge';

/* ---------- intro draft ---------- */

function IntroDialog({ match, campaign, onClose }: { match: CampaignMatch; campaign: Campaign; onClose: () => void }) {
  const [text, setText] = useState(match.introDraft);
  const area = useRef<HTMLTextAreaElement>(null);
  return (
    <Modal
      title={<>Ask {firstName(match.mutual.name)} for an intro</>}
      subtitle={<>To {match.partner.name}, for {campaign.brand}. Edit it, copy it, and send it wherever you two already talk. Stan Match never sends messages for you.</>}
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
        <Monogram name={match.mutual.name} person={match.mutual} size={32} tone="solid" />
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
        <Monogram name={match.partner.name} person={match.partner} size={44} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="text-[17px] font-semibold leading-[24px] tracking-[-0.01em]">{match.partner.name}</h3>
            {match.partner.isUploader && (
              <span className="inline-flex h-5 items-center rounded-full bg-surface-2 px-2 text-[11px] font-medium leading-none text-muted">On Stan Match</span>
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

        {(c.deadline || typeof c.minCreditScore === 'number') && (
          <div className="mt-5 grid gap-4 rounded-[12px] bg-surface-2 p-4 sm:grid-cols-2 xl:grid-cols-1">
            {c.deadline && <Stat label="Deadline">{fmtDay(c.deadline)}</Stat>}
            {typeof c.minCreditScore === 'number' && <Stat label="Stan credit needed"><span className="font-mono text-[14px]">{c.minCreditScore}+</span></Stat>}
          </div>
        )}
        <p className="mt-3 text-[12px] leading-[17px] text-muted">
          The intro bonus is earned when you make the video with someone a mutual friend introduced. Every match on this page qualifies.
        </p>
      </div>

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

/* ---------- shell: creator app, or the brand app for a read-only look ---------- */

function Shell({ brand, title, children }: { brand: boolean; title: string; children: React.ReactNode }) {
  return brand
    ? <BrandAppShell active="campaigns" title={title}>{children}</BrandAppShell>
    : <AppShell active="campaigns" title={title}>{children}</AppShell>;
}

/* ---------- tabs ---------- */

type Tab = 'campaign' | 'videos' | 'hooks' | 'templates' | 'works';
const TABS: { id: Tab; label: string }[] = [
  { id: 'campaign', label: 'Campaign' },
  { id: 'videos', label: 'Viral videos' },
  { id: 'hooks', label: 'Viral hooks' },
  { id: 'templates', label: 'Viral templates' },
  { id: 'works', label: 'What works' },
];
const isTab = (v: string | null): v is Tab => TABS.some((t) => t.id === v);

/** The open tab, kept in the URL (?tab=hooks) so it survives a reload and can be shared. */
function useTab(): [Tab, (t: Tab) => void] {
  const [tab, setTabState] = useState<Tab>('campaign');
  useEffect(() => {
    const read = () => { const t = new URLSearchParams(window.location.search).get('tab'); setTabState(isTab(t) ? t : 'campaign'); };
    read();
    window.addEventListener('popstate', read);
    return () => window.removeEventListener('popstate', read);
  }, []);
  const setTab = (t: Tab) => {
    setTabState(t);
    // Switching from far down the page: start the new tab at its top, just under the sticky bar.
    window.requestAnimationFrame(() => {
      const panel = document.querySelector<HTMLElement>('[role="tabpanel"][id^="panel-"]');
      if (panel && panel.getBoundingClientRect().top < 0) panel.scrollIntoView({ block: 'start' });
    });
    const url = new URL(window.location.href);
    if (t === 'campaign') url.searchParams.delete('tab'); else url.searchParams.set('tab', t);
    window.history.replaceState(window.history.state, '', url.toString());
  };
  return [tab, setTab];
}

function TabBar({ tab, onTab, counts }: { tab: Tab; onTab: (t: Tab) => void; counts: Partial<Record<Tab, number>> }) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const move = (dir: number) => {
    const i = TABS.findIndex((t) => t.id === tab);
    const next = TABS[(i + dir + TABS.length) % TABS.length].id;
    onTab(next);
    refs.current[next]?.focus();
  };
  return (
    <div className="sticky top-0 z-20 -mx-4 mt-6 border-b border-border bg-bg/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-bg/80 sm:-mx-6 sm:px-6">
      <div role="tablist" aria-label="Campaign sections" className="-mb-px flex gap-1 overflow-x-auto"
        onKeyDown={(e) => { if (e.key === 'ArrowRight') { e.preventDefault(); move(1); } if (e.key === 'ArrowLeft') { e.preventDefault(); move(-1); } }}>
        {TABS.map((t) => {
          const on = t.id === tab;
          const n = counts[t.id];
          return (
            <button key={t.id} ref={(el) => { refs.current[t.id] = el; }} type="button" role="tab" id={`tab-${t.id}`} aria-selected={on} aria-controls={`panel-${t.id}`}
              tabIndex={on ? 0 : -1} onClick={() => onTab(t.id)}
              className={cn('relative flex h-12 shrink-0 items-center gap-1.5 whitespace-nowrap px-3 text-[14px] font-medium transition-colors', on ? 'text-text' : 'text-muted hover:text-text')}>
              {t.label}
              {typeof n === 'number' && n > 0 && <span className={cn('font-mono text-[12px] tabular-nums', on ? 'text-muted' : 'text-faint')}>{n}</span>}
              {on && <span aria-hidden className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-text" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- page ---------- */

type Load =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ready'; detail: CampaignDetail; forKey: string };

/** A campaign as creators see it. `brand` shows it read-only inside the brand app (no joining, no creator identity). */
export function CampaignPage({ brand = false }: { brand?: boolean } = {}) {
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(params.id ?? '');
  const viewer = useViewer();
  const { viewerName, status } = viewer;
  // Brands look as a visitor: never as a creator stored in this browser.
  const viewerId = brand ? null : viewer.viewerId;
  const withViewer = (path: string) => (brand ? (path === '/campaigns' ? '/brand/campaigns' : path) : viewer.withViewer(path));
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [tab, setTab] = useTab();
  const playbook = usePlaybook(id);
  const pb = playbook.load.state === 'ready' ? playbook.load.data : null;
  const counts: Partial<Record<Tab, number>> = pb ? { videos: pb.videos.length, hooks: pb.hooks.length, templates: pb.templates.length } : {};
  const toVideos = () => { setTab('videos'); window.scrollTo({ top: 0 }); };
  const toJoin = () => { setTab('campaign'); window.setTimeout(() => document.getElementById('join')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); };

  const who = brand ? '' : status === 'ready' ? viewerId : status === 'empty' ? '' : null;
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

  // A campaign posted without a cover gets an AI one on the server about 30 s later: look again quietly.
  const coverlessSince = detail && !detail.campaign.coverUrl ? detail.campaign.createdAt : null;
  useEffect(() => {
    if (!coverlessSince || who === null || key === null) return;
    if (!(Date.now() - Date.parse(coverlessSince) < 3 * 60_000)) return;
    let alive = true;
    const look = () => api.campaign(id, who)
      .then((fresh) => {
        if (!alive || !fresh.campaign.coverUrl) return;
        setLoad((cur) => cur.state === 'ready' && cur.forKey === key
          ? { ...cur, detail: { ...cur.detail, campaign: { ...cur.detail.campaign, coverUrl: fresh.campaign.coverUrl, coverSource: fresh.campaign.coverSource } } }
          : cur);
      })
      .catch(() => { /* quiet: the gradient stays */ });
    const timers = [15_000, 35_000, 60_000].map((ms) => window.setTimeout(look, ms));
    return () => { alive = false; timers.forEach((t) => window.clearTimeout(t)); };
  }, [coverlessSince, id, who, key]);

  // The route's metadata only knows "Campaign"; name the tab after the campaign once it loads.
  const tabTitle = detail?.campaign.title || detail?.campaign.brand;
  useEffect(() => {
    if (!tabTitle) return;
    const before = document.title;
    document.title = `${tabTitle} · Stan Match`;
    return () => { document.title = before; };
  }, [tabTitle]);

  return (
    <Shell brand={brand} title={detail?.campaign.brand ?? 'Campaign'}>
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
            <CampaignTop campaign={detail.campaign} onJoin={brand ? undefined : () => { setTab('campaign'); window.setTimeout(() => document.getElementById('join')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0); }} />
            {viewerId && <GroupStrip key={`${detail.campaign.id}|${viewerId}`} campaignId={detail.campaign.id} viewerId={viewerId} viewerName={viewerName} />}
            <TabBar tab={tab} onTab={setTab} counts={counts} />

            <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="scroll-mt-12 pt-6">
            {tab === 'videos' && <PlaybookFrame load={playbook.load} retry={playbook.retry}>{(p) => <VideosTab p={p} onAnalysed={playbook.setAnalysis} />}</PlaybookFrame>}
            {tab === 'hooks' && <PlaybookFrame load={playbook.load} retry={playbook.retry}>{(p) => <HooksTab p={p} onOpenVideos={toVideos} />}</PlaybookFrame>}
            {tab === 'templates' && <PlaybookFrame load={playbook.load} retry={playbook.retry}>{(p) => <TemplatesTab p={p} onOpenVideos={toVideos} onUse={toJoin} />}</PlaybookFrame>}
            {tab === 'works' && <PlaybookFrame load={playbook.load} retry={playbook.retry}>{(p) => <WorksTab p={p} onOpenVideos={toVideos} />}</PlaybookFrame>}
            {tab === 'campaign' && (
            <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_300px] xl:gap-8">
              <aside className="min-w-0 xl:order-2">
                <div className="flex flex-col gap-3 xl:sticky xl:top-20">
                  <MoneyCard campaign={detail.campaign} onJoin={brand ? undefined : () => document.getElementById('join')?.scrollIntoView({ behavior: 'smooth', block: 'start' })} />
                </div>
              </aside>
              <div id="join" className="flex min-w-0 scroll-mt-6 flex-col gap-10 xl:order-1">
              {viewerId && <TopMatches matches={detail.matches} joined={detail.campaign.creatorsJoined} className="" campaignId={detail.campaign.id} viewerId={viewerId} />}
              {viewerId && <TeamCard key={`${detail.campaign.id}|${viewerId}`} campaign={detail.campaign} viewerId={viewerId} viewerName={viewerName} />}
              {viewerId && (
                <CampaignVideo key={`video|${detail.campaign.id}|${viewerId}`} campaignId={detail.campaign.id} viewerId={viewerId} homeHref={`${withViewer('/home')}#videos`} />
              )}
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
              <Brief detail={detail} />
              <div><CampaignDetails campaign={detail.campaign} /></div>
              </div>
            </div>
            )}
            </div>
          </div>
        )}
      </div>
    </Shell>
  );
}
