'use client';

import { useSyncExternalStore } from 'react';
import { DARK_PALETTE, readPalette, type ThemePalette } from './palette';

// One shared snapshot for every canvas on the page, refreshed when <html data-theme> (or the OS
// theme, for "system") changes. Re-reading never touches the graph: only colours change.
let snapshot: ThemePalette | null = null;
const listeners = new Set<() => void>();
let teardown: (() => void) | null = null;

function refresh() {
  snapshot = readPalette();
  for (const l of listeners) l();
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  if (!teardown) {
    const root = document.documentElement;
    const mo = new MutationObserver(refresh);
    mo.observe(root, { attributes: true, attributeFilter: ['data-theme', 'class', 'style'] });
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    // Let the theme script update the attribute first, then read.
    const onMq = () => requestAnimationFrame(refresh);
    mq.addEventListener('change', onMq);
    teardown = () => {
      mo.disconnect();
      mq.removeEventListener('change', onMq);
    };
  }
  return () => {
    listeners.delete(cb);
    if (listeners.size === 0 && teardown) {
      teardown();
      teardown = null;
    }
  };
}

function getSnapshot(): ThemePalette {
  if (!snapshot) snapshot = readPalette();
  return snapshot;
}
const getServerSnapshot = () => DARK_PALETTE;

/** The theme's colours as hexes, for three.js. Updates in place when the theme switches. */
export function useThemePalette(): ThemePalette {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
