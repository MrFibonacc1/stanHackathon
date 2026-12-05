"use client";

import { useSyncExternalStore } from "react";

/**
 * The last "view as" persona in this tab (sessionStorage), so the pick survives links that
 * do not carry ?viewer=. The URL still wins when it has one.
 */
const KEY = "weft:viewer";
const CHANGED = "weft:viewer-remembered";

export function rememberViewer(id: string | null | undefined): void {
  const next = id?.trim().toLowerCase();
  if (!next) return;
  try {
    if (window.sessionStorage.getItem(KEY) === next) return;
    window.sessionStorage.setItem(KEY, next);
  } catch {
    return;
  }
  window.dispatchEvent(new Event(CHANGED));
}

export function rememberedViewer(): string | null {
  try {
    return window.sessionStorage.getItem(KEY) || null;
  } catch {
    return null;
  }
}

const subscribe = (cb: () => void) => {
  window.addEventListener(CHANGED, cb);
  return () => window.removeEventListener(CHANGED, cb);
};

/** The remembered persona; null on the server and the first paint. */
export function useRememberedViewer(): string | null {
  return useSyncExternalStore(subscribe, rememberedViewer, () => null);
}
