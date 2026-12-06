import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";

/** Page column: ~1100px content, 16px gutters on phones. */
export function Container({ id, children, className, label }: { id?: string; children: ReactNode; className?: string; label?: string }) {
  return (
    <section
      id={id}
      aria-labelledby={label}
      className={cn("mx-auto w-full max-w-[1180px] scroll-mt-24 px-4 md:px-10", className)}
    >
      {children}
    </section>
  );
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="text-[14px] font-medium leading-5 text-[var(--lp-muted)]">{children}</p>;
}

/** Section heading: 34px/500, optional muted second line. */
export function Heading({ id, children, muted, className }: { id: string; children: ReactNode; muted?: ReactNode; className?: string }) {
  return (
    <h2
      id={id}
      className={cn("text-[28px] font-medium leading-[34px] tracking-[-0.035em] md:text-[34px] md:leading-[40px]", className)}
    >
      {children}
      {muted && (
        <>
          <br />
          <span className="text-[var(--lp-muted)]">{muted}</span>
        </>
      )}
    </h2>
  );
}
