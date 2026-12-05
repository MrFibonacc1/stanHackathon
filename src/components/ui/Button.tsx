import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "./cn";

export type ButtonVariant = "primary" | "ghost" | "quiet" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

const base =
  "inline-flex items-center justify-center gap-2 rounded-full font-medium whitespace-nowrap select-none " +
  "transition-[background-color,border-color,color,transform] duration-[160ms] ease-weft " +
  "disabled:opacity-40 disabled:pointer-events-none aria-disabled:opacity-40 aria-disabled:pointer-events-none";

const variants: Record<ButtonVariant, string> = {
  // Accent is reserved for the primary action.
  primary: "bg-accent text-accent-ink hover:bg-[#e3ff73] active:translate-y-px",
  ghost: "border border-border bg-transparent text-text hover:border-faint hover:bg-surface-2 active:translate-y-px",
  quiet: "text-muted hover:text-text",
  danger: "border border-danger/50 text-danger hover:bg-danger/10",
};

const sizes: Record<ButtonSize, string> = {
  sm: "h-9 px-4 text-[13px]",
  md: "h-11 px-5 text-[15px]",
  lg: "h-12 px-6 text-[15px]",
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
