'use client';

import { Flame, Store } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { api, type AdvertiserSession, type ViralSort, type ViralVideo } from '@/lib/api-client';
import { Button, ButtonLink, Card, EmptyState, ToggleChip } from '@/components/ui';
import { AlertIcon } from '@/components/ui/icons';
import { cn } from '@/components/ui/cn';
import { SampleBadge, SampleBanner, errorText, loadNiches, type NicheWithTop } from '@/components/viral/bits';
import { VideoCard, VideoCardSkeleton } from '@/components/viral/VideoCard';
import { BrandFrame, BrandTitle, Loaded, useBrandResource } from './analytics';
import { categoryLabel } from './ReviewStep';

const PAGE = 24;
const SORTS: { id: ViralSort; label: string }[] = [
  { id: 'score', label: 'Viral score' }, { id: 'velocity', label: 'Fastest growing' }, { id: 'newest', label: 'Newest' },
];

export function BrandTrending() {
  return <BrandFrame active="trending" title="Trending">{(s) => <TrendingPage session={s} />}</BrandFrame>;
}

function TrendingPage({ session }: { session: AdvertiserSession }) {
  const dash = useBrandResource('dashboard', session.advertiserId, session.token);
  return (
    <Loaded res={dash.res} retry={dash.retry}>
      {(d) => <Feed category={d.profile?.category} subNiche={d.profile?.subNiche} />}
    </Loaded>
  );
}

type Load =
  | { state: 'loading'; key: string }
  | { state: 'error'; key: string; message: string }
  | { state: 'ready'; key: string; videos: ViralVideo[]; total: number; sample: boolean };

function Feed({ category, subNiche }: { category?: string; subNiche?: string }) {
  const [niches, setNiches] = useState<NicheWithTop[] | null>(null);
  const [mine, setMine] = useState(true);
  const [sort, setSort] = useState<ViralSort>('score');
  const [day, setDay] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<Load>({ state: 'loading', key: '' });
  const [more, setMore] = useState(false);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    let alive = true;
    loadNiches().then((n) => { if (alive) setNiches(n); }).catch(() => { if (alive) setNiches([]); });
    return () => { alive = false; };
  }, []);

  // The tracker's niches share ids with campaign categories; some categories have no tracker niche yet.
  const tracked = niches === null ? null : !!category && niches.some((n) => n.name === category);
  const niche = mine && tracked ? category : undefined;
  const key = JSON.stringify({ niche, sort, day, attempt });

  useEffect(() => {
    if (tracked === null) return;
    let alive = true;
    api.viralFeed({ niche, sort, window: day ? '24h' : undefined, limit: PAGE })
      .then((f) => { if (alive) setLoad({ state: 'ready', key, videos: f.videos, total: f.total, sample: f.sampleData }); })
      .catch((err: unknown) => { if (alive) setLoad({ state: 'error', key, message: errorText(err, 'Could not load trending videos.') }); });
    return () => { alive = false; };
  }, [tracked, niche, sort, day, key]);

  const loadMore = async () => {
    if (load.state !== 'ready') return;
    setMore(true);
    try {
      const f = await api.viralFeed({ niche, sort, window: day ? '24h' : undefined, limit: PAGE, offset: load.videos.length });
      setLoad((cur) => {
        if (cur.state !== 'ready' || cur.key !== key) return cur;
        const seen = new Set(cur.videos.map((v) => v.id));
        return { ...cur, videos: [...cur.videos, ...f.videos.filter((v) => !seen.has(v.id))], total: f.total };
      });
    } catch { /* the button stays for another try */ }
    setMore(false);
  };

  const label = useMemo(() => new Map((niches ?? []).map((n) => [n.id, n.label])), [niches]);
  const current = load.key === key ? load : { state: 'loading' as const, key };
  const sample = current.state === 'ready' && current.sample;
  const catName = category ? categoryLabel(category) : null;

  return (
    <>
      <BrandTitle
        eyebrow={sample ? <SampleBadge /> : undefined}
        title="Trending"
        sub={catName
          ? `Short videos taking off right now in ${catName}${subNiche ? ` (you: ${subNiche})` : ''}. Ideas for what your creators could make.`
          : 'Short videos taking off right now. Describe your business to see your own niche first.'}
      />
      {sample && <SampleBanner className="mt-6" />}
      {!category && (
        <Card className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[14px] text-muted">We don&rsquo;t know your niche yet, so this shows every niche.</p>
          <ButtonLink href="/brand?step=business" variant="secondary" size="sm"><Store size={15} strokeWidth={1.75} aria-hidden />Describe your business</ButtonLink>
        </Card>
      )}
      {category && tracked === false && (
        <p className="mt-6 text-[14px] text-muted">The tracker doesn&rsquo;t follow {catName} yet, so this shows every niche.</p>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-2 border-b border-border pb-5">
        {tracked && (
          <>
            <ToggleChip selected={mine} onClick={() => setMine(true)}>{catName}</ToggleChip>
            <ToggleChip selected={!mine} onClick={() => setMine(false)}>All niches</ToggleChip>
            <span aria-hidden className="mx-1 h-5 w-px bg-border" />
          </>
        )}
        <ToggleChip selected={day} onClick={() => setDay((d) => !d)}>Last 24 hours</ToggleChip>
        <label className="ml-auto">
          <span className="sr-only">Sort by</span>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as ViralSort)}
            className="h-9 rounded-pill border border-border bg-surface px-3.5 text-[13px] text-text shadow-sm outline-none hover:border-border-strong focus-visible:border-accent"
          >
            {SORTS.map((s) => <option key={s.id} value={s.id}>Sort: {s.label}</option>)}
          </select>
        </label>
      </div>

      <section aria-label="Trending videos" aria-busy={current.state === 'loading'} className="@container mt-6">
        {current.state === 'error' ? (
          <div role="alert">
            <EmptyState icon={<AlertIcon size={20} />} title="Trending videos did not load"
              actions={<Button variant="secondary" size="sm" onClick={() => setAttempt((n) => n + 1)}>Try again</Button>}>
              {current.message}
            </EmptyState>
          </div>
        ) : current.state === 'loading' ? (
          <ul className="grid grid-cols-1 gap-4 @md:grid-cols-2 @3xl:grid-cols-3" aria-label="Loading videos">
            {[0, 1, 2, 3, 4, 5].map((i) => <VideoCardSkeleton key={i} />)}
          </ul>
        ) : current.videos.length === 0 ? (
          <EmptyState icon={<Flame size={20} strokeWidth={1.75} />} title="No trending videos here yet"
            actions={day ? <Button variant="secondary" size="sm" onClick={() => setDay(false)}>Widen to 7 days</Button> : undefined}>
            Videos appear once the tracker has collected this niche.
          </EmptyState>
        ) : (
          <>
            <ul className={cn('grid grid-cols-1 gap-4 @md:grid-cols-2 @3xl:grid-cols-3')}>
              {current.videos.map((v) => (
                <VideoCard key={v.id} video={v} now={now} nicheLabel={v.nicheId !== undefined ? label.get(v.nicheId) : undefined} />
              ))}
            </ul>
            {current.videos.length < current.total && (
              <div className="mt-8 flex justify-center">
                <Button variant="secondary" onClick={loadMore} disabled={more}>
                  {more ? 'Loading…' : `Load more (${(current.total - current.videos.length).toLocaleString('en-US')} left)`}
                </Button>
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
}
