'use client';

import { Search } from 'lucide-react';
import Link from 'next/link';
import {
  useCallback, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode, type SVGProps,
} from 'react';
import {
  api, type Campaign, type CampaignListItem, type CampaignPlatform, type PersonLite,
} from '@/lib/api-client';
import type { PersonId } from '@/lib/types';
import { Button, IconButton } from '@/components/ui';
import { cn } from '@/components/ui/cn';
import { ArrowLeftIcon, ArrowRightIcon, XIcon } from '@/components/ui/icons';
import { PLATFORMS } from '@/components/viral/bits';
import { CopyButton, Monogram, Skeleton, UsersIcon, fieldClass, firstName, roleLine } from './bits';
import { Cover, Motif, groupHue } from './Cover';
import {
  age, groupLabel, groupOf, isCategoryId, money, rate, spentShare, type Group, type GroupKey,
} from './discoverData';
import { Modal } from './Modal';
import { TrendingChip } from './trending';

/* ---------- motion ---------- */

function subscribeReduced(cb: () => void) {
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribeReduced, () => window.matchMedia('(prefers-reduced-motion: reduce)').matches, () => true);
}

/** Bleeds a horizontal scroller to the edges of the shell's main panel, so cards scroll under the gutters. */
const bleed = '-mx-4 px-4 scroll-px-4 md:-mx-6 md:px-6 md:scroll-px-6 min-[900px]:-mx-10 min-[900px]:px-10 min-[900px]:scroll-px-10';

/* ---------- small pieces ---------- */

const XGlyph = (p: SVGProps<SVGSVGElement> & { size?: number }) => (
  <svg width={p.size ?? 16} height={p.size ?? 16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75}
    strokeLinecap="round" aria-hidden className={p.className} style={p.style}>
    <path d="m4.5 4.5 15 15M19.5 4.5l-15 15" />
  </svg>
);
const PLATFORM_META: Record<CampaignPlatform, { label: string; icon: ReactNode }> = {
  instagram: { label: 'Instagram', icon: <PLATFORMS.instagram.Icon size={15} /> },
  tiktok: { label: 'TikTok', icon: <PLATFORMS.tiktok.Icon size={15} /> },
  youtube: { label: 'YouTube', icon: <PLATFORMS.youtube.Icon size={15} /> },
  x: { label: 'X', icon: <XGlyph size={13} /> },
};

function Platforms({ list, className }: { list?: CampaignPlatform[]; className?: string }) {
  if (!list?.length) return null;
  return (
    <span className={cn('flex shrink-0 items-center gap-1.5 text-muted', className)} aria-label={`Platforms: ${list.map((p) => PLATFORM_META[p]?.label ?? p).join(', ')}`}>
      {list.map((p) => <span key={p} title={PLATFORM_META[p]?.label}>{PLATFORM_META[p]?.icon}</span>)}
    </span>
  );
}

function VerifiedTick({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" width={14} height={14} aria-label="Verified brand" role="img" className={className}>
      <path fill="currentColor" d="M8 .8 9.9 2.3l2.4-.2.7 2.3 2.1 1.2-.8 2.3.8 2.3-2.1 1.2-.7 2.3-2.4-.2L8 15.2l-1.9-1.5-2.4.2-.7-2.3L.9 10.4l.8-2.3-.8-2.3L3 4.6l.7-2.3 2.4.2Z" />
      <path d="m5.3 8.2 1.8 1.8 3.6-3.7" fill="none" stroke="var(--cover-tick-ink, #fff)" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** "$600 each" for fixed-payout campaigns (brand campaigns pay a set amount per creator). */
function fixedLabel(c: Campaign): string {
  return `${money(c.fixedPerCreator ?? 0)} each`;
}

function metaLine(c: Campaign): string {
  const bits = [groupLabel(groupOf(c))];
  if (typeof c.ratePer1k === 'number') bits.push(`${rate(c.ratePer1k)} views`);
  else if (typeof c.fixedPerCreator === 'number') bits.push(fixedLabel(c));
  if (typeof c.budget === 'number') bits.push(money(c.budget));
  if (bits.length === 1) bits.push(c.reward);
  return bits.join(' · ');
}

/* ---------- hero carousel ---------- */

export function HeroCarousel({ items, hrefFor, now }: { items: CampaignListItem[]; hrefFor: (c: Campaign) => string; now: number }) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const reduced = useReducedMotion();
  const n = items.length;

  const go = useCallback((i: number) => {
    const el = track.current;
    const slide = el?.children[i] as HTMLElement | undefined;
    if (!el || !slide) return;
    el.scrollTo({ left: slide.offsetLeft - (el.clientWidth - slide.clientWidth) / 2, behavior: reduced ? 'auto' : 'smooth' });
  }, [reduced]);

  // Which slide is centred, from the scroll position (covers swipes, arrows and dots alike).
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const mid = el.scrollLeft + el.clientWidth / 2;
        let best = 0; let dist = Infinity;
        Array.from(el.children).forEach((c, i) => {
          const s = c as HTMLElement;
          const d = Math.abs(s.offsetLeft + s.clientWidth / 2 - mid);
          if (d < dist) { dist = d; best = i; }
        });
        setIndex(best);
      });
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => { el.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf); };
  }, []);

  useEffect(() => {
    if (paused || reduced || n < 2) return;
    const t = setInterval(() => go((index + 1) % n), 6000);
    return () => clearInterval(t);
  }, [paused, reduced, n, index, go]);

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); go(Math.min(n - 1, index + 1)); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(Math.max(0, index - 1)); }
  };

  if (n === 0) return null;
  return (
    <section aria-label="Featured campaigns" className="relative">
      <div
        ref={track}
        role="region"
        aria-roledescription="carousel"
        aria-label="Featured campaigns. Use the left and right arrow keys to move."
        tabIndex={0}
        onKeyDown={onKey}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocus={() => setPaused(true)}
        onBlur={() => setPaused(false)}
        onTouchStart={() => setPaused(true)}
        className={cn('relative flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain no-scrollbar outline-none sm:gap-4', bleed, 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent')}
      >
        {items.map(({ campaign: c }, i) => {
          const fresh = (age(c.createdAt, now) ?? '').match(/^(now|\d+h|\d+d)$/) !== null;
          return (
            <div
              key={c.id}
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} of ${n}: ${c.title}`}
              className={cn(
                'w-[calc(100%-24px)] shrink-0 snap-center sm:w-[calc(100%-96px)] lg:w-[calc(100%-120px)]',
                'transition-opacity duration-300', i === index ? 'opacity-100' : 'opacity-60',
              )}
            >
              <Cover campaign={c} variant="hero" className="h-[440px] rounded-[24px] sm:h-[360px] xl:h-[380px]">
                <div className="absolute inset-0 flex flex-col justify-between bg-gradient-to-t from-black/45 via-black/5 to-transparent p-5 sm:p-8 lg:p-10">
                  <div className="flex items-start justify-between gap-3">
                    <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-white/18 px-3 text-[12px] font-semibold leading-none backdrop-blur-md">
                      <span aria-hidden className="size-1.5 rounded-full bg-white" />
                      {fresh ? 'New campaign' : c.featured ? 'Featured' : 'Open now'}
                    </span>
                    {n > 1 && (
                      <div className="relative z-10 flex items-center gap-1.5 rounded-full bg-black/20 px-2.5 py-2 backdrop-blur-md">
                        {items.map((it, j) => (
                          <button
                            key={it.campaign.id}
                            type="button"
                            tabIndex={i === index ? 0 : -1}
                            aria-label={`Show slide ${j + 1}`}
                            aria-current={j === index}
                            onClick={() => go(j)}
                            className={cn('h-1.5 rounded-full transition-[width,background-color] duration-300',
                              j === index ? 'w-5 bg-white' : 'w-1.5 bg-white/50 hover:bg-white/80')}
                          />
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
                    <div className="min-w-0 max-w-[720px]">
                      <span className="inline-flex h-8 items-center gap-2 rounded-full bg-white/95 pl-1 pr-3 text-[13px] font-semibold text-[#141414] [--cover-tick-ink:#fff]">
                        <span className="grid size-6 place-items-center rounded-full bg-[#141414] text-[10px] text-white">
                          <Motif group={groupOf(c)} size={13} strokeWidth={2} />
                        </span>
                        <span className="max-w-[180px] truncate">{c.brand}</span>
                        <VerifiedTick className="text-accent" />
                      </span>
                      <h2 className="mt-3 line-clamp-3 text-[30px] font-bold leading-[32px] tracking-[-0.04em] [text-wrap:balance] sm:text-[40px] sm:leading-[42px] lg:text-[48px] lg:leading-[50px]">
                        {c.title}
                      </h2>
                      <p className="mt-2 truncate font-mono text-[13px] text-white/85 sm:text-[14px]">{metaLine(c)}</p>
                    </div>
                    <Link
                      href={hrefFor(c)}
                      tabIndex={i === index ? 0 : -1}
                      className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-white px-5 text-[15px] font-semibold text-[#141414] shadow-sm transition-transform duration-150 after:absolute after:inset-0 after:content-[''] hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                    >
                      View campaign <ArrowRightIcon />
                    </Link>
                  </div>
                </div>
              </Cover>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* ---------- a discover card ---------- */

export function DiscoverCard({ item, href, now, wide = false }: { item: CampaignListItem; href: string; now: number; wide?: boolean }) {
  const c = item.campaign;
  const share = spentShare(c);
  const when = age(c.createdAt, now);
  return (
    <li className={cn('min-w-0', wide ? '' : 'w-[80vw] max-w-[420px] shrink-0 snap-start sm:w-[360px] lg:w-[400px]')}>
      <Link
        href={href}
        className="group block rounded-[20px] outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
      >
        <div className="overflow-hidden rounded-[16px] ring-1 ring-inset ring-black/5 dark:ring-white/8">
          <Cover campaign={c} className="aspect-[16/9] transition-transform duration-300 ease-out group-hover:scale-[1.03]" />
        </div>
        <div className="px-0.5 pt-3.5">
          <div className="flex items-center gap-2">
            <Monogram name={c.brand} size={24} tone="square" className="!rounded-[7px]" />
            <span className="min-w-0 truncate text-[13px] font-medium text-text">{c.brand}</span>
            {when && <span className="shrink-0 text-[12px] text-faint">· {when}</span>}
            <Platforms list={c.platforms} className="ml-auto" />
          </div>
          <h3 className="mt-2 line-clamp-2 min-h-[44px] text-[16px] font-semibold leading-[22px] tracking-[-0.015em] text-text group-hover:underline group-hover:decoration-border-strong group-hover:underline-offset-4">
            {c.title}
          </h3>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {typeof c.budget === 'number' ? (
              <span className="mr-1 font-mono text-[13px] text-text">
                {money(c.spent ?? 0)} <span className="text-faint">/ {money(c.budget)}</span>
              </span>
            ) : (
              <span className="mr-1 max-w-full truncate font-mono text-[13px] text-muted" title={c.reward}>{c.reward}</span>
            )}
            {item.matchCount > 0 && (
              <span className="inline-flex h-6 items-center gap-1 rounded-full bg-surface-2 px-2 text-[12px] font-medium text-text" title="People one friend away who fit">
                <UsersIcon size={12} className="text-muted" />{item.matchCount}
              </span>
            )}
            {typeof c.creatorsJoined === 'number' && c.creatorsJoined > 0 && (
              <span className="inline-flex h-6 items-center rounded-full bg-surface-2 px-2 text-[12px] text-muted">{c.creatorsJoined} joined</span>
            )}
            {typeof c.ratePer1k === 'number' && (
              <span className="inline-flex h-6 items-center rounded-full bg-success/12 px-2 font-mono text-[12px] font-medium text-success">{rate(c.ratePer1k)}</span>
            )}
            {typeof c.ratePer1k !== 'number' && typeof c.fixedPerCreator === 'number' && (
              <span className="inline-flex h-6 items-center rounded-full bg-success/12 px-2 font-mono text-[12px] font-medium text-success">{fixedLabel(c)}</span>
            )}
            {typeof c.minCreditScore === 'number' && (
              <span className="inline-flex h-6 items-center rounded-full border border-border px-2 font-mono text-[11px] text-muted" title={`Needs a Stan credit of ${c.minCreditScore} or more to join a team`}>
                Credit {c.minCreditScore}+
              </span>
            )}
            {c.status === 'completed' && <span className="inline-flex h-6 items-center rounded-full bg-surface-2 px-2 text-[12px] text-muted">Completed</span>}
            <TrendingChip campaign={c} />
          </div>
          {share !== null && (
            <div className="mt-3 h-1 overflow-hidden rounded-full bg-surface-3" role="meter" aria-label="Budget spent" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)}>
              <div className="h-full rounded-full bg-text" style={{ width: `${Math.max(2, share * 100)}%` }} />
            </div>
          )}
        </div>
      </Link>
    </li>
  );
}

export function CardSkeleton() {
  return (
    <li className="w-[80vw] max-w-[420px] shrink-0 sm:w-[360px] lg:w-[400px]">
      <Skeleton className="aspect-[16/9] w-full !rounded-[16px]" />
      <div className="mt-3.5 flex items-center gap-2"><Skeleton className="size-6 !rounded-[7px]" /><Skeleton className="h-3.5 w-28" /></div>
      <Skeleton className="mt-3 h-4 w-4/5" /><Skeleton className="mt-3 h-6 w-1/2" />
    </li>
  );
}

/* ---------- a row ---------- */

export function Row({ id, title, sub, band, expanded, onToggle, canExpand, children, after, gridChildren }: {
  id: string; title: ReactNode; sub?: ReactNode;
  /** Category whose colour tints the row background. */
  band?: GroupKey;
  expanded?: boolean; onToggle?: () => void; canExpand?: boolean;
  children: ReactNode; gridChildren?: ReactNode; after?: ReactNode;
}) {
  const scroller = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  const reduced = useReducedMotion();

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const update = () => setEdges({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
    update();
    el.addEventListener('scroll', update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => { el.removeEventListener('scroll', update); ro.disconnect(); };
  }, [expanded]);

  const nudge = (dir: 1 | -1) => {
    const el = scroller.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: reduced ? 'auto' : 'smooth' });
  };

  const hue = band ? groupHue(band) : null;
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className={cn('scroll-mt-6', hue !== null && 'rounded-[24px] px-4 py-5 sm:px-6 sm:py-6 [--band:oklch(0.62_0.15_var(--band-h))]')}
      style={hue !== null ? { ['--band-h' as string]: hue, background: 'color-mix(in oklch, var(--band) 11%, var(--surface-2))' } : undefined}
    >
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h2 id={`${id}-title`} className="flex items-center gap-2.5 text-[22px] font-bold leading-[28px] tracking-[-0.03em] text-text sm:text-[26px] sm:leading-[32px]">
            {band && (
              <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-[10px] text-white" style={{ background: 'var(--band)' }}>
                <Motif group={band} size={17} strokeWidth={2} />
              </span>
            )}
            {title}
          </h2>
          {sub && <p className="mt-1 text-[14px] leading-[20px] text-muted">{sub}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {canExpand && onToggle && (
            <button type="button" onClick={onToggle} aria-expanded={expanded}
              className="inline-flex h-9 items-center rounded-full border border-border bg-surface px-3.5 text-[13px] font-medium text-text shadow-sm transition-colors duration-150 hover:bg-surface-2">
              {expanded ? 'Show less' : 'See all'}
            </button>
          )}
          {!expanded && (
            <>
              <IconButton label="Scroll left" variant="secondary" round onClick={() => nudge(-1)} disabled={!edges.left}><ArrowLeftIcon /></IconButton>
              <IconButton label="Scroll right" variant="secondary" round onClick={() => nudge(1)} disabled={!edges.right}><ArrowRightIcon /></IconButton>
            </>
          )}
        </div>
      </div>
      {expanded && gridChildren ? (
        <ul className="mt-5 grid gap-x-4 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">{gridChildren}</ul>
      ) : (
        <ul
          ref={scroller}
          className={cn('mt-5 flex snap-x snap-mandatory gap-4 overflow-x-auto overscroll-x-contain pb-1 no-scrollbar',
            hue !== null ? '-mx-4 px-4 scroll-px-4 sm:-mx-6 sm:px-6 sm:scroll-px-6' : bleed)}
        >
          {children}
        </ul>
      )}
      {after}
    </section>
  );
}

/* ---------- "Collab with…" ---------- */

export interface Collab {
  partner: PersonLite;
  mutual: PersonLite;
  score: number;
  reason?: string;
  /** Campaign whose match this came from (fallback path); its page has the full match. */
  campaign?: Campaign;
  introDraft?: string;
}

const collabCache = new Map<string, Promise<Collab[]>>();

/** Category collabs from the API, or, when that route is missing, the deduped matches of the row's campaigns. */
function loadCollabs(viewer: PersonId, group: GroupKey, items: CampaignListItem[]): Promise<Collab[]> {
  const key = `${viewer}|${group}|${items.map((i) => i.campaign.id).join(',')}`;
  let p = collabCache.get(key);
  if (!p) {
    const fromMatches = async (): Promise<Collab[]> => {
      const details = await Promise.allSettled(items.filter((i) => i.matchCount > 0).slice(0, 4).map((i) => api.campaign(i.campaign.id, viewer)));
      const seen = new Map<string, Collab>();
      for (const d of details) {
        if (d.status !== 'fulfilled') continue;
        for (const m of d.value.matches) {
          const prev = seen.get(m.partner.id);
          if (!prev || prev.score < m.score) {
            seen.set(m.partner.id, { partner: m.partner, mutual: m.mutual, score: m.score, reason: m.reasons[0], campaign: d.value.campaign, introDraft: m.introDraft });
          }
        }
      }
      return [...seen.values()].sort((a, b) => b.score - a.score).slice(0, 5);
    };
    p = (isCategoryId(group)
      ? api.campaignCollabs(viewer, group, 5).then((list) => list.slice(0, 5).map((c) => ({ ...c, campaign: items[0]?.campaign })))
        .then((list) => (list.length ? list : fromMatches()), fromMatches)
      : fromMatches()
    ).catch((err: unknown) => { collabCache.delete(key); throw err; });
    collabCache.set(key, p);
  }
  return p;
}

function CollabIntro({ collab, viewer, label, onClose }: { collab: Collab; viewer: PersonId; label: string; onClose: () => void }) {
  const mutual = firstName(collab.mutual.name);
  const fallback = `Hi ${mutual}! Could you introduce me to ${collab.partner.name}? I'd love to make a ${label.toLowerCase()} video together${collab.campaign ? ` for ${collab.campaign.brand}` : ''}, and you know us both. Happy to send a short note you can forward. Thank you!`;
  const [text, setText] = useState<string | null>(collab.introDraft ?? null);
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (text !== null) return;
    let alive = true;
    api.draft({
      viewer, target: collab.partner.id, introducer: collab.mutual.id, kind: 'intro_request',
      goal: `make a ${label.toLowerCase()} video together${collab.campaign ? ` for ${collab.campaign.brand}'s campaign "${collab.campaign.title}"` : ''}`,
    })
      .then((d) => { if (alive) setText(d.text); })
      .catch(() => { if (alive) setText(fallback); });
    return () => { alive = false; };
  }, [text, viewer, collab, label, fallback]);

  return (
    <Modal
      title={<>Ask {mutual} for an intro</>}
      subtitle={<>To {collab.partner.name}{collab.campaign ? <>, for {collab.campaign.brand}</> : null}. Edit it, copy it, and send it wherever you two already talk. Stan Campaigns never sends messages for you.</>}
      onClose={onClose}
      wide
      footer={text !== null ? <CopyButton text={text} label="Copy message" onFallback={() => area.current?.select()} /> : undefined}
    >
      <div className="flex items-center gap-3 rounded-[12px] bg-surface-2 px-3.5 py-3">
        <Monogram name={collab.mutual.name} person={collab.mutual} size={32} tone="solid" />
        <div className="min-w-0 text-[13px] leading-[18px]">
          <div className="truncate font-medium text-text">To {collab.mutual.name}</div>
          <div className="truncate text-muted">{roleLine(collab.mutual) ?? 'Your mutual friend'}</div>
        </div>
      </div>
      <label htmlFor="collab-intro" className="mt-5 block text-[13px] font-medium leading-[18px]">Your message</label>
      {text === null ? (
        <Skeleton className="mt-1.5 h-[220px] w-full" />
      ) : (
        <textarea id="collab-intro" ref={area} value={text} onChange={(e) => setText(e.target.value)} rows={10} className={`${fieldClass} mt-1.5 resize-y`} />
      )}
      {collab.campaign && (
        <p className="mt-3 text-[13px] leading-[18px] text-muted">
          Intro bonus on {collab.campaign.brand}: <span className="font-medium text-text">{collab.campaign.introBonus}</span>
        </p>
      )}
    </Modal>
  );
}

type CollabLoad = { state: 'idle' | 'loading' } | { state: 'error' } | { state: 'ready'; list: Collab[] };

/** People one friend away who fit this row's niche. Loads when the row first scrolls near the viewport. */
export function CollabStrip({ viewer, group, items, withViewer }: {
  viewer: PersonId; group: GroupKey; items: CampaignListItem[]; withViewer: (href: string) => string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [load, setLoad] = useState<CollabLoad>({ state: 'idle' });
  const [asking, setAsking] = useState<Collab | null>(null);
  const label = groupLabel(group);
  const closeAsk = useCallback(() => setAsking(null), []);

  useEffect(() => {
    const el = box.current;
    if (!el || visible) return;
    const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) setVisible(true); }, { rootMargin: '300px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    // The loading state is only shown once the row is on screen; set it as the fetch starts.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoad({ state: 'loading' });
    loadCollabs(viewer, group, items)
      .then((list) => { if (alive) setLoad({ state: 'ready', list }); })
      .catch(() => { if (alive) setLoad({ state: 'error' }); });
    return () => { alive = false; };
  }, [visible, viewer, group, items]);

  if (load.state === 'error' || (load.state === 'ready' && load.list.length === 0 && items.every((i) => i.matchCount === 0))) {
    return <div ref={box} />;
  }

  return (
    <div ref={box} className="mt-6">
      <div className="flex items-baseline gap-2">
        <h3 className="shrink-0 whitespace-nowrap text-[15px] font-semibold leading-[20px] text-text">Collab with…</h3>
        <p className="min-w-0 truncate text-[13px] text-muted">People one friend away who fit {label.toLowerCase()}</p>
      </div>
      <ul className={cn('mt-3 flex gap-3 overflow-x-auto overscroll-x-contain pb-1 no-scrollbar', bleed)} aria-busy={load.state !== 'ready'}>
        {load.state !== 'ready' ? (
          [0, 1, 2].map((i) => (
            <li key={i} className="w-[260px] shrink-0 rounded-[16px] border border-border bg-surface p-3.5">
              <div className="flex items-center gap-3"><Skeleton className="size-10 !rounded-full" /><div className="flex-1"><Skeleton className="h-3.5 w-24" /><Skeleton className="mt-2 h-3 w-32" /></div></div>
              <Skeleton className="mt-4 h-8 w-full" />
            </li>
          ))
        ) : load.list.length === 0 ? (
          <li className="rounded-[16px] border border-dashed border-border-strong px-4 py-3.5 text-[13px] leading-[19px] text-muted">
            No one a friend away fits {label.toLowerCase()} yet. <Link href="/upload" className="font-medium text-text underline-offset-4 hover:underline">Grow your web</Link>
          </li>
        ) : (
          load.list.map((p) => {
            const href = p.campaign && p.introDraft
              ? withViewer(`/campaigns/${encodeURIComponent(p.campaign.id)}`)
              : `/explore?viewer=${encodeURIComponent(viewer)}&focus=${encodeURIComponent(p.partner.id)}`;
            return (
              <li key={p.partner.id} className="flex w-[264px] shrink-0 flex-col rounded-[16px] border border-border bg-surface p-3.5 shadow-sm">
                <div className="flex items-start gap-3">
                  <Monogram name={p.partner.name} person={p.partner} size={40} />
                  <div className="min-w-0 flex-1">
                    <Link href={href} prefetch={false} className="block truncate text-[14px] font-semibold leading-[19px] text-text underline-offset-4 hover:underline">
                      {p.partner.name}
                    </Link>
                    <p className="truncate text-[12px] leading-[17px] text-muted">{roleLine(p.partner) ?? p.reason ?? 'Fits this niche'}</p>
                    <p className="mt-1 truncate text-[12px] leading-[17px] text-faint">through <span className="font-medium text-muted">{p.mutual.name}</span></p>
                  </div>
                </div>
                <Button variant="secondary" size="sm" className="mt-3.5 w-full" onClick={() => setAsking(p)}>
                  Ask {firstName(p.mutual.name)} for an intro
                </Button>
              </li>
            );
          })
        )}
      </ul>
      {asking && <CollabIntro collab={asking} viewer={viewer} label={label} onClose={closeAsk} />}
    </div>
  );
}

/* ---------- floating search ---------- */

export function SearchPill({ value, onChange, onSubmit, suggestions }: {
  value: string; onChange: (v: string) => void; onSubmit: () => void; suggestions: string[];
}) {
  const [i, setI] = useState(0);
  const [focused, setFocused] = useState(false);
  const reduced = useReducedMotion();
  const input = useRef<HTMLInputElement>(null);
  const suggestion = suggestions.length ? `Show me ${suggestions[i % suggestions.length].toLowerCase()} campaigns` : 'Search campaigns';

  useEffect(() => {
    if (reduced || value || suggestions.length < 2) return;
    const t = setInterval(() => setI((n) => n + 1), 3500);
    return () => clearInterval(t);
  }, [reduced, value, suggestions.length]);

  return (
    <div className="pointer-events-none sticky bottom-4 z-30 mt-12 flex justify-center sm:bottom-6">
      <form
        role="search"
        onSubmit={(e) => { e.preventDefault(); onSubmit(); }}
        className={cn('pointer-events-auto flex h-12 w-full max-w-[460px] items-center gap-2.5 rounded-full border bg-surface/95 pl-4 pr-1.5 shadow-[var(--shadow-md)] backdrop-blur-md transition-[border-color,box-shadow] duration-150',
          focused ? 'border-accent shadow-[0_0_0_3px_color-mix(in_srgb,var(--accent)_25%,transparent),var(--shadow-md)]' : 'border-border')}
      >
        <Search size={17} strokeWidth={1.75} aria-hidden className="shrink-0 text-muted" />
        <input
          ref={input}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={(e) => {
            if (e.key === 'Tab' && !e.shiftKey && !value && suggestions.length) { e.preventDefault(); onChange(suggestion); }
            if (e.key === 'Escape' && value) { e.preventDefault(); onChange(''); }
          }}
          placeholder={suggestion}
          aria-label="Search campaigns by niche, brand or title"
          className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-text outline-none placeholder:text-faint"
        />
        {value ? (
          <IconButton label="Clear search" size="sm" round onClick={() => { onChange(''); input.current?.focus(); }}><XIcon /></IconButton>
        ) : (
          <kbd aria-hidden className="hidden h-7 items-center rounded-full border border-border bg-surface-2 px-2.5 font-mono text-[11px] text-muted sm:inline-flex">Tab</kbd>
        )}
        <button type="submit" aria-label="Go" className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-primary-ink transition-opacity hover:opacity-85">
          <ArrowRightIcon />
        </button>
      </form>
    </div>
  );
}

export type { Group };
