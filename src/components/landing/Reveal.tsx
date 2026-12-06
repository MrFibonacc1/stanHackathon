"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/components/ui/cn";

/**
 * Fades its children up the first time they scroll into view.
 * Server HTML and no-JS stay visible; only elements still below the fold start hidden.
 */
export function Reveal({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"idle" | "out" | "in">("idle");

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (el.getBoundingClientRect().top < window.innerHeight * 0.9) return;
    const hide = window.setTimeout(() => setState("out"), 0);
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setState("in");
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -12% 0px" },
    );
    io.observe(el);
    return () => {
      window.clearTimeout(hide);
      io.disconnect();
    };
  }, []);

  return (
    <div
      ref={ref}
      data-state={state}
      className={cn("sc-reveal", className)}
      style={delay && state === "in" ? { transitionDelay: `${delay}ms` } : undefined}
    >
      {children}
    </div>
  );
}
