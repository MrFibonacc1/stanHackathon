'use client';

import { Check, ChevronDown, Layers, Plus } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { AdvertiserDashboard, BrandAnalytics, BrandCampaignStats, BrandCreatorStats } from '@/lib/api-client';
import { cn } from '@/components/ui/cn';

/* ---------- which campaigns the brand is looking at (null = all), per brand, kept in this browser ---------- */

const EVENT = 'weft:brand-selection';
const keyFor = (advertiserId: string) => `weft.brand.campaigns.${advertiserId}`;
const cache = new Map<string, { raw: string | null; value: string[] | null }>();

function read(advertiserId: string): string[] | null {
  let raw: string | null = null;
  try { raw = window.localStorage.getItem(keyFor(advertiserId)); } catch { /* blocked */ }
  const hit = cache.get(advertiserId);
  if (hit && hit.raw === raw) return hit.value;
  let value: string[] | null = null;
  try { value = raw ? (JSON.parse(raw) as string[]) : null; } catch { value = null; }
  cache.set(advertiserId, { raw, value });
  return value;
}

export function setSelection(advertiserId: string, ids: string[] | null) {
  try {
    if (ids === null) window.localStorage.removeItem(keyFor(advertiserId));
    else window.localStorage.setItem(keyFor(advertiserId), JSON.stringify(ids));
  } catch { /* blocked */ }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener('storage', cb);
  return () => { window.removeEventListener(EVENT, cb); window.removeEventListener('storage', cb); };
}

/** The selected campaign ids, or null for all campaigns. */
export function useSelection(advertiserId: string): string[] | null {
  return useSyncExternalStore(subscribe, () => read(advertiserId), () => null);
}

/** Keeps only ids that still exist; an empty or stale pick means "all". */
export function effectiveSelection(sel: string[] | null, allIds: string[]): Set<string> | null {
  if (!sel) return null;
  const keep = sel.filter((id) => allIds.includes(id));
  return keep.length && keep.length < allIds.length ? new Set(keep) : null;
}

/* ---------- adding up the selected campaigns ---------- */

/** Analytics for just the selected campaigns: totals, daily views, creators and top videos are recomputed. */
export function aggregateAnalytics(a: BrandAnalytics, sel: string[] | null): BrandAnalytics {
  const pick = effectiveSelection(sel, a.campaigns.map((c) => c.campaign.id));
  if (!pick) return a;
  const campaigns = a.campaigns.filter((c) => pick.has(c.campaign.id));

  const byDate = new Map<string, number>();
  for (const c of campaigns) for (const p of c.viewsSeries) byDate.set(p.date, (byDate.get(p.date) ?? 0) + p.views);
  const viewsSeries = [...byDate.entries()].sort(([x], [y]) => x.localeCompare(y)).map(([date, views]) => ({ date, views }));

  const people = new Map<string, BrandCreatorStats>();
  for (const c of campaigns) {
    for (const cr of c.creators) {
      const base = a.creators.find((x) => x.person.id === cr.person.id);
      const cur = people.get(cr.person.id) ?? { person: cr.person, creditScore: base?.creditScore ?? cr.creditScore, archetype: base?.archetype ?? cr.archetype, campaigns: 0, videos: 0, views: 0 };
      people.set(cr.person.id, { ...cur, campaigns: cur.campaigns + 1, videos: cur.videos + cr.videos, views: cur.views + cr.views });
    }
  }
  const creators = [...people.values()].sort((x, y) => y.views - x.views);
  const videos = campaigns.flatMap((c) => c.videos);
  const topVideos = [...videos].sort((x, y) => (y.views ?? 0) - (x.views ?? 0)).slice(0, 10);
  const sum = (f: (c: BrandCampaignStats) => number) => campaigns.reduce((t, c) => t + f(c), 0);

  return {
    ...a,
    campaigns,
    viewsSeries,
    creators,
    topVideos,
    totals: {
      campaigns: campaigns.length,
      activeCampaigns: campaigns.filter((c) => c.status === 'active').length,
      creators: creators.length,
      videos: videos.length,
      views: sum((c) => c.views),
      likes: sum((c) => c.likes),
      comments: sum((c) => c.comments),
      budgetUsd: sum((c) => c.budgetUsd ?? 0),
      estimatedSpendUsd: sum((c) => c.estimatedSpendUsd),
    },
  };
}

/** The brand dashboard trimmed to the selected campaigns (budget tiles). */
export function filterDashboard(d: AdvertiserDashboard, sel: string[] | null): AdvertiserDashboard {
  const pick = effectiveSelection(sel, d.campaigns.map((c) => c.campaign.id));
  return pick ? { ...d, campaigns: d.campaigns.filter((c) => pick.has(c.campaign.id)) } : d;
}

/* ---------- the picker ---------- */

/**
 * "Showing: All campaigns ▾" — tick the campaigns to include; every number on the page adds up only those.
 * `campaigns` is the full list (unfiltered).
 */
export function CampaignPicker({ advertiserId, campaigns }: { advertiserId: string; campaigns: { id: string; title: string; status?: string }[] }) {
  const sel = useSelection(advertiserId);
  const pick = effectiveSelection(sel, campaigns.map((c) => c.id));
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);

  if (campaigns.length === 0) return null;
  const isOn = (id: string) => !pick || pick.has(id);
  const label = !pick ? `All campaigns (${campaigns.length})` : pick.size === 1 ? campaigns.find((c) => pick.has(c.id))?.title ?? '1 campaign' : `${pick.size} of ${campaigns.length} campaigns`;

  const toggle = (id: string) => {
    const current = pick ? [...pick] : campaigns.map((c) => c.id);
    const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
    setSelection(advertiserId, next.length === 0 || next.length === campaigns.length ? null : next);
  };
  const only = (id: string) => setSelection(advertiserId, campaigns.length === 1 ? null : [id]);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-[13px] text-muted">Showing</span>
      <div ref={box} className="relative">
        <button type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)}
          className="inline-flex h-9 max-w-[320px] items-center gap-2 rounded-full border border-border bg-surface px-3.5 text-[14px] font-medium hover:bg-surface-2">
          <Layers size={15} aria-hidden className="shrink-0 text-muted" />
          <span className="truncate">{label}</span>
          <ChevronDown size={15} aria-hidden className="shrink-0 text-muted" />
        </button>
        {open && (
          <div role="listbox" aria-multiselectable aria-label="Campaigns to include"
            className="absolute left-0 top-11 z-40 w-[min(340px,86vw)] rounded-lg border border-border bg-surface p-1.5 shadow-md">
            <button type="button" onClick={() => setSelection(advertiserId, null)}
              className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-[14px] hover:bg-surface-2">
              <Box on={!pick} />All campaigns
            </button>
            <div className="my-1 h-px bg-border" />
            <div className="max-h-[300px] overflow-y-auto">
              {campaigns.map((c) => (
                <div key={c.id} className="group flex items-center rounded-md hover:bg-surface-2">
                  <button type="button" role="option" aria-selected={isOn(c.id)} onClick={() => toggle(c.id)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 px-3 py-2 text-left text-[14px]">
                    <Box on={isOn(c.id)} />
                    <span className="min-w-0 flex-1 truncate">{c.title}</span>
                    {c.status && c.status !== 'active' && <span className="shrink-0 text-[11px] capitalize text-faint">{c.status}</span>}
                  </button>
                  <button type="button" onClick={() => { only(c.id); setOpen(false); }}
                    className="mr-1 shrink-0 rounded px-2 py-1 text-[12px] text-muted opacity-0 hover:text-text group-hover:opacity-100 focus:opacity-100">Only</button>
                </div>
              ))}
            </div>
            <div className="my-1 h-px bg-border" />
            <Link href="/brand?step=campaign" className="flex items-center gap-2.5 rounded-md px-3 py-2 text-[14px] font-medium text-accent hover:bg-surface-2">
              <Plus size={15} aria-hidden />New campaign
            </Link>
          </div>
        )}
      </div>
      {pick && (
        <button type="button" onClick={() => setSelection(advertiserId, null)} className="text-[13px] text-muted underline-offset-2 hover:text-text hover:underline">Show all</button>
      )}
    </div>
  );
}

function Box({ on }: { on: boolean }) {
  return (
    <span aria-hidden className={cn('grid size-[18px] shrink-0 place-items-center rounded-[5px] border', on ? 'border-accent bg-accent text-white' : 'border-border-strong')}>
      {on && <Check size={12} strokeWidth={3} />}
    </span>
  );
}
