import Link from "next/link";
import { cn } from "@/components/ui/cn";

/** Stan Campaigns mark: a rounded tile with a hand-drawn S and a small spark. Original drawing, not a copy of any logo. */
export function WeftMark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden className={cn("shrink-0", className)}>
      <rect width="24" height="24" rx="7" fill="var(--primary)" />
      <path
        d="M15.6 8.4c-.8-1.2-2.1-1.8-3.6-1.8-2 0-3.5 1.1-3.5 2.7 0 3.6 7.4 2 7.4 5.5 0 1.7-1.6 2.9-3.8 2.9-1.7 0-3.1-.7-3.9-2"
        stroke="var(--primary-ink)" strokeWidth="2.1" strokeLinecap="round"
      />
      <path d="M18.6 3.6v3M17.1 5.1h3" stroke="var(--accent)" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

/** Mark + "Stan Campaigns". `href` makes it a home link. */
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
  const text = size === "lg" ? "text-[22px]" : size === "sm" ? "text-[16px]" : "text-[18px]";
  const inner = (
    <>
      <WeftMark size={mark} />
      {showText && <span className={cn("whitespace-nowrap font-semibold leading-none tracking-[-0.03em] text-text", text, textClassName)}>Stan <span className="font-normal text-muted">Campaigns</span></span>}
    </>
  );
  const cls = cn("inline-flex items-center gap-2", className);
  return href ? (
    <Link href={href} className={cls} aria-label="Stan Campaigns, home">
      {inner}
    </Link>
  ) : (
    <span className={cls}>{inner}</span>
  );
}
