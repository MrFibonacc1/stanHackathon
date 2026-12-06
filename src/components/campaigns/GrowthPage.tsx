'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import {
  api, type CollabIdea, type GrowthCampaign, type GrowthMatch, type ViralVideo,
} from '@/lib/api-client';
import type { PersonId } from '@/lib/types';
import { AppShell } from '@/components/shell';
import { Button, ButtonLink, EmptyState, Spinner } from '@/components/ui';
import { AlertIcon, ArrowLeftIcon } from '@/components/ui/icons';
import { SampleBadge, Thumb, compact, creatorName } from '@/components/viral/bits';
import { videoHref } from '@/components/viral/VideoCard';
import {
  CopyButton, Meter, Monogram, PathChain, Reasons, Skeleton, SmallLabel, SparkIcon, UsersIcon, WebIcon,
  cardClass, fieldClass, firstName, pageClass, pct, roleLine,
} from './bits';
import { Cover } from './Cover';
import {
  PLATFORM_LABELS, PlatformIcon, SoftPill, SourceTag, categoryLabel, errorMessage, growthLook, isNotLive, tokenFor,
} from './growth';
import { Modal } from './Modal';
import { useViewer } from './useViewer';
import { GroupStrip } from './GroupStrip';
import { PrefHits } from '@/components/matches/MatchPrefsButton';

const FORMAT_LABELS: Record<string, string> = {
  skit: 'Skit', tutorial: 'Tutorial', vlog: 'Vlog', review: 'Review', talking_head: 'Talking head',
  montage: 'Montage', challenge: 'Challenge', interview: 'Interview', other: 'Other',
};

/* ---------- message dialog ---------- */

function MessageDialog({ match, viewer, onClose }: { match: GrowthMatch; viewer: PersonId; onClose: () => void }) {
  const viaMutual = match.hop === 2 && match.mutual;
  const to = viaMutual ? match.mutual! : match.partner;
  const [text, setText] = useState(match.introDraft);
  const [rewriting, setRewriting] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);

  const rewrite = async () => {
    setRewriting(true);
    setNote(null);
    try {
      const d = await api.draft({
        viewer, target: match.partner.id, kind: viaMutual ? 'intro_request' : 'direct',
        ...(viaMutual ? { introducer: match.mutual!.id } : {}),
        goal: 'make a collab video together so we both grow',
      });
      setText(d.text);
      setNote(d.source === 'ai' ? 'Rewritten by AI.' : 'Rewritten from a template.');
    } catch (err) {
      setNote(errorMessage(err, 'Could not rewrite it.'));
    } finally {
      setRewriting(false);
    }
  };

  return (
    <Modal
      title={viaMutual ? <>Ask {firstName(to.name)} for an intro</> : <>Message {firstName(to.name)}</>}
      subtitle={<>{viaMutual ? <>To {to.name}, about {match.partner.name}. </> : null}Edit it, copy it, and send it wherever you already talk. Stan Campaigns never sends messages for you.</>}
      onClose={onClose}
      wide
      footer={
        <>
          <Button variant="secondary" onClick={rewrite} disabled={rewriting}>
            {rewriting ? <Spinner size={14} /> : <SparkIcon />} {rewriting ? 'Rewriting' : 'Rewrite'}
          </Button>
          <CopyButton text={text} label="Copy message" onFallback={() => area.current?.select()} />
        </>
      }
    >
      <div className="flex items-center gap-3 rounded-[12px] bg-surface-2 px-3.5 py-3">
        <Monogram name={to.name} person={to} size={32} tone={viaMutual ? 'solid' : 'soft'} />
        <div className="min-w-0 text-[13px] leading-[18px]">
          <div className="truncate font-medium text-text">To {to.name}</div>
          <div className="truncate text-muted">{roleLine(to) ?? (viaMutual ? 'Your mutual friend' : 'Someone you know')}</div>
        </div>
      </div>
      <label htmlFor="growth-message" className="mt-5 block text-[13px] font-medium leading-[18px]">Your message</label>
      <textarea id="growth-message" ref={area} value={text} onChange={(e) => setText(e.target.value)} rows={10} className={`${fieldClass} mt-1.5 resize-y`} />
      {note && <p aria-live="polite" className="mt-2 text-[12px] leading-[17px] text-muted">{note}</p>}
    </Modal>
  );
}

/* ---------- inspiration videos ---------- */

const videoCache = new Map<string, Promise<ViralVideo | null>>();
function loadVideo(id: string): Promise<ViralVideo | null> {
  let p = videoCache.get(id);
  if (!p) {
    p = api.viralVideo(id).then((d) => d.video, () => { videoCache.delete(id); return null; });
    videoCache.set(id, p);
  }
  return p;
}

function Inspiration({ id }: { id: string }) {
  const [video, setVideo] = useState<ViralVideo | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    loadVideo(id).then((v) => { if (alive) setVideo(v); });
    return () => { alive = false; };
  }, [id]);

  return (
    <li className="min-w-0">
      <Link href={videoHref(id)} className="group flex items-center gap-3 rounded-[12px] p-1.5 transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent">
        {video ? <Thumb video={video} className="h-12 w-[72px] shrink-0 rounded-[8px]" iconSize={16} /> : <Skeleton className="h-12 w-[72px] shrink-0 !rounded-[8px]" />}
        <div className="min-w-0 flex-1">
          <div className="line-clamp-1 text-[13px] font-medium leading-[18px] text-text group-hover:underline group-hover:underline-offset-4">
            {video === undefined ? 'Loading video' : video?.title ?? 'Trending video'}
          </div>
          <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[12px] leading-[16px] text-muted">
            {video && <span className="truncate">{creatorName(video)}</span>}
            {video?.sample && <SampleBadge className="shrink-0" />}
          </div>
        </div>
      </Link>
    </li>
  );
}

/* ---------- one idea ---------- */

function ideaAsText(idea: CollabIdea, partnerName: string): string {
  return [
    idea.title.toUpperCase(),
    `Hook: ${idea.hook}`,
    `Format: ${FORMAT_LABELS[idea.format] ?? idea.format}${idea.platform ? ` · ${PLATFORM_LABELS[idea.platform]}` : ''}`,
    `You: ${idea.roles.you}`,
    `${partnerName}: ${idea.roles.partner}`,
    `Why it could work: ${idea.whyItWorks}`,
    ...(idea.inspirationVideoIds.length && typeof window !== 'undefined'
      ? [`Modelled on: ${idea.inspirationVideoIds.map((v) => window.location.origin + videoHref(v)).join(', ')}`]
      : []),
  ].join('\n');
}

function IdeaCard({ idea, partnerName, index }: { idea: CollabIdea; partnerName: string; index: number }) {
  const partner = firstName(partnerName);
  return (
    <li className="min-w-0 rounded-[16px] border border-border bg-surface-2/50 p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-mono text-[11px] text-faint">IDEA {String(index + 1).padStart(2, '0')}</span>
        <SoftPill className="ml-1 bg-surface">{FORMAT_LABELS[idea.format] ?? idea.format}</SoftPill>
        {idea.platform && <SoftPill className="bg-surface"><PlatformIcon platform={idea.platform} size={12} />{PLATFORM_LABELS[idea.platform]}</SoftPill>}
      </div>
      <h4 className="mt-2.5 text-[15px] font-semibold leading-[21px] text-text">{idea.title}</h4>
      <p className="mt-2 text-[18px] font-semibold leading-[25px] tracking-[-0.015em] text-text [text-wrap:pretty]">&ldquo;{idea.hook}&rdquo;</p>
      <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
        <div className="rounded-[12px] bg-surface p-3"><SmallLabel>You</SmallLabel><p className="mt-1 text-[14px] leading-[20px]">{idea.roles.you}</p></div>
        <div className="rounded-[12px] bg-surface p-3"><SmallLabel>{partner}</SmallLabel><p className="mt-1 text-[14px] leading-[20px]">{idea.roles.partner}</p></div>
      </div>
      <div className="mt-4">
        <SmallLabel>Why it could go viral</SmallLabel>
        <p className="mt-1 text-[14px] leading-[21px] text-text">{idea.whyItWorks}</p>
      </div>
      {idea.inspirationVideoIds.length > 0 && (
        <div className="mt-4">
          <SmallLabel>Modelled on these trending videos</SmallLabel>
          <ul className="mt-1.5 grid gap-1 sm:grid-cols-2">
            {idea.inspirationVideoIds.slice(0, 4).map((v) => <Inspiration key={v} id={v} />)}
          </ul>
        </div>
      )}
      <div className="mt-4 flex justify-end">
        <CopyButton text={ideaAsText(idea, partnerName)} label="Copy as text" />
      </div>
    </li>
  );
}

/* ---------- one match ---------- */

function MatchCard({ match, rank, campaignId, viewer, exploreHref, onIdeas }: {
  match: GrowthMatch; rank: number; campaignId: string; viewer: PersonId; exploreHref: string; onIdeas: (m: GrowthMatch) => void;
}) {
  const [messaging, setMessaging] = useState(false);
  const [showIdeas, setShowIdeas] = useState(false);
  const [more, setMore] = useState<{ state: 'idle' | 'loading' } | { state: 'error'; message: string }>({ state: 'idle' });
  const role = roleLine(match.partner);
  const viaMutual = match.hop === 2 && match.mutual;
  // Counts of 0 mean "not seen", not "no followers"; fall back to the audience-fit sentence then.
  const seen = match.followersSeen && match.followersSeen.partner > 0 && match.followersSeen.you > 0 ? match.followersSeen : null;

  const moreIdeas = async () => {
    setMore({ state: 'loading' });
    try {
      onIdeas(await api.growthIdeas(campaignId, viewer, match.partner.id, tokenFor(viewer)));
      setMore({ state: 'idle' });
    } catch (err) {
      setMore({ state: 'error', message: isNotLive(err) ? 'New ideas are being switched on. Try again shortly.' : errorMessage(err, 'Could not get new ideas.') });
    }
  };

  return (
    <li className={`${cardClass} min-w-0 p-5 sm:p-6`}>
      <div className="flex items-start gap-3.5">
        <Monogram name={match.partner.name} person={match.partner} size={44} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="text-[17px] font-semibold leading-[24px] tracking-[-0.01em]">{match.partner.name}</h3>
            {match.partner.isUploader && <span className="inline-flex h-5 items-center rounded-full bg-surface-2 px-2 text-[11px] font-medium leading-none text-muted">On Stan Campaigns</span>}
          </div>
          {role && <p className="line-clamp-2 text-[14px] leading-[20px] text-muted">{role}</p>}
          <PrefHits hits={match.prefHits} className="mt-1.5" />
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <span className="font-mono text-[11px] text-faint">#{rank}</span>
          <Meter value={match.score} label={`Compatibility ${pct(match.score)} out of 100`} />
        </div>
      </div>

      <p className="mt-4 text-[14px] leading-[20px]">
        {viaMutual ? (
          <><span className="text-muted">One friend away, through </span><span className="font-medium">{match.mutual!.name}</span></>
        ) : match.hop === 1 ? (
          <span className="text-muted">You already know {firstName(match.partner.name)}</span>
        ) : (
          <span className="text-muted">In your web</span>
        )}
      </p>
      {match.path && match.path.people.length > 2 && <div className="mt-3"><PathChain path={match.path} /></div>}

      <Reasons items={match.reasons} className="mt-4" />
      {match.personalityFit?.reason && <p className="mt-2 text-[13px] leading-[18px] text-muted"><span className="font-medium text-text">Personality fit: </span>{match.personalityFit.reason}</p>}
      {(match.sharedNiches.length > 0 || match.audienceFit || seen) && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {match.sharedNiches.map((n) => <SoftPill key={n}>{categoryLabel(n)}</SoftPill>)}
          {seen ? (
            <span className="min-w-0 text-[12px] leading-[17px] text-muted" title={match.audienceFit || undefined}>
              {firstName(match.partner.name)} ~{compact(seen.partner)} followers seen · you ~{compact(seen.you)}
            </span>
          ) : match.audienceFit ? (
            <span className="min-w-0 text-[12px] leading-[17px] text-muted">{match.audienceFit}</span>
          ) : null}
        </div>
      )}

      <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <Button onClick={() => setMessaging(true)}>{viaMutual ? <>Ask {firstName(match.mutual!.name)} for an intro</> : 'Draft a message'}</Button>
        <ButtonLink href={exploreHref} variant="ghost" prefetch={false} className="sm:ml-auto"><WebIcon /> See in web</ButtonLink>
      </div>

      <div className="mt-5 border-t border-border pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={() => setShowIdeas((o) => !o)} aria-expanded={showIdeas}
            className="-ml-2 inline-flex h-9 items-center gap-2 rounded-full px-2 text-[14px] font-semibold hover:bg-surface-2">
            <SparkIcon size={14} />Ideas to film with {firstName(match.partner.name)}
            <span className="font-mono text-[12px] font-normal text-faint">{match.ideas.length}</span>
            <ChevronDown size={15} aria-hidden className={`text-muted transition-transform ${showIdeas ? 'rotate-180' : ''}`} />
          </button>
          {showIdeas && (
            <Button variant="secondary" size="sm" onClick={moreIdeas} disabled={more.state === 'loading'}>
              {more.state === 'loading' ? <Spinner size={13} /> : <SparkIcon size={14} />}
              {more.state === 'loading' ? 'Thinking' : 'More ideas'}
            </Button>
          )}
        </div>
        {showIdeas && (<>
        {more.state === 'error' && (
          <p role="alert" className="mt-2 flex items-start gap-2 text-[13px] leading-[18px] text-danger"><AlertIcon className="mt-px shrink-0" />{more.message}</p>
        )}
        {match.ideas.length === 0 ? (
          <p className="mt-3 text-[14px] leading-[20px] text-muted">No ideas yet. Ask for more ideas to get a fresh set.</p>
        ) : (
          <ol className={`mt-3 flex flex-col gap-3 transition-opacity ${more.state === 'loading' ? 'opacity-50' : ''}`}>
            {match.ideas.map((idea, i) => <IdeaCard key={idea.id} idea={idea} partnerName={match.partner.name} index={i} />)}
          </ol>
        )}
        </>)}
      </div>

      {messaging && <MessageDialog match={match} viewer={viewer} onClose={() => setMessaging(false)} />}
    </li>
  );
}

/* ---------- page ---------- */

type Load =
  | { state: 'loading' }
  | { state: 'off' }
  | { state: 'error'; message: string; notFound: boolean }
  | { state: 'ready'; g: GrowthCampaign };

export function GrowthPage() {
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(params.id ?? '');
  const viewer = useViewer();
  const { viewerId, withViewer } = viewer;
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    api.growthCampaign(id)
      .then((g) => { if (alive) setLoad({ state: 'ready', g }); })
      .catch((err: unknown) => {
        if (!alive) return;
        if (isNotLive(err)) setLoad({ state: 'off' });
        else setLoad({ state: 'error', message: errorMessage(err, 'Could not load this growth campaign.'), notFound: (err as { status?: number }).status === 404 });
      });
    return () => { alive = false; };
  }, [id, attempt]);

  const retry = () => { setLoad({ state: 'loading' }); setAttempt((n) => n + 1); };
  const g = load.state === 'ready' ? load.g : null;
  // The campaign belongs to its owner; actions run as them.
  const actor = g?.owner.id ?? viewerId;
  const replaceMatch = (m: GrowthMatch) => {
    setLoad((cur) => cur.state === 'ready'
      ? { state: 'ready', g: { ...cur.g, matches: cur.g.matches.map((x) => (x.partner.id === m.partner.id ? m : x)) } }
      : cur);
  };
  const ideaCount = g ? g.matches.reduce((n, m) => n + m.ideas.length, 0) : 0;

  return (
    <AppShell active="campaigns" title={g ? `Grow in ${categoryLabel(g.category)}` : 'Growth campaign'}>
      <div className={pageClass}>
        <Link href={withViewer('/campaigns')} className="-ml-2 inline-flex h-9 items-center gap-1.5 rounded-full px-2 text-[13px] text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-text">
          <ArrowLeftIcon /> All campaigns
        </Link>

        {load.state === 'off' ? (
          <div role="status" className="mt-6">
            <EmptyState
              icon={<SparkIcon size={20} />}
              title="Growth campaigns are being switched on"
              actions={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button variant="secondary" size="sm" onClick={retry}>Try again</Button>
                  <ButtonLink href={withViewer('/campaigns')} variant="ghost" size="sm">Back to campaigns</ButtonLink>
                </div>
              }
            >
              Matching and collab ideas are not live on this server yet. Check back in a minute.
            </EmptyState>
          </div>
        ) : load.state === 'error' ? (
          <div role="alert" className="mt-6">
            <EmptyState
              icon={<AlertIcon size={20} />}
              title={load.notFound ? 'This growth campaign was not found' : 'This growth campaign did not load'}
              actions={
                <div className="flex flex-wrap justify-center gap-2">
                  {!load.notFound && <Button variant="secondary" size="sm" onClick={retry}>Try again</Button>}
                  <ButtonLink href={withViewer('/campaigns?grow=1')} variant={load.notFound ? 'primary' : 'ghost'} size="sm">Start a new one</ButtonLink>
                </div>
              }
            >
              {load.message}
            </EmptyState>
          </div>
        ) : !g ? (
          <div aria-busy aria-label="Loading growth campaign">
            <Skeleton className="mt-4 h-[150px] w-full !rounded-[24px] sm:h-[200px]" />
            <Skeleton className="mt-6 h-11 w-3/4 max-w-[520px]" /><Skeleton className="mt-4 h-5 w-1/2 max-w-[360px]" />
            <div className="mt-10 flex flex-col gap-4"><Skeleton className="h-72 w-full rounded-[16px]" /><Skeleton className="h-72 w-full rounded-[16px]" /></div>
          </div>
        ) : (
          <>
            <header className="mt-4">
              <Cover campaign={growthLook(g)} variant="header" className="mb-6 h-[150px] rounded-[24px] sm:h-[200px]">
                <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/35 to-transparent p-5 sm:p-7">
                  <span className="inline-flex items-center gap-1.5 self-start rounded-full bg-black/25 px-2.5 py-1 text-[11px] font-medium uppercase leading-none tracking-[0.08em] text-white/90 backdrop-blur-sm">
                    Growth campaign
                  </span>
                  <span className="mt-2 text-[30px] font-bold leading-[32px] tracking-[-0.045em] sm:text-[40px] sm:leading-[42px]">{categoryLabel(g.category)}</span>
                </div>
              </Cover>
              <h1 className="max-w-[820px] text-[30px] font-bold leading-[34px] tracking-[-0.035em] [text-wrap:balance] sm:text-[40px] sm:leading-[44px]">
                {g.goal || `Grow in ${categoryLabel(g.category).toLowerCase()} with people who fit you`}
              </h1>
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-[14px] leading-[20px] text-muted">
                <span>For {g.owner.name}</span>
                <span aria-hidden>·</span>
                <span>{g.matches.length} {g.matches.length === 1 ? 'match' : 'matches'}, {ideaCount} {ideaCount === 1 ? 'idea' : 'ideas'}</span>
                {typeof g.followerGoal === 'number' && g.followerGoal > 0 && <SoftPill>Goal {compact(g.followerGoal)} followers</SoftPill>}
                {typeof g.timeframeWeeks === 'number' && g.timeframeWeeks > 0 && <SoftPill>{g.timeframeWeeks} weeks</SoftPill>}
                {g.reach === 'new' && <SoftPill>Only people one friend away</SoftPill>}
                {g.platforms.length > 0 && (
                  <span className="flex items-center gap-1.5" aria-label={`Platforms: ${g.platforms.map((p) => PLATFORM_LABELS[p]).join(', ')}`}>
                    {g.platforms.map((p) => <span key={p} title={PLATFORM_LABELS[p]}><PlatformIcon platform={p} size={15} /></span>)}
                  </span>
                )}
                <SourceTag source={g.source} />
              </div>
              <p className="mt-3 max-w-[680px] text-[13px] leading-[19px] text-faint">
                {g.source === 'ai' ? 'Ideas written by AI from trending videos and both of your niches.' : 'Ideas built from templates, trending videos and both of your niches, without AI.'}{' '}
                Videos marked Sample data are demo videos, not real ones.
              </p>
            </header>

            {viewerId && <GroupStrip key={`${g.id}|${viewerId}`} campaignId={g.id} hostId={g.owner.id} viewerId={viewerId} viewerName={g.owner.id === viewerId ? g.owner.name : viewer.viewerName} />}

            <section aria-labelledby="growth-matches" className="mt-10">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2 id="growth-matches" className="text-[22px] font-semibold leading-[28px] tracking-[-0.025em]">
                  Your best fits{g.matches.length > 0 && <span className="ml-2 font-mono text-[15px] font-normal text-faint">{g.matches.length}</span>}
                </h2>
                <div className="flex flex-wrap items-center gap-3">
                  <p className="text-[13px] leading-[18px] text-muted">
                    Ranked by compatibility. {g.reach === 'new' ? 'Everyone is one friend away.' : 'Everyone is someone you know or one friend away.'}
                  </p>
                </div>
              </div>
              {g.matches.length === 0 || !actor ? (
                <div className="mt-5">
                  <EmptyState
                    icon={<UsersIcon size={20} />}
                    title="No one fits yet — grow your web"
                    actions={
                      <div className="flex flex-wrap justify-center gap-2">
                        <ButtonLink href="/upload" size="sm">Grow your web</ButtonLink>
                        <ButtonLink href={withViewer('/campaigns?grow=1')} variant="secondary" size="sm">Try another niche</ButtonLink>
                      </div>
                    }
                  >
                    We only match you with people you know or a real friend can introduce. Add your LinkedIn or Instagram export, or ask a friend to add theirs.
                  </EmptyState>
                </div>
              ) : (
                <ol className="mt-5 flex flex-col gap-5">
                  {g.matches.map((m, i) => (
                    <MatchCard
                      key={m.partner.id}
                      match={m}
                      rank={i + 1}
                      campaignId={g.id}
                      viewer={actor}
                      exploreHref={`/explore?viewer=${encodeURIComponent(actor)}&focus=${encodeURIComponent(m.partner.id)}`}
                      onIdeas={replaceMatch}
                    />
                  ))}
                </ol>
              )}
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
