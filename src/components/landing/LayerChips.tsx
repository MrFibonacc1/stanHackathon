"use client";

import { setAmbientHighlight } from "./AmbientWeb";
import type { AmbientLayer } from "./ambient-data";

const LAYERS: { id: AmbientLayer; token: string; name: string }[] = [
  { id: "linkedin", token: "var(--l-linkedin)", name: "LinkedIn" },
  { id: "igFollowers", token: "var(--l-ig-followers)", name: "Followers" },
  { id: "igFollowing", token: "var(--l-ig-following)", name: "Following" },
  { id: "school", token: "var(--l-school)", name: "School" },
  { id: "company", token: "var(--l-company)", name: "Company" },
  { id: "field", token: "var(--l-field)", name: "Field" },
];

/** Legend for the hero web. Hovering or focusing a web recolours every thread in it. */
export function LayerChips({ className }: { className?: string }) {
  return (
    <ul aria-label="Six webs, one colour each" className={className}>
      {LAYERS.map((l) => (
        <li key={l.id}>
          <button
            type="button"
            onMouseEnter={() => setAmbientHighlight(l.id)}
            onMouseLeave={() => setAmbientHighlight(null)}
            onFocus={() => setAmbientHighlight(l.id)}
            onBlur={() => setAmbientHighlight(null)}
            className="inline-flex h-7 items-center gap-1.5 rounded-pill border border-border bg-overlay px-2.5 text-[12px] font-medium text-text backdrop-blur-md transition-colors duration-[160ms] hover:border-border-strong"
          >
            <span aria-hidden className="size-1.5 rounded-full" style={{ background: l.token }} />
            {l.name}
          </button>
        </li>
      ))}
    </ul>
  );
}
