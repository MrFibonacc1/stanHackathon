import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "./cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "quiet" | "danger" | "pill" | "accent";
export type ButtonSize = "sm" | "md" | "lg";

const base =
  "inline-flex items-center justify-center gap-2 font-semibold whitespace-nowrap select-none " +
  "transition-[background-color,border-color,color,box-shadow,transform] duration-[160ms] ease-weft " +
  "active:translate-y-px disabled:pointer-events-none aria-disabled:pointer-events-none [&_svg]:shrink-0";

const variants: Record<ButtonVariant, string> = {
  // Solid black (white in dark). Disabled = the quiet grey fill, not a faded black.
  primary:
    "rounded-md bg-primary text-primary-ink hover:opacity-[0.86] " +
    "disabled:bg-surface-2 disabled:text-faint aria-disabled:bg-surface-2 aria-disabled:text-faint",
  secondary:
    "rounded-md border border-border bg-surface text-text shadow-sm hover:bg-surface-2 " +
    "disabled:text-faint aria-disabled:text-faint",
  ghost: "rounded-md text-text hover:bg-surface-2 disabled:text-faint aria-disabled:text-faint",
  quiet: "rounded-md font-medium text-muted hover:text-text disabled:text-faint",
  danger:
    "rounded-md border border-border bg-surface text-danger hover:border-danger/40 hover:bg-danger/[0.06] disabled:text-faint",
  // White suggestion pill with a hairline (Stanley's suggestion buttons).
  pill:
    "rounded-pill border border-border bg-surface font-medium text-text shadow-sm hover:bg-surface-2 " +
    "disabled:text-faint aria-disabled:text-faint",
  accent: "rounded-md bg-accent text-white hover:opacity-90 dark:text-accent-ink disabled:bg-surface-2 disabled:text-faint",
};

const sizes: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-[13px]",
  md: "h-10 px-4 text-[15px]",
  lg: "h-11 px-5 text-[15px]",
};

export function buttonClass(variant: ButtonVariant = "primary", size: ButtonSize = "md", className?: string) {
  return cn(base, variants[variant], sizes[size], className);
}

type CommonProps = { variant?: ButtonVariant; size?: ButtonSize; children: ReactNode; className?: string };

export function Button({
  variant = "primary",
  size = "md",
  className,
  type = "button",
  ...rest
}: CommonProps & Omit<ComponentProps<"button">, "className" | "children">) {
  return <button type={type} className={buttonClass(variant, size, className)} {...rest} />;
}

/** Same look as Button, rendered as a Next link. */
export function ButtonLink({
  variant = "primary",
  size = "md",
  className,
  ...rest
}: CommonProps & Omit<ComponentProps<typeof Link>, "className" | "children">) {
  return <Link className={buttonClass(variant, size, className)} {...rest} />;
}

/** White hairline pill with an optional leading icon, for suggestions and quick actions. */
export function PillButton({
  icon,
  size = "md",
  selected,
  className,
  children,
  type = "button",
  ...rest
}: {
  icon?: ReactNode;
  size?: "sm" | "md";
  /** Pass to make it a toggle (sets aria-pressed); selected = solid fill. */
  selected?: boolean;
  className?: string;
  children: ReactNode;
} & Omit<ComponentProps<"button">, "className" | "children">) {
  return (
    <button
      type={type}
      aria-pressed={selected}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-pill border font-medium whitespace-nowrap",
        "transition-[background-color,border-color,color] duration-[160ms] ease-weft disabled:pointer-events-none disabled:text-faint",
        "[&_svg]:shrink-0 [&_svg]:text-muted",
        size === "sm" ? "h-8 px-3 text-[13px]" : "h-10 px-4 text-[14px]",
        selected
          ? "border-primary bg-primary text-primary-ink [&_svg]:text-primary-ink"
          : "border-border bg-surface text-text shadow-sm hover:bg-surface-2",
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}

/** Square-ish icon-only button. Always pass a `label` (used as aria-label and tooltip). */
export function IconButton({
  label,
  variant = "ghost",
  size = "md",
  round = false,
  className,
  children,
  type = "button",
  ...rest
}: {
  label: string;
  variant?: "ghost" | "secondary" | "primary";
  size?: "sm" | "md" | "lg";
  round?: boolean;
  className?: string;
  children: ReactNode;
} & Omit<ComponentProps<"button">, "className" | "children" | "aria-label">) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        "inline-grid shrink-0 place-items-center transition-[background-color,color,opacity] duration-[160ms] ease-weft",
        "disabled:pointer-events-none disabled:opacity-40",
        round ? "rounded-full" : "rounded-sm",
        size === "sm" ? "size-8" : size === "lg" ? "size-11" : "size-9",
        variant === "primary"
          ? "bg-primary text-primary-ink hover:opacity-[0.86]"
          : variant === "secondary"
            ? "border border-border bg-surface text-text shadow-sm hover:bg-surface-2"
            : "text-muted hover:bg-surface-2 hover:text-text",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
