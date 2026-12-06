'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, ApiError, type Campaign, type CampaignTeam } from '@/lib/api-client';
import { Button, ButtonLink, Spinner } from '@/components/ui';
import { AlertIcon, CheckIcon } from '@/components/ui/icons';
import type { PersonId } from '@/lib/types';
import { CreditBadge } from '@/components/credit/CreditBadge';
import { creditHref, useCredit } from '@/components/credit/useCredit';
import { AfterCampaign } from './AfterCampaign';
import { CampaignIdeas } from './CampaignIdeas';
import { Monogram, Pill, SparkIcon, UsersIcon, cardClass, firstName, roleLine } from './bits';
import { money } from './discoverData';
import { memberToken, usd } from './teamUtil';

type Member = CampaignTeam['members'][number];

/** "Direct contact", "Through Maya", from the viewer's warmest path to this member. */
function Connection({ viewerId, member }: { viewerId: PersonId; member: Member }) {
  const [text, setText] = useState<string | null>(null);
  const self = member.id === viewerId;
  useEffect(() => {
    if (self) return;
    let alive = true;
    api.person(viewerId, member.id)
      .then((d) => {
        if (!alive) return;
        const p = d.path;
        if (!p.found) setText('Not in your web yet');
        else if (p.hops <= 1) setText('Direct contact');
        else if (p.hops === 2) setText(`Through ${firstName(p.people[1]?.name ?? 'a friend')}`);
        else setText(`${p.hops} steps away`);
      })
      .catch(() => { if (alive) setText(''); });
    return () => { alive = false; };
  }, [viewerId, member.id, self]);
  if (self) return <span>You</span>;
  return text ? <span>{text}</span> : text === '' ? null : <span className="inline-block h-3 w-20 animate-pulse rounded bg-surface-2 align-middle" aria-hidden />;
}

type Load =
  | { state: 'loading' }
  | { state: 'missing' }
  | { state: 'error'; message: string }
  | { state: 'ready'; team: CampaignTeam; forKey: string };

export function TeamCard({ campaign, viewerId, viewerName }: { campaign: Campaign; viewerId: PersonId; viewerName: string }) {
  /** What the creator picked before joining (null = the campaign's default, or the saved mode once joined). */
  const [mode, setMode] = useState<'solo' | 'team' | null>(null);
  const key = `${campaign.id}|${viewerId}|${mode ?? ''}`;
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [join, setJoin] = useState<{ state: 'idle' | 'busy' } | { state: 'error'; message: string }>({ state: 'idle' });
  const viewerCredit = useCredit(viewerId);

  useEffect(() => {
    let alive = true;
    api.campaignTeam(campaign.id, viewerId, mode ?? undefined)
      .then((team) => { if (alive) setLoad({ state: 'ready', team, forKey: key }); })
      .catch((err: unknown) => {
        if (!alive) return;
        if (err instanceof ApiError && err.status === 404) setLoad({ state: 'missing' });
        else setLoad({ state: 'error', message: err instanceof Error ? err.message : 'Could not load the team.' });
      });
    return () => { alive = false; };
  }, [campaign.id, viewerId, mode, key, attempt]);

  const sizeLabel = campaign.teamSize === 'auto' ? 'Team size set by trends' : typeof campaign.teamSize === 'number' && campaign.teamSize > 1 ? `Brand suggests a team of ${campaign.teamSize}` : null;
  const shownMode = load.state === 'ready' ? load.team.mode : mode;
  const joinedNow = load.state === 'ready' && !!load.team.members.find((m) => m.id === viewerId)?.joined;

  const header = (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="team-title" className="text-[22px] font-semibold leading-[28px] tracking-[-0.025em]">{shownMode === 'solo' ? 'Making it solo' : 'Your team'}</h2>
        {sizeLabel && <span className="text-[13px] text-muted">{sizeLabel}</span>}
      </div>
      {!joinedNow && campaign.status !== 'completed' && (
        <div role="radiogroup" aria-label="How do you want to make it?" className="inline-flex w-fit rounded-full bg-surface-2 p-1">
          {(['solo', 'team'] as const).map((m) => (
            <button key={m} type="button" role="radio" aria-checked={shownMode === m}
              onClick={() => { if (shownMode !== m) { setMode(m); setLoad({ state: 'loading' }); setJoin({ state: 'idle' }); } }}
              className={`h-9 rounded-full px-4 text-[14px] font-medium transition-colors ${shownMode === m ? 'bg-surface text-text shadow-sm' : 'text-muted hover:text-text'}`}>
              {m === 'solo' ? 'Solo' : 'With a team'}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  if (load.state === 'loading' || (load.state === 'ready' && load.forKey !== key)) {
    return (
      <section aria-labelledby="team-title" aria-busy className={`${cardClass} p-5 sm:p-6`}>
        {header}
        <div className="mt-5 flex flex-col gap-3">
          {[0, 1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded-[12px] bg-surface-2" />)}
        </div>
      </section>
    );
  }
  if (load.state === 'missing') {
    return (
      <section aria-labelledby="team-title" className={`${cardClass} p-5 sm:p-6`}>
        {header}
        <p className="mt-3 text-[14px] leading-[20px] text-muted">
          Team matching for this campaign is not switched on yet. When it is, Stan Campaigns picks the closest people to fill the team and splits the campaign evenly.
        </p>
      </section>
    );
  }
  if (load.state === 'error') {
    return (
      <section aria-labelledby="team-title" className={`${cardClass} p-5 sm:p-6`}>
        {header}
        <p role="alert" className="mt-3 flex items-start gap-2 text-[14px] leading-[20px] text-danger"><AlertIcon className="mt-0.5 shrink-0" />{load.message}</p>
        <Button variant="secondary" size="sm" className="mt-3" onClick={() => { setLoad({ state: 'loading' }); setAttempt((n) => n + 1); }}>Try again</Button>
      </section>
    );
  }

  const team = load.team;
  const me = team.members.find((m) => m.id === viewerId);
  const joined = !!me?.joined;
  const completed = campaign.status === 'completed';
  const min = campaign.minCreditScore;
  const myScore = viewerCredit.state === 'ready' ? viewerCredit.credit.score : undefined;
  const belowMin = typeof min === 'number' && typeof myScore === 'number' && myScore < min;
  const bonusFor = new Map(team.firstTimerBonus.map((b) => [b.person.id, b.amountUsd]));
  const shareFor = new Map(team.split.map((s) => [s.person.id, s]));

  const doJoin = async () => {
    setJoin({ state: 'busy' });
    try {
      const next = await api.joinCampaignTeam(campaign.id, viewerId, memberToken(viewerId), team.mode);
      setLoad({ state: 'ready', team: next, forKey: key });
      setJoin({ state: 'idle' });
    } catch (err) {
      setJoin({ state: 'error', message: err instanceof Error ? err.message : 'Could not join the team.' });
    }
  };

  return (
    <section aria-labelledby="team-title" className={`${cardClass} min-w-0 p-5 sm:p-6`}>
      {header}
      <p className="mt-2 text-[14px] leading-[20px] text-muted">{team.reason}</p>
      {team.trendReason && (
        <p className="mt-2 flex items-start gap-2 text-[13px] leading-[18px] text-muted">
          <SparkIcon size={13} className="mt-[3px] shrink-0 text-accent" /><span>{team.trendReason}</span>
        </p>
      )}

      <ul className="mt-5 flex flex-col">
        {team.members.map((m) => {
          const share = shareFor.get(m.id);
          const bonus = bonusFor.get(m.id);
          const you = m.id === viewerId;
          return (
            <li key={m.id} className="flex flex-col gap-3 border-t border-border py-4 first:border-t-0 first:pt-0 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <Monogram name={m.name} person={m} size={40} tone={you ? 'you' : 'soft'} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-[15px] font-semibold leading-[20px]">{you ? `${m.name} (you)` : m.name}</span>
                    <CreditBadge subject={m.id} viewer={viewerId} />
                    {m.videoRole && (
                      <span className="inline-flex h-[22px] items-center rounded-full bg-accent/10 px-2 text-[11px] font-medium text-accent" title="Their part on camera">{m.videoRole.label}</span>
                    )}
                    {m.joined && (
                      <span className="inline-flex h-[22px] items-center gap-1 rounded-full bg-success/12 px-2 text-[11px] font-medium text-success"><CheckIcon size={11} />Joined</span>
                    )}
                  </div>
                  {roleLine(m) && <p className="truncate text-[13px] leading-[18px] text-muted">{roleLine(m)}</p>}
                  <p className="text-[12px] leading-[17px] text-faint"><Connection viewerId={viewerId} member={m} /></p>
                  {m.videoRole && <p className="mt-0.5 text-[12px] leading-[17px] text-muted">{m.videoRole.why}</p>}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pl-[52px] sm:shrink-0 sm:justify-end sm:pl-0">
                {share && (
                  <Pill className="font-mono" title="Even split of the team's earnings, pending until the campaign is done">
                    {share.sharePct}%{share.amountUsd > 0 ? <> · {usd(share.amountUsd)}</> : ' of earnings'}
                  </Pill>
                )}
                {typeof bonus === 'number' && bonus > 0 && (
                  <Pill className="bg-accent-soft text-accent" title="Platform-funded bonus for a first campaign">
                    <SparkIcon size={12} /> +{usd(bonus)} first campaign{team.bonusTerms.final ? '' : ' · not final'}
                  </Pill>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {/* Even split bar */}
      {team.split.length > 0 && (
        <div className="mt-2 rounded-[12px] bg-surface-2 p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <span className="text-[13px] font-medium">{team.split.length > 1 ? 'Even split · earnings (pending)' : 'Your earnings (pending)'}</span>
            <span className="font-mono text-[12px] text-muted">{team.payoutNote}</span>
          </div>
          <div className="mt-3 flex h-2 gap-[3px] overflow-hidden rounded-full" aria-hidden>
            {team.split.map((s) => (
              <span key={s.person.id} className={s.person.id === viewerId ? 'bg-accent' : 'bg-text/70'} style={{ width: `${s.sharePct}%` }} />
            ))}
          </div>
          <p className="mt-3 text-[12px] leading-[17px] text-muted">
            No money moves yet. The brand&apos;s budget is recorded as a commitment and each share stays pending until payments are switched on.
            {team.firstTimerBonus.length > 0 && <> First-timers get a {usd(team.bonusTerms.amountUsd)} bonus from Stan Campaigns for taking the risk{team.bonusTerms.final ? '' : ' (amount not final)'}.</>}
          </p>
        </div>
      )}

      {/* Join */}
      {!completed && (
        <div className="mt-5 border-t border-border pt-4">
          {joined ? (
            <p className="flex items-center gap-2 text-[14px] font-medium text-success"><CheckIcon /> {team.mode === 'solo' ? 'You joined solo' : 'You joined this team'}{viewerName ? `, ${firstName(viewerName)}` : ''}.</p>
          ) : !me ? (
            <p className="text-[14px] leading-[20px] text-muted">You are not on this suggested team. Switch who you are viewing as to see theirs.</p>
          ) : belowMin ? (
            <div className="rounded-[12px] border border-warning/40 bg-warning/8 p-4">
              <p className="text-[14px] font-medium leading-[20px]">This brand asks for a Stan credit of {min}+. Yours is {myScore}.</p>
              <p className="mt-1 text-[13px] leading-[19px] text-muted">
                You can still see the campaign. To join, finish a campaign that has no minimum, deliver on time and get rated by teammates.
              </p>
              <ButtonLink href={creditHref(viewerId, viewerId)} variant="secondary" size="sm" className="mt-3">How to raise your score</ButtonLink>
            </div>
          ) : (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Button onClick={doJoin} disabled={join.state === 'busy'}>
                {join.state === 'busy' ? <Spinner size={14} /> : <UsersIcon />} {join.state === 'busy' ? 'Joining' : team.mode === 'solo' ? 'Join solo' : 'Join with this team'}
              </Button>
              {typeof min === 'number' && <span className="text-[12px] text-muted">Needs Stan credit {min}+{typeof myScore === 'number' ? `, you have ${myScore}` : ''}.</span>}
            </div>
          )}
          {join.state === 'error' && (
            <p role="alert" className="mt-3 flex items-start gap-2 text-[13px] leading-[18px] text-danger"><AlertIcon className="mt-px shrink-0" />{join.message}</p>
          )}
        </div>
      )}

      {joined && !completed && <CampaignIdeas campaignId={campaign.id} viewerId={viewerId} mode={team.mode} />}

      {(joined || completed) && me && (
        <AfterCampaign campaign={campaign} team={team} viewerId={viewerId} />
      )}

      <p className="mt-4 text-[12px] text-faint">
        <Link href={creditHref(viewerId, viewerId)} className="underline-offset-4 hover:text-text hover:underline">What is Stan credit?</Link>
        {typeof campaign.budget === 'number' && <> · Campaign budget {money(campaign.budget)} (recorded)</>}
      </p>
    </section>
  );
}
