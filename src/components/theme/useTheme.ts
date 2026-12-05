"use client";

import { useCallback, useSyncExternalStore } from "react";
import { applyChoice, readChoice, readResolved, subscribeTheme, type ResolvedTheme, type ThemeChoice } from "./theme-store";

export interface ThemeState {
  /** What the person picked. "system" follows the OS. */
  theme: ThemeChoice;
  /** What is on screen now. Updates when the system theme changes. */
  resolved: ResolvedTheme;
  setTheme: (theme: ThemeChoice) => void;
}

export function useTheme(): ThemeState {
  const theme = useSyncExternalStore<ThemeChoice>(subscribeTheme, readChoice, () => "system");
  const resolved = useSyncExternalStore<ResolvedTheme>(subscribeTheme, readResolved, () => "light");
  const setTheme = useCallback((t: ThemeChoice) => applyChoice(t), []);
  return { theme, resolved, setTheme };
}
