/* eslint-disable @next/next/no-img-element -- hotlinked Unsplash photos, sized by the URL */
import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import { photoUrl, type Face } from "./people";

/** Page column: ~1200px content, 16px gutters on phones. */
export function Container({ id, children, className, label }: { id?: string; children: ReactNode; className?: string; label?: string }) {
  return (
    <section id={id} aria-labelledby={label} className={cn("mx-auto w-full max-w-[1240px] scroll-mt-24 px-4 md:px-10", className)}>
      {children}
    </section>
  );
}

/** Small rounded tag above a heading. */
export function Tag({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cn("inline-flex items-center gap-2 rounded-full border-2 border-[var(--ink)] bg-white px-3.5 py-1 text-[13px] font-bold uppercase tracking-[0.08em]", className)}>
      {children}
    </p>
  );
}

/** Big section heading. */
export function Heading({ id, children, className }: { id: string; children: ReactNode; className?: string }) {
  return (
    <h2 id={id} className={cn("text-[38px] font-extrabold leading-[40px] tracking-[-0.04em] [text-wrap:balance] md:text-[60px] md:leading-[60px]", className)}>
      {children}
    </h2>
  );
}

/** A round face photo with an ink ring. `decorative` hides it from screen readers when the name is next to it. */
export function Avatar({ face, size = 48, className, decorative }: { face: Face; size?: number; className?: string; decorative?: boolean }) {
  return (
    <img
      src={photoUrl(face, size * 2)}
      alt={decorative ? "" : face.alt}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      draggable={false}
      className={cn("shrink-0 rounded-full border-2 border-[var(--ink)] bg-[var(--peach-soft)] object-cover", className)}
      style={{ width: size, height: size }}
    />
  );
}

/** Overlapping row of faces. */
export function FaceStack({ faces, size = 36, className }: { faces: Face[]; size?: number; className?: string }) {
  return (
    <span className={cn("flex", className)}>
      {faces.map((f, i) => (
        <Avatar key={f.photo} face={f} size={size} decorative className={i ? "-ml-2.5" : undefined} />
      ))}
    </span>
  );
}
