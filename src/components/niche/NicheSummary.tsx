"use client";

import { ArrowRight, Target } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, type NicheProfile } from "@/lib/api-client";
import type { PersonId } from "@/lib/types";
import { Chip } from "@/components/ui/Chip";
import { Spinner } from "@/components/ui/Spinner";
import { cn } from "@/components/ui/cn";
import { nicheColor } from "./NicheResult";
import { FORMAT_LABELS, categoryLabel, pct } from "./parse";
import { NICHE_OFF, isOff } from "./shared";

type State = { key: string; s: "ready"; profile: NicheProfile } | { key: string; s: "none" | "off" | "error" };

const nicheHref = (viewerId: PersonId) => `/niche?viewer=${encodeURIComponent(viewerId)}`;

/**
 * A short read of someone's niche: main niche, share, summary and formats, with a link to /niche.
 * Used in the explorer's Niche tab and in Ask Stan answers about "my niche".
 */
export function NicheSummary({ viewerId, className }: { viewerId: PersonId | null; className?: string }) {
  const [state, setState] = useState<State | null>(null);
  useEffect(() => {
    if (!viewerId) return;
    let off = false;
    api
      .nicheProfile(viewerId)
      .then((p) => !off && setState(p ? { key: viewerId, s: "ready", profile: p } : { key: viewerId, s: "none" }))
      .catch((e) => !off && setState({ key: viewerId, s: isOff(e) ? "off" : "error" }));
    return () => {
      off = true;
    };
  }, [viewerId]);

  const box = cn("rounded-lg border border-border bg-surface p-4 text-left", className);
  const cur = state && state.key === viewerId ? state : null;

  if (!viewerId || !cur) {
    return (
      <div className={cn(box, "flex items-center gap-2 text-[13px] text-muted")}>
        <Spinner size={14} label="Loading niche" /> Loading your niche
      </div>
    );
  }

  if (cur.s !== "ready") {
    return (
      <div className={box}>
        <p className="flex items-center gap-2 text-[14px] font-semibold text-text">
          <Target size={16} strokeWidth={1.75} aria-hidden /> {cur.s === "error" ? "Could not load your niche" : "No niche yet"}
        </p>
        <p className="mt-1 text-[13px] leading-[19px] text-muted">
          {cur.s === "off" ? NICHE_OFF : "Share a few posts and we will read what your content is about."}
        </p>
        <Link href={nicheHref(viewerId)} className="mt-3 inline-flex items-center gap-1 text-[13px] font-medium text-accent hover:underline">
          Analyse your posts <ArrowRight size={14} aria-hidden />
        </Link>
      </div>
    );
  }

  const p = cur.profile;
  const main = p.main;
  const label = main.label || categoryLabel(main.niche);
  const sub = main.subNiche?.trim();
  return (
    <div className={box}>
      <p className="label-caps">Your niche</p>
      <div className="mt-1.5 flex items-baseline justify-between gap-3">
        <p className="min-w-0 text-[16px] font-semibold leading-[22px] text-text">
          {label}
          {sub && sub.toLowerCase() !== label.toLowerCase() && <span className="font-normal text-muted"> · {sub}</span>}
        </p>
        <span className="num shrink-0 text-[15px] font-semibold text-text">{pct(main.share)}</span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
        <div className="h-full rounded-full" style={{ width: pct(main.share), background: nicheColor(main.niche) }} />
      </div>
      {p.summary && <p className="mt-3 text-[13px] leading-[19px] text-muted">{p.summary}</p>}
      {p.formats.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {p.formats.slice(0, 3).map((f) => (
            <Chip key={f.format} className="h-7 px-2.5 text-[12px]">
              {FORMAT_LABELS[f.format] ?? f.format} <span className="num text-muted">{pct(f.share)}</span>
            </Chip>
          ))}
        </div>
      )}
      <Link href={nicheHref(viewerId)} className="mt-3 inline-flex items-center gap-1 text-[13px] font-medium text-accent hover:underline">
        Open full niche page <ArrowRight size={14} aria-hidden />
      </Link>
    </div>
  );
}
