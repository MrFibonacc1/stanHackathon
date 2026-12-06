"use client";

/* eslint-disable @next/next/no-img-element -- remote thumbnails with their own fallbacks */
import { Eye, Flame, Pause, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { api, type ViralVideo } from "@/lib/api-client";
import { compact } from "./CountUp";
import { FACES, photoUrl } from "./people";

const NICHE: Record<number, string> = {
  1: "Comedy", 2: "Fitness", 3: "Food", 4: "Tech", 5: "Finance", 6: "Beauty", 7: "Gaming", 8: "Music", 9: "Pets", 10: "Motivation",
};
const TINTS = ["var(--sun)", "var(--pink)", "var(--sky)", "var(--mint)", "var(--peach)", "var(--lilac)"];

interface Card {
  key: string;
  href?: string;
  title: string;
  niche: string;
  views?: number;
  thumbs: string[];
  sample: boolean;
}

/** Shown until the live feed loads, and if it can't. */
const PLACEHOLDERS: Card[] = [
  { f: FACES.shoot, t: "Crispy rice, 3 ways", n: "Food", v: 1_284_000 },
  { f: FACES.ana, t: "My mum rates my outfits", n: "Fashion", v: 842_000 },
  { f: FACES.jordan, t: "5am run, no excuses", n: "Fitness", v: 516_000 },
  { f: FACES.lena, t: "Glass skin in 60 seconds", n: "Beauty", v: 2_120_000 },
  { f: FACES.sam, t: "Rating every pun I hear", n: "Comedy", v: 978_000 },
  { f: FACES.shoot2, t: "Behind the shot", n: "Food", v: 433_000 },
  { f: FACES.kofi, t: "This beat started as a joke", n: "Music", v: 1_640_000 },
  { f: FACES.zoe, t: "Budget week in Lisbon", n: "Travel", v: 705_000 },
].map((p) => ({ key: p.f.photo, title: p.t, niche: p.n, views: p.v, thumbs: [photoUrl(p.f, 400, 640)], sample: true }));

function toCard(v: ViralVideo): Card | null {
  if (!v.thumbnailUrl) return null;
  const yt = v.platform === "youtube" ? v.id.split(":")[1] : null;
  const thumbs = [yt && v.isShort ? `https://i.ytimg.com/vi/${yt}/oardefault.jpg` : null, v.thumbnailUrl].filter(Boolean) as string[];
  return {
    key: v.id,
    href: v.url,
    title: (v.title ?? "Trending video").replace(/#\S+/g, "").trim() || "Trending video",
    niche: (v.nicheId && NICHE[v.nicheId]) || "Trending",
    views: v.latestViews,
    thumbs,
    sample: !!v.sample,
  };
}

/** Auto-scrolling strip of real trending short videos. Pauses on hover/focus and with the button; static when motion is reduced. */
export function ViralReel() {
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
        setCards(next.map((c) => ({ ...c, sample: c.sample || feed.sampleData })));
        setLive(!feed.sampleData);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div>
      <div className="mx-auto mb-5 flex max-w-[1240px] items-center justify-between gap-3 px-4 md:px-10">
        <p className="flex items-center gap-2 text-[14px] font-bold">
          <span className="relative flex size-2.5">
            {live && <span className="sc-ping absolute inset-0 rounded-full bg-[var(--hot)]" />}
            <span className="relative size-2.5 rounded-full bg-[var(--hot)]" />
          </span>
          {live ? "Live from the tracker" : "Sample videos"}
        </p>
        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          aria-pressed={paused}
          className="sc-btn sc-btn-light h-10 px-4 text-[14px] motion-reduce:hidden"
        >
          {paused ? <Play size={15} strokeWidth={2.5} aria-hidden /> : <Pause size={15} strokeWidth={2.5} aria-hidden />}
          {paused ? "Play" : "Pause"}
        </button>
      </div>
      <div className="sc-marquee py-3" data-paused={paused || undefined}>
        <div className="sc-track" style={{ ["--dur" as string]: `${cards.length * 5}s` }}>
          <ul className="flex shrink-0 gap-4 pr-4 md:gap-5 md:pr-5" aria-label="Trending videos">
            {cards.map((c, i) => <VideoCard key={c.key} c={c} i={i} />)}
          </ul>
          <ul className="flex shrink-0 gap-4 pr-4 md:gap-5 md:pr-5" data-dup aria-hidden>
            {cards.map((c, i) => <VideoCard key={c.key} c={c} i={i} hidden />)}
          </ul>
        </div>
      </div>
    </div>
  );
}

function VideoCard({ c, i, hidden }: { c: Card; i: number; hidden?: boolean }) {
  const [thumb, setThumb] = useState(0);
  const src = c.thumbs[thumb];
  const body = (
    <>
      <div className="relative aspect-[9/14] overflow-hidden rounded-[18px] border-2 border-[var(--ink)]" style={{ background: TINTS[i % TINTS.length] }}>
        {src && (
          <img
            src={src}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setThumb((t) => t + 1)}
            // YouTube answers a missing size with a 120x90 grey placeholder instead of an error.
            onLoad={(e) => e.currentTarget.naturalWidth <= 120 && setThumb((t) => t + 1)}
            className="absolute inset-0 size-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
          />
        )}
        <span aria-hidden className="absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-black/70" />
        <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-[var(--hot)] px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-[0.05em] text-white">
          <Flame size={12} strokeWidth={2.75} aria-hidden /> Going viral
        </span>
        <div className="absolute inset-x-0 bottom-0 p-3 text-white">
          <p className="line-clamp-2 text-[14px] font-bold leading-[18px]">{c.title}</p>
          {c.views != null && (
            <p className="mt-1.5 flex items-center gap-1 text-[13px] font-semibold">
              <Eye size={14} strokeWidth={2.25} aria-hidden /> {compact(c.views)} views
            </p>
          )}
        </div>
      </div>
      <p className="mt-2.5 flex items-center justify-between px-1 text-[13px] font-bold">
        <span className="rounded-full border-2 border-[var(--ink)] px-2 py-0.5" style={{ background: TINTS[(i + 2) % TINTS.length] }}>{c.niche}</span>
        {c.sample && <span className="text-[12px] text-[var(--lp-muted)]">sample</span>}
      </p>
    </>
  );
  return (
    <li className="w-[180px] shrink-0 snap-start md:w-[210px]" style={{ rotate: `${i % 2 ? 1.2 : -1.2}deg` }}>
      {c.href ? (
        <a href={c.href} target="_blank" rel="noreferrer noopener" tabIndex={hidden ? -1 : undefined} className="group block" aria-label={`${c.title}, ${c.niche}${c.views != null ? `, ${compact(c.views)} views` : ""} (opens YouTube)`}>
          {body}
        </a>
      ) : (
        <div className="group">{body}</div>
      )}
    </li>
  );
}
