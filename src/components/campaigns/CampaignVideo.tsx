'use client';

import Link from 'next/link';
import { useCallback } from 'react';
import type { PersonId } from '@/lib/types';
import { loadDashboard } from '@/components/home/data';
import { AddVideoForm, RefreshControl, VideoRow, useTracked } from '@/components/home/tracking';
import { cardClass } from './bits';

/** "Add your video" for a creator on a campaign page: the link is tracked for this campaign. */
export function CampaignVideo({ campaignId, viewerId, homeHref }: { campaignId: string; viewerId: PersonId; homeHref: string }) {
  // Keep the home dashboard's numbers fresh after a change here.
  const bust = useCallback(() => { loadDashboard(viewerId, true).catch(() => {}); }, [viewerId]);
  const t = useTracked(viewerId, bust);
  const videos = t.load.state === 'ready' ? t.load.videos.filter((v) => v.campaignId === campaignId) : [];

  return (
    <section aria-labelledby="campaign-video-title" className={`${cardClass} min-w-0 p-5 sm:p-6`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="campaign-video-title" className="text-[22px] font-semibold leading-[28px] tracking-[-0.025em]">Your video</h2>
        <Link href={homeHref} className="text-[13px] font-medium text-accent hover:underline">All your videos</Link>
      </div>
      <p className="mt-2 text-[14px] leading-[20px] text-muted">
        Posted it? Add the link. Live views feed your estimated share until the brand records results.
      </p>

      <div className="mt-4">
        <AddVideoForm onAdd={t.add} campaignId={campaignId} compactLayout />
      </div>

      {t.load.state === 'error' ? (
        <p role="alert" className="mt-3 text-[13px] text-danger">
          {t.load.message}{' '}
          <button type="button" onClick={t.retry} className="font-medium text-accent hover:underline">Try again</button>
        </p>
      ) : videos.length > 0 ? (
        <>
          <ul className="mt-4 divide-y divide-border border-t border-border">
            {videos.map((v) => <VideoRow key={v.id} v={v} onRemove={t.remove} />)}
          </ul>
          <div className="mt-3">
            {videos.some((v) => !v.demo) && <RefreshControl videos={videos.filter((v) => !v.demo)} refreshing={t.refreshing} onRefresh={t.refresh} note={t.refreshNote} />}
          </div>
        </>
      ) : null}
    </section>
  );
}
