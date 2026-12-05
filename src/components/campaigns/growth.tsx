'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import {
  ApiError, CAMPAIGN_CATEGORIES, api, readIdentity, type CampaignCategoryId, type CampaignPlatform, type GrowthCampaign,
} from '@/lib/api-client';
import type { PersonId } from '@/lib/types';
import { cn } from '@/components/ui/cn';
import { ArrowRightIcon } from '@/components/ui/icons';
import { PLATFORMS } from '@/components/viral/bits';
import { SparkIcon, UsersIcon } from './bits';
import { Cover } from './Cover';
import { groupLabel, type CampaignLook } from './discoverData';

/* ---------- shared helpers ---------- */

export const PLATFORM_LABELS: Record<CampaignPlatform, string> = { tiktok: 'TikTok', instagram: 'Instagram', youtube: 'YouTube', x: 'X' };

export function PlatformIcon({ platform, size = 14 }: { platform: CampaignPlatform; size?: number }) {
  if (platform === 'x') {
    return (
      <svg width={size - 2} height={size - 2} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" aria-hidden>
        <path d="m4.5 4.5 15 15M19.5 4.5l-15 15" />
      </svg>
    );
  }
  const P = PLATFORMS[platform];
  return <P.Icon size={size} />;
}

/** A growth campaign as a cover "look": the category drives the colour and motif. */
export function growthLook(g: Pick<GrowthCampaign, 'id' | 'category'>): CampaignLook {
  const field = CAMPAIGN_CATEGORIES.find((c) => c.id === g.category)?.field ?? 'creator_media';
  return { id: g.id, brand: groupLabel(g.category), niche: field, category: g.category };
}

export const categoryLabel = (id: CampaignCategoryId) => groupLabel(id);

/** True when the growth routes are not deployed yet: a 404 with no JSON error body. */
export function isNotLive(err: unknown): boolean {
  return err instanceof ApiError && (err.status === 404 || err.status === 405) && err.message.startsWith('Request failed');
}

export const errorMessage = (err: unknown, fallback: string) => (err instanceof Error && err.message ? err.message : fallback);

/** The member token for this viewer, when this browser holds it. Seed personas may go without. */
export function tokenFor(viewer: PersonId): string | undefined {
  const id = readIdentity();
  return id && id.uploaderId === viewer ? id.deleteToken : undefined;
}

export const growthHref = (id: string, viewer: PersonId | null) =>
  `/campaigns/grow/${encodeURIComponent(id)}${viewer ? `?viewer=${encodeURIComponent(viewer)}` : ''}`;

/* ---------- discover-page entry ---------- */

/** Slim banner above the niche rows: the creator-to-creator side of Campaigns. */
export function GrowBanner({ onStart }: { onStart: () => void }) {
  return (
    <section
      aria-labelledby="grow-banner-title"
      className="relative overflow-hidden rounded-[20px] border border-border bg-surface px-5 py-5 shadow-sm sm:px-6"
      style={{ backgroundImage: 'radial-gradient(90% 140% at 100% 0%, color-mix(in srgb, var(--accent) 12%, transparent), transparent 60%)' }}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3.5">
          <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-accent text-white dark:text-accent-ink">
            <UsersIcon size={19} />
          </span>
          <div className="min-w-0">
            <h2 id="grow-banner-title" className="text-[16px] font-semibold leading-[22px] tracking-[-0.01em] text-text">
              Grow your audience with people who fit you
            </h2>
            <p className="mt-0.5 text-[14px] leading-[20px] text-muted">
              We match you with creators you know or are one friend away from, and hand you ideas you can film together.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onStart}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-md bg-primary px-4 text-[15px] text-primary-ink transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <SparkIcon /> Start a growth campaign
        </button>
      </div>
    </section>
  );
}

type ListLoad = { state: 'loading' } | { state: 'off' } | { state: 'error' } | { state: 'ready'; list: GrowthCampaign[] };

/** The viewer's growth campaigns as a small row; renders nothing when there are none (or the routes are off). */
export function MyGrowthRow({ viewer, refreshKey = 0 }: { viewer: PersonId; refreshKey?: number }) {
  const [load, setLoad] = useState<ListLoad>({ state: 'loading' });
  useEffect(() => {
    let alive = true;
    api.growthCampaigns(viewer)
      .then((list) => { if (alive) setLoad({ state: 'ready', list: [...list].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)) }); })
      .catch((err: unknown) => { if (alive) setLoad({ state: isNotLive(err) ? 'off' : 'error' }); });
    return () => { alive = false; };
  }, [viewer, refreshKey]);

  if (load.state !== 'ready' || load.list.length === 0) return null;
  return (
    <section aria-labelledby="my-growth-title">
      <h2 id="my-growth-title" className="text-[15px] font-semibold leading-[20px] text-text">Your growth campaigns</h2>
      <ul className="mt-3 flex gap-3 overflow-x-auto overscroll-x-contain pb-1 no-scrollbar">
        {load.list.map((g) => <GrowthChip key={g.id} g={g} viewer={viewer} />)}
      </ul>
    </section>
  );
}

function GrowthChip({ g, viewer }: { g: GrowthCampaign; viewer: PersonId }) {
  const ideas = g.matches.reduce((n, m) => n + m.ideas.length, 0);
  return (
    <li className="w-[264px] shrink-0">
      <Link
        href={growthHref(g.id, viewer)}
        className="group flex items-center gap-3 rounded-[16px] border border-border bg-surface p-2.5 pr-3.5 shadow-sm transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <Cover campaign={growthLook(g)} variant="header" className="size-12 shrink-0 rounded-[11px]" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-semibold leading-[19px] text-text">{categoryLabel(g.category)}</div>
          <div className="truncate text-[12px] leading-[17px] text-muted">
            {g.matches.length} {g.matches.length === 1 ? 'match' : 'matches'} · {ideas} {ideas === 1 ? 'idea' : 'ideas'}
          </div>
        </div>
        <ArrowRightIcon className="shrink-0 text-faint transition-transform group-hover:translate-x-0.5" />
      </Link>
    </li>
  );
}

/* ---------- small bits ---------- */

export function SourceTag({ source }: { source: 'ai' | 'template' }) {
  return (
    <span className="inline-flex h-6 items-center rounded-full bg-surface-2 px-2.5 font-mono text-[11px] uppercase tracking-[0.06em] text-muted">
      {source === 'ai' ? 'Ideas by AI' : 'Template ideas'}
    </span>
  );
}

export function SoftPill({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex h-6 max-w-full items-center gap-1.5 rounded-full bg-surface-2 px-2.5 text-[12px] leading-none text-text', className)}>
      {children}
    </span>
  );
}
