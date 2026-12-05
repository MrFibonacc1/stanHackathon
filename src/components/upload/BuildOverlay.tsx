"use client";

import { useEffect, useState } from "react";
import { Spinner } from "@/components/ui/Spinner";
import { CheckIcon } from "@/components/ui/icons";

/** Full-screen status while the web is being saved. Lines appear one by one. */
export function BuildOverlay({ lines, note }: { lines: string[]; /** e.g. a thank-you line after an invite completes */ note?: string | null }) {
  const [shown, setShown] = useState(1);
  useEffect(() => {
    const iv = window.setInterval(() => setShown((n) => Math.min(lines.length, n + 1)), 420);
    return () => window.clearInterval(iv);
  }, [lines.length]);
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-bg px-6" role="status" aria-live="polite">
      <div className="w-full max-w-[380px]">
        <p className="display text-[36px] leading-[1.08] md:text-[44px]">Weaving your web</p>
        <p className="mt-2 text-[15px] text-muted">This takes a few seconds.</p>
        <ul className="num mt-8 flex flex-col gap-3 rounded-lg border border-border bg-surface p-4 text-[13px] shadow-sm">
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
        {note && <p className="animate-rise mt-4 text-[14px] leading-[21px] text-text">{note}</p>}
      </div>
    </div>
  );
}
