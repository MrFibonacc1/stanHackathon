'use client';

import { ArrowDown, ExternalLink, Eye, Heart, Rocket, Video } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  api, type AdvertiserDashboard, type AdvertiserSession, type BrandAnalytics, type BrandCampaignStats, type PersonLite, type TrackedVideo,
} from '@/lib/api-client';
import { Badge, ButtonLink, Card, EmptyState, Spinner } from '@/components/ui';
import { cn } from '@/components/ui/cn';
import { BrandAppShell } from './BrandAppShell';
import type { BrandActive } from './BrandSidebar';
import { FailureState } from './bits';
import { classify, compact, useAdvertiser, writeAdvertiser, type Failure } from './session';
import { CampaignPicker, aggregateAnalytics, filterDashboard, useSelection } from './selection';

/* ---------- data: analytics + dashboard, cached per brand for quick page switches ---------- */

export type Res<T> = { state: 'loading' } | { state: 'ready'; data: T } | { state: 'failed'; failure: Failure };
type Kind = 'analytics' | 'dashboard';
type DataOf<K extends Kind> = K extends 'analytics' ? BrandAnalytics : AdvertiserDashboard;

const cache = new Map<string, unknown>();

/** Loads the brand's analytics or dashboard. Shows the last copy at once while a fresh one loads. */
export function useBrandResource<K extends Kind>(kind: K, advertiserId: string, token: string) {
  const key = `${kind}|${advertiserId}|${token}`;
  const [got, setGot] = useState<{ key: string; res: Res<DataOf<K>> } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    const k = `${kind}|${advertiserId}|${token}`;
    const call = kind === 'analytics' ? api.brandAnalytics(advertiserId, token || undefined) : api.advertiserDashboard(advertiserId, token || undefined);
    (call as Promise<DataOf<K>>)
      .then((data) => {
        cache.set(k, data);
        if (alive) setGot({ key: k, res: { state: 'ready', data } });
      })
      .catch(async (err: unknown) => {
        const failure = await classify(err, kind === 'analytics' ? 'Could not load your numbers.' : 'Could not load your brand.');
        if (alive) setGot({ key: k, res: { state: 'failed', failure } });
      });
    return () => { alive = false; };
  }, [kind, advertiserId, token, attempt]);

  const cached = cache.get(key) as DataOf<K> | undefined;
  const res: Res<DataOf<K>> = got && got.key === key && !(got.res.state === 'failed' && cached)
    ? got.res
    : cached ? { state: 'ready', data: cached } : { state: 'loading' };
  // Fetches again without a loading state (the current numbers stay up until the new ones arrive).
  const refresh = useCallback(() => setAttempt((n) => n + 1), []);
  return { res, retry: () => { setGot(null); setAttempt((n) => n + 1); }, refresh };
}

/** Analytics and dashboard trimmed to the campaigns picked in the "Showing" picker, plus the picker itself. */
export function useSelectedBrand(session: AdvertiserSession) {
  const stats = useBrandResource('analytics', session.advertiserId, session.token);
  const dash = useBrandResource('dashboard', session.advertiserId, session.token);
  const sel = useSelection(session.advertiserId);
  const filtStats: Res<BrandAnalytics> = stats.res.state === 'ready' ? { state: 'ready', data: aggregateAnalytics(stats.res.data, sel) } : stats.res;
  const filtDash: Res<AdvertiserDashboard> = dash.res.state === 'ready' ? { state: 'ready', data: filterDashboard(dash.res.data, sel) } : dash.res;
  const all = stats.res.state === 'ready'
    ? stats.res.data.campaigns.map((c) => ({ id: c.campaign.id, title: c.campaign.title, status: c.status }))
    : dash.res.state === 'ready' ? dash.res.data.campaigns.map((c) => ({ id: c.campaign.id, title: c.campaign.title, status: c.campaign.status })) : [];
  const picker = <CampaignPicker advertiserId={session.advertiserId} campaigns={all} />;
  return { stats: { res: filtStats, retry: stats.retry }, dash: { res: filtDash, retry: dash.retry }, picker };
}

/** Drops cached numbers (after a rename or delete). */
export const clearBrandCache = () => cache.clear();

/* ---------- page frame: shell + brand session gate ---------- */

export function BrandFrame({ active, title, children }: { active: BrandActive; title: string; children: (s: AdvertiserSession) => ReactNode }) {
  const session = useAdvertiser();
  return (
    <BrandAppShell active={active} title={title}>
      {session === undefined ? (
        <div className="grid min-h-[40vh] place-items-center"><Spinner size={20} /></div>
      ) : session === null ? (
        <EmptyState
          icon={<Rocket />}
          title="No brand on this browser yet"
          actions={<><ButtonLink href="/brand">Set up your brand</ButtonLink><ButtonLink href="/onboarding" variant="secondary">Sign up</ButtonLink></>}
          className="mt-10"
        >
          Create a brand to learn your business, see viral features and fund campaigns.
        </EmptyState>
      ) : (
        children(session)
      )}
    </BrandAppShell>
  );
}

/** Renders a loaded resource, or its skeleton / failure. */
export function Loaded<T>({ res, retry, skeleton, children }: { res: Res<T>; retry: () => void; skeleton?: ReactNode; children: (data: T) => ReactNode }) {
  if (res.state === 'loading') return <>{skeleton ?? <PageSkeleton />}</>;
  if (res.state === 'failed') return <FailureState failure={res.failure} onRetry={retry} onReset={() => writeAdvertiser(null)} />;
  return <>{children(res.data)}</>;
}

export function PageSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className="h-[104px] animate-pulse rounded-lg bg-surface-2" />)}
      </div>
      <div className="h-[240px] animate-pulse rounded-lg bg-surface-2" />
      <div className="h-[180px] animate-pulse rounded-lg bg-surface-2" />
    </div>
  );
}

/* ---------- headings and tiles ---------- */

export function BrandTitle({ title, sub, action, eyebrow }: { title: ReactNode; sub?: ReactNode; action?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        {eyebrow && <div className="mb-2">{eyebrow}</div>}
        <h1 className="text-[30px] font-bold leading-[36px] tracking-[-0.035em] sm:text-[38px] sm:leading-[44px]">{title}</h1>
        {sub && <p className="mt-2 max-w-[640px] text-[15px] leading-[23px] text-muted">{sub}</p>}
      </div>
      {action && <div className="flex shrink-0 flex-wrap gap-2">{action}</div>}
    </header>
  );
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <Card padded={false} className="min-w-0 p-4 sm:p-5">
      <p className="text-[13px] text-muted">{label}</p>
      <p className="num mt-1.5 truncate text-[22px] font-semibold leading-8 tracking-[-0.02em] sm:text-[26px]">{value}</p>
      {sub && <p className="mt-1 truncate text-[12px] text-faint">{sub}</p>}
    </Card>
  );
}

export function SectionHead({ id, title, sub, action }: { id?: string; title: string; sub?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 id={id} className="text-[20px] font-semibold tracking-[-0.02em]">{title}</h2>
        {sub && <p className="mt-1 text-[14px] text-muted">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

const STATUS: Record<BrandCampaignStats['status'], { label: string; tone: 'success' | 'warning' | 'neutral' }> = {
  active: { label: 'Active', tone: 'success' },
  paused: { label: 'Paused', tone: 'warning' },
  completed: { label: 'Completed', tone: 'neutral' },
  ended: { label: 'Ended', tone: 'neutral' },
};
export function StatusPill({ status }: { status: BrandCampaignStats['status'] }) {
  const s = STATUS[status] ?? STATUS.active;
  return <Badge tone={s.tone} dot={s.tone === 'success' ? 'var(--success)' : undefined}>{s.label}</Badge>;
}

/* ---------- empty views ---------- */

export function NoViews({ className, compactBox = false }: { className?: string; compactBox?: boolean }) {
  return (
    <EmptyState icon={<Video />} title="No views yet" className={cn(compactBox && 'py-8', className)}>
      Views appear when creators add their video links.
    </EmptyState>
  );
}

/* ---------- views over time (plain SVG) ---------- */

const dayFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
export const dayLabel = (d: string) => {
  const t = new Date(d.length === 10 ? `${d}T00:00:00Z` : d);
  return Number.isNaN(t.getTime()) ? d : dayFmt.format(t);
};

export function ViewsChart({ series, height = 220, label = 'Views over time' }: { series: { date: string; views: number }[]; height?: number; label?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  if (series.length === 0 || series.every((p) => !p.views)) return <NoViews compactBox />;

  const W = 600;
  const H = 200;
  const max = Math.max(1, ...series.map((p) => p.views));
  const n = series.length;
  const x = (i: number) => (n === 1 ? W / 2 : (i / (n - 1)) * W);
  const y = (v: number) => H - (v / max) * (H - 12) - 2;
  const line = series.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.views).toFixed(1)}`).join(' ');
  const area = `${line} L${x(n - 1).toFixed(1)},${H} L${x(0).toFixed(1)},${H} Z`;
  const total = series.reduce((s, p) => s + p.views, 0);
  const h = hover !== null ? series[hover] : null;
  const ticks = n <= 2 ? [0, n - 1] : [0, Math.floor((n - 1) / 2), n - 1];

  return (
    <figure className="m-0">
      <div className="relative" style={{ height }}>
        {/* grid + y labels */}
        {[0, 0.5, 1].map((f) => (
          <div key={f} aria-hidden className="absolute inset-x-0 flex items-center gap-2" style={{ top: `${(1 - f) * 100}%`, transform: 'translateY(-50%)' }}>
            <span className="num w-10 shrink-0 text-right text-[11px] text-faint">{compact(max * f)}</span>
            <span className="h-px flex-1 bg-border" />
          </div>
        ))}
        <div className="absolute inset-y-0 left-12 right-0">
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="size-full overflow-visible text-accent" role="img" aria-label={`${label}: ${total.toLocaleString('en-US')} views over ${n} day${n === 1 ? '' : 's'}`}>
            <path d={area} fill="currentColor" opacity={0.1} />
            <path d={line} fill="none" stroke="currentColor" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
          </svg>
          {/* points (HTML so they stay round at any width) */}
          {series.map((p, i) => (
            <span
              key={p.date}
              aria-hidden
              className={cn('absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent ring-2 ring-surface transition-transform', hover === i ? 'scale-150' : n > 30 && 'opacity-0')}
              style={{ left: `${(x(i) / W) * 100}%`, top: `${(y(p.views) / H) * 100}%` }}
            />
          ))}
          {/* hover zones */}
          <div className="absolute inset-0 flex" onMouseLeave={() => setHover(null)}>
            {series.map((p, i) => (
              <div key={p.date} className="h-full flex-1" onMouseEnter={() => setHover(i)} />
            ))}
          </div>
          {h && hover !== null && (
            <div
              role="status"
              className="pointer-events-none absolute z-10 -translate-x-1/2 whitespace-nowrap rounded-md border border-border bg-surface px-2.5 py-1.5 text-[12px] shadow-md"
              style={{ left: `${Math.min(88, Math.max(12, (x(hover) / W) * 100))}%`, top: 0 }}
            >
              <span className="text-muted">{dayLabel(h.date)}</span>{' '}
              <span className="num font-medium">{h.views.toLocaleString('en-US')} views</span>
            </div>
          )}
        </div>
      </div>
      <div aria-hidden className="relative ml-12 mt-2 h-4 text-[11px] text-faint">
        {ticks.map((i) => (
          <span key={i} className={cn('absolute', i === 0 ? 'left-0' : i === n - 1 ? 'right-0' : '-translate-x-1/2')} style={i !== 0 && i !== n - 1 ? { left: `${(x(i) / W) * 100}%` } : undefined}>
            {dayLabel(series[i].date)}
          </span>
        ))}
      </div>
    </figure>
  );
}

/* ---------- tracked videos ---------- */

export type BrandVideo = TrackedVideo & { creator: PersonLite; campaignTitle?: string };

const safeHref = (u: string) => (/^https?:\/\//i.test(u) ? u : undefined);

export function VideoTile({ video }: { video: BrandVideo }) {
  // Demo videos are fictional: label them and never link out.
  const href = video.demo ? undefined : safeHref(video.url);
  const body = (
    <>
      <div className="relative aspect-video bg-surface-2">
        {video.thumbnailUrl && !video.demo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={video.thumbnailUrl} alt="" loading="lazy" className="size-full object-cover" />
        ) : (
          <span className="grid size-full place-items-center text-faint"><Video size={26} strokeWidth={1.5} aria-hidden /></span>
        )}
        {video.demo && <Badge tone="outline" className="absolute left-2 top-2 bg-surface shadow-sm">Demo</Badge>}
        {href && (
          <span className="absolute right-2 top-2 grid size-7 place-items-center rounded-full bg-surface/90 text-text opacity-0 shadow-sm transition-opacity group-hover:opacity-100">
            <ExternalLink size={14} strokeWidth={1.75} aria-hidden />
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col p-3.5">
        <h3 className="line-clamp-2 text-[14px] font-semibold leading-[19px] tracking-[-0.01em]">{video.title || 'Untitled video'}</h3>
        <p className="mt-1 truncate text-[13px] text-muted">{video.creator.name}{video.campaignTitle ? ` · ${video.campaignTitle}` : ''}</p>
        <div className="mt-auto flex items-center gap-3.5 pt-3 text-[13px] text-muted">
          <span className="inline-flex items-center gap-1" title="Views"><Eye size={14} strokeWidth={1.75} aria-hidden /><span className="num text-text">{compact(video.views ?? 0)}</span><span className="sr-only">views</span></span>
          <span className="inline-flex items-center gap-1" title="Likes"><Heart size={14} strokeWidth={1.75} aria-hidden /><span className="num text-text">{compact(video.likes ?? 0)}</span><span className="sr-only">likes</span></span>
          {video.verified && !video.demo && <Badge tone="success" className="ml-auto h-5 px-2 text-[11px]">Verified</Badge>}
        </div>
      </div>
    </>
  );
  const box = 'flex w-full min-w-0 flex-col overflow-hidden rounded-lg border border-border bg-surface shadow-sm';
  return (
    <li className="flex min-w-0">
      {href ? (
        <a href={href} target="_blank" rel="noopener noreferrer"
          className={cn(box, 'group transition-[border-color,box-shadow] duration-150 hover:border-border-strong hover:shadow-[var(--shadow-md)]')}>
          {body}
          <span className="sr-only">(opens in a new tab)</span>
        </a>
      ) : (
        <div className={box}>{body}</div>
      )}
    </li>
  );
}

export const videoGridClass = 'grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3';

/* ---------- sortable column header ---------- */

export function SortHead<K extends string>({ id, label, sort, onSort, className }: { id: K; label: string; sort: K; onSort: (k: K) => void; className?: string }) {
  const on = sort === id;
  return (
    <th scope="col" aria-sort={on ? 'descending' : 'none'} className={cn('px-3 py-2.5 font-medium', className)}>
      <button type="button" onClick={() => onSort(id)} className={cn('inline-flex items-center gap-1 whitespace-nowrap hover:text-text', on && 'text-text')}>
        {label}
        <ArrowDown size={13} strokeWidth={2} aria-hidden className={cn(!on && 'opacity-0')} />
      </button>
    </th>
  );
}

export const thClass = 'px-3 py-2.5 text-left font-medium';
export const tableClass = 'w-full min-w-[640px] border-collapse text-[14px]';
export const theadClass = 'border-b border-border text-left text-[12px] text-muted';
