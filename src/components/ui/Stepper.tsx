import type { ReactNode } from "react";
import { cn } from "./cn";

export interface Step {
  title: ReactNode;
  detail?: ReactNode;
}

/** Numbered vertical steps joined by a hairline thread. */
export function Stepper({ steps, className, color }: { steps: Step[]; className?: string; color?: string }) {
  return (
    <ol className={cn("flex flex-col", className)}>
      {steps.map((s, i) => (
        <li key={i} className="relative flex gap-3 pb-4 last:pb-0">
          {i < steps.length - 1 && (
            <span aria-hidden className="absolute left-[11px] top-6 bottom-0 w-px bg-border" />
          )}
          <span
            className="num relative z-10 grid size-6 shrink-0 place-items-center rounded-full border border-border bg-surface text-[11px]"
            style={{ color: color ?? "var(--muted)" }}
          >
            {i + 1}
          </span>
          <div className="min-w-0 pt-0.5">
            <div className="text-[13px] leading-[18px] text-text">{s.title}</div>
            {s.detail && <div className="mt-1 text-[13px] leading-[18px] text-muted">{s.detail}</div>}
          </div>
        </li>
      ))}
    </ol>
  );
}
