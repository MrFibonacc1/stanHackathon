'use client';

import { ChevronDown, Flame, Grid2x2 } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, type EditTemplateStats, type VideoPlatform, type ViralFeedQuery, type ViralSort, type ViralVideo } from '@/lib/api-client';
import { AppShell } from '@/components/shell';
import { Button, EmptyState, ToggleChip, buttonClass } from '@/components/ui';
import { AlertIcon } from '@/components/ui/icons';
import { cn } from '@/components/ui/cn';
import {
  PLATFORMS, PLATFORM_IDS, PageHeader, SampleBadge, SampleBanner, Skeleton, errorText, loadNiches, pageClass, type NicheWithTop,
} from './bits';
import { VideoCard, VideoCardSkeleton } from './VideoCard';
import { EditTemplateList } from './EditTemplates';

const PAGE = 24;
/** Used until the tracker reports its own countries. */
const FALLBACK_COUNTRIES = ['CA', 'GB', 'ID', 'JP', 'TH', 'US', 'VN'];
function countryLabel(code: string): string {
  try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) ?? code; } catch { return code; }
}
const SORTS: { id: ViralSort; label: string }[] = [
  { id: 'score', label: 'Viral score' }, { id: 'velocity', label: 'Fastest growing' }, { id: 'newest', label: 'Newest' },
];

/** Reads the feed query from the URL. Unknown values are dropped. */
function readQuery(sp: URLSearchParams): ViralFeedQuery {
  const q: ViralFeedQuery = {};
  const platform = sp.get('platform');
  if (platform && (PLATFORM_IDS as string[]).includes(platform)) q.platform = platform as VideoPlatform;
  const niche = sp.get('niche'); if (niche) q.niche = niche;
  const country = sp.get('country'); if (country && /^[A-Z]{2}$/.test(country)) q.country = country;
  if (sp.get('window') === '24h') q.window = '24h';
  if (sp.get('shorts') === '1') q.shortsOnly = true;
  if (sp.get('viral') === '1') q.viralOnly = true;
  const sort = sp.get('sort');
  if (sort === 'velocity' || sort === 'newest') q.sort = sort;
  return q;
}

function Select({ label, value, onChange, children }: { label: string; value: string; onChange: (v: string) => void; children: ReactNode }) {
  return (
    <label className="relative flex min-w-0 flex-col">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          'h-9 w-full min-w-0 appearance-none truncate rounded-pill border border-border bg-surface pl-3.5 pr-8 text-[13px] text-text shadow-sm',
          'outline-none transition-[border-color] hover:border-border-strong focus-visible:border-accent focus-visible:shadow-[0_0_0_3px_color-mix(in_srgb,var(--accent)_30%,transparent)]',
          value ? 'font-medium' : 'text-muted',
        )}
      >
        {children}
      </select>
      <ChevronDown size={14} strokeWidth={1.75} aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted" />
    </label>
  );
}

function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: { id: T; label: string }[]; onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex h-9 shrink-0 items-center rounded-pill bg-surface-2 p-0.5">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn(
            'h-8 rounded-pill px-3 text-[13px] transition-[background-color,color,box-shadow] duration-150',
            value === o.id ? 'bg-surface font-medium text-text shadow-sm dark:bg-surface-3' : 'text-muted hover:text-text',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

type Load =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ready'; videos: ViralVideo[]; total: number; sample: boolean; key: string };

export function ViralFeedView() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const spString = sp.toString();
  const query = useMemo(() => readQuery(new URLSearchParams(spString)), [spString]);
  const key = JSON.stringify(query);

  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [more, setMore] = useState<{ busy: boolean; error?: string }>({ busy: false });
  const [niches, setNiches] = useState<NicheWithTop[]>([]);
  const [now] = useState(() => Date.now());
  const [countries, setCountries] = useState<string[]>(FALLBACK_COUNTRIES);

  useEffect(() => {
    let alive = true;
    api.viralStatus()
      .then((s) => { if (alive && s.countries?.length) setCountries(s.countries); })
      .catch(() => { /* keep the fallback list */ });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let alive = true;
    loadNiches().then((n) => { if (alive) setNiches(n); }).catch(() => { /* filters still work by name */ });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let alive = true;
    api.viralFeed({ ...query, limit: PAGE, offset: 0 })
      .then((f) => { if (alive) setLoad({ state: 'ready', videos: f.videos, total: f.total, sample: f.sampleData, key }); })
      .catch((err: unknown) => { if (alive) setLoad({ state: 'error', message: errorText(err, 'Could not load trending videos.') }); });
    return () => { alive = false; };
  }, [query, key, attempt]);

  const setParam = useCallback((patch: Record<string, string | null>) => {
    const next = new URLSearchParams(spString);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v); else next.delete(k);
    }
    const s = next.toString();
    router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
  }, [spString, router, pathname]);

  const clearFilters = () => setParam({ platform: null, niche: null, country: null, window: null, shorts: null, viral: null });

  const loadMore = async () => {
    if (load.state !== 'ready') return;
    setMore({ busy: true });
    try {
      const f = await api.viralFeed({ ...query, limit: PAGE, offset: load.videos.length });
      setLoad((cur) => {
        if (cur.state !== 'ready' || cur.key !== key) return cur;
        const seen = new Set(cur.videos.map((v) => v.id));
        return { ...cur, videos: [...cur.videos, ...f.videos.filter((v) => !seen.has(v.id))], total: f.total, sample: cur.sample || f.sampleData };
      });
      setMore({ busy: false });
    } catch (err) {
      setMore({ busy: false, error: errorText(err, 'Could not load more videos.') });
    }
  };

  const nicheLabel = useMemo(() => new Map(niches.map((n) => [n.id, n.label])), [niches]);
  const filtered = Object.keys(query).some((k) => k !== 'sort');
  const stale = load.state === 'ready' && load.key !== key;
  const loading = load.state === 'loading';
  const retry = () => { setLoad({ state: 'loading' }); setAttempt((n) => n + 1); };
  const sample = load.state === 'ready' && load.sample;

  return (
    <AppShell active="viral" title="Trending">
      <div className={pageClass}>
        <PageHeader
          eyebrow={sample ? <SampleBadge /> : undefined}
          title="Trending"
          sub="Short videos taking off right now on YouTube, TikTok and Instagram, ranked by how fast they grow against others in the same niche."
          action={
            <>
              <Link href="/viral/niches" className={buttonClass('secondary', 'md')}><Grid2x2 size={16} strokeWidth={1.75} aria-hidden /> By niche</Link>
            </>
          }
        />

        {sample && <SampleBanner className="mt-6" />}

        {/* filters */}
        <div data-tour="trending-filters" className="mt-6 flex flex-col gap-3 border-b border-border pb-5 sm:mt-8">
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <div className="sm:w-[150px]">
              <Select label="Platform" value={query.platform ?? ''} onChange={(v) => setParam({ platform: v || null })}>
                <option value="">All platforms</option>
                {PLATFORM_IDS.map((p) => <option key={p} value={p}>{PLATFORMS[p].label}</option>)}
              </Select>
            </div>
            <div className="sm:w-[150px]">
              <Select label="Niche" value={query.niche ?? ''} onChange={(v) => setParam({ niche: v || null })}>
                <option value="">All niches</option>
                {niches.map((n) => <option key={n.id} value={n.name}>{n.label}</option>)}
                {query.niche && !niches.some((n) => n.name === query.niche) && <option value={query.niche}>{query.niche}</option>}
              </Select>
            </div>
            <div className="sm:w-[160px]">
              <Select label="Country" value={query.country ?? ''} onChange={(v) => setParam({ country: v || null })}>
                <option value="">All countries</option>
                {countries.map((c) => <option key={c} value={c}>{countryLabel(c)}</option>)}
              </Select>
            </div>
            <div className="sm:w-[160px]">
              <Select label="Sort by" value={query.sort ?? 'score'} onChange={(v) => setParam({ sort: v === 'score' ? null : v })}>
                {SORTS.map((s) => <option key={s.id} value={s.id}>Sort: {s.label}</option>)}
              </Select>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              label="Time window"
              value={query.window ?? '7d'}
              options={[{ id: '24h', label: '24 hours' }, { id: '7d', label: '7 days' }]}
              onChange={(v) => setParam({ window: v === '24h' ? '24h' : null })}
            />
            <ToggleChip selected={!!query.shortsOnly} onClick={() => setParam({ shorts: query.shortsOnly ? null : '1' })}>Shorts only</ToggleChip>
            <ToggleChip selected={!!query.viralOnly} onClick={() => setParam({ viral: query.viralOnly ? null : '1' })}>Viral only</ToggleChip>
            {filtered && (
              <button type="button" onClick={clearFilters}
                className="h-9 px-2 text-[13px] font-medium text-muted hover:text-text">
                Clear filters
              </button>
            )}
            {load.state === 'ready' && (
              <span className="ml-auto font-mono text-[12px] text-faint" aria-live="polite">
                {load.total.toLocaleString('en-US')} {load.total === 1 ? 'video' : 'videos'}
              </span>
            )}
          </div>
        </div>

        <TopTemplates niche={query.niche ?? undefined} />

        <section aria-label="Trending videos" aria-busy={loading || stale} className="@container mt-6">
          {load.state === 'error' ? (
            <div role="alert">
              <EmptyState icon={<AlertIcon size={20} />} title="Trending videos did not load"
                actions={<Button variant="secondary" size="sm" onClick={retry}>Try again</Button>}>
                {load.message}
              </EmptyState>
            </div>
          ) : loading ? (
            <ul className="grid grid-cols-1 gap-4 @md:grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4" aria-label="Loading videos">
              {[0, 1, 2, 3, 4, 5].map((i) => <VideoCardSkeleton key={i} />)}
            </ul>
          ) : load.videos.length === 0 ? (
            query.platform && query.platform !== 'youtube' ? (
              <EmptyState icon={<Flame size={20} strokeWidth={1.75} />} title={`No ${PLATFORMS[query.platform].label} videos yet`}
                actions={<Button variant="secondary" size="sm" onClick={() => setParam({ platform: null })}>Show all platforms</Button>}>
                {PLATFORMS[query.platform].label} videos appear once its data key is added. YouTube is live now.
              </EmptyState>
            ) : (
            <EmptyState icon={<Flame size={20} strokeWidth={1.75} />} title={filtered ? 'Nothing matches these filters' : 'No trending videos yet'}
              actions={filtered ? <Button variant="secondary" size="sm" onClick={clearFilters}>Clear filters</Button> : undefined}>
              {filtered
                ? 'Try another platform or niche, or widen the window to 7 days.'
                : 'Videos appear here once a collector has run. Check the collector status page for what is set up.'}
            </EmptyState>
            )
          ) : (
            <>
              <ul className={cn('grid grid-cols-1 gap-4 transition-opacity duration-150 @md:grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4', stale && 'opacity-50')}>
                {load.videos.map((v) => (
                  <VideoCard key={v.id} video={v} now={now} nicheLabel={v.nicheId !== undefined ? nicheLabel.get(v.nicheId) : undefined} />
                ))}
              </ul>
              {load.videos.length < load.total && (
                <div className="mt-8 flex flex-col items-center gap-2">
                  <Button variant="secondary" onClick={loadMore} disabled={more.busy || stale}>
                    {more.busy ? 'Loading…' : `Load more (${(load.total - load.videos.length).toLocaleString('en-US')} left)`}
                  </Button>
                  {more.error && <p role="alert" className="text-[13px] text-danger">{more.error}</p>}
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </AppShell>
  );
}

export function ViralFallback({ bare = false }: { bare?: boolean }) {
  const body = (
    <div className={pageClass} aria-busy>
      <Skeleton className="h-12 w-1/2 max-w-[320px]" /><Skeleton className="mt-4 h-5 w-full max-w-[560px]" />
      <Skeleton className="mt-10 h-9 w-full max-w-[640px]" />
      <div className="mt-8 grid gap-4 md:grid-cols-3">
        <Skeleton className="h-72 w-full rounded-[16px]" /><Skeleton className="h-72 w-full rounded-[16px]" /><Skeleton className="h-72 w-full rounded-[16px]" />
      </div>
    </div>
  );
  if (bare) return <div className="min-h-dvh bg-bg px-4 pt-10 md:px-10">{body}</div>;
  return <AppShell active="viral" title="Trending">{body}</AppShell>;
}

/** "Top edit templates": which edit gets the most views among analysed videos in this niche. */
function TopTemplates({ niche }: { niche?: string }) {
  const [data, setData] = useState<{ key: string; analysed: number; templates: EditTemplateStats[] } | null>(null);
  const [open, setOpen] = useState(true);
  const key = niche ?? '';
  useEffect(() => {
    let alive = true;
    api.viralTemplates(niche)
      .then((d) => { if (alive) setData({ key, analysed: d.analysed, templates: d.templates }); })
      .catch(() => { if (alive) setData({ key, analysed: 0, templates: [] }); });
    return () => { alive = false; };
  }, [niche, key]);
  if (!data || data.key !== key) return null;
  return (
    <section aria-labelledby="top-templates" className="mt-6 rounded-lg border border-border bg-surface p-5 shadow-sm">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center justify-between gap-3 text-left">
        <span>
          <span id="top-templates" className="block text-[17px] font-semibold tracking-[-0.01em]">Top edit templates{niche ? ` in ${niche}` : ''}</span>
          <span className="block text-[12.5px] text-muted">{data.analysed > 0 ? `From ${data.analysed} analysed ${data.analysed === 1 ? 'video' : 'videos'}, ranked by average views.` : 'Which edit gets the most views.'}</span>
        </span>
        <ChevronDown size={18} aria-hidden className={cn('shrink-0 text-muted transition-transform', open && 'rotate-180')} />
      </button>
      {open && <EditTemplateList templates={data.templates} limit={3} className="mt-4" />}
    </section>
  );
}
