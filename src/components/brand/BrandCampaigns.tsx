'use client';

import { ArrowLeft, Eye, Megaphone, Plus, Users } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import type { AdvertiserSession, BrandCampaignStats, CampaignTeam } from '@/lib/api-client';
import { Avatar, Badge, ButtonLink, Card, EmptyState, ProgressBar } from '@/components/ui';
import { cn } from '@/components/ui/cn';
import { Cover } from '@/components/campaigns/Cover';
import {
  BrandFrame, BrandTitle, Loaded, NoViews, SectionHead, Stat, StatusPill, VideoTile, ViewsChart, tableClass, theadClass, thClass,
  useBrandResource, videoGridClass,
} from './analytics';
import { categoryLabel } from './ReviewStep';
import { compact, money } from './session';

/* ---------- /brand/campaigns ---------- */

export function BrandCampaigns() {
  return <BrandFrame active="campaigns" title="Campaigns">{(s) => <CampaignList session={s} />}</BrandFrame>;
}

function CampaignList({ session }: { session: AdvertiserSession }) {
  const { res, retry } = useBrandResource('analytics', session.advertiserId, session.token);
  return (
    <>
      <BrandTitle
        title="Campaigns"
        sub="Budget, creators and views for each campaign. Spend is estimated from views and your rate."
        action={<ButtonLink href="/brand?step=campaign"><Plus size={16} strokeWidth={1.75} aria-hidden />New campaign</ButtonLink>}
      />
      <div className="mt-8">
        <Loaded res={res} retry={retry}>
          {(a) => a.campaigns.length === 0 ? (
            <Card>
              <EmptyState icon={<Megaphone />} title="No campaigns yet" actions={<ButtonLink href="/brand?step=campaign">Create your first campaign</ButtonLink>}>
                Set a fixed budget and creators can join from their Campaigns board.
              </EmptyState>
            </Card>
          ) : (
            <ul className="flex flex-col gap-4">
              {a.campaigns.map((c) => <CampaignCard key={c.campaign.id} c={c} />)}
            </ul>
          )}
        </Loaded>
      </div>
    </>
  );
}

function BudgetBar({ c }: { c: BrandCampaignStats }) {
  const budget = c.budgetUsd ?? 0;
  const used = budget > 0 ? Math.min(100, (c.allocatedUsd / budget) * 100) : 0;
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-[13px]">
        <span className="text-muted">
          <span className="num font-medium text-text">{money(c.allocatedUsd)}</span> allocated
          {c.budgetUsd !== null && <> of <span className="num">{money(c.budgetUsd)}</span></>}
        </span>
        <span className="num text-muted">{c.remainingUsd !== null ? `${money(c.remainingUsd)} remaining` : 'No fixed budget'}</span>
      </div>
      <ProgressBar value={used} className="mt-2" label={`${Math.round(used)}% of the budget allocated`} />
    </div>
  );
}

function CampaignCard({ c }: { c: BrandCampaignStats }) {
  const href = `/brand/campaigns/${encodeURIComponent(c.campaign.id)}`;
  return (
    <li className="overflow-hidden rounded-lg border border-border bg-surface shadow-sm transition-[border-color] duration-150 hover:border-border-strong">
      <Link href={href} className="grid md:grid-cols-[180px_minmax(0,1fr)]">
        <Cover campaign={c.campaign} className="h-24 md:h-full md:min-h-[168px]" />
        <div className="flex min-w-0 flex-col gap-4 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="truncate text-[17px] font-semibold tracking-[-0.015em]">{c.campaign.title}</h2>
              <p className="mt-1 text-[13px] text-muted">{categoryLabel(c.campaign.category)}</p>
            </div>
            <StatusPill status={c.status} />
          </div>
          <BudgetBar c={c} />
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[13px] sm:grid-cols-4">
            <Metric label="Creators" value={String(c.creators.length)} />
            <Metric label="Views" value={compact(c.views)} />
            <Metric label="Cost per 1K views" value={c.costPer1kViews !== null ? money(c.costPer1kViews) : '–'} />
            <Metric label="Estimated spend" value={money(c.estimatedSpendUsd)} />
          </dl>
        </div>
      </Link>
    </li>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-muted">{label}</dt>
      <dd className="num mt-0.5 text-[15px] font-medium text-text">{value}</dd>
    </div>
  );
}

/* ---------- /brand/campaigns/[id] ---------- */

export function BrandCampaignDetail() {
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(String(params?.id ?? ''));
  return <BrandFrame active="campaigns" title="Campaign">{(s) => <Detail session={s} id={id} />}</BrandFrame>;
}

function Detail({ session, id }: { session: AdvertiserSession; id: string }) {
  const stats = useBrandResource('analytics', session.advertiserId, session.token);
  const dash = useBrandResource('dashboard', session.advertiserId, session.token);
  const teams: CampaignTeam[] = dash.res.state === 'ready' ? dash.res.data.campaigns.find((c) => c.campaign.id === id)?.teams ?? [] : [];

  return (
    <>
      <Link href="/brand/campaigns" className="mb-4 inline-flex items-center gap-1.5 text-[14px] text-muted hover:text-text">
        <ArrowLeft size={15} strokeWidth={1.75} aria-hidden />All campaigns
      </Link>
      <Loaded res={stats.res} retry={stats.retry}>
        {(a) => {
          const c = a.campaigns.find((x) => x.campaign.id === id);
          if (!c) {
            return (
              <EmptyState icon={<Megaphone />} title="We could not find this campaign" actions={<ButtonLink href="/brand/campaigns" variant="secondary">See your campaigns</ButtonLink>}>
                It may belong to another brand, or it was removed.
              </EmptyState>
            );
          }
          return <CampaignBody c={c} teams={teams} teamCount={c.teams} />;
        }}
      </Loaded>
    </>
  );
}

function CampaignBody({ c, teams, teamCount }: { c: BrandCampaignStats; teams: CampaignTeam[]; teamCount: number }) {
  const videos = c.videos.map((v) => ({ ...v, campaignTitle: undefined }));
  return (
    <div className="flex flex-col gap-8">
      <BrandTitle
        eyebrow={<div className="flex flex-wrap items-center gap-2"><StatusPill status={c.status} /><Badge>{categoryLabel(c.campaign.category)}</Badge></div>}
        title={c.campaign.title}
        sub={c.campaign.reward}
        action={<ButtonLink href={`/campaigns/${encodeURIComponent(c.campaign.id)}`} variant="secondary" size="sm"><Eye size={15} strokeWidth={1.75} aria-hidden />As creators see it</ButtonLink>}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Views" value={compact(c.views)} sub={`${c.videos.length} video${c.videos.length === 1 ? '' : 's'}`} />
        <Stat label="Engagement" value={c.engagementRate !== null ? `${(c.engagementRate * 100).toFixed(1)}%` : '–'} sub={`${compact(c.likes)} likes · ${compact(c.comments)} comments`} />
        <Stat label="Estimated spend" value={money(c.estimatedSpendUsd)} sub="Estimated" />
        <Stat label="Cost per 1K views" value={c.costPer1kViews !== null ? money(c.costPer1kViews) : '–'} sub="Estimated" />
      </div>

      <Card><BudgetBar c={c} /></Card>

      <section aria-labelledby="cv-h">
        <SectionHead id="cv-h" title="Views over time" />
        <Card className="mt-4"><ViewsChart series={c.viewsSeries} /></Card>
      </section>

      <section aria-labelledby="cc-h">
        <SectionHead id="cc-h" title="Creators" sub={`${c.creators.length} on this campaign`} />
        {c.creators.length === 0 ? (
          <Card className="mt-4">
            <EmptyState icon={<Users />} title="No creators yet">Creators who join from their Campaigns board show up here.</EmptyState>
          </Card>
        ) : (
          <Card padded={false} className="mt-4 overflow-x-auto">
            <table className={tableClass}>
              <thead className={theadClass}>
                <tr>
                  <th scope="col" className={thClass}>Creator</th>
                  <th scope="col" className={thClass}>Personality type</th>
                  <th scope="col" className={cn(thClass, 'text-right')}>Credit score</th>
                  <th scope="col" className={cn(thClass, 'text-right')}>Videos</th>
                  <th scope="col" className={cn(thClass, 'text-right')}>Views</th>
                  <th scope="col" className={thClass}>Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {c.creators.map((r) => (
                  <tr key={r.person.id}>
                    <td className="px-3 py-3">
                      <span className="flex items-center gap-2.5">
                        <Avatar name={r.person.name} size={28} />
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{r.person.name}</span>
                          {r.person.position && <span className="block max-w-[220px] truncate text-[12px] text-muted">{r.person.position}</span>}
                        </span>
                      </span>
                    </td>
                    <td className="px-3 py-3 text-muted">{r.archetype ?? '–'}</td>
                    <td className="num px-3 py-3 text-right">{r.creditScore}</td>
                    <td className="num px-3 py-3 text-right">{r.videos}</td>
                    <td className="num px-3 py-3 text-right font-medium">{compact(r.views)}</td>
                    <td className="px-3 py-3">{r.completed ? <Badge tone="success">Completed</Badge> : <Badge>In progress</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </section>

      <section aria-labelledby="cvid-h">
        <SectionHead id="cvid-h" title="Videos" />
        {videos.length === 0 ? (
          <Card className="mt-4"><NoViews compactBox /></Card>
        ) : (
          <ul className={cn(videoGridClass, 'mt-4')}>{videos.map((v) => <VideoTile key={v.id} video={v} />)}</ul>
        )}
      </section>

      <section aria-labelledby="ct-h">
        <SectionHead id="ct-h" title="Teams" sub={teamCount === 0 ? 'No teams formed yet.' : `${teamCount} team${teamCount === 1 ? '' : 's'}`} />
        {teams.length > 0 && (
          <ul className="mt-4 grid gap-3 md:grid-cols-2">
            {teams.map((t, i) => {
              const joined = t.members.filter((m) => m.joined).length;
              return (
                <li key={i}>
                  <Card className="h-full">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[15px] font-semibold">Team {i + 1}</p>
                      <span className="text-[13px] text-muted">{joined} of {t.size} joined</span>
                    </div>
                    <ul className="mt-3 flex flex-wrap gap-1.5">
                      {t.members.map((m) => (
                        <li key={m.id}>
                          <Badge tone={m.joined ? 'outline' : 'neutral'} className="max-w-[220px]">
                            <span className="truncate">{m.name}</span>{!m.joined && <span className="text-faint">· invited</span>}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                    {t.reason && <p className="mt-3 text-[13px] leading-[19px] text-muted">{t.reason}</p>}
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
