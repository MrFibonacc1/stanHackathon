'use client';

import { ArrowRight, Megaphone, Plus, Sparkles } from 'lucide-react';
import Link from 'next/link';
import type { AdvertiserSession, BrandAnalytics, CreditScore } from '@/lib/api-client';
import { Badge, ButtonLink, Card, EmptyState, ProgressBar } from '@/components/ui';
import { cn } from '@/components/ui/cn';
import {
  BrandFrame, BrandTitle, Loaded, NoViews, SectionHead, Stat, StatusPill, VideoTile, ViewsChart, useBrandResource, videoGridClass,
} from './analytics';
import { compact, money } from './session';

/** /brand/dashboard: the brand overview. */
export function BrandDashboard() {
  return <BrandFrame active="overview" title="Overview">{(s) => <Overview session={s} />}</BrandFrame>;
}

function Overview({ session }: { session: AdvertiserSession }) {
  const dash = useBrandResource('dashboard', session.advertiserId, session.token);
  const stats = useBrandResource('analytics', session.advertiserId, session.token);
  const name = dash.res.state === 'ready' ? dash.res.data.advertiser.name : session.name;

  return (
    <>
      <BrandTitle
        title={name}
        sub="Your campaigns, what is committed and how the videos are doing. Spend is an estimate: no money moves in the demo."
        action={
          <>
            <ButtonLink href="/brand?step=campaign"><Plus size={16} strokeWidth={1.75} aria-hidden />New campaign</ButtonLink>
            <ButtonLink href="/brand?step=features" variant="secondary"><Sparkles size={16} strokeWidth={1.75} aria-hidden />Viral features</ButtonLink>
          </>
        }
      />
      <div className="mt-8">
        <Loaded res={dash.res} retry={dash.retry}>
          {(d) => {
            const totals = d.campaigns.reduce(
              (t, c) => ({ committed: t.committed + (c.committedUsd || 0), allocated: t.allocated + (c.allocatedUsd || 0), remaining: t.remaining + (c.remainingUsd || 0) }),
              { committed: 0, allocated: 0, remaining: 0 },
            );
            return (
              <div className="flex flex-col gap-8">
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <Stat label="Budget committed" value={money(totals.committed)} sub={`${d.campaigns.length} campaign${d.campaigns.length === 1 ? '' : 's'}`} />
                  <Stat label="Allocated to creators" value={money(totals.allocated)} sub="Promised to creators and teams" />
                  <Stat label="Remaining" value={money(totals.remaining)} sub="Not promised yet" />
                  <CreditTile credit={d.credit} />
                </div>
                {!d.profile && (
                  <Card className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-[14px] text-muted">Tell us about the business to unlock viral features and a trending feed for your niche.</p>
                    <ButtonLink href="/brand?step=business" variant="secondary" size="sm">Describe your business</ButtonLink>
                  </Card>
                )}
                <Loaded res={stats.res} retry={stats.retry} skeleton={<div aria-hidden className="h-[320px] animate-pulse rounded-lg bg-surface-2" />}>
                  {(a) => <Performance a={a} />}
                </Loaded>
                {d.credit?.factors?.length > 0 && <CreditFactors credit={d.credit} />}
              </div>
            );
          }}
        </Loaded>
      </div>
    </>
  );
}

function Performance({ a }: { a: BrandAnalytics }) {
  const t = a.totals;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Views" value={compact(t.views)} sub={`${t.videos} video${t.videos === 1 ? '' : 's'} tracked`} />
        <Stat label="Likes and comments" value={compact(t.likes + t.comments)} sub={t.views ? `${(((t.likes + t.comments) / t.views) * 100).toFixed(1)}% engagement` : 'No views yet'} />
        <Stat label="Creators" value={t.creators} sub={`${t.activeCampaigns} active campaign${t.activeCampaigns === 1 ? '' : 's'}`} />
        <Stat label="Estimated spend" value={money(t.estimatedSpendUsd)} sub={`Estimated, of ${money(t.budgetUsd)}`} />
      </div>

      <section aria-labelledby="views-h">
        <SectionHead id="views-h" title="Views over time" sub="Daily views across every campaign's tracked videos." />
        <Card className="mt-4">
          <ViewsChart series={a.viewsSeries} />
        </Card>
      </section>

      <section aria-labelledby="top-h">
        <SectionHead id="top-h" title="Top videos" action={a.topVideos.length > 0 ? <ViewAll href="/brand/videos" label="All videos" /> : undefined} />
        {a.topVideos.length === 0 ? (
          <Card className="mt-4"><NoViews compactBox /></Card>
        ) : (
          <ul className={cn(videoGridClass, 'mt-4')}>
            {a.topVideos.slice(0, 6).map((v) => <VideoTile key={v.id} video={v} />)}
          </ul>
        )}
      </section>

      <section aria-labelledby="campaigns-h">
        <SectionHead id="campaigns-h" title="Campaigns" action={a.campaigns.length > 0 ? <ViewAll href="/brand/campaigns" label="All campaigns" /> : undefined} />
        {a.campaigns.length === 0 ? (
          <Card className="mt-4">
            <EmptyState icon={<Megaphone />} title="No campaigns yet" actions={<ButtonLink href="/brand?step=campaign">Create your first campaign</ButtonLink>}>
              Set a fixed budget and creators can join from their Campaigns board.
            </EmptyState>
          </Card>
        ) : (
          <Card padded={false} className="mt-4 divide-y divide-border">
            {a.campaigns.map((c) => (
              <Link key={c.campaign.id} href={`/brand/campaigns/${encodeURIComponent(c.campaign.id)}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3.5 hover:bg-surface-2/60">
                <span className="min-w-0 flex-1 truncate text-[15px] font-medium">{c.campaign.title}</span>
                <StatusPill status={c.status} />
                <span className="num w-24 text-right text-[13px] text-muted">{compact(c.views)} views</span>
              </Link>
            ))}
          </Card>
        )}
      </section>
    </>
  );
}

function ViewAll({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1 text-[14px] font-medium text-muted hover:text-text">
      {label}<ArrowRight size={15} strokeWidth={1.75} aria-hidden />
    </Link>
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

