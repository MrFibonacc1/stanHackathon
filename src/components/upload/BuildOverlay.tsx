"use client";

import { useEffect, useState } from "react";
import { Spinner } from "@/components/ui/Spinner";
import { CheckIcon } from "@/components/ui/icons";

/** Full-screen status while the web is being saved. Lines appear one by one. */
export function BuildOverlay({ lines }: { lines: string[] }) {
  const [shown, setShown] = useState(1);
  useEffect(() => {
    const iv = window.setInterval(() => setShown((n) => Math.min(lines.length, n + 1)), 420);
    return () => window.clearInterval(iv);
  }, [lines.length]);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-bg px-6" role="status" aria-live="polite">
      <div className="w-full max-w-[360px]">
        <p className="font-display text-[40px] leading-[44px]">
          Weaving your <em>web</em>
        </p>
        <ul className="num mt-8 flex flex-col gap-3 text-[13px]">
          {lines.slice(0, shown).map((l, i) => (
            <li key={l} className="animate-rise flex items-center gap-3 text-muted">
              {i === shown - 1 ? (
                <Spinner size={14} className="text-accent" label="Working" />
              ) : (
                <CheckIcon size={14} className="text-text" />
              )}
              <span className={i === shown - 1 ? "text-text" : undefined}>{l}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
