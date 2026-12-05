import type { ReactNode } from "react";
import { cn } from "./cn";

export type BadgeTone = "neutral" | "accent" | "success" | "warning" | "danger" | "solid" | "outline";

const tones: Record<BadgeTone, string> = {
  neutral: "bg-surface-2 text-muted",
  accent: "bg-accent-soft text-accent",
  success: "bg-success/10 text-success",
  warning: "bg-warning/12 text-warning",
  danger: "bg-danger/10 text-danger",
  solid: "bg-primary text-primary-ink",
  outline: "border border-border text-muted",
};

/** Small status label. `dot` adds a leading colour dot (layer colours). */
export function Badge({
  tone = "neutral",
  dot,
  mono = false,
  children,
  className,
}: {
  tone?: BadgeTone;
  dot?: string;
  mono?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1.5 rounded-pill px-2.5 text-[12px] font-medium leading-none whitespace-nowrap",
        mono && "num",
        tones[tone],
        className,
      )}
    >
      {dot && <span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ background: dot }} />}
      {children}
    </span>
  );
}
