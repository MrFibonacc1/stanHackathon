'use client';

import { ArrowUpRight, CalendarClock, Megaphone, Plus, Rocket, Users } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, type AdvertiserCampaignSummary, type AdvertiserDashboard, type CreditScore } from '@/lib/api-client';
import { Cover } from '@/components/campaigns/Cover';
import { Badge, ButtonLink, Card, EmptyState, ProgressBar } from '@/components/ui';
import { cn } from '@/components/ui/cn';
import { BrandShell, FailureState, PageTitle } from './bits';
import { categoryLabel } from './ReviewStep';
import { classify, money, tok, useAdvertiser, writeAdvertiser, type Failure } from './session';

type Load = { state: 'loading' } | { state: 'ready'; data: AdvertiserDashboard } | { state: 'failed'; failure: Failure };

export function BrandDashboard() {
  const session = useAdvertiser();
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!session) return;
    let alive = true;
    api.advertiserDashboard(session.advertiserId, tok(session))
      .then((data) => { if (alive) setLoad({ state: 'ready', data }); })
      .catch(async (err: unknown) => {
        const failure = await classify(err, 'Could not load the dashboard.');
        if (alive) setLoad({ state: 'failed', failure });
      });
    return () => { alive = false; };
    // Reload when the saved brand changes or on retry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.advertiserId, session?.token, attempt]);

  if (session === null) {
    return (
      <BrandShell>
        <EmptyState
          icon={<Rocket />}
          title="No brand on this browser yet"
          actions={<ButtonLink href="/brand">Set up your brand</ButtonLink>}
        >
          Create a brand to learn your business, see viral features and fund campaigns.
        </EmptyState>
      </BrandShell>
    );
  }

  return (
    <BrandShell wide>
      <PageTitle
        title={load.state === 'ready' ? load.data.advertiser.name : session?.name ?? 'Dashboard'}
        sub="Your campaigns, what is committed and who has joined. No money moves yet: budgets are commitments for the demo."
        action={
          <>
            <ButtonLink href="/brand?step=campaign"><Plus size={16} strokeWidth={1.75} aria-hidden />New campaign</ButtonLink>
            <ButtonLink href="/brand?step=features" variant="secondary">Viral features</ButtonLink>
          </>
        }
      />
      <div className="mt-8">
        {load.state === 'loading' || session === undefined ? (
          <DashboardSkeleton />
        ) : load.state === 'failed' ? (
          <FailureState
            failure={load.failure}
            onRetry={() => { setLoad({ state: 'loading' }); setAttempt((n) => n + 1); }}
            onReset={() => writeAdvertiser(null)}
          />
        ) : (
          <Ready data={load.data} />
        )}
      </div>
    </BrandShell>
  );
}

function Ready({ data }: { data: AdvertiserDashboard }) {
  const totals = data.campaigns.reduce(
    (t, c) => ({ committed: t.committed + (c.committedUsd || 0), allocated: t.allocated + (c.allocatedUsd || 0), remaining: t.remaining + (c.remainingUsd || 0) }),
    { committed: 0, allocated: 0, remaining: 0 },
  );
  const creators = data.campaigns.reduce((n, c) => n + (c.creatorsJoined || 0), 0);

  return (
    <div className="flex flex-col gap-8">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Budget committed" value={money(totals.committed)} sub={`${data.campaigns.length} campaign${data.campaigns.length === 1 ? '' : 's'}`} />
        <Stat label="Allocated to creators" value={money(totals.allocated)} sub={`${creators} creator${creators === 1 ? '' : 's'} joined`} />
        <Stat label="Remaining" value={money(totals.remaining)} sub="Not promised yet" />
        <CreditTile credit={data.credit} />
      </div>

      {!data.profile && (
        <Card className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[14px] text-muted">Tell us about the business to unlock viral features.</p>
          <ButtonLink href="/brand?step=business" variant="secondary" size="sm">Describe your business</ButtonLink>
        </Card>
      )}

      <section aria-labelledby="campaigns-h">
        <h2 id="campaigns-h" className="text-[20px] font-semibold tracking-[-0.02em]">Campaigns</h2>
        {data.campaigns.length === 0 ? (
          <Card className="mt-4">
            <EmptyState icon={<Megaphone />} title="No campaigns yet" actions={<ButtonLink href="/brand?step=campaign">Create your first campaign</ButtonLink>}>
              Set a fixed budget and creators can join from their Campaigns board.
            </EmptyState>
          </Card>
        ) : (
          <ul className="mt-4 flex flex-col gap-4">
            {data.campaigns.map((c) => <CampaignRow key={c.campaign.id} item={c} />)}
          </ul>
        )}
      </section>

      {data.credit?.factors?.length > 0 && <CreditFactors credit={data.credit} />}
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Card padded={false} className="p-4 sm:p-5">
      <p className="text-[13px] text-muted">{label}</p>
      <p className="num mt-1.5 truncate text-[22px] font-semibold leading-8 tracking-[-0.02em] sm:text-[26px]">{value}</p>
      {sub && <p className="mt-1 text-[12px] text-faint">{sub}</p>}
    </Card>
  );
}

function CreditTile({ credit }: { credit: CreditScore | undefined }) {
  if (!credit) return <Stat label="Brand credit score" value="–" sub="Not scored yet" />;
  const pct = ((credit.score - 300) / 550) * 100;
  return (
    <Card padded={false} className="p-4 sm:p-5">
      <p className="text-[13px] text-muted">Brand credit score</p>
      <div className="mt-1.5 flex items-baseline gap-2">
        <span className="num text-[22px] font-semibold leading-8 sm:text-[26px] tracking-[-0.02em]">{credit.score}</span>
        <Badge tone={credit.band === 'New' ? 'neutral' : credit.score >= 700 ? 'success' : 'accent'}>{credit.band}</Badge>
      </div>
      <ProgressBar value={pct} className="mt-2.5" label="Credit score, 300 to 850" color="var(--accent)" />
      <p className="mt-1.5 text-[12px] text-faint">300-850 · from campaigns and creator ratings</p>
    </Card>
  );
}

function CreditFactors({ credit }: { credit: CreditScore }) {
  return (
    <section aria-labelledby="credit-h">
      <h2 id="credit-h" className="text-[20px] font-semibold tracking-[-0.02em]">What shapes your score</h2>
      <p className="mt-1 text-[14px] text-muted">Every brand starts at 600. Nothing is hidden: these are all the factors.</p>
      <Card padded={false} className="mt-4 divide-y divide-border">
        {credit.factors.map((f) => (
          <div key={f.key} className="flex items-center gap-4 px-5 py-3.5">
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-medium">{f.label}</p>
              <p className="text-[13px] leading-[18px] text-muted">{f.detail}</p>
            </div>
            <span className={cn('num shrink-0 text-[14px] font-medium', f.effect > 0 ? 'text-success' : f.effect < 0 ? 'text-danger' : 'text-muted')}>
              {f.effect > 0 ? '+' : ''}{f.effect}
            </span>
          </div>
        ))}
      </Card>
    </section>
  );
}

function CampaignRow({ item }: { item: AdvertiserCampaignSummary }) {
  const c = item.campaign;
  const used = item.committedUsd > 0 ? (item.allocatedUsd / item.committedUsd) * 100 : 0;
  const status = c.status ?? 'active';
  const payout = c.payoutModel === 'per_1k_views'
    ? `${money(c.ratePer1k)} per 1K views`
    : c.fixedPerCreator ? `${money(c.fixedPerCreator)} per creator` : c.reward;
  const team = c.teamSize === 'auto' ? 'Team size: auto' : c.teamSize && c.teamSize > 1 ? `Teams of ${c.teamSize}` : 'Solo creators';
  const members = item.teams.flatMap((t) => t.members.filter((m) => m.joined));

  return (
    <li className="overflow-hidden rounded-lg border border-border bg-surface shadow-sm">
      <div className="grid md:grid-cols-[200px_minmax(0,1fr)]">
        <Cover campaign={c} className="h-28 md:h-full md:min-h-[180px]" />
        <div className="flex min-w-0 flex-col gap-4 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <Link href={`/campaigns/${encodeURIComponent(c.id)}`} className="group inline-flex max-w-full items-center gap-1.5 text-[17px] font-semibold tracking-[-0.015em] hover:underline">
                <span className="truncate">{c.title}</span>
                <ArrowUpRight size={16} strokeWidth={1.75} aria-hidden className="shrink-0 text-muted group-hover:text-text" />
              </Link>
              <p className="mt-1 flex flex-wrap gap-x-2 text-[13px] text-muted">
                <span>{categoryLabel(c.category)}</span><span aria-hidden>·</span><span>{payout}</span><span aria-hidden>·</span><span>{team}</span>
                {c.deadline && (<><span aria-hidden>·</span><span className="inline-flex items-center gap-1"><CalendarClock size={13} strokeWidth={1.75} aria-hidden />until {fmtDate(c.deadline)}</span></>)}
              </p>
            </div>
            <Badge tone={status === 'active' ? 'success' : status === 'paused' ? 'warning' : 'neutral'}>
              {status === 'active' ? 'Active' : status === 'paused' ? 'Paused' : 'Completed'}
            </Badge>
          </div>

          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-[13px]">
              <span className="text-muted"><span className="num font-medium text-text">{money(item.allocatedUsd)}</span> allocated of <span className="num">{money(item.committedUsd)}</span></span>
              <span className="num text-muted">{money(item.remainingUsd)} left</span>
            </div>
            <ProgressBar value={used} className="mt-2" label={`${Math.round(used)}% of the budget allocated`} />
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-muted">
            <span className="inline-flex items-center gap-1.5"><Users size={14} strokeWidth={1.75} aria-hidden />{item.creatorsJoined} creator{item.creatorsJoined === 1 ? '' : 's'} joined</span>
            {item.teams.length > 0 && <span>{item.teams.length} team{item.teams.length === 1 ? '' : 's'}</span>}
            {c.minCreditScore ? <span>Min. credit {c.minCreditScore}</span> : null}
          </div>

          {members.length > 0 && (
            <ul className="flex flex-wrap gap-1.5" aria-label="Creators who joined">
              {members.slice(0, 8).map((m) => (
                <li key={m.id}><Badge tone="outline" className="max-w-[200px]"><span className="truncate">{m.name}</span>{m.firstCampaign && <span className="text-accent">· first</span>}</Badge></li>
              ))}
              {members.length > 8 && <li><Badge>+{members.length - 8}</Badge></li>}
            </ul>
          )}
        </div>
      </div>
    </li>
  );
}

function fmtDate(iso: string) {
  const d = new Date(iso.length === 10 ? iso + 'T12:00:00' : iso);
  // The server stores a picked day as UTC midnight: show that calendar day, not the local evening before.
  const timeZone = /T00:00:00(\.000)?Z$/.test(iso) ? 'UTC' : undefined;
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone });
}

function DashboardSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-8">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className="h-[112px] animate-pulse rounded-lg bg-surface-2" />)}
      </div>
      <div className="h-[180px] animate-pulse rounded-lg bg-surface-2" />
      <div className="h-[180px] animate-pulse rounded-lg bg-surface-2" />
    </div>
  );
}
