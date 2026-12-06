/* eslint-disable @next/next/no-img-element -- hotlinked Unsplash photos, sized by the URL */
import Link from "next/link";
import { cn } from "@/components/ui/cn";
import { CREDITS, photoUrl, type Face } from "../people";
import { OPTIONS } from "./content";

/** A face/scene photo from the vetted Unsplash set. */
export function Photo({ face, w, h = w, className, decorative, eager }: { face: Face; w: number; h?: number; className?: string; decorative?: boolean; eager?: boolean }) {
  return (
    <img
      src={photoUrl(face, w, h)}
      alt={decorative ? "" : face.alt}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      draggable={false}
      className={cn("object-cover", className)}
    />
  );
}

/** Floating switcher between the design options (preview pages only). */
export function Switcher({ current }: { current: number }) {
  return (
    <nav aria-label="Design options" className="fixed inset-x-0 bottom-4 z-50 flex justify-center px-4">
      <div className="flex items-center gap-1 rounded-full border border-white/10 bg-[#141414]/90 p-1 text-[13px] text-white shadow-[0_10px_30px_rgba(0,0,0,0.25)] backdrop-blur-md">
        <Link href="/preview/landing" className="rounded-full px-3 py-1.5 text-white/70 hover:text-white">All</Link>
        {OPTIONS.map((o) => (
          <Link
            key={o.n}
            href={`/preview/landing/${o.n}`}
            aria-current={o.n === current ? "page" : undefined}
            className={cn("rounded-full px-3 py-1.5", o.n === current ? "bg-white font-medium text-[#141414]" : "text-white/70 hover:text-white")}
          >
            <span className="sm:hidden">{o.n}</span>
            <span className="hidden sm:inline">{o.n}. {o.name}</span>
          </Link>
        ))}
      </div>
    </nav>
  );
}

/** Photo credit line for the footers. */
export function Credits({ className }: { className?: string }) {
  return (
    <p className={cn("text-[12px] leading-[19px]", className)}>
      People shown are sample personas. Photos on{" "}
      <a href="https://unsplash.com" target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">Unsplash</a> by{" "}
      {CREDITS.map((c, i) => (
        <span key={c.photo}>
          <a href={c.page} target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">{c.by}</a>
          {i < CREDITS.length - 2 ? ", " : i === CREDITS.length - 2 ? " and " : "."}
        </span>
      ))}{" "}
      Amounts are estimates. Trending videos belong to their creators.
    </p>
  );
}
