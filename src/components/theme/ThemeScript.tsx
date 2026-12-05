"use client";

import { THEME_SCRIPT } from "./theme-store";

/**
 * The no-flash theme script for <head>. Executes during HTML parsing on a full load; on the
 * client it renders as inert text/plain so React does not warn about a script tag.
 */
export function ThemeScript() {
  return (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }}
    />
  );
}
