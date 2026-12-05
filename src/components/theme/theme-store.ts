export type ThemeChoice = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

export const THEME_STORAGE_KEY = "weft.theme";
/** Fired on window whenever the theme choice or the resolved theme changes. */
export const THEME_EVENT = "weft:theme";

/** Browser chrome colour per resolved theme (matches --bg). */
export const THEME_COLORS: Record<ResolvedTheme, string> = { light: "#FFFFFF", dark: "#161616" };

/**
 * Runs in <head> before first paint: sets <html data-theme>, keeps it in step with the
 * system theme while the choice is "system", and points the theme-color meta at it.
 * Also restores the collapsed sidebar rail (localStorage "weft.sidebar") so the shell never jumps.
 * Kept dependency-free and tiny; it is inlined as a string.
 */
export const THEME_SCRIPT = `(function(){try{var k=${JSON.stringify(THEME_STORAGE_KEY)},d=document.documentElement,m=window.matchMedia("(prefers-color-scheme: dark)"),c=${JSON.stringify(THEME_COLORS)};function a(){var t=null;try{t=localStorage.getItem(k)}catch(e){}var r=t==="light"||t==="dark"?t:m.matches?"dark":"light";if(d.getAttribute("data-theme")!==r)d.setAttribute("data-theme",r);var s=document.querySelectorAll('meta[name="theme-color"]');for(var i=0;i<s.length;i++)s[i].setAttribute("content",c[r]);}a();window.__weftApplyTheme=a;try{if(localStorage.getItem("weft.sidebar")==="collapsed")d.setAttribute("data-sidebar","collapsed")}catch(e){}if(m.addEventListener)m.addEventListener("change",function(){a();window.dispatchEvent(new Event(${JSON.stringify(THEME_EVENT)}))});}catch(e){}})();`;

export function readChoice(): ThemeChoice {
  try {
    const v = window.localStorage.getItem(THEME_STORAGE_KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

export function systemTheme(): ResolvedTheme {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function readResolved(): ResolvedTheme {
  const attr = document.documentElement.getAttribute("data-theme");
  if (attr === "light" || attr === "dark") return attr;
  return systemTheme();
}

/** Writes the choice (or clears it for "system") and applies it to <html> at once. */
export function applyChoice(choice: ThemeChoice) {
  try {
    if (choice === "system") window.localStorage.removeItem(THEME_STORAGE_KEY);
    else window.localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    /* storage unavailable: still apply for this page */
  }
  const resolved: ResolvedTheme = choice === "system" ? systemTheme() : choice;
  const root = document.documentElement;
  // Switch without animating every colour transition on the page.
  root.setAttribute("data-theme-switching", "");
  root.setAttribute("data-theme", resolved);
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", THEME_COLORS[resolved]));
  window.requestAnimationFrame(() => window.requestAnimationFrame(() => root.removeAttribute("data-theme-switching")));
  window.dispatchEvent(new Event(THEME_EVENT));
}

export function subscribeTheme(cb: () => void): () => void {
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const onStorage = (e: StorageEvent) => {
    if (e.key !== THEME_STORAGE_KEY) return;
    const w = window as unknown as { __weftApplyTheme?: () => void };
    w.__weftApplyTheme?.();
    cb();
  };
  window.addEventListener(THEME_EVENT, cb);
  window.addEventListener("storage", onStorage);
  mq.addEventListener("change", cb);
  return () => {
    window.removeEventListener(THEME_EVENT, cb);
    window.removeEventListener("storage", onStorage);
    mq.removeEventListener("change", cb);
  };
}
