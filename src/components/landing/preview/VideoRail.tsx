"use client";

/* eslint-disable @next/next/no-img-element -- remote thumbnails with their own fallbacks */
import { Flame, Pause, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { api, type ViralVideo } from "@/lib/api-client";
import { cn } from "@/components/ui/cn";
import { compact } from "../CountUp";
import { FACES, photoUrl } from "../people";

const NICHE: Record<number, string> = {
  1: "Comedy", 2: "Fitness", 3: "Food", 4: "Tech", 5: "Finance", 6: "Beauty", 7: "Gaming", 8: "Music", 9: "Pets", 10: "Motivation",
};

interface Card { key: string; href?: string; title: string; niche: string; views?: number; thumbs: string[] }

const PLACEHOLDERS: Card[] = [
  { f: FACES.shoot, t: "Crispy rice, 3 ways", n: "Food", v: 1_284_000 },
  { f: FACES.ana, t: "My mum rates my outfits", n: "Fashion", v: 842_000 },
  { f: FACES.jordan, t: "5am run, no excuses", n: "Fitness", v: 516_000 },
  { f: FACES.lena, t: "Glass skin in 60 seconds", n: "Beauty", v: 2_120_000 },
  { f: FACES.sam, t: "Rating every pun I hear", n: "Comedy", v: 978_000 },
  { f: FACES.kofi, t: "This beat started as a joke", n: "Music", v: 1_640_000 },
  { f: FACES.zoe, t: "Budget week in Lisbon", n: "Travel", v: 705_000 },
  { f: FACES.shoot2, t: "Behind the shot", n: "Food", v: 433_000 },
].map((p) => ({ key: p.f.photo, title: p.t, niche: p.n, views: p.v, thumbs: [photoUrl(p.f, 400, 640)] }));

function toCard(v: ViralVideo): Card | null {
  if (!v.thumbnailUrl) return null;
  const yt = v.platform === "youtube" ? v.id.split(":")[1] : null;
  return {
    key: v.id,
    href: v.url,
    title: (v.title ?? "").replace(/#\S+/g, "").trim() || "Trending video",
    niche: (v.nicheId && NICHE[v.nicheId]) || "Trending",
    views: v.latestViews,
    thumbs: [yt && v.isShort ? `https://i.ytimg.com/vi/${yt}/oardefault.jpg` : null, v.thumbnailUrl].filter(Boolean) as string[],
  };
}

export type RailVariant = "light" | "glass" | "editorial" | "dark";

const STYLE: Record<RailVariant, { card: string; frame: string; meta: string; chip: string; btn: string; live: string }> = {
  light: {
    card: "w-[168px] md:w-[200px]",
    frame: "rounded-[14px] border border-black/[0.07]",
    meta: "text-[#6b6b68]",
    chip: "bg-white/90 text-[#141414]",
    btn: "border border-black/10 bg-white text-[#141414] hover:bg-black/[0.03]",
    live: "bg-[#2563eb]",
  },
  glass: {
    card: "w-[176px] md:w-[210px]",
    frame: "rounded-[22px] shadow-[0_12px_40px_-12px_rgba(80,60,140,0.35)] ring-1 ring-white/70",
    meta: "text-[#5b5870]",
    chip: "bg-white/70 text-[#1b1830] backdrop-blur-md",
    btn: "border border-white/80 bg-white/60 text-[#1b1830] backdrop-blur-md hover:bg-white/80",
    live: "bg-[#7c5cff]",
  },
  editorial: {
    card: "w-[190px] md:w-[240px]",
    frame: "rounded-[4px]",
    meta: "text-[#6f6a60]",
    chip: "bg-[#f6f4ef] text-[#111]",
    btn: "border-b border-[#111] text-[#111] rounded-none px-0! hover:opacity-70",
    live: "bg-[#c2410c]",
  },
  dark: {
    card: "w-[168px] md:w-[200px]",
    frame: "rounded-[16px] ring-1 ring-white/10",
    meta: "text-white/55",
    chip: "bg-black/60 text-[#d4ff3f] backdrop-blur-md",
    btn: "border border-white/15 bg-white/5 text-white hover:bg-white/10",
    live: "bg-[#d4ff3f]",
  },
};

/**
 * Auto-scrolling strip of real trending short videos (live tracker, sample cards as a fallback).
 * Pauses on hover/focus and with the button; with reduced motion it becomes a swipeable row.
 */
export function VideoRail({ variant, speed = 6 }: { variant: RailVariant; speed?: number }) {
  const s = STYLE[variant];
  const [cards, setCards] = useState<Card[]>(PLACEHOLDERS);
  const [live, setLive] = useState(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    let alive = true;
    api
      .viralFeed({ shortsOnly: true, viralOnly: true, limit: 16 })
      .then((feed) => {
        const next = feed.videos.map(toCard).filter((c): c is Card => !!c);
        if (!alive || next.length < 6) return;
        setCards(next);
        setLive(!feed.sampleData);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="pv-rail">
      <div className="mx-auto mb-5 flex max-w-[1200px] items-center justify-between gap-3 px-4 md:px-10">
        <p className={cn("flex items-center gap-2 text-[13px] font-medium", s.meta)}>
          <span className="relative flex size-2">
            {live && <span className={cn("pv-ping absolute inset-0 rounded-full", s.live)} />}
            <span className={cn("relative size-2 rounded-full", s.live)} />
          </span>
          {live ? "Live from the trend tracker" : "Sample videos"}
        </p>
        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          aria-pressed={paused}
          className={cn("inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium transition-colors motion-reduce:hidden", s.btn)}
        >
          {paused ? <Play size={14} aria-hidden /> : <Pause size={14} aria-hidden />}
          {paused ? "Play" : "Pause"}
        </button>
      </div>
      <div className="pv-marquee py-2" data-paused={paused || undefined}>
        <div className="pv-track" style={{ ["--dur" as string]: `${cards.length * speed}s` }}>
          <ul className="flex shrink-0 gap-4 pr-4 md:gap-5 md:pr-5" aria-label="Trending videos">
            {cards.map((c) => <Tile key={c.key} c={c} variant={variant} />)}
          </ul>
          <ul className="flex shrink-0 gap-4 pr-4 md:gap-5 md:pr-5" data-dup aria-hidden>
            {cards.map((c) => <Tile key={c.key} c={c} variant={variant} hidden />)}
          </ul>
        </div>
      </div>
    </div>
  );
}

function Tile({ c, variant, hidden }: { c: Card; variant: RailVariant; hidden?: boolean }) {
  const s = STYLE[variant];
  const [i, setI] = useState(0);
  const src = c.thumbs[i];
  const editorial = variant === "editorial";
  const inner = (
    <>
      <div className={cn("relative aspect-[9/14] overflow-hidden bg-black/10", s.frame)}>
        {src && (
          <img
            src={src}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setI((t) => t + 1)}
            // YouTube answers a missing size with a 120x90 grey placeholder instead of an error.
            onLoad={(e) => e.currentTarget.naturalWidth <= 120 && setI((t) => t + 1)}
            className="absolute inset-0 size-full object-cover transition-transform duration-700 group-hover:scale-[1.03]"
          />
        )}
        {!editorial && <span aria-hidden className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-black/60" />}
        <span className={cn("absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium", s.chip)}>
          <Flame size={12} aria-hidden /> {c.niche}
        </span>
        {!editorial && c.views != null && (
          <span className="absolute bottom-2.5 left-3 text-[13px] font-semibold text-white">{compact(c.views)} views</span>
        )}
      </div>
      <p className={cn("mt-2.5 line-clamp-2 text-[13px] leading-[18px]", editorial ? "text-[#111]" : variant === "dark" ? "text-white/85" : "text-current")}>{c.title}</p>
      {editorial && c.views != null && <p className={cn("mt-1 text-[12px] uppercase tracking-[0.08em]", s.meta)}>{compact(c.views)} views</p>}
    </>
  );
  return (
    <li className={cn("shrink-0 snap-start", s.card)}>
      {c.href ? (
        <a href={c.href} target="_blank" rel="noreferrer noopener" tabIndex={hidden ? -1 : undefined} className="group block" aria-label={`${c.title}, ${c.niche}${c.views != null ? `, ${compact(c.views)} views` : ""} (opens YouTube)`}>
          {inner}
        </a>
      ) : (
        <div className="group">{inner}</div>
      )}
    </li>
  );
}
