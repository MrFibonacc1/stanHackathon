"use client";

/* eslint-disable @next/next/no-img-element -- remote thumbnails with their own fallbacks */
import { Flame } from "lucide-react";
import { useEffect, useState } from "react";
import { api, type ViralVideo } from "@/lib/api-client";
import { cn } from "@/components/ui/cn";
import { compact } from "./CountUp";
import { FACES, photoUrl } from "./people";

export interface Clip {
  key: string;
  href?: string;
  views?: number;
  thumbs: string[];
}

const FALLBACK: Clip[] = [
  { f: FACES.shoot, v: 1_284_000 },
  { f: FACES.shoot2, v: 842_000 },
  { f: FACES.ana, v: 516_000 },
  { f: FACES.omar, v: 433_000 },
  { f: FACES.maya, v: 391_000 },
  { f: FACES.sam, v: 276_000 },
].map((p) => ({ key: p.f.photo, views: p.v, thumbs: [photoUrl(p.f, 300, 460)] }));

function toClip(v: ViralVideo): Clip | null {
  if (!v.thumbnailUrl) return null;
  const yt = v.platform === "youtube" ? v.id.split(":")[1] : null;
  return {
    key: v.id,
    href: v.url,
    views: v.latestViews,
    thumbs: [yt && v.isShort ? `https://i.ytimg.com/vi/${yt}/oardefault.jpg` : null, v.thumbnailUrl].filter(Boolean) as string[],
  };
}

let cache: Promise<{ clips: Clip[]; live: boolean }> | null = null;

/** Trending food shorts from the live tracker (one request shared by every mockup), sample photos as a fallback. */
export function useTrending(): { clips: Clip[]; live: boolean } {
  const [state, setState] = useState({ clips: FALLBACK, live: false });
  useEffect(() => {
    let alive = true;
    cache ??= api
      .viralFeed({ niche: "food", shortsOnly: true, limit: 12 })
      .then((feed) => {
        const clips = feed.videos.map(toClip).filter((c): c is Clip => !!c);
        return clips.length >= 4 ? { clips, live: !feed.sampleData } : { clips: FALLBACK, live: false };
      })
      .catch(() => ({ clips: FALLBACK, live: false }));
    cache.then((s) => alive && setState(s));
    return () => {
      alive = false;
    };
  }, []);
  return state;
}

/** A 9:14 video tile with a view count. */
export function ClipTile({ clip, className, size = "md" }: { clip: Clip; className?: string; size?: "sm" | "md" }) {
  const [i, setI] = useState(0);
  const src = clip.thumbs[i];
  const body = (
    <div className={cn("relative aspect-[9/14] overflow-hidden rounded-[10px] bg-[var(--lp-card)]", className)}>
      {src && (
        <img
          src={src}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setI((t) => t + 1)}
          // YouTube answers a missing size with a 120x90 grey placeholder instead of an error.
          onLoad={(e) => e.currentTarget.naturalWidth <= 120 && setI((t) => t + 1)}
          className="absolute inset-0 size-full object-cover"
        />
      )}
      <span aria-hidden className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-black/60" />
      {clip.views != null && (
        <span className={cn("absolute bottom-1.5 left-2 flex items-center gap-1 font-semibold text-white", size === "sm" ? "text-[10.5px]" : "text-[12px]")}>
          <Flame size={size === "sm" ? 10 : 12} aria-hidden />
          {compact(clip.views)}
        </span>
      )}
    </div>
  );
  return clip.href ? (
    <a href={clip.href} target="_blank" rel="noreferrer noopener" className="block" aria-label={`Trending food video${clip.views != null ? `, ${compact(clip.views)} views` : ""} (opens in a new tab)`}>
      {body}
    </a>
  ) : (
    body
  );
}

/** "Live" / "Sample" label for the trending row. */
export function LiveDot({ live }: { live: boolean }) {
  return (
    <span className="flex items-center gap-1.5 text-[11.5px] text-[var(--lp-muted)]">
      <span className="relative flex size-1.5">
        {live && <span className="lp-ping absolute inset-0 rounded-full bg-[var(--lp-good)]" />}
        <span className={cn("relative size-1.5 rounded-full", live ? "bg-[var(--lp-good)]" : "bg-[var(--lp-muted)]")} />
      </span>
      {live ? "Live" : "Sample"}
    </span>
  );
}
