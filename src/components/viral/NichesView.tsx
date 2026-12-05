'use client';

import { Flame } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AppShell } from '@/components/shell';
import { Button, EmptyState } from '@/components/ui';
import { AlertIcon, ArrowLeftIcon, ArrowRightIcon } from '@/components/ui/icons';
import { FIELD_LABELS } from '@/lib/taxonomy';
import { PageHeader, SampleBadge, SampleBanner, Skeleton, errorText, loadNiches, pageClass, type NicheWithTop } from './bits';
import { VideoCard, VideoCardSkeleton } from './VideoCard';

type Load = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; niches: NicheWithTop[] };

const gridClass = 'grid grid-cols-1 gap-3 @md:grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-5';

export function NichesView() {
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    let alive = true;
    loadNiches(attempt > 0)
      .then((niches) => { if (alive) setLoad({ state: 'ready', niches }); })
      .catch((err: unknown) => { if (alive) setLoad({ state: 'error', message: errorText(err, 'Could not load niches.') }); });
    return () => { alive = false; };
  }, [attempt]);

  const sample = load.state === 'ready' && load.niches.some((n) => n.top.some((v) => v.sample));

  return (
    <AppShell active="viral" title="Trending">
      <div className={pageClass}>
        <div className="mb-6">
          <Link href="/viral" className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted hover:text-text">
            <ArrowLeftIcon size={14} /> Trending
          </Link>
        </div>
        <PageHeader
          eyebrow={sample ? <SampleBadge /> : undefined}
          title="By niche"
          sub="The five strongest videos in each niche this week, and the Stan Campaigns field each niche maps to."
        />
        {sample && <SampleBanner className="mt-6" />}

        <div className="mt-8 flex flex-col gap-10 sm:mt-10" aria-busy={load.state === 'loading'}>
          {load.state === 'error' ? (
            <div role="alert">
              <EmptyState icon={<AlertIcon size={20} />} title="Niches did not load"
                actions={<Button variant="secondary" size="sm" onClick={() => { setLoad({ state: 'loading' }); setAttempt((n) => n + 1); }}>Try again</Button>}>
                {load.message}
              </EmptyState>
            </div>
          ) : load.state === 'loading' ? (
            [0, 1].map((i) => (
              <section key={i} className="@container">
                <Skeleton className="h-7 w-40" />
                <ul className={`${gridClass} mt-4`}>{[0, 1, 2, 3, 4].map((j) => <VideoCardSkeleton key={j} />)}</ul>
              </section>
            ))
          ) : load.niches.length === 0 ? (
            <EmptyState icon={<Flame size={20} strokeWidth={1.75} />} title="No niches set up">The tracker has no niches configured yet.</EmptyState>
          ) : (
            load.niches.map((n) => (
              <section key={n.id} aria-labelledby={`niche-${n.id}`} className="@container">
                <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
                  <div className="min-w-0">
                    <h2 id={`niche-${n.id}`} className="text-[22px] font-semibold leading-[28px] tracking-[-0.02em] text-text">{n.label}</h2>
                    {n.field && (
                      <p className="mt-0.5 text-[13px] text-muted">
                        Stan Campaigns field: <span className="font-medium text-text">{FIELD_LABELS[n.field] ?? n.field}</span>
                      </p>
                    )}
                  </div>
                  <Link href={`/viral?niche=${encodeURIComponent(n.name)}`}
                    className="inline-flex items-center gap-1 text-[13px] font-medium text-muted hover:text-text">
                    See all <ArrowRightIcon size={14} />
                  </Link>
                </div>
                {n.top.length === 0 ? (
                  <p className="mt-4 rounded-[12px] bg-surface-2 px-4 py-3 text-[14px] text-muted">No videos in this niche this week.</p>
                ) : (
                  <ul className="-mx-4 mt-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 [contain:paint] @md:mx-0 @md:[contain:none] @md:grid @md:grid-cols-2 @md:overflow-visible @md:px-0 @md:pb-0 @3xl:grid-cols-3 @5xl:grid-cols-5">
                    {n.top.slice(0, 5).map((v) => (
                      <VideoCard key={v.id} video={v} now={now} compactCard className="w-[240px] shrink-0 snap-start @md:w-auto" />
                    ))}
                  </ul>
                )}
              </section>
            ))
          )}
        </div>
      </div>
    </AppShell>
  );
}
