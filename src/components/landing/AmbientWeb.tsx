"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useTheme } from "@/components/theme/useTheme";
import { StaticWeb } from "./StaticWeb";
import { readPalette, type AmbientLayer } from "./ambient-data";

// The 3D library touches `window` at import, so it only ever loads in the browser.
const AmbientWebCanvas = dynamic(() => import("./AmbientWebCanvas"), { ssr: false, loading: () => null });

function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

let webglCache: boolean | null = null;
function hasWebGL(): boolean {
  if (webglCache !== null) return webglCache;
  try {
    const c = document.createElement("canvas");
    webglCache = !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    webglCache = false;
  }
  return webglCache;
}
const noop = () => () => {};

const HIGHLIGHT_EVENT = "weft:ambient-highlight";
/** Lets other landing sections recolour the hero web (hover on a layer chip). */
export function setAmbientHighlight(layer: AmbientLayer | null) {
  window.dispatchEvent(new CustomEvent(HIGHLIGHT_EVENT, { detail: layer }));
}

/**
 * Ambient hero web. Live 3D when WebGL works and motion is allowed, otherwise the
 * static constellation. Rendering pauses when the hero is off-screen or the tab is hidden.
 */
export function AmbientWeb({ className, bgVar = "--panel" }: { className?: string; /** CSS variable the canvas paints as its background. */ bgVar?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const { resolved } = useTheme();
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  const small = useMediaQuery("(max-width: 767px)");
  const webgl = useSyncExternalStore(noop, hasWebGL, () => false);
  const hidden = useSyncExternalStore(
    (cb) => {
      document.addEventListener("visibilitychange", cb);
      return () => document.removeEventListener("visibilitychange", cb);
    },
    () => document.hidden,
    () => false,
  );
  const [onScreen, setOnScreen] = useState(true);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [highlight, setHighlight] = useState<AmbientLayer | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting), { threshold: 0.05 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const on = (e: Event) => setHighlight((e as CustomEvent<AmbientLayer | null>).detail ?? null);
    const lost = () => setFailed(true);
    window.addEventListener(HIGHLIGHT_EVENT, on);
    const el = ref.current;
    el?.addEventListener("webglcontextlost", lost, true);
    return () => {
      window.removeEventListener(HIGHLIGHT_EVENT, on);
      el?.removeEventListener("webglcontextlost", lost, true);
    };
  }, []);

  const live = webgl && !reduced && !failed;
  // Re-read the CSS variables whenever the theme flips; the canvas recolours in place.
  const palette = useMemo(() => (live ? readPalette(bgVar) : null), [live, bgVar, resolved]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div ref={ref} className={className} data-ambient={live ? "live" : "static"}>
      <StaticWeb
        className={`absolute inset-0 size-full transition-opacity duration-700 ${live && ready ? "opacity-0" : "opacity-100"}`}
      />
      {live && palette && (
        <div className={`absolute inset-0 transition-opacity duration-1000 ${ready ? "opacity-100" : "opacity-0"}`}>
          <AmbientWebCanvas
            paused={!onScreen || hidden}
            nodeCount={small ? 80 : 150}
            // Bloom through this composer lifts the whole canvas to a washed-out grey on the
            // non-black --panel background, so the landing web stays crisp without it.
            bloom={false}
            palette={palette}
            highlight={highlight}
            onReady={() => setReady(true)}
          />
        </div>
      )}
    </div>
  );
}
