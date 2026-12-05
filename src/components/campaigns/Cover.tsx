'use client';

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { cn } from '@/components/ui/cn';
import { groupLabel, groupOf, hash, type CampaignLook, type GroupKey } from './discoverData';

/* ---------- motifs: simple outline drawings on a 24px grid, never logos ---------- */

const MOTIFS: Record<string, ReactNode> = {
  gaming: <>
    <path d="M6.5 8h11a4 4 0 0 1 3.9 4.9l-1 4.3a2.4 2.4 0 0 1-4.2 1L14.5 16h-5l-1.7 2.2a2.4 2.4 0 0 1-4.2-1l-1-4.3A4 4 0 0 1 6.5 8Z" />
    <path d="M7.5 10.75v3.5M5.75 12.5h3.5" /><circle cx="15.5" cy="11.5" r=".9" /><circle cx="17.75" cy="13.5" r=".9" />
  </>,
  food: <>
    <path d="M12 14.5V21.5" /><path d="M12 14.5c-3.4 0-5-4.3-5-7.6S9.3 2.5 12 2.5s5 1.1 5 4.4-1.6 7.6-5 7.6Z" />
    <path d="M12 14.5c-1.3 0-2.4-4.2-2.4-7.6S10.8 2.5 12 2.5s2.4 1.1 2.4 4.4-1.1 7.6-2.4 7.6Z" />
  </>,
  beauty: <>
    <path d="M8.5 21.5h7v-9h-7Z" /><path d="M9.75 12.5V8.25L14.25 5v7.5" /><path d="M19 3.5v3M17.5 5h3" />
  </>,
  fitness: <><path d="M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5M6.5 12h11" /></>,
  tech: <>
    <rect x="7" y="7" width="10" height="10" rx="1.75" /><rect x="10" y="10" width="4" height="4" rx=".5" />
    <path d="M10 3.5V7M14 3.5V7M10 17v3.5M14 17v3.5M3.5 10H7M3.5 14H7M17 10h3.5M17 14h3.5" />
  </>,
  finance: <><path d="M3.5 20h17" /><path d="m5.5 15.5 4.25-4.25 3 3 6-6.25" /><path d="M14.5 8h4.25v4.25" /></>,
  comedy: <>
    <path d="M4 4.5h16v11.5H9.5L5 19.75V16H4Z" /><path d="M8.75 9.25h.01M15.25 9.25h.01" /><path d="M8.75 11.75c1.75 1.6 4.75 1.6 6.5 0" />
  </>,
  music: <><path d="M9 18V5.5l11-2v13" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="17.5" cy="16.5" r="2.5" /></>,
  pets: <>
    <path d="M12 20.5c-3.3 0-6-1.4-6-3.6 0-2.6 3-5.4 6-5.4s6 2.8 6 5.4c0 2.2-2.7 3.6-6 3.6Z" />
    <ellipse cx="5" cy="10" rx="1.6" ry="2.1" /><ellipse cx="9.25" cy="6.25" rx="1.7" ry="2.3" />
    <ellipse cx="14.75" cy="6.25" rx="1.7" ry="2.3" /><ellipse cx="19" cy="10" rx="1.6" ry="2.1" />
  </>,
  motivation: <><path d="m2.5 20.5 7-10.5 4 6 2.5-3.5 5.5 8Z" /><path d="M16 12.5V4.5l3.5 1.4L16 7.3" /></>,
  fashion: <><path d="M10 5.25a2 2 0 1 1 2 2v1.5L3.25 15.5h17.5L12 8.75" /></>,
  travel: <><circle cx="12" cy="12" r="8.5" /><path d="m15.5 8.5-2 5-5 2 2-5Z" /></>,
  education: <>
    <path d="M3.5 5.25c2.8-1 5.8-.8 8.5.75 2.7-1.55 5.7-1.75 8.5-.75V19c-2.8-1-5.8-.8-8.5.75C9.3 18.2 6.3 18 3.5 19Z" /><path d="M12 6v13.75" />
  </>,
  software: <><path d="m8 7-5 5 5 5M16 7l5 5-5 5M13.75 4.5l-3.5 15" /></>,
  data_ai: <>
    <circle cx="5.5" cy="6.5" r="2" /><circle cx="18.5" cy="6.5" r="2" /><circle cx="12" cy="17.5" r="2" /><circle cx="12" cy="10" r="1.25" />
    <path d="m7.2 7.6 3.7 1.7M16.8 7.6l-3.7 1.7M12 11.25v4.25" />
  </>,
  product: <><path d="m12 3.5 8.5 4.5-8.5 4.5L3.5 8Z" /><path d="m3.5 12 8.5 4.5 8.5-4.5M3.5 16l8.5 4.5 8.5-4.5" /></>,
  design: <><path d="m12 2.5 6 9-6 10-6-10Z" /><path d="M12 21.5v-7.5" /><circle cx="12" cy="12" r="1.5" /></>,
  marketing: <><path d="M3.5 10v4a1 1 0 0 0 1 1H7l7 4.5v-15L7 9H4.5a1 1 0 0 0-1 1Z" /><path d="M18 9a4 4 0 0 1 0 6" /></>,
  sales: <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.5" /></>,
  founder_exec: <><path d="M12 2.5c3.5 2.5 5 6.5 4 11.5H8C7 9 8.5 5 12 2.5Z" /><path d="M8 14l-2.5 3.5H9M16 14l2.5 3.5H15M10.5 18v3M13.5 18v3" /></>,
  creator_media: <><rect x="2.5" y="6.5" width="13.5" height="11" rx="2.5" /><path d="m16 10.5 5.5-3v9l-5.5-3" /></>,
  health: <><path d="M12 20s-8-4.6-8-10.4A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8 2.6C20 15.4 12 20 12 20Z" /><path d="M7 12h2.5l1.5-2.5 2 5 1.5-2.5H17" /></>,
  education_research: <>
    <path d="M3.5 5.25c2.8-1 5.8-.8 8.5.75 2.7-1.55 5.7-1.75 8.5-.75V19c-2.8-1-5.8-.8-8.5.75C9.3 18.2 6.3 18 3.5 19Z" /><path d="M12 6v13.75" />
  </>,
  ops_people: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.6-3.4 3.2-5.5 6.5-5.5s5.9 2.1 6.5 5.5" /><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18.5 14.8c1.6.8 2.7 2.6 3 5.2" /></>,
};

export function Motif({ group, size = 24, className, strokeWidth = 1.5 }: { group: GroupKey; size?: number; className?: string; strokeWidth?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      {MOTIFS[group] ?? MOTIFS.creator_media}
    </svg>
  );
}

/* ---------- palette: one hue per category, three deterministic variants per brand ---------- */

const HUES: Record<string, { h: number; l?: number; c?: number }> = {
  gaming: { h: 275 }, fashion: { h: 310 }, music: { h: 335 }, beauty: { h: 0, l: 0.55 }, motivation: { h: 25 },
  food: { h: 48, l: 0.56 }, pets: { h: 70, l: 0.56 }, comedy: { h: 100, l: 0.52 }, fitness: { h: 150 }, finance: { h: 172, l: 0.47 },
  travel: { h: 212 }, tech: { h: 250 }, education: { h: 232, l: 0.46 },
  software: { h: 255 }, data_ai: { h: 285 }, product: { h: 200 }, design: { h: 320 }, marketing: { h: 18 }, sales: { h: 40 },
  founder_exec: { h: 262, l: 0.42 }, creator_media: { h: 32, l: 0.52 }, health: { h: 150 }, education_research: { h: 232, l: 0.46 },
  ops_people: { h: 190 },
};

/** The category colour, for small accents (row bands, dots). */
export function groupHue(group: GroupKey): number {
  return (HUES[group] ?? { h: 250 }).h;
}

export function coverBackground(group: GroupKey, seed: string): string {
  const base = HUES[group] ?? { h: 250 };
  const shift = [0, 22, -20][hash(seed) % 3];
  const angle = [140, 160, 120][hash(seed + '#') % 3];
  const h = base.h + shift;
  const l = base.l ?? 0.5;
  const c = base.c ?? 0.16;
  return [
    `radial-gradient(110% 90% at 88% 8%, oklch(${l + 0.14} ${c} ${h + 28} / 0.85), transparent 62%)`,
    `radial-gradient(80% 70% at 0% 100%, oklch(${l - 0.2} ${c * 0.8} ${h - 20} / 0.9), transparent 70%)`,
    `linear-gradient(${angle}deg, oklch(${l} ${c} ${h}) 0%, oklch(${l - 0.14} ${c} ${h - 14}) 100%)`,
  ].join(', ');
}

/* ---------- the cover ---------- */

type Variant = 'card' | 'hero' | 'header';

/** The campaign's own image over the gradient art. Hides itself if it fails, so the art shows through. */
function CoverImage({ src, variant, onState }: { src: string; variant: Variant; onState: (ok: boolean) => void }) {
  const ref = useRef<HTMLImageElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    // An image that failed before hydration never fires onError here.
    const img = ref.current;
    if (img && img.complete && img.naturalWidth === 0) { setFailed(true); onState(false); }
  }, [src, onState]);
  if (failed) return null;
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={ref}
        src={src}
        alt=""
        aria-hidden
        loading="lazy"
        decoding="async"
        draggable={false}
        onLoad={() => onState(true)}
        onError={() => { setFailed(true); onState(false); }}
        className="absolute inset-0 -z-10 size-full object-cover"
      />
      {/* keeps white text readable on light photos */}
      <span aria-hidden className={cn('pointer-events-none absolute inset-0 -z-10',
        variant === 'card' ? 'bg-[linear-gradient(to_bottom,rgb(0_0_0/0.28)_0%,transparent_32%,transparent_45%,rgb(0_0_0/0.62)_100%)]'
          : variant === 'hero' ? 'bg-gradient-to-t from-black/55 via-black/15 to-black/10'
            : 'bg-gradient-to-t from-black/65 via-black/30 to-black/10')} />
    </>
  );
}

/**
 * Campaign cover. With `coverUrl`: the image (object-cover) over the art, which shows if it fails.
 * Without: the generated art: category gradient, a dot grid, the category motif drawn large off the edge,
 * and the brand set in big type. White ink, so it reads the same in both themes.
 */
export function Cover({ campaign, variant = 'card', className, children, style }: {
  campaign: CampaignLook; variant?: Variant; className?: string; children?: ReactNode; style?: CSSProperties;
}) {
  const group = groupOf(campaign);
  const seed = campaign.brand + campaign.id;
  const tilt = (hash(seed) % 2 ? -1 : 1) * (8 + (hash(seed) % 9));
  const url = campaign.coverUrl || null;
  // Which url loaded; the art's motif and dot grid step back once the photo is in.
  const [loaded, setLoaded] = useState<string | null>(null);
  const showArt = !url || loaded !== url;
  return (
    <div
      className={cn('relative isolate overflow-hidden text-white', className)}
      style={{ backgroundImage: coverBackground(group, seed), ...style }}
    >
      {/* dot grid */}
      {showArt && <span aria-hidden className="absolute inset-0 -z-10 opacity-[0.16]"
        style={{ backgroundImage: 'radial-gradient(white 1.1px, transparent 1.4px)', backgroundSize: '18px 18px' }} />}
      {/* big motif bleeding off the right edge */}
      {showArt && <span
        aria-hidden
        className={cn(
          'pointer-events-none absolute -z-10 text-white/25',
          variant === 'hero' ? '-right-[4%] top-1/2 h-[150%] -translate-y-1/2' : variant === 'header' ? '-right-6 top-1/2 h-[170%] -translate-y-1/2' : '-bottom-[18%] -right-[10%] h-[105%]',
        )}
        style={{ rotate: `${tilt}deg`, aspectRatio: '1' }}
      >
        <Motif group={group} className="size-full" strokeWidth={variant === 'hero' ? 1 : 1.25} />
      </span>}
      {url && <CoverImage key={url} src={url} variant={variant} onState={(ok) => setLoaded(ok ? url : null)} />}

      {variant === 'card' && (
        <div className="absolute inset-0 flex flex-col justify-between p-4 sm:p-5">
          <span className="inline-flex items-center gap-1.5 self-start rounded-full bg-black/20 px-2.5 py-1 text-[11px] font-medium uppercase leading-none tracking-[0.08em] text-white/90 backdrop-blur-sm">
            <Motif group={group} size={12} strokeWidth={2} />{groupLabel(group)}
          </span>
          <span className="line-clamp-2 max-w-[78%] text-[30px] font-bold leading-[30px] tracking-[-0.045em] [text-wrap:balance] sm:text-[34px] sm:leading-[34px]">
            {campaign.brand}
          </span>
        </div>
      )}
      {children}
    </div>
  );
}
