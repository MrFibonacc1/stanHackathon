'use client';

import { ArrowRight, Bell, Gauge, Brain, Eye, Handshake, Inbox, Megaphone, Upload, Wallet } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ApiError, type CreatorDashboard, type DashboardCampaign, type IntroRequest } from '@/lib/api-client';
import type { PersonId } from '@/lib/types';
import { AppShell } from '@/components/shell';
import { Avatar, Badge, ButtonLink, Card, EmptyState, cn, type BadgeTone } from '@/components/ui';
import { AlertIcon } from '@/components/ui/icons';
import { Skeleton, pageClass } from '@/components/campaigns/bits';
import { useViewer } from '@/components/campaigns/useViewer';
import { STATUS_LABEL } from '@/components/intros/shared';
import { Sparkline, ViewsBars } from './charts';
import { LiveDot } from './tracking';
import { ConnectToast, VideosCard } from './VideosCard';
import { compact, firstName, loadDashboard, shortDate, timeAgo, usd, withViewer } from './data';

type Load =
  | { state: 'loading' }
  | { state: 'ready'; d: CreatorDashboard; forKey: string }
  | { state: 'nodata' }
  | { state: 'error'; message: string };

/* ---------- small pieces ---------- */

function CardHead({ title, action, icon }: { title: string; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.01em] text-text">
        {icon && <span className="text-muted [&_svg]:size-[17px]">{icon}</span>}
        {title}
      </h2>
      {action && <div className="shrink-0 text-[13px]">{action}</div>}
    </div>
  );
}

function MoreLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1 font-medium text-accent hover:underline">
      {children}
      <ArrowRight size={14} aria-hidden />
    </Link>
  );
}

function Kpi({ label, icon, children, foot, href }: { label: string; icon: ReactNode; children: ReactNode; foot?: ReactNode; href?: string }) {
  const body = (
    <>
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-medium text-muted">{label}</span>
        <span className="text-faint [&_svg]:size-[17px]">{icon}</span>
      </div>
      <div className="mt-3">{children}</div>
      {foot && <div className="mt-2 text-[12.5px] leading-[18px] text-muted">{foot}</div>}
    </>
  );
  return href ? (
    <Link
      href={href}
      className="block rounded-lg border border-border bg-surface p-5 shadow-sm transition-[background-color,border-color] duration-[160ms] hover:border-border-strong hover:bg-surface-2/60"
    >
      {body}
    </Link>
  ) : (
    <Card>{body}</Card>
  );
}

const BigNum = ({ children, accent = false }: { children: ReactNode; accent?: boolean }) => (
  <span className={cn('num text-[30px] font-bold leading-[34px] tracking-[-0.03em]', accent ? 'text-accent' : 'text-text')}>{children}</span>
);

const CAMPAIGN_STATUS: Record<DashboardCampaign['status'], { label: string; tone: BadgeTone }> = {
  invited: { label: 'Invited', tone: 'accent' },
  in_progress: { label: 'In progress', tone: 'warning' },
  completed: { label: 'Done', tone: 'success' },
};

function introLine(r: IntroRequest): string {
  switch (r.myRole) {
    case 'introducer': return `${r.requester.name} wants to meet ${r.target.name}`;
    case 'target': return `${r.requester.name} wants to meet you`;
    default: return `You asked to meet ${r.target.name}`;
  }
}

/* ---------- sections ---------- */

function KpiRow({ d, link }: { d: CreatorDashboard; link: (h: string) => string }) {
  const { stats, earnings, credit } = d;
  const history = credit.history.map((h) => h.score);
  const first = history[0];
  const change = first !== undefined ? credit.score - first : 0;
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Kpi
        label="Views"
        icon={<Eye />}
        href="#videos"
        foot={d.tracked.count > 0
          ? `${compact(d.tracked.views)} live from ${d.tracked.count} tracked ${d.tracked.count === 1 ? 'video' : 'videos'}`
          : `${compact(stats.likesTotal)} likes · ${stats.campaignsCompleted} campaigns done`}
      >
        <BigNum>{compact(stats.viewsTotal)}</BigNum>
      </Kpi>
      <Kpi
        label="Earned"
        icon={<Wallet />}
        foot={earnings.expectedUsd > 0 ? `${usd(earnings.expectedUsd)} more expected` : 'Nothing more expected yet'}
      >
        <div className="flex flex-wrap items-baseline gap-2">
          <BigNum accent>{usd(earnings.earnedUsd)}</BigNum>
          {!earnings.final && <Badge tone="neutral">Estimated</Badge>}
        </div>
      </Kpi>
      <Kpi label="Stan credit" icon={<Gauge />} href={link('/credit')} foot={change !== 0 ? `${change > 0 ? '+' : ''}${change} since ${shortDate(credit.history[0].at)}` : 'Steady lately'}>
        <div className="flex items-end justify-between gap-3">
          <div className="flex items-baseline gap-2">
            <BigNum accent>{credit.score}</BigNum>
            <Badge tone="accent">{credit.band}</Badge>
          </div>
          <Sparkline values={history} width={88} height={30} label={`Credit score over time, now ${credit.score}`} />
        </div>
      </Kpi>
      <Kpi label="Waiting on you" icon={<Bell />} href="#waiting" foot={d.unread > 0 ? 'Intros to answer and invites to join' : 'You are all caught up'}>
        <BigNum accent={d.unread > 0}>{d.unread}</BigNum>
      </Kpi>
    </div>
  );
}

function ViewsCard({ d }: { d: CreatorDashboard }) {
  const titles = new Map(d.campaigns.map((c) => [c.campaignId, c.title]));
  const bars = d.viewsByCampaign.slice(-8).map((v) => ({ id: v.campaignId, label: titles.get(v.campaignId) ?? 'Campaign', value: v.views, at: v.at }));
  return (
    <Card className="xl:col-span-2">
      <CardHead title="Views by campaign" icon={<Eye />} action={bars.length > 0 && <span className="text-muted">Last {bars.length}</span>} />
      {bars.length === 0 ? (
        <p className="py-10 text-center text-[14px] text-muted">Views show up here once a campaign is done.</p>
      ) : (
        <ViewsBars bars={bars} />
      )}
    </Card>
  );
}

function EarningsCard({ d }: { d: CreatorDashboard }) {
  const b = d.earnings.breakdown;
  const rows = [
    { label: 'Campaigns', earned: b.campaignsEarnedUsd, later: b.campaignsExpectedUsd },
    { label: 'Intros', earned: b.introsEarnedUsd, later: b.introsPendingUsd },
    { label: 'Referrals', earned: b.referralsEarnedUsd, later: b.referralsPendingUsd },
  ];
  return (
    <Card>
      <CardHead title="Earnings" icon={<Wallet />} action={!d.earnings.final && <Badge tone="neutral">Not final</Badge>} />
      <table className="w-full text-[14px]">
        <thead>
          <tr className="text-left text-[12px] text-faint">
            <th className="pb-2 font-medium">From</th>
            <th className="pb-2 pl-3 text-right font-medium">Earned</th>
            <th className="pb-2 pl-3 text-right font-medium">Expected</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className="border-t border-border">
              <td className="py-2.5 text-text">{r.label}</td>
              <td className="num py-2.5 pl-3 text-right font-medium text-text">{usd(r.earned)}</td>
              <td className="num py-2.5 pl-3 text-right text-muted">{usd(r.later)}</td>
            </tr>
          ))}
          <tr className="border-t border-border">
            <td className="pt-2.5 font-semibold">Total</td>
            <td className="num pt-2.5 pl-3 text-right font-semibold text-accent">{usd(d.earnings.earnedUsd)}</td>
            <td className="num pt-2.5 pl-3 text-right font-medium text-muted">{usd(d.earnings.expectedUsd)}</td>
          </tr>
        </tbody>
      </table>
      <p className="mt-4 text-[12.5px] leading-[18px] text-faint">Estimates only. Amounts are not final and no money has moved.</p>
    </Card>
  );
}

function WaitingCard({ d, link }: { d: CreatorDashboard; link: (h: string) => string }) {
  const items = d.notifications.filter((n) => n.actionable);
  return (
    <Card id="waiting" className="scroll-mt-6">
      <CardHead title="Waiting on you" icon={<Inbox />} action={items.length > 0 && <Badge tone="accent" mono>{items.length}</Badge>} />
      {items.length === 0 ? (
        <p className="py-6 text-center text-[14px] text-muted">Nothing needs you right now.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((n) => (
            <li key={n.id} className="flex flex-col gap-3 rounded-md border border-border bg-surface-2/50 p-3.5 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-[14px] leading-[20px] text-text">{n.text}</p>
                <p className="mt-0.5 text-[12px] text-faint">{timeAgo(n.at)}</p>
              </div>
              <ButtonLink href={link(n.href)} size="sm" variant="accent" className="self-start sm:self-auto">
                {n.kind === 'team_invite' ? 'View invite' : n.kind.startsWith('intro') ? 'Answer' : 'Open'}
              </ButtonLink>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function IntrosCard({ d, link }: { d: CreatorDashboard; link: (h: string) => string }) {
  const { intros, stats } = d;
  return (
    <Card>
      <CardHead title="Your intros" icon={<Handshake />} action={<MoreLink href={link('/intros')}>All intros</MoreLink>} />
      <dl className="mb-4 grid grid-cols-3 gap-2 text-center">
        {[
          { k: 'Waiting on you', v: intros.waitingOnYou },
          { k: 'You asked, open', v: intros.outgoingOpen },
          { k: 'Intros made', v: stats.introsMade },
        ].map((s) => (
          <div key={s.k} className="rounded-md bg-surface-2/60 px-2 py-3">
            <dd className="num text-[20px] font-bold leading-6 text-text">{s.v}</dd>
            <dt className="mt-0.5 text-[12px] leading-4 text-muted">{s.k}</dt>
          </div>
        ))}
      </dl>
      {intros.recent.length === 0 ? (
        <p className="py-3 text-center text-[14px] text-muted">
          No intros yet. <Link href={link('/matches')} className="font-medium text-accent hover:underline">Find people to meet</Link>
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {intros.recent.map((r) => {
            const other = r.myRole === 'target' || r.myRole === 'introducer' ? r.requester : r.target;
            return (
              <li key={r.id} className="flex items-center gap-3 py-2.5">
                <Avatar name={other.name} person={other} size={28} />
                <span className="min-w-0 flex-1 truncate text-[14px] text-text">{introLine(r)}</span>
                <Badge tone={r.status === 'accepted' ? 'success' : r.status.startsWith('awaiting') ? 'warning' : 'neutral'}>{STATUS_LABEL[r.status]}</Badge>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function CampaignsCard({ d, link }: { d: CreatorDashboard; link: (h: string) => string }) {
  const [all, setAll] = useState(false);
  const list = all ? d.campaigns : d.campaigns.slice(0, 5);
  return (
    <Card padded={false}>
      <div className="px-5 pt-5">
        <CardHead title="My campaigns" icon={<Megaphone />} action={<MoreLink href={link('/campaigns')}>Find campaigns</MoreLink>} />
      </div>
      {d.campaigns.length === 0 ? (
        <p className="px-5 pb-8 pt-2 text-center text-[14px] text-muted">No campaigns yet. Join one to see it here.</p>
      ) : (
        <>
          <div className="hidden grid-cols-[minmax(0,1fr)_110px_90px_150px_90px] gap-4 border-b border-border px-5 pb-2 text-[12px] font-medium text-faint md:grid">
            <span>Campaign</span>
            <span>Team</span>
            <span className="text-right">Views</span>
            <span className="text-right">Your share (est.)</span>
            <span className="text-right">Deadline</span>
          </div>
          <ul className="divide-y divide-border">
            {list.map((c) => {
              const s = CAMPAIGN_STATUS[c.status];
              const title = c.demo ? (
                <span className="truncate font-medium text-text">{c.title}</span>
              ) : (
                <Link href={link(`/campaigns/${encodeURIComponent(c.campaignId)}`)} className="truncate font-medium text-text hover:text-accent hover:underline">{c.title}</Link>
              );
              return (
                <li key={c.campaignId} className="grid grid-cols-1 gap-2 px-5 py-3.5 md:grid-cols-[minmax(0,1fr)_110px_90px_150px_90px] md:items-center md:gap-4">
                  <div className="min-w-0">
                    <div className="flex min-w-0 items-center gap-2 text-[14px]">{title}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <Badge tone={s.tone}>{s.label}</Badge>
                      {c.demo && <span title="Example history for this demo persona"><Badge tone="outline">Demo</Badge></span>}
                      {c.brand && <span className="text-[12.5px] text-muted">{c.brand}</span>}
                    </div>
                  </div>
                  <span className="text-[13px] text-muted">
                    <span className="md:hidden">Team: </span>
                    {c.teamSize <= 1 ? 'Solo' : `${c.teamSize} creators`}
                  </span>
                  <span className="num text-[13px] text-text md:text-right">
                    <span className="text-muted md:hidden">Views: </span>
                    {c.views === null ? <span className="text-faint">Not yet</span> : compact(c.views)}
                    {c.views !== null && c.viewsSource === 'tracked' && <LiveDot className="ml-1.5" />}
                  </span>
                  <span className="text-[13px] md:text-right">
                    <span className="text-muted md:hidden">Your share: </span>
                    {c.payoutUsd === null ? (
                      <span className="text-faint">Depends on views</span>
                    ) : (
                      <span className="num font-medium text-text">~{usd(c.payoutUsd)}</span>
                    )}
                    {c.bonusUsd > 0 && <span className="num block text-[12px] text-success">+{usd(c.bonusUsd)} bonus</span>}
                  </span>
                  <span className="text-[13px] text-muted md:text-right">
                    <span className="md:hidden">Deadline: </span>
                    {c.deadline ? shortDate(c.deadline) : '-'}
                  </span>
                </li>
              );
            })}
          </ul>
          <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-3 text-[12.5px] text-faint">
            <span>Amounts are estimates, not final.</span>
            {d.campaigns.length > 5 && (
              <button type="button" onClick={() => setAll((a) => !a)} className="font-medium text-accent hover:underline">
                {all ? 'Show less' : `Show all ${d.campaigns.length}`}
              </button>
            )}
          </div>
        </>
      )}
    </Card>
  );
}

function PersonalityCard({ d, link }: { d: CreatorDashboard; link: (h: string) => string }) {
  const p = d.personality;
  return (
    <Card>
      <CardHead title="Your personality" icon={<Brain />} />
      {p ? (
        <>
          <p className="text-[22px] font-bold leading-7 tracking-[-0.02em] text-accent">{p.archetype}</p>
          <p className="mt-1 text-[14px] text-muted">with a side of {p.secondary}{p.approximate ? ' (estimated from your type)' : ''}</p>
          <p className="mt-3 text-[12.5px] leading-[18px] text-faint">Used to suggest teammates you will work well with.</p>
        </>
      ) : (
        <>
          <p className="text-[14px] leading-[21px] text-muted">Take a 3-minute test so we can match you with teammates who fit.</p>
          <ButtonLink href={link('/onboarding/creator')} size="sm" variant="secondary" className="mt-4">
            Take the personality test
          </ButtonLink>
        </>
      )}
    </Card>
  );
}

function CreditFactorsCard({ d, link }: { d: CreatorDashboard; link: (h: string) => string }) {
  return (
    <Card>
      <CardHead title="What drives your score" action={<MoreLink href={link('/credit')}>Details</MoreLink>} />
      <ul className="flex flex-col gap-3">
        {d.credit.topFactors.map((f) => (
          <li key={f.key} className="flex items-start gap-3">
            <span className={cn('num mt-px w-10 shrink-0 text-[14px] font-semibold', f.effect >= 0 ? 'text-success' : 'text-danger')}>
              {f.effect >= 0 ? '+' : ''}{f.effect}
            </span>
            <span className="min-w-0">
              <span className="block text-[14px] font-medium text-text">{f.label}</span>
              <span className="block text-[12.5px] leading-[18px] text-muted">{f.detail}</span>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function ActivityCard({ d, link }: { d: CreatorDashboard; link: (h: string) => string }) {
  const items = d.notifications.slice(0, 10);
  return (
    <Card>
      <CardHead title="Recent activity" icon={<Bell />} />
      {items.length === 0 ? (
        <p className="py-6 text-center text-[14px] text-muted">Nothing new yet.</p>
      ) : (
        <ul className="flex flex-col">
          {items.map((n) => (
            <li key={n.id}>
              <Link href={link(n.href)} className="-mx-2 flex gap-3 rounded-md px-2 py-2.5 hover:bg-surface-2">
                <span aria-hidden className={cn('mt-[7px] size-1.5 shrink-0 rounded-full', n.actionable ? 'bg-accent' : 'bg-border-strong')} />
                <span className="min-w-0 flex-1 text-[14px] leading-[20px] text-text">{n.text}</span>
                <span className="shrink-0 text-[12px] text-faint">{timeAgo(n.at)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/* ---------- page ---------- */

function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <Skeleton className="h-12 w-56" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[132px]" />)}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Skeleton className="h-[280px] lg:col-span-2" />
        <Skeleton className="h-[280px]" />
      </div>
    </div>
  );
}

export function HomeFallback() {
  return (
    <AppShell active="home" title="Dashboard">
      <div className={pageClass}><Loading /></div>
    </AppShell>
  );
}

function Dashboard({ d, viewerId, onChange }: { d: CreatorDashboard; viewerId: PersonId; onChange: () => void }) {
  const link = (h: string) => withViewer(h, viewerId);
  const name = firstName(d.person.name);
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-[32px] font-bold leading-[38px] tracking-[-0.035em] text-text sm:text-[40px] sm:leading-[46px]">
          Hi {name || 'there'}
        </h1>
        <p className="text-[15px] text-muted">
          {d.unread > 0 ? `${d.unread} ${d.unread === 1 ? 'thing needs' : 'things need'} you today.` : 'Here is how things are going.'}
        </p>
      </header>

      <KpiRow d={d} link={link} />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <ViewsCard d={d} />
        <EarningsCard d={d} />
      </div>

      <VideosCard d={d} viewerId={viewerId} onChange={onChange} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <WaitingCard d={d} link={link} />
        <IntrosCard d={d} link={link} />
      </div>

      <CampaignsCard d={d} link={link} />

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-3">
        <div className="xl:col-span-2"><ActivityCard d={d} link={link} /></div>
        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-1">
          <PersonalityCard d={d} link={link} />
          <CreditFactorsCard d={d} link={link} />
        </div>
      </div>
    </div>
  );
}

export function HomePage() {
  const viewer = useViewer();
  const { viewerId, status } = viewer;
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);

  const key = status === 'ready' && viewerId ? viewerId : null;
  useEffect(() => {
    if (!key) return;
    let alive = true;
    loadDashboard(key, attempt > 0)
      .then((d) => { if (alive) setLoad({ state: 'ready', d, forKey: key }); })
      .catch((e: unknown) => {
        if (!alive) return;
        if (e instanceof ApiError && e.status === 403) setLoad({ state: 'nodata' });
        else setLoad({ state: 'error', message: e instanceof Error && e.message ? e.message : 'Could not load your home.' });
      });
    return () => { alive = false; };
  }, [key, attempt]);

  // After a video is added, removed or refreshed: reload numbers without the loading skeleton.
  const reloadQuiet = useCallback(() => {
    if (!key) return;
    loadDashboard(key, true)
      .then((d) => setLoad((s) => (s.state === 'ready' && s.forKey === key ? { state: 'ready', d, forKey: key } : s)))
      .catch(() => { /* keep what is shown */ });
  }, [key]);

  const retry = () => { setLoad({ state: 'loading' }); if (status === 'error') viewer.retry(); else setAttempt((n) => n + 1); };

  let body: ReactNode;
  if (status === 'error' || load.state === 'error') {
    body = (
      <EmptyState
        icon={<AlertIcon />}
        title="Could not load your home"
        actions={<button type="button" onClick={retry} className="text-[14px] font-medium text-accent hover:underline">Try again</button>}
      >
        {status === 'error' ? viewer.error : load.state === 'error' ? load.message : null}
      </EmptyState>
    );
  } else if (status === 'empty' || load.state === 'nodata') {
    body = (
      <EmptyState
        icon={<Upload />}
        title="Finish setting up to see your home"
        actions={
          <>
            <ButtonLink href="/onboarding" variant="primary">Finish onboarding</ButtonLink>
            <ButtonLink href="/upload" variant="secondary">Add your data</ButtonLink>
          </>
        }
      >
        Your views, earnings, credit and intros show up here once your data is in.
      </EmptyState>
    );
  } else if (load.state === 'ready' && load.forKey === key && viewerId) {
    body = <Dashboard d={load.d} viewerId={viewerId} onChange={reloadQuiet} />;
  } else {
    body = <Loading />;
  }

  return (
    <AppShell active="home" title="Dashboard">
      <div className={pageClass}>{body}</div>
      <ConnectToast />
    </AppShell>
  );
}
