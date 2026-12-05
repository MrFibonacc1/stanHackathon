import Link from "next/link";
import { cn } from "@/components/ui/cn";

/** Weft's round mark: a solid disc crossed by two woven threads. */
export function WeftMark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden className={cn("shrink-0", className)}>
      <circle cx="12" cy="12" r="12" fill="var(--primary)" />
      <path d="M4.5 9.2c3.2-2.4 6.6 2.6 9.6.4 1.9-1.4 3.6-1.3 5.4-.4" stroke="var(--primary-ink)" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M4.5 14.8c1.8.9 3.5 1 5.4-.4 3-2.2 6.4 2.8 9.6.4" stroke="var(--accent)" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

/** Mark + serif "Weft". `href` makes it a home link. */
export function Wordmark({
  href = "/",
  size = "md",
  showText = true,
  className,
  textClassName,
}: {
  href?: string | null;
  size?: "sm" | "md" | "lg";
  showText?: boolean;
  className?: string;
  textClassName?: string;
}) {
  const mark = size === "lg" ? 28 : size === "sm" ? 20 : 24;
  const text = size === "lg" ? "text-[28px]" : size === "sm" ? "text-[20px]" : "text-[24px]";
  const inner = (
    <>
      <WeftMark size={mark} />
      {showText && <span className={cn("font-display leading-none tracking-[-0.01em] text-text", text, textClassName)}>Weft</span>}
    </>
  );
  const cls = cn("inline-flex items-center gap-2", className);
  return href ? (
    <Link href={href} className={cls} aria-label="Weft, home">
      {inner}
    </Link>
  ) : (
    <span className={cls}>{inner}</span>
  );
}
