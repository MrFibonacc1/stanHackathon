/* eslint-disable @next/next/no-img-element -- small remote portraits from Unsplash */
import type { CSSProperties, ReactNode } from "react";
import { Check, Sparkles } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { photoUrl, type Face } from "./people";

/** Page column: ~1120px content, 16px gutters on phones. */
export function Container({ id, children, className, label }: { id?: string; children: ReactNode; className?: string; label?: string }) {
  return (
    <section id={id} aria-labelledby={label} className={cn("mx-auto w-full max-w-[1200px] scroll-mt-20 px-4 md:px-10", className)}>
      {children}
    </section>
  );
}

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("text-[13px] font-medium leading-5 text-[var(--lp-muted)]", className)}>{children}</p>;
}

/** Round portrait. */
export function Avatar({ face, size = 32, className, ring }: { face: Face; size?: number; className?: string; ring?: boolean }) {
  return (
    <img
      src={photoUrl(face, size * 2)}
      alt={face.alt}
      width={size}
      height={size}
      loading="lazy"
      className={cn("shrink-0 rounded-full bg-[var(--lp-card)] object-cover", ring && "ring-2 ring-white", className)}
      style={{ width: size, height: size }}
    />
  );
}

/** Small rounded chip. */
export function Chip({ children, className, tone = "plain" }: { children: ReactNode; className?: string; tone?: "plain" | "good" | "dark" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-medium leading-4",
        tone === "plain" && "border border-[var(--lp-hair)] bg-[var(--lp-window)] text-[var(--lp-text)]",
        tone === "good" && "bg-[var(--lp-good-soft)] text-[var(--lp-good)]",
        tone === "dark" && "bg-[var(--lp-pill)] text-white",
        className,
      )}
    >
      {children}
    </span>
  );
}

export interface ChatStep {
  label: string;
  meta: string;
}

/** One "Ask Stan" exchange: the question, checkmark steps, the answer. Rows tick in one by one. */
export function AskThread({ ask, steps, reply, delay = 0 }: { ask: string; steps: ChatStep[]; reply: ReactNode; delay?: number }) {
  const d = { "--d": `${delay}ms` } as CSSProperties;
  return (
    <div className="flex flex-col gap-2.5">
      <p className="lp-step ml-auto max-w-[88%] rounded-[14px] rounded-br-[4px] bg-[var(--lp-card)] px-3 py-2 text-[13px] leading-[19px]" style={{ ...d, ["--i" as string]: 0 }}>
        {ask}
      </p>
      {steps.map((s, i) => (
        <div
          key={s.label}
          className="lp-step flex items-center gap-2 rounded-[10px] border border-[var(--lp-hair)] bg-[var(--lp-window)] px-2.5 py-2 text-[12.5px]"
          style={{ ...d, ["--i" as string]: i + 1 }}
        >
          <span className="grid size-[18px] shrink-0 place-items-center self-start rounded-full bg-[var(--lp-good-soft)] text-[var(--lp-good)]">
            <Check size={11} strokeWidth={2.5} aria-hidden />
          </span>
          <span className="min-w-0 flex-1 leading-[18px]">
            <span className="font-medium">{s.label}</span>
            <span className="text-[var(--lp-muted)]"> · {s.meta}</span>
          </span>
        </div>
      ))}
      <div className="lp-step text-[13px] leading-[20px] text-[var(--lp-text)]" style={{ ...d, ["--i" as string]: steps.length + 1 }}>
        {reply}
      </div>
    </div>
  );
}

/** The Ask Stan side panel frame. */
export function AskPanel({ children, tag, className, input = true }: { children: ReactNode; tag?: string; className?: string; input?: boolean }) {
  return (
    <div className={cn("flex flex-col rounded-[18px] border border-[var(--lp-hair)] bg-[var(--lp-window)] shadow-[var(--lp-shadow)]", className)}>
      <div className="flex items-center justify-between gap-2 border-b border-[var(--lp-hair)] px-3.5 py-2.5">
        <span className="flex items-center gap-1.5 text-[13px] font-semibold">
          <Sparkles size={14} aria-hidden />
          Ask Stan
        </span>
        {tag && <span className="rounded-full bg-[var(--lp-card)] px-2 py-0.5 text-[11px] font-medium text-[var(--lp-body)]">{tag}</span>}
      </div>
      <div className="flex-1 p-3.5">{children}</div>
      {input && (
        <div className="m-3 mt-0 flex items-center gap-2 rounded-[12px] border border-[var(--lp-hair)] bg-[var(--lp-bg)] px-3 py-2 text-[12.5px] text-[var(--lp-muted)]">
          <span className="flex-1 truncate">Find me a campaign and someone to film it with</span>
          <span aria-hidden className="grid size-6 place-items-center rounded-full bg-[var(--lp-pill)] text-[11px] text-white">↑</span>
        </div>
      )}
    </div>
  );
}
