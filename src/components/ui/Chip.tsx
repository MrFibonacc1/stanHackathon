import type { ComponentProps, ReactNode } from "react";
import { cn } from "./cn";

type ChipProps = {
  /** CSS colour for the leading dot, e.g. "var(--l-linkedin)". */
  dot?: string;
  selected?: boolean;
  children: ReactNode;
  className?: string;
};

const base =
  "inline-flex items-center gap-2 h-8 px-3 rounded-[6px] border text-[13px] leading-[18px] " +
  "transition-colors duration-[160ms] ease-weft";

function Dot({ color }: { color: string }) {
  return <span aria-hidden className="size-2 rounded-full shrink-0" style={{ background: color }} />;
}

/** Static label chip. */
export function Chip({ dot, children, className }: ChipProps) {
  return (
    <span className={cn(base, "border-border bg-surface text-text", className)}>
      {dot && <Dot color={dot} />}
      {children}
    </span>
  );
}

/** Selectable chip (a toggle button). Selection is shown by border + fill + a tick, never colour alone. */
export function ToggleChip({
  dot,
  selected = false,
  children,
  className,
  ...rest
}: ChipProps & Omit<ComponentProps<"button">, "className" | "children">) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cn(
        base,
        "min-h-10 sm:min-h-8",
        selected
          ? "border-text bg-surface-2 text-text"
          : "border-border bg-transparent text-muted hover:text-text hover:border-faint",
        className,
      )}
      {...rest}
    >
      {dot && <Dot color={dot} />}
      {children}
      {selected && (
        <svg aria-hidden width="12" height="12" viewBox="0 0 12 12" fill="none">
          <path d="M2.5 6.5 5 9l4.5-6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </button>
  );
}
