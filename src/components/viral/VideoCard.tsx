'use client';

import { Eye, Flame, Heart } from 'lucide-react';
import Link from 'next/link';
import type { ViralVideo } from '@/lib/api-client';
import { cn } from '@/components/ui/cn';
import { useShellKind, videoPath } from '@/components/shell/ShellKind';
import {
  NicheTag, PlatformBadge, SampleBadge, ScoreMeter, Skeleton, Thumb, cardClass, compact, creatorName, timeAgo, usesLikes, velocityText,
} from './bits';

export const videoHref = (id: string) => `/viral/v/${encodeURIComponent(id)}`;

export function VideoCard({ video, nicheLabel, now, compactCard = false, className }: {
  video: ViralVideo; nicheLabel?: string; now: number; compactCard?: boolean; className?: string;
}) {
  const shellKind = useShellKind();
  const vel = velocityText(video);
  const ago = timeAgo(video.publishedAt ?? video.firstSeenAt, now);
  const likesOnly = usesLikes(video);
  return (
    <li className={cn('flex min-w-0', className)}>
      <Link
        href={videoPath(shellKind, video.id)}
        className={cn(
          cardClass,
          'group flex w-full min-w-0 flex-col overflow-hidden transition-[border-color,box-shadow] duration-150 hover:border-border-strong hover:shadow-[var(--shadow-md)]',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        )}
      >
        <div className="relative">
          <Thumb video={video} className="aspect-[16/10]" iconSize={compactCard ? 22 : 28} />
          <div className="absolute left-2 top-2 flex flex-wrap gap-1.5">
            {video.isViral && (
              <span className="inline-flex h-6 items-center gap-1 rounded-pill bg-primary px-2 text-[12px] font-medium text-primary-ink">
                <Flame size={12} strokeWidth={2} aria-hidden /> Viral
              </span>
            )}
            {video.sample && <SampleBadge className="bg-surface shadow-sm" />}
          </div>
        </div>

        <div className={cn('flex min-w-0 flex-1 flex-col', compactCard ? 'p-3.5' : 'p-4')}>
          <div className="flex min-w-0 items-center gap-2">
            <PlatformBadge platform={video.platform} className="shrink-0" />
            {ago && <span className="truncate text-[12px] text-faint">{ago}</span>}
          </div>
          <h3 className={cn('mt-2.5 line-clamp-2 font-semibold tracking-[-0.01em] text-text', compactCard ? 'text-[14px] leading-[19px]' : 'text-[15px] leading-[21px]')}>
            {video.title || 'Untitled video'}
          </h3>
          <p className="mt-1 truncate text-[13px] leading-[18px] text-muted">{creatorName(video)}</p>

          <div className="mt-3 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[13px] leading-[18px] text-muted">
            {!likesOnly && (
              <span className="inline-flex items-center gap-1" title="Views">
                <Eye size={14} strokeWidth={1.75} aria-hidden /><span className="font-mono text-text">{compact(video.latestViews)}</span>
                <span className="sr-only">views</span>
              </span>
            )}
            <span className="inline-flex items-center gap-1" title="Likes">
              <Heart size={14} strokeWidth={1.75} aria-hidden /><span className="font-mono text-text">{compact(video.latestLikes)}</span>
              <span className="sr-only">likes</span>
            </span>
          </div>

          <div className="mt-auto pt-3.5">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-border pt-3">
              <ScoreMeter value={video.viralScore} />
              {vel && <span className="font-mono text-[12px] leading-[16px] text-success">{vel}</span>}
            </div>
            {nicheLabel && !compactCard && <div className="mt-3"><NicheTag label={nicheLabel} /></div>}
          </div>
        </div>
      </Link>
    </li>
  );
}

export function VideoCardSkeleton() {
  return (
    <li className={cn(cardClass, 'overflow-hidden')}>
      <Skeleton className="aspect-[16/10] w-full rounded-none" />
      <div className="p-4">
        <Skeleton className="h-6 w-24" /><Skeleton className="mt-3 h-4 w-full" /><Skeleton className="mt-2 h-4 w-2/3" />
        <Skeleton className="mt-5 h-5 w-full" />
      </div>
    </li>
  );
}
