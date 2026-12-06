"use client";

import { useEffect, useState } from "react";

export function compact(n: number): string {
  return new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: n < 1e6 ? 0 : 1 }).format(n);
}

/** A view counter that keeps ticking up, like a video taking off. Static when motion is reduced. */
export function CountUp({ from, perSecond, className }: { from: number; perSecond: number; className?: string }) {
  const [n, setN] = useState(from);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => setN((v) => v + Math.round(perSecond * (0.6 + Math.random() * 0.8))), 1000);
    return () => window.clearInterval(id);
  }, [perSecond]);
  return (
    <span className={className}>
      <span aria-hidden>{n.toLocaleString("en-US")}</span>
      <span className="sr-only">{compact(from)} views and climbing</span>
    </span>
  );
}
