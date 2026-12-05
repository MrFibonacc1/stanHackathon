'use client';

import { Info } from 'lucide-react';
import { useState, type ReactElement, type SVGProps } from 'react';
import { api, type VideoPlatform, type ViralNiche, type ViralVideo } from '@/lib/api-client';
import { Badge } from '@/components/ui';
import { cn } from '@/components/ui/cn';

export { Skeleton, PageHeader, cardClass, pageClass } from '@/components/campaigns/bits';

/* ---------- platforms ---------- */

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Glyph({ size = 16, children, ...rest }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden {...rest}>
      {children}
    </svg>
  );
}

/** Simple outline marks, not the brands' logos. */
export const YouTubeGlyph = (p: IconProps) => (
  <Glyph {...p}><rect x="2.5" y="5.5" width="19" height="13" rx="4" /><path d="m10 9.25 4.75 2.75L10 14.75v-5.5Z" fill="currentColor" stroke="none" /></Glyph>
);
export const TikTokGlyph = (p: IconProps) => (
  <Glyph {...p}><path d="M13.5 3.5v11.25a3.25 3.25 0 1 1-3.25-3.25" /><path d="M13.5 3.5c.4 2.6 2.2 4.4 5 4.75" /></Glyph>
);
export const InstagramGlyph = (p: IconProps) => (
  <Glyph {...p}><rect x="3.5" y="3.5" width="17" height="17" rx="5" /><circle cx="12" cy="12" r="3.75" /><circle cx="17" cy="7" r=".6" fill="currentColor" /></Glyph>
);

export const PLATFORMS: Record<VideoPlatform, { label: string; color: string; Icon: (p: IconProps) => ReactElement }> = {
  youtube: { label: 'YouTube', color: 'var(--danger)', Icon: YouTubeGlyph },
  tiktok: { label: 'TikTok', color: 'var(--l-school)', Icon: TikTokGlyph },
  instagram: { label: 'Instagram', color: 'var(--l-ig-followers)', Icon: InstagramGlyph },
};
export const PLATFORM_IDS: VideoPlatform[] = ['youtube', 'tiktok', 'instagram'];

export function PlatformBadge({ platform, className }: { platform: VideoPlatform; className?: string }) {
  const p = PLATFORMS[platform];
  return (
    <Badge className={className}>
      <p.Icon size={13} style={{ color: p.color }} />
      <span className="text-text">{p.label}</span>
    </Badge>
  );
}

export function SampleBadge({ className }: { className?: string }) {
  return <Badge tone="warning" className={className}>Sample data</Badge>;
}

export function SampleBanner({ className }: { className?: string }) {
  return (
    <div role="note" className={cn('flex items-start gap-3 rounded-[12px] border border-border bg-surface-2 px-4 py-3', className)}>
      <Info size={16} strokeWidth={1.75} aria-hidden className="mt-[3px] shrink-0 text-warning" />
      <p className="text-[14px] leading-[21px] text-muted">
        These are sample videos. Real trending videos appear once YouTube, TikTok or Instagram keys are added.
      </p>
    </div>
  );
}

/* ---------- numbers ---------- */

const compactFmt = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
export const compact = (n: number | undefined) => (n === undefined || !Number.isFinite(n) ? '–' : compactFmt.format(Math.round(n)));
export const pct100 = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 100);

/** Instagram has no view counts: everything is measured in likes there. */
export const usesLikes = (v: Pick<ViralVideo, 'platform'>) => v.platform === 'instagram';
export const metricWord = (v: Pick<ViralVideo, 'platform'>) => (usesLikes(v) ? 'likes' : 'views');

export function velocityText(v: ViralVideo): string | null {
  if (v.velocityPerHour === undefined || !Number.isFinite(v.velocityPerHour)) return null;
  return `+${compact(v.velocityPerHour)} ${metricWord(v)}/hour`;
}

export function timeAgo(iso: string | undefined, now: number): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  const mins = Math.max(0, Math.round((now - t) / 60000));
  if (mins < 60) return `${mins}m ago`;
  const h = Math.round(mins / 60);
  if (h < 48) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

export function duration(sec: number | undefined): string | null {
  if (!sec || !Number.isFinite(sec)) return null;
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function creatorName(v: ViralVideo): string {
  return v.creator?.displayName || (v.creator?.handle ? `@${v.creator.handle}` : 'Unknown creator');
}

/* ---------- pieces ---------- */

/** 0..100 score as a thin meter with its number. */
export function ScoreMeter({ value, className }: { value: number | undefined; className?: string }) {
  const v = value === undefined ? 0 : Math.round(Math.max(0, Math.min(100, value)));
  return (
    <div className={cn('flex items-center gap-2', className)} role="meter" aria-label="Viral score, out of 100"
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={v}>
      <span className="relative h-1 w-12 overflow-hidden rounded-full bg-surface-3">
        <span className="absolute inset-y-0 left-0 rounded-full bg-text" style={{ width: `${v}%` }} />
      </span>
      <span className="font-mono text-[13px] leading-none tabular-nums text-text">{value === undefined ? '–' : v}</span>
    </div>
  );
}

/** Thumbnails are only shown from real hosts; sample URLs (example.com) and broken images fall back to a tidy placeholder. */
function usableThumb(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (/(^|\.)example\.(com|org|net)$/i.test(u.hostname)) return null;
    return url;
  } catch {
    return null;
  }
}

export function Thumb({ video, className, iconSize = 28 }: { video: ViralVideo; className?: string; iconSize?: number }) {
  const src = usableThumb(video.thumbnailUrl);
  const [broken, setBroken] = useState(false);
  const p = PLATFORMS[video.platform];
  const dur = duration(video.durationSec);
  return (
    <div
      className={cn('relative overflow-hidden bg-surface-2', className)}
      style={{ backgroundImage: `linear-gradient(135deg, color-mix(in srgb, ${p.color} 16%, var(--surface-2)) 0%, var(--surface-2) 55%, color-mix(in srgb, ${p.color} 8%, var(--surface-3)) 100%)` }}
    >
      {src && !broken ? (
        // Remote thumbnails come from many CDNs; a plain img with an error fallback avoids configuring each host.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)}
          className="absolute inset-0 size-full object-cover" />
      ) : (
        <span className="absolute inset-0 grid place-items-center">
          <span className="grid place-items-center rounded-full bg-surface/80 p-3 shadow-sm" style={{ color: p.color }}>
            <p.Icon size={iconSize} />
          </span>
        </span>
      )}
      {dur && (
        <span className="absolute bottom-2 right-2 rounded-[6px] bg-black/65 px-1.5 py-0.5 font-mono text-[11px] leading-[14px] text-white">
          {dur}
        </span>
      )}
    </div>
  );
}

/* ---------- niches (loaded once per page load, shared by filters, cards and the niches page) ---------- */

export type NicheWithTop = ViralNiche & { top: ViralVideo[] };
let nichePromise: Promise<NicheWithTop[]> | null = null;
export function loadNiches(fresh = false): Promise<NicheWithTop[]> {
  if (!nichePromise || fresh) {
    nichePromise = api.viralNiches().catch((err: unknown) => {
      nichePromise = null;
      throw err;
    });
  }
  return nichePromise;
}

export function NicheTag({ label }: { label: string }) {
  return <Badge dot="var(--l-field)" className="max-w-full"><span className="truncate">{label}</span></Badge>;
}

export const errorText = (err: unknown, fallback: string) => (err instanceof Error && err.message ? err.message : fallback);
