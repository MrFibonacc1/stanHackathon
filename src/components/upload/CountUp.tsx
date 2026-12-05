"use client";

import { useEffect, useState } from "react";

/** Counts up to `value` once (about 700ms). Shows the final number at once under reduced motion. */
export function CountUp({ value, className }: { value: number; className?: string }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = performance.now();
    const dur = reduced ? 0 : 700;
    let raf = 0;
    const step = (now: number) => {
      const t = dur === 0 ? 1 : Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(Math.round(value * eased));
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return (
    <span className={className} aria-label={value.toLocaleString("en-US")}>
      <span aria-hidden>{shown.toLocaleString("en-US")}</span>
    </span>
  );
}
