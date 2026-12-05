import { cn } from "./cn";

export function Spinner({ size = 16, className, label = "Loading" }: { size?: number; className?: string; label?: string }) {
  return (
    <span role="status" aria-label={label} className={cn("inline-block", className)} style={{ width: size, height: size }}>
      <svg
        viewBox="0 0 16 16"
        width={size}
        height={size}
        fill="none"
        className="animate-[weft-spin_800ms_linear_infinite]"
        aria-hidden
      >
        <circle cx="8" cy="8" r="6.25" stroke="currentColor" strokeOpacity="0.2" strokeWidth="1.5" />
        <path d="M14.25 8A6.25 6.25 0 0 0 8 1.75" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </span>
  );
}

/** Thin progress bar. Pass `value` 0..100, or omit for an indeterminate sweep. */
export function ProgressBar({ value, color, className, label }: { value?: number; color?: string; className?: string; label?: string }) {
  const known = typeof value === "number" && Number.isFinite(value);
  const pct = known ? Math.max(0, Math.min(100, value as number)) : undefined;
  return (
    <div
      role="progressbar"
      aria-label={label ?? "Progress"}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct === undefined ? undefined : Math.round(pct)}
      className={cn("relative h-[3px] w-full overflow-hidden rounded-full bg-border", className)}
    >
      {pct === undefined ? (
        <span
          className="absolute inset-y-0 left-0 w-2/5 rounded-full animate-[weft-indeterminate_1.1s_linear_infinite]"
          style={{ background: color ?? "var(--text)" }}
        />
      ) : (
        <span
          className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-[240ms] ease-weft"
          style={{ width: `${pct}%`, background: color ?? "var(--text)" }}
        />
      )}
    </div>
  );
}
