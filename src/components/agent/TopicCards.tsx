"use client";

import { ArrowRight, Compass } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, type GapAnalysis } from "@/lib/api-client";
import type { PersonId } from "@/lib/types";
import { Spinner } from "@/components/ui/Spinner";
import { NicheSummary } from "@/components/niche/NicheSummary";

export type Topic = "gaps" | "niche";

const GAPS_RE = /\b(gaps?|thin|missing|weak(?:est|er)?|blind ?spots?)\b/i;
const NICHE_RE = /\b(niche|known for|my content|my posts|what (?:do|should) i post)\b/i;

/** Which rich cards a question asks for (simple keyword match on the user's words). */
export function detectTopics(text: string): Topic[] {
  const out: Topic[] = [];
  if (GAPS_RE.test(text)) out.push("gaps");
  if (NICHE_RE.test(text)) out.push("niche");
  return out;
}

export function TopicCard({ topic, viewerId }: { topic: Topic; viewerId: PersonId | null }) {
  return topic === "gaps" ? <GapsCard viewerId={viewerId} /> : <NicheSummary viewerId={viewerId} />;
}

const KIND_LABEL = { strength: "Strength", gap: "Gap", action: "Next step" } as const;

/** Top 3 thin fields and the main insights, from the same data as the explorer's Gaps tab. */
export function GapsCard({ viewerId }: { viewerId: PersonId | null }) {
  const [state, setState] = useState<{ key: string; data: GapAnalysis | null } | null>(null);
  useEffect(() => {
    if (!viewerId) return;
    let off = false;
    api
      .gaps(viewerId)
      .then((data) => !off && setState({ key: viewerId, data }))
      .catch(() => !off && setState({ key: viewerId, data: null }));
    return () => {
      off = true;
    };
  }, [viewerId]);

  const box = "rounded-lg border border-border bg-surface p-4 text-left";
  const cur = state && state.key === viewerId ? state : null;
  if (!viewerId || !cur) {
    return (
      <div className={`${box} flex items-center gap-2 text-[13px] text-muted`}>
        <Spinner size={14} label="Loading gaps" /> Loading your gaps
      </div>
    );
  }
  if (!cur.data) return <div className={`${box} text-[13px] text-muted`}>Could not load your gaps. Try again later.</div>;

  const thin = (cur.data.fields ?? [])
    .filter((f) => f.status !== "strong")
    .sort((a, b) => (a.direct ?? 0) - (b.direct ?? 0) || (a.share ?? 0) - (b.share ?? 0))
    .slice(0, 3);
  const insights = [...(cur.data.insights ?? [])]
    .sort((a, b) => (a.kind === "strength" ? 1 : 0) - (b.kind === "strength" ? 1 : 0))
    .slice(0, 2);
  const href = `/explore?mode=gaps&viewer=${encodeURIComponent(viewerId)}`;

  return (
    <div className={box}>
      <p className="label-caps flex items-center gap-1.5">
        <Compass size={13} strokeWidth={1.75} aria-hidden /> Your gaps
      </p>
      {thin.length === 0 ? (
        <p className="mt-2 text-[13px] text-muted">No thin fields. Your web covers every field well.</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-1.5">
          {thin.map((f) => (
            <li key={f.field} className="flex items-center justify-between gap-3 text-[14px]">
              <span className="min-w-0 truncate text-text">{f.label}</span>
              <span className="flex shrink-0 items-center gap-2">
                <span className="num text-[12px] text-muted">{f.direct ?? 0} direct · {f.secondDegree ?? 0} 2nd</span>
                <span className={`rounded-pill px-2 py-0.5 text-[11px] font-medium ${f.status === "missing" ? "bg-danger/10 text-danger" : "bg-surface-2 text-muted"}`}>
                  {f.status}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {insights.length > 0 && (
        <ul className="mt-3 flex flex-col gap-2 border-t border-border pt-3">
          {insights.map((ins, i) => (
            <li key={i} className="text-[13px] leading-[19px]">
              <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-faint">{KIND_LABEL[ins.kind] ?? "Note"}</span>
              <p className="font-medium text-text">{ins.title}</p>
              <p className="text-muted">{ins.body}</p>
            </li>
          ))}
        </ul>
      )}
      <Link href={href} className="mt-3 inline-flex items-center gap-1 text-[13px] font-medium text-accent hover:underline">
        See gaps in your web <ArrowRight size={14} aria-hidden />
      </Link>
    </div>
  );
}
