"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { cn } from "@/components/ui/cn";
import type { ThemeChoice } from "./theme-store";
import { useTheme } from "./useTheme";

const OPTIONS: { id: ThemeChoice; label: string; Icon: typeof Sun }[] = [
  { id: "light", label: "Light", Icon: Sun },
  { id: "dark", label: "Dark", Icon: Moon },
  { id: "system", label: "System", Icon: Monitor },
];

/**
 * Light / dark / system switch. `compact` renders one round button that cycles through the
 * three (for the collapsed sidebar rail and tight top bars).
 */
export function ThemeToggle({ compact = false, className }: { compact?: boolean; className?: string }) {
  const { theme, setTheme } = useTheme();

  if (compact) {
    const i = OPTIONS.findIndex((o) => o.id === theme);
    const cur = OPTIONS[i < 0 ? 2 : i];
    const next = OPTIONS[(OPTIONS.indexOf(cur) + 1) % OPTIONS.length];
    return (
      <button
        type="button"
        onClick={() => setTheme(next.id)}
        aria-label={`Theme: ${cur.label}. Switch to ${next.label}.`}
        title={`Theme: ${cur.label}`}
        className={cn(
          "grid size-9 place-items-center rounded-full text-muted transition-colors duration-[160ms] hover:bg-surface-2 hover:text-text",
          className,
        )}
      >
        <cur.Icon size={18} strokeWidth={1.75} aria-hidden />
      </button>
    );
  }

  return (
    <div
      role="radiogroup"
      aria-label="Theme"
      className={cn("inline-flex h-9 items-center gap-0.5 rounded-full border border-border bg-surface-2 p-0.5", className)}
    >
      {OPTIONS.map(({ id, label, Icon }) => {
        const on = theme === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={label}
            title={label}
            onClick={() => setTheme(id)}
            className={cn(
              "grid h-full w-8 place-items-center rounded-full transition-[background-color,color,box-shadow] duration-[160ms]",
              on ? "bg-surface text-text shadow-sm ring-1 ring-border dark:bg-surface-3 dark:ring-0" : "text-faint hover:text-text",
            )}
          >
            <Icon size={15} strokeWidth={1.75} aria-hidden />
          </button>
        );
      })}
    </div>
  );
}
