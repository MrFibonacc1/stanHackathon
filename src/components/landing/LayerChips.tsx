"use client";

import { setAmbientHighlight } from "./AmbientWeb";
import type { AmbientLayer } from "./ambient-data";

const LAYERS: { id: AmbientLayer; token: string; name: string; line: string }[] = [
  { id: "linkedin", token: "var(--l-linkedin)", name: "LinkedIn", line: "People you are connected to." },
  { id: "igFollowers", token: "var(--l-ig-followers)", name: "Instagram followers", line: "People who follow you." },
  { id: "igFollowing", token: "var(--l-ig-following)", name: "Instagram following", line: "People you follow." },
  { id: "school", token: "var(--l-school)", name: "Shared school", line: "You studied at the same place." },
  { id: "company", token: "var(--l-company)", name: "Shared company", line: "You have worked at the same place." },
  { id: "field", token: "var(--l-field)", name: "Shared field", line: "You work on the same kind of thing." },
];

/** Six webs, one colour each. Hovering or focusing one re-colours the hero web. */
export function LayerChips() {
  return (
    <ul className="grid grid-cols-1 gap-px overflow-hidden rounded-[12px] border border-border bg-border sm:grid-cols-2 lg:grid-cols-3">
      {LAYERS.map((l) => (
        <li
          key={l.id}
          tabIndex={0}
          onMouseEnter={() => setAmbientHighlight(l.id)}
          onMouseLeave={() => setAmbientHighlight(null)}
          onFocus={() => setAmbientHighlight(l.id)}
          onBlur={() => setAmbientHighlight(null)}
          className="group flex items-start gap-3 bg-surface p-4 transition-colors duration-[160ms] hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:-outline-offset-2"
        >
          <span aria-hidden className="mt-[9px] h-0.5 w-6 shrink-0 rounded-full" style={{ background: l.token }} />
          <span>
            <span className="block text-[15px] font-medium leading-[22px]">{l.name}</span>
            <span className="block text-[13px] leading-[18px] text-muted">{l.line}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
