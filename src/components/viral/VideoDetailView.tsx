'use client';

import { ExternalLink, Flame, Megaphone } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, ApiError, type ScoreBreakdown, type ViralVideo, type ViralVideoDetail } from '@/lib/api-client';
import { AppShell } from '@/components/shell';
import { BrandAppShell } from '@/components/brand/BrandAppShell';
import { Button, EmptyState, buttonClass } from '@/components/ui';
import { AlertIcon, ArrowLeftIcon } from '@/components/ui/icons';
import { cn } from '@/components/ui/cn';
import {
  NicheTag, PLATFORMS, PlatformBadge, SampleBadge, SampleBanner, Skeleton, cardClass, compact, creatorName, duration,
  errorText, metricWord, pageClass, pct100, timeAgo, usesLikes, velocityText,
} from './bits';
import { GrowthChart } from './GrowthChart';
import { VideoAnalysisPanel } from './VideoAnalysisPanel';

type Load = { state: 'loading' } | { state: 'error'; message: string; notFound: boolean } | { state: 'ready'; data: ViralVideoDetail };

function Stat({ label, value, mono = true }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0 rounded-[12px] bg-surface-2 px-3.5 py-3">
      <div className="text-[12px] leading-[16px] text-muted">{label}</div>
      <div className={cn('mt-1 truncate text-[17px] font-semibold leading-[22px] text-text', mono && 'font-mono tabular-nums')}>{value}</div>
    </div>
  );
}

function Breakdown({ b, video, nicheLabel }: { b: ScoreBreakdown; video: ViralVideo; nicheLabel: string }) {
  const word = metricWord(video);
  const platform = PLATFORMS[video.platform].label;
  const cohort = `${nicheLabel.toLowerCase()} videos on ${platform}`;
  const rows = [
    {
      key: 'velocity', title: 'Speed', value: b.velocityPercentile, weight: b.weights.velocity,
      text: `Gaining ${word} faster than ${pct100(b.velocityPercentile)}% of ${cohort} this week.`,
    },
    {
      key: 'outlier', title: 'Above the usual', value: b.outlierPercentile, weight: b.weights.outlier,
      text: `Further above the creator's usual ${word} than ${pct100(b.outlierPercentile)}% of ${cohort}.`,
    },
    {
      key: 'engagement', title: 'Engagement', value: b.engagementPercentile, weight: b.weights.engagement,
      text: `More likes and comments for its reach than ${pct100(b.engagementPercentile)}% of ${cohort}.`,
    },
  ];
  const total = b.weights.velocity + b.weights.outlier + b.weights.engagement || 1;
  return (
    <div>
      <ul className="flex flex-col gap-5">
        {rows.map((r) => (
          <li key={r.key}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-[14px] font-medium text-text">{r.title}</span>
              <span className="shrink-0 text-[12px] text-muted">
                <span className="font-mono text-text">{pct100(r.value)}</span>th percentile · counts {Math.round((r.weight / total) * 100)}%
              </span>
            </div>
            <div className="relative mt-2 h-2 overflow-hidden rounded-full bg-surface-3" role="meter" aria-label={`${r.title} percentile`}
              aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct100(r.value)}>
              <span className="absolute inset-y-0 left-0 rounded-full bg-text" style={{ width: `${pct100(r.value)}%` }} />
            </div>
            <p className="mt-1.5 text-[13px] leading-[19px] text-muted">{r.text}</p>
          </li>
        ))}
      </ul>
      <p className="mt-5 border-t border-border pt-4 text-[13px] leading-[19px] text-faint">
        Compared with {b.cohortSize} {b.cohortSize === 1 ? 'video' : 'videos'} in the same niche on {platform} from the last 7 days. Never across platforms.
      </p>
    </div>
  );
}

/** One trending video. `brand` renders it inside the brand app (layout, back link and actions). */
export function VideoDetailView({ brand = false }: { brand?: boolean } = {}) {
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(params.id ?? '');
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    let alive = true;
    api.viralVideo(id)
      .then((data) => { if (alive) setLoad({ state: 'ready', data }); })
      .catch((err: unknown) => {
        if (!alive) return;
        const message = errorText(err, 'Could not load this video.');
        setLoad({ state: 'error', message, notFound: err instanceof ApiError && err.status === 404 });
      });
    return () => { alive = false; };
  }, [id, attempt]);

  const back = (
    <Link href={brand ? '/brand/trending' : '/viral'} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted hover:text-text">
      <ArrowLeftIcon size={14} /> Trending
    </Link>
  );

  let body;
  if (load.state === 'loading') {
    body = (
      <div aria-busy>
        <Skeleton className="h-10 w-3/4 max-w-[560px]" /><Skeleton className="mt-3 h-5 w-48" />
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          <Skeleton className="h-[300px] w-full rounded-[16px]" /><Skeleton className="h-[300px] w-full rounded-[16px]" />
        </div>
      </div>
    );
  } else if (load.state === 'error') {
    body = (
      <div role="alert">
        <EmptyState
          icon={<AlertIcon size={20} />}
          title={load.notFound ? 'This video is not in the tracker' : 'This video did not load'}
          actions={load.notFound
            ? <Link href={brand ? '/brand/trending' : '/viral'} className={buttonClass('secondary', 'sm')}>Back to Trending</Link>
            : <Button variant="secondary" size="sm" onClick={() => { setLoad({ state: 'loading' }); setAttempt((n) => n + 1); }}>Try again</Button>}
        >
          {load.notFound ? 'It may have aged out of the 7-day window.' : load.message}
        </EmptyState>
      </div>
    );
  } else {
    const { video: v, snapshots, breakdown, niche } = load.data;
    const nicheLabel = niche?.label ?? 'this niche';
    const vel = velocityText(v);
    const likesOnly = usesLikes(v);
    const published = timeAgo(v.publishedAt, now);
    body = (
      <>
        {v.sample && <SampleBanner className="mb-6" />}
        <div className="flex flex-wrap items-center gap-2">
          <PlatformBadge platform={v.platform} />
          {v.sample && <SampleBadge />}
          {v.isViral && (
            <span className="inline-flex h-6 items-center gap-1 rounded-pill bg-primary px-2.5 text-[12px] font-medium text-primary-ink">
              <Flame size={12} strokeWidth={2} aria-hidden /> Viral
            </span>
          )}
          {niche && <NicheTag label={niche.label} />}
        </div>
        <h1 className="mt-4 break-words text-[28px] font-bold leading-[33px] tracking-[-0.03em] text-text sm:text-[36px] sm:leading-[42px]">
          {v.title || 'Untitled video'}
        </h1>
        <p className="mt-2 text-[15px] leading-[22px] text-muted">
          {creatorName(v)}
          {v.creator?.followers !== undefined && <> · <span className="font-mono">{compact(v.creator.followers)}</span> followers</>}
          {published && <> · posted {published}</>}
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <a href={v.url} target="_blank" rel="noopener noreferrer" className={buttonClass('primary', 'md')}>
            Open on {PLATFORMS[v.platform].label} <ExternalLink size={15} strokeWidth={1.75} aria-hidden />
          </a>
          <Link href={brand ? '/brand/campaigns/new' : niche?.name ? `/campaigns?post=1&niche=${encodeURIComponent(niche.name)}` : '/campaigns?post=1'} className={buttonClass('secondary', 'md')} title={niche?.label ? `Campaigns in ${niche.label}` : undefined}>
            <Megaphone size={15} strokeWidth={1.75} aria-hidden /> Use this for a campaign
          </Link>
        </div>

        <div className="@container mt-8">
        <div className="grid gap-4 @4xl:grid-cols-[minmax(0,1fr)_360px]">
          <section className={cn(cardClass, '@container min-w-0 p-5 sm:p-6')} aria-labelledby="growth-h">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="growth-h" className="text-[17px] font-semibold tracking-[-0.01em]">{likesOnly ? 'Likes' : 'Views'} over time</h2>
              {vel && <span className="font-mono text-[13px] text-success">{vel}</span>}
            </div>
            {likesOnly && <p className="mt-1 text-[13px] text-muted">Instagram does not share view counts, so this tracks likes.</p>}
            <div className="mt-4"><GrowthChart snapshots={snapshots} metric={likesOnly ? 'likes' : 'views'} /></div>
            <div className="mt-5 grid grid-cols-2 gap-2 @lg:grid-cols-4">
              {!likesOnly && <Stat label="Views" value={compact(v.latestViews)} />}
              <Stat label="Likes" value={compact(v.latestLikes)} />
              <Stat label="Comments" value={compact(v.latestComments)} />
              {v.latestShares !== undefined
                ? <Stat label="Shares" value={compact(v.latestShares)} />
                : <Stat label="Length" value={duration(v.durationSec) ?? '–'} />}
              {likesOnly && <Stat label="Country" value={v.country ?? '–'} />}
            </div>
          </section>

          <section className={cn(cardClass, 'min-w-0 p-5 sm:p-6')} aria-labelledby="score-h">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="score-h" className="text-[17px] font-semibold tracking-[-0.01em]">Viral score</h2>
                <p className="mt-1 text-[13px] leading-[18px] text-muted">How it ranks against {nicheLabel.toLowerCase()} on {PLATFORMS[v.platform].label}.</p>
              </div>
              <span className="font-mono text-[34px] font-semibold leading-none tracking-[-0.02em] text-text">
                {v.viralScore === undefined ? '–' : Math.round(v.viralScore)}
              </span>
            </div>
            <div className="mt-6">
              {breakdown ? <Breakdown b={breakdown} video={v} nicheLabel={nicheLabel} /> : (
                <p className="rounded-[12px] bg-surface-2 px-4 py-3 text-[14px] leading-[21px] text-muted">
                  No breakdown: this video is older than the 7-day comparison window.
                </p>
              )}
            </div>
          </section>
        </div>
        </div>

        <VideoAnalysisPanel key={v.id} video={v} />

        <p className="mt-4 text-[13px] text-faint">We keep stats and a link only. The video stays on {PLATFORMS[v.platform].label}.</p>
      </>
    );
  }

  return (
    brand ? (
      <BrandAppShell active="trending" title="Trending">
        <div className="mb-6">{back}</div>
        {body}
      </BrandAppShell>
    ) : (
      <AppShell active="viral" title="Trending">
        <div className={pageClass}>
          <div className="mb-6">{back}</div>
          {body}
        </div>
      </AppShell>
    )
  );
}
