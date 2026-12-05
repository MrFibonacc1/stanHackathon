'use client';

import { Eye, Flame, Heart, TrendingUp } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import {
  CAMPAIGN_CATEGORIES, api, type Campaign, type CampaignCategoryId, type ViralFeed, type ViralVideo,
} from '@/lib/api-client';
import type { FieldId } from '@/lib/types';
import { Button } from '@/components/ui';
import { cn } from '@/components/ui/cn';
import { CheckIcon } from '@/components/ui/icons';
import {
  PLATFORMS, PlatformBadge, SampleBadge, SampleBanner, ScoreMeter, Thumb, compact, creatorName, loadNiches, usesLikes, velocityText,
} from '@/components/viral/bits';
import { videoHref } from '@/components/viral/VideoCard';
import { Skeleton, cardClass } from './bits';
import { groupLabel, groupOf } from './discoverData';

/* ---------- which niche a campaign maps to ---------- */

/** Campaign categories that are also viral tracker niche names. */
const DIRECT = new Set<CampaignCategoryId>(['gaming', 'food', 'beauty', 'fitness', 'tech', 'finance', 'comedy', 'music', 'pets', 'motivation']);

export interface TrendMatch {
  /** Viral niche name, or undefined for the top videos overall. */
  niche?: string;
  /** Label of the niche the videos come from ("Comedy", or "all niches"). */
  source: string;
  /** True when the campaign's own category has no tracked niche. */
  closest: boolean;
}

type CampaignLike = Pick<Campaign, 'id' | 'brand' | 'niche' | 'category' | 'title' | 'brief' | 'platforms'>;

async function matchFor(c: CampaignLike): Promise<TrendMatch> {
  const group = groupOf(c);
  if (DIRECT.has(group as CampaignCategoryId)) return { niche: group, source: groupLabel(group), closest: false };
  const field: FieldId = CAMPAIGN_CATEGORIES.find((k) => k.id === group)?.field ?? c.niche;
  try {
    const niches = await loadNiches();
    const exact = niches.find((n) => n.name === group);
    if (exact) return { niche: exact.name, source: exact.label, closest: false };
    const near = niches.find((n) => n.field === field);
    if (near) return { niche: near.name, source: near.label, closest: true };
  } catch { /* fall through to the overall feed */ }
  return { source: 'all niches', closest: true };
}

/* ---------- one feed call per niche, shared by every card on the page ---------- */

const feedCache = new Map<string, Promise<ViralFeed>>();
function loadFeed(niche: string | undefined): Promise<ViralFeed> {
  const key = niche ?? '*';
  let p = feedCache.get(key);
  if (!p) {
    p = api.viralFeed({ niche, sort: 'score', limit: 30 }).catch((err: unknown) => { feedCache.delete(key); throw err; });
    feedCache.set(key, p);
  }
  return p;
}

/* ---------- ranking ---------- */

const STOP = new Set(['this', 'that', 'with', 'your', 'from', 'what', 'when', 'have', 'they', 'them', 'make', 'made', 'video', 'videos', 'sample', 'their', 'about', 'into', 'just', 'more', 'than', 'only', 'will', 'would', 'should', 'there', 'where', 'which', 'while', 'each', 'some', 'like', 'over']);
const words = (s: string | undefined) => new Set((s ?? '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !STOP.has(w)));

/** Viral score first; Shorts-length videos get a lift for TikTok/Instagram campaigns; shared words with the brief add a little. */
export function rankVideos(c: CampaignLike, videos: ViralVideo[]): ViralVideo[] {
  const wantsShort = !!c.platforms?.some((p) => p === 'tiktok' || p === 'instagram');
  const brief = words(`${c.title} ${c.brief}`);
  const score = (v: ViralVideo) => {
    let s = v.viralScore ?? 0;
    if (wantsShort && (v.isShort || (v.durationSec !== undefined && v.durationSec <= 90) || v.platform !== 'youtube')) s += 10;
    let shared = 0;
    for (const w of words(v.title)) if (brief.has(w)) shared++;
    return s + Math.min(3, shared) * 8;
  };
  return videos.map((v) => ({ v, s: score(v) })).sort((a, b) => b.s - a.s).map((x) => x.v);
}

/* ---------- hook ---------- */

export type TrendLoad =
  | { state: 'loading' }
  | { state: 'error' }
  | { state: 'ready'; match: TrendMatch; videos: ViralVideo[]; total: number; sample: boolean };

/** Trending videos that fit a campaign. Nothing is fetched until `enabled`. */
export function useCampaignTrends(c: CampaignLike | null, enabled = true, limit = 8): TrendLoad {
  const [load, setLoad] = useState<{ key: string; value: TrendLoad } | null>(null);
  const key = c ? `${c.id}|${limit}` : '';
  useEffect(() => {
    if (!c || !enabled) return;
    let alive = true;
    matchFor(c)
      .then(async (match) => {
        const feed = await loadFeed(match.niche);
        if (!alive) return;
        const videos = rankVideos(c, feed.videos).slice(0, limit);
        setLoad({ key, value: { state: 'ready', match, videos, total: Math.max(feed.total, videos.length), sample: feed.sampleData || videos.some((v) => v.sample) } });
      })
      .catch(() => { if (alive) setLoad({ key, value: { state: 'error' } }); });
    return () => { alive = false; };
    // c is identified by key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);
  return load && load.key === key ? load.value : { state: 'loading' };
}

/** True once the element has come within 300px of the viewport. */
function useNearViewport<T extends Element>() {
  const ref = useRef<T>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setNear(true); }, { rootMargin: '300px' });
    io.observe(el);
    return () => io.disconnect();
  }, [near]);
  return [ref, near] as const;
}

/* ---------- discover card chip ---------- */

function MiniThumb({ video, className }: { video: ViralVideo; className?: string }) {
  const p = PLATFORMS[video.platform];
  return (
    <span
      aria-hidden
      className={cn('grid size-5 place-items-center rounded-full ring-2 ring-surface', className)}
      style={{ background: `color-mix(in srgb, ${p.color} 22%, var(--surface-2))`, color: p.color }}
    >
      <p.Icon size={11} />
    </span>
  );
}

/** "N trending" with three tiny platform marks. Fetches lazily, one call per niche for the whole page. */
export function TrendingChip({ campaign }: { campaign: CampaignLike }) {
  const [ref, near] = useNearViewport<HTMLSpanElement>();
  const load = useCampaignTrends(campaign, near, 3);
  if (load.state === 'error' || (load.state === 'ready' && load.videos.length === 0)) return <span ref={ref} hidden />;
  if (load.state === 'loading') return <span ref={ref}><Skeleton className="h-6 w-[92px] !rounded-full" /></span>;
  const { match, videos, total, sample } = load;
  const label = match.closest ? 'Closest trending' : `${total} trending`;
  return (
    <span
      ref={ref}
      title={`${match.closest ? `Closest trending niche: ${match.source}` : `${total} trending videos in ${match.source}`}${sample ? ' (sample data)' : ''}`}
      className="inline-flex h-6 items-center gap-1.5 rounded-full bg-surface-2 pl-1 pr-2 text-[12px] font-medium text-text"
    >
      <span className="flex -space-x-1.5">{videos.map((v) => <MiniThumb key={v.id} video={v} />)}</span>
      <TrendingUp size={12} strokeWidth={2} aria-hidden className="text-muted" />
      {label}
    </span>
  );
}

/* ---------- campaign page section ---------- */

/** Fallback for browsers or frames where the async clipboard API is blocked. */
function legacyCopy(text: string): boolean {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}

function ReferenceButton({ video }: { video: ViralVideo }) {
  const [state, setState] = useState<'idle' | 'ok' | 'fail'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const copy = async () => {
    const text = `${video.title || 'Untitled video'}\n${video.url}`;
    let next: 'ok' | 'fail' = 'ok';
    try { await navigator.clipboard.writeText(text); } catch { next = legacyCopy(text) ? 'ok' : 'fail'; }
    setState(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState('idle'), 2200);
  };
  return (
    <Button variant="secondary" size="sm" className="w-full" onClick={copy} aria-live="polite">
      {state === 'ok' ? <><CheckIcon /> Copied</> : state === 'fail' ? 'Copy failed' : 'Use as reference'}
    </Button>
  );
}

const slot = 'w-[236px] shrink-0 snap-start sm:w-[256px]';

function TrendCard({ video }: { video: ViralVideo }) {
  const vel = velocityText(video);
  const likesOnly = usesLikes(video);
  return (
    <li className={cn(slot, cardClass, 'relative flex flex-col overflow-hidden')}>
      <Link href={videoHref(video.id)} className="group flex min-w-0 flex-1 flex-col outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent">
        <div className="relative">
          <Thumb video={video} className="aspect-[16/10]" iconSize={22} />
          <div className="absolute left-2 top-2 flex flex-wrap gap-1.5">
            {video.isViral && (
              <span className="inline-flex h-6 items-center gap-1 rounded-pill bg-primary px-2 text-[12px] font-medium text-primary-ink">
                <Flame size={12} strokeWidth={2} aria-hidden /> Viral
              </span>
            )}
            {video.sample && <SampleBadge className="bg-surface shadow-sm" />}
          </div>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-0 p-3.5 pb-0">
          <PlatformBadge platform={video.platform} className="self-start" />
          <h3 className="mt-2 line-clamp-2 text-[14px] font-semibold leading-[19px] tracking-[-0.01em] text-text group-hover:underline group-hover:underline-offset-4">
            {video.title || 'Untitled video'}
          </h3>
          <p className="mt-1 truncate text-[13px] leading-[18px] text-muted">{creatorName(video)}</p>
          <div className="mb-3 mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] leading-[18px] text-muted">
            {!likesOnly && (
              <span className="inline-flex items-center gap-1" title="Views">
                <Eye size={14} strokeWidth={1.75} aria-hidden /><span className="font-mono text-text">{compact(video.latestViews)}</span><span className="sr-only">views</span>
              </span>
            )}
            <span className="inline-flex items-center gap-1" title="Likes">
              <Heart size={14} strokeWidth={1.75} aria-hidden /><span className="font-mono text-text">{compact(video.latestLikes)}</span><span className="sr-only">likes</span>
            </span>
          </div>
          <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border pt-2.5">
            <ScoreMeter value={video.viralScore} />
            {vel && <span className="font-mono text-[12px] leading-[16px] text-success">{vel}</span>}
          </div>
        </div>
      </Link>
      <div className="p-3.5 pt-3"><ReferenceButton video={video} /></div>
    </li>
  );
}

function TrendCardSkeleton() {
  return (
    <li className={cn(slot, cardClass, 'overflow-hidden')}>
      <Skeleton className="aspect-[16/10] w-full !rounded-none" />
      <div className="p-3.5">
        <Skeleton className="h-6 w-24" /><Skeleton className="mt-3 h-4 w-full" /><Skeleton className="mt-2 h-4 w-2/3" />
        <Skeleton className="mt-4 h-5 w-full" /><Skeleton className="mt-3 h-8 w-full" />
      </div>
    </li>
  );
}

/** "Trending in <Category>": videos that are working in this campaign's niche right now. */
export function CampaignTrends({ campaign }: { campaign: Campaign }) {
  const load = useCampaignTrends(campaign, true, 8);
  const category = groupLabel(groupOf(campaign));
  const closest = load.state === 'ready' && load.match.closest;
  const title = closest ? `Closest trending for ${category}` : `Trending in ${category}`;
  return (
    <section aria-labelledby="trends-title" className="mt-8 min-w-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="trends-title" className="flex items-center gap-2 text-[22px] font-semibold leading-[28px] tracking-[-0.025em]">
          <TrendingUp size={20} strokeWidth={2} aria-hidden className="text-muted" />{title}
        </h2>
        {load.state === 'ready' && load.videos.length > 0 && (
          <Link href="/viral" className="text-[13px] text-muted underline-offset-4 hover:text-text hover:underline">All trending</Link>
        )}
      </div>
      <p className="mt-1 text-[14px] leading-[20px] text-muted">
        {closest && load.state === 'ready'
          ? <>Nothing is tracked for {category.toLowerCase()} yet, so these are from {load.match.source === 'all niches' ? 'the top videos overall' : load.match.source.toLowerCase()}. Use one as your reference.</>
          : <>Videos like these are working in {category.toLowerCase()} right now. Use one as your reference.</>}
      </p>
      {load.state === 'ready' && load.sample && load.videos.length > 0 && <SampleBanner className="mt-4" />}
      {load.state === 'error' ? (
        <p className="mt-4 rounded-[12px] border border-dashed border-border-strong px-4 py-3.5 text-[13px] leading-[19px] text-muted">Trending videos did not load. Reload the page to try again.</p>
      ) : load.state === 'ready' && load.videos.length === 0 ? (
        <p className="mt-4 rounded-[12px] border border-dashed border-border-strong px-4 py-3.5 text-[13px] leading-[19px] text-muted">No trending videos for this niche yet.</p>
      ) : (
        <ul
          aria-busy={load.state === 'loading'}
          className="-mx-4 mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain px-4 pb-1 scroll-px-4 no-scrollbar md:-mx-6 md:px-6 md:scroll-px-6 min-[900px]:-mx-10 min-[900px]:px-10 min-[900px]:scroll-px-10"
        >
          {load.state === 'loading'
            ? [0, 1, 2, 3].map((i) => <TrendCardSkeleton key={i} />)
            : load.videos.map((v) => <TrendCard key={v.id} video={v} />)}
        </ul>
      )}
    </section>
  );
}
