'use client';

import { campaignPath } from '@/components/shell/ShellKind';
import { ArrowLeft, Eye, ImageIcon, Megaphone, Plus, Users } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ApiError, CAMPAIGN_CATEGORIES, api, type AdvertiserSession, type BrandCampaignStats, type CampaignListItem, type CampaignTeam } from '@/lib/api-client';
import type { PersonId } from '@/lib/types';
import { Avatar, Badge, Button, ButtonLink, Card, EmptyState, ProgressBar } from '@/components/ui';
import { cn } from '@/components/ui/cn';
import { Cover } from '@/components/campaigns/Cover';
import { CoverPicker, type CoverValue } from '@/components/campaigns/CoverPicker';
import { Modal } from '@/components/campaigns/Modal';
import { InlineError } from './bits';
import {
  BrandFrame, BrandTitle, Loaded, NoViews, SectionHead, Stat, StatusPill, VideoTile, ViewsChart, tableClass, theadClass, thClass,
  useBrandResource, useSelectedBrand, videoGridClass,
} from './analytics';
import { categoryLabel } from './ReviewStep';
import { compact, money, tok } from './session';
import { CampaignSearchTrends } from '@/components/campaigns/CampaignSearchTrends';
import { CampaignViralTips } from '@/components/campaigns/CampaignViralTips';

/* ---------- /brand/campaigns ---------- */

export function BrandCampaigns() {
  return <BrandFrame active="campaigns" title="Campaigns">{(s) => <CampaignList session={s} />}</BrandFrame>;
}

function CampaignList({ session }: { session: AdvertiserSession }) {
  const { stats: { res, retry }, picker } = useSelectedBrand(session);
  return (
    <>
      <BrandTitle
        title="Campaigns"
        sub="Budget, creators and views for each campaign. Spend is estimated from views and your rate."
        action={<ButtonLink href="/brand/campaigns/new"><Plus size={16} strokeWidth={1.75} aria-hidden />New campaign</ButtonLink>}
      />
      <div className="mt-6">{picker}</div>
      <div className="mt-6">
        <Loaded res={res} retry={retry}>
          {(a) => a.campaigns.length === 0 ? (
            <Card>
              <EmptyState icon={<Megaphone />} title="No campaigns yet" actions={<ButtonLink href="/brand/campaigns/new">Create your first campaign</ButtonLink>}>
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
      <OtherCampaigns advertiserId={session.advertiserId} />
    </>
  );
}

/** Everyone else's live campaigns, for ideas and to see what creators are choosing from. */
function OtherCampaigns({ advertiserId }: { advertiserId: string }) {
  const [list, setList] = useState<CampaignListItem[] | null>(null);
  const [all, setAll] = useState(false);
  useEffect(() => {
    let alive = true;
    api.campaigns('' as PersonId)
      .then((l) => { if (alive) setList(l.filter((x) => x.campaign.advertiserId !== advertiserId)); })
      .catch(() => { if (alive) setList([]); });
    return () => { alive = false; };
  }, [advertiserId]);
  if (!list || list.length === 0) return null;
  const shown = all ? list : list.slice(0, 6);
  return (
    <section aria-labelledby="others-h" className="mt-12">
      <SectionHead id="others-h" title="Other campaigns on Stan Campaigns" sub="What other brands are running right now. Creators choose from these too." />
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map(({ campaign: c }) => (
          <li key={c.id}>
            <Link href={campaignPath('brand', c.id)} className="group block overflow-hidden rounded-lg border border-border bg-surface transition-colors hover:border-border-strong">
              <Cover campaign={c} className="h-[128px]" />
              <div className="p-3.5">
                <p className="truncate text-[12px] text-muted">{c.brand}</p>
                <p className="mt-0.5 line-clamp-2 text-[14px] font-medium leading-[19px] group-hover:underline">{c.title}</p>
                <p className="mt-2 flex flex-wrap gap-x-3 text-[12px] text-muted">
                  <span className="num">{c.reward}</span>
                  {typeof c.creatorsJoined === 'number' && <span>{c.creatorsJoined} joined</span>}
                </p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
      {list.length > 6 && (
        <button type="button" onClick={() => setAll((v) => !v)} className="mt-4 text-[13px] font-medium text-accent hover:underline">
          {all ? 'Show fewer' : `Show all ${list.length}`}
        </button>
      )}
    </section>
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
        <Cover campaign={c.campaign} className="h-36 md:h-full md:min-h-[168px]" />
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
          return <CampaignBody c={c} teams={teams} teamCount={c.teams} session={session} onCoverSaved={stats.refresh} />;
        }}
      </Loaded>
    </>
  );
}

const DEMO_MESSAGE = "Demo campaigns can't be changed.";

/** Brand: set, replace or remove an existing campaign's cover. */
function ChangeCover({ session, c, current, onClose, onSaved }: {
  session: AdvertiserSession; c: BrandCampaignStats; current: CoverValue | null;
  onClose: () => void; onSaved: (v: CoverValue | null) => void;
}) {
  const [value, setValue] = useState<CoverValue | null>(current);
  const [pickerBusy, setPickerBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(c.campaign.isSeed ? DEMO_MESSAGE : null);
  const campaign = c.campaign;
  const unchanged = (value?.coverUrl ?? null) === (current?.coverUrl ?? null);

  const save = async () => {
    if (saving || pickerBusy || unchanged) return;
    setSaving(true);
    setError(null);
    try {
      await api.setCampaignCover(session.advertiserId, session.token, campaign.id, value ? { coverUrl: value.coverUrl, coverSource: value.coverSource } : { coverUrl: null });
      onSaved(value);
    } catch (err) {
      setError(err instanceof ApiError && err.status === 403 ? DEMO_MESSAGE
        : err instanceof Error && err.message ? err.message : 'Could not save the cover. Try again.');
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Change cover"
      subtitle="Upload an image creators see on the Campaigns board and the campaign page, or remove the current one."
      onClose={onClose}
      wide
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={save} disabled={saving || pickerBusy || unchanged || !!campaign.isSeed}>
          {saving ? 'Saving…' : value || !current ? 'Save cover' : 'Remove cover'}
        </Button>
      </>}
    >
      <div className="flex flex-col gap-4">
        <CoverPicker
          value={value}
          onChange={setValue}
          onBusyChange={setPickerBusy}
          identity={{ advertiserId: session.advertiserId, token: tok(session) }}
          newCampaign={false}
          disabled={!!campaign.isSeed}
          brand={campaign.brand || session.name}
          category={campaign.category}
          niche={CAMPAIGN_CATEGORIES.find((k) => k.id === campaign.category)?.field ?? campaign.niche}
        />
        {error && <InlineError>{error}</InlineError>}
      </div>
    </Modal>
  );
}

function CampaignBody({ c, teams, teamCount, session, onCoverSaved }: {
  c: BrandCampaignStats; teams: CampaignTeam[]; teamCount: number; session: AdvertiserSession; onCoverSaved: () => void;
}) {
  const videos = c.videos.map((v) => ({ ...v, campaignTitle: undefined }));
  // Saved here until the refreshed numbers come back with it.
  const [saved, setSaved] = useState<{ value: CoverValue | null } | null>(null);
  const [editing, setEditing] = useState(false);
  const fromServer: CoverValue | null = c.campaign.coverUrl ? { coverUrl: c.campaign.coverUrl, coverSource: c.campaign.coverSource ?? 'upload' } : null;
  const cover = saved ? saved.value : fromServer;
  const look = { ...c.campaign, coverUrl: cover?.coverUrl, coverSource: cover?.coverSource };
  const close = useCallback(() => setEditing(false), []);
  // A new campaign without an uploaded cover gets an AI one about 30 s after it is created: refresh quietly.
  const [now] = useState(() => Date.now());
  const fresh = !cover && now - Date.parse(c.campaign.createdAt) < 3 * 60_000;
  useEffect(() => {
    if (!fresh) return;
    const timers = [15_000, 35_000, 60_000].map((ms) => window.setTimeout(onCoverSaved, ms));
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [fresh, onCoverSaved]);
  return (
    <div className="flex flex-col gap-8">
      <BrandTitle
        eyebrow={<div className="flex flex-wrap items-center gap-2"><StatusPill status={c.status} /><Badge>{categoryLabel(c.campaign.category)}</Badge></div>}
        title={c.campaign.title}
        sub={c.campaign.reward}
        action={<>
          <Button variant="secondary" size="sm" onClick={() => setEditing(true)}><ImageIcon size={15} strokeWidth={1.75} aria-hidden />Change cover</Button>
          <ButtonLink href={campaignPath('brand', c.campaign.id)} variant="secondary" size="sm"><Eye size={15} strokeWidth={1.75} aria-hidden />As creators see it</ButtonLink>
        </>}
      />

      <Cover campaign={look} variant="header" className="rounded-[16px]">
        <div className="relative flex min-h-[150px] flex-col justify-end p-5 sm:min-h-[180px] sm:p-7">
          <p className="text-[14px] font-medium text-white/85">{c.campaign.brand}</p>
          <p className="mt-1 max-w-[640px] text-[22px] font-bold leading-[28px] tracking-[-0.03em] [text-wrap:balance]">{c.campaign.title}</p>
        </div>
      </Cover>

      {editing && (
        <ChangeCover
          session={session}
          c={c}
          current={cover}
          onClose={close}
          onSaved={(v) => { setSaved({ value: v }); setEditing(false); onCoverSaved(); }}
        />
      )}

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
                        <Avatar name={r.person.name} person={r.person} size={28} />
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

      <CampaignSearchTrends campaignId={c.campaign.id} brand={{ advertiserId: session.advertiserId, token: session.token }} />
      <CampaignViralTips campaignId={c.campaign.id} />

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
