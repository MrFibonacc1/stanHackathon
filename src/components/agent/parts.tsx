"use client";

import { Check, ChevronDown, ChevronRight, Handshake, PenLine, Route, Waypoints } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api, type AgentPerson } from "@/lib/api-client";
import type { PersonId } from "@/lib/types";
import { Avatar, Badge, Spinner, buttonClass, cn } from "@/components/ui";
import { AlertIcon } from "@/components/ui/icons";
import { Modal } from "@/components/campaigns/Modal";
import { CopyButton, fieldClass } from "@/components/campaigns/bits";
import { CreditBadge } from "@/components/credit/CreditBadge";
import { ArchetypePill } from "@/components/personality/Personality";
import { AskIntroDialog } from "@/components/intros/AskIntroDialog";
import { VouchedBy } from "@/components/intros/Vouches";
import { IntroStateLink } from "@/components/intros/IntroState";
import { useIntroWith } from "@/components/intros/useOutgoingIntros";
import { firstName as shownFirst } from "@/components/intros/shared";

export interface ToolStep {
  id: string;
  name: string;
  label: string;
  status: "running" | "done";
  summary?: string;
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;
const roleLine = (p: { position?: string; company?: string }) => [p.position, p.company].filter(Boolean).join(" · ");

/** Live checklist of the agent's tool calls. Open while working, folds to "Used N tools" after. */
export function ToolSteps({ steps, working }: { steps: ToolStep[]; working: boolean }) {
  const [open, setOpen] = useState(false);
  if (steps.length === 0) return null;
  const busy = working || steps.some((s) => s.status === "running");
  const expanded = busy || open;
  const list = (
    <ul className="mt-1 space-y-1.5" aria-live={busy ? "polite" : undefined}>
      {steps.map((s) => (
        <li key={s.id} className="flex items-start gap-2.5 text-[13px] leading-[18px]">
          <span className="mt-px grid size-[18px] shrink-0 place-items-center">
            {s.status === "running" ? (
              <Spinner size={13} label="Working" />
            ) : (
              <span className="grid size-[16px] place-items-center rounded-full bg-surface-3 text-text">
                <Check size={10} strokeWidth={3} aria-hidden />
              </span>
            )}
          </span>
          <span className="min-w-0">
            <span className={cn(s.status === "running" ? "text-text" : "text-muted")}>{s.label}</span>
            {s.summary && <span className="text-faint"> · {s.summary}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
  if (busy) return <div className="mb-3">{list}</div>;
  return (
    <div className="mb-3">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={expanded}
        className="-ml-1.5 inline-flex h-7 items-center gap-1 rounded-sm px-1.5 text-[13px] text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-text"
      >
        {expanded ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}
        Used {steps.length} {steps.length === 1 ? "tool" : "tools"}
      </button>
      {expanded && <div className="pl-1">{list}</div>}
    </div>
  );
}

function hopLabel(hop: number | null) {
  if (hop === null) return "Shared background";
  if (hop <= 1) return "Friend";
  return `${hop} steps`;
}

/** You → via → person, drawn small. Uses the engine path when it has one. */
function Chain({ item }: { item: AgentPerson }) {
  const fromPath = item.path?.found && item.path.people.length >= 2 ? item.path.people : null;
  // A shared-school or shared-company path is one hop with nobody in between; the friend named in `via` is still the way in.
  const pathMiddle = fromPath ? fromPath.slice(1, -1) : [];
  const middle = pathMiddle.length ? pathMiddle : item.via && item.via.id !== item.person.id ? [item.via] : [];
  if (item.hop === null) return null;
  const nodes = [{ id: "you", name: "You", you: true }, ...middle.map((p) => ({ id: p.id, name: p.name, you: false })), { id: item.person.id, name: item.person.name, you: false }];
  return (
    <ol className="flex min-w-0 flex-wrap items-center gap-y-1.5 text-[12px] leading-4" aria-label="How you are connected">
      {nodes.map((n, i) => (
        <li key={`${n.id}-${i}`} className="flex min-w-0 items-center">
          {i > 0 && <span aria-hidden className="mx-1.5 h-px w-3 shrink-0 bg-accent sm:w-4" />}
          <span className={cn("flex min-w-0 items-center gap-1.5 rounded-pill py-0.5 pl-0.5 pr-2", n.you ? "bg-accent-soft text-accent" : "bg-surface-2 text-text")}>
            <Avatar name={n.you ? "You" : n.name} size={18} you={n.you} className={n.you ? "ring-0" : undefined} />
            <span className="max-w-[9rem] truncate font-medium">{n.you ? "You" : i === nodes.length - 1 ? n.name : firstName(n.name)}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

export function PersonCard({
  item,
  viewerId,
  onShowInWeb,
  onDraft,
}: {
  item: AgentPerson;
  viewerId: PersonId | null;
  onShowInWeb?: (personId: PersonId) => void;
  onDraft: (item: AgentPerson) => void;
}) {
  const p = item.person;
  const role = roleLine(p);
  const href = viewerId ? `/explore?viewer=${encodeURIComponent(viewerId)}&focus=${encodeURIComponent(p.id)}` : `/explore?focus=${encodeURIComponent(p.id)}`;
  const action = buttonClass("secondary", "sm", "h-8 gap-1.5 px-3 [&_svg]:text-muted");
  const [asking, setAsking] = useState(false);
  // A real request goes through the best mutual connection; without one it goes straight to them.
  const via = item.via && item.hop !== null && item.hop >= 2 && item.via.id !== p.id ? item.via : null;
  // A friend (1st degree) needs no intro: message them directly instead.
  const direct = item.hop === 1;
  const canAsk = !!viewerId && viewerId !== p.id && item.hop !== null && item.hop >= 2;
  const introState = useIntroWith(canAsk ? viewerId : null, p.id);
  return (
    <article className="rounded-lg border border-border bg-surface p-4 shadow-sm">
      <div className="flex items-start gap-3">
        <Avatar name={p.name} person={p} size={40} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h3 className="min-w-0 truncate pt-0.5 text-[15px] font-semibold leading-5 tracking-[-0.01em]">{p.name}</h3>
            <Badge tone={item.hop === null ? "outline" : item.hop <= 1 ? "accent" : "neutral"} mono className="h-[22px] shrink-0 px-2 text-[11px]">
              {hopLabel(item.hop)}
            </Badge>
          </div>
          {role && <p className="truncate text-[13px] leading-[18px] text-muted">{role}</p>}
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 empty:hidden">
            {p.isUploader && <CreditBadge subject={p.id} viewer={viewerId} />}
            <ArchetypePill person={p.id} />
          </div>
        </div>
      </div>
      <div className="mt-3">
        <Chain item={item} />
      </div>
      {item.why && <p className="mt-3 text-[14px] leading-[21px] text-text/90">{item.why}</p>}
      {p.isUploader && <VouchedBy person={p.id} personName={p.name} viewerId={viewerId} canVouch={item.hop === 1} className="mt-2.5" />}
      <div className="mt-3.5 flex flex-wrap gap-2">
        {canAsk && viewerId && (introState ? (
          <IntroStateLink state={introState} viewerId={viewerId} size="sm" />
        ) : (
          <button type="button" className={buttonClass("primary", "sm", "h-8 gap-1.5 px-3")} onClick={() => setAsking(true)}>
            <Handshake size={14} aria-hidden /> {via ? `Ask ${shownFirst(via.name)} for an intro` : "Ask for an intro"}
          </button>
        ))}
        {onShowInWeb ? (
          <button type="button" className={action} onClick={() => onShowInWeb(p.id)}>
            <Waypoints size={14} aria-hidden /> Show in web
          </button>
        ) : (
          <Link className={action} href={href}>
            <Waypoints size={14} aria-hidden /> Show in web
          </Link>
        )}
        <button type="button" className={direct ? buttonClass("primary", "sm", "h-8 gap-1.5 px-3") : action} onClick={() => onDraft(item)}>
          <PenLine size={14} aria-hidden /> {via ? `Draft a note to ${shownFirst(via.name)}` : direct ? "Message directly" : "Draft a message"}
        </button>
        <Link
          className={action}
          href={`/roadmap?target=${encodeURIComponent(p.id)}${viewerId ? `&viewer=${encodeURIComponent(viewerId)}` : ""}`}
        >
          <Route size={14} aria-hidden /> Plan a way in
        </Link>
      </div>
      {asking && viewerId && <AskIntroDialog viewerId={viewerId} target={p} via={via} onClose={() => setAsking(false)} />}
    </article>
  );
}

type Draft = { state: "loading" } | { state: "error"; message: string } | { state: "ready"; text: string };

/** Fallback when the host gives no `onDraft`: asks /api/draft and lets you edit and copy. */
export function DraftDialog({ item, viewerId, onClose }: { item: AgentPerson; viewerId: PersonId; onClose: () => void }) {
  const via = item.hop !== null && item.hop >= 2 ? item.via : undefined;
  const target = item.person;
  const [draft, setDraft] = useState<Draft>({ state: "loading" });
  const [text, setText] = useState("");
  const [attempt, setAttempt] = useState(0);
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    let alive = true;
    api
      .draft({ viewer: viewerId, target: target.id, introducer: via?.id, kind: via ? "intro_request" : "direct" })
      .then((r) => {
        if (!alive) return;
        setDraft({ state: "ready", text: r.text });
        setText(r.text);
      })
      .catch((err: unknown) => {
        if (alive) setDraft({ state: "error", message: err instanceof Error ? err.message : "Could not write the message." });
      });
    return () => {
      alive = false;
    };
  }, [viewerId, target.id, via, attempt]);

  const to = via ?? target;
  return (
    <Modal
      title={via ? <>Ask {shownFirst(via.name)} for an intro</> : <>Say hello to {shownFirst(target.name)}</>}
      subtitle="Edit it, copy it, and send it wherever you already talk. Stan Campaigns never sends messages for you."
      onClose={onClose}
      wide
      footer={
        draft.state === "ready" ? (
          <CopyButton text={text} label="Copy message" onFallback={() => area.current?.select()} />
        ) : draft.state === "error" ? (
          <button
            type="button"
            className={buttonClass("secondary")}
            onClick={() => {
              setDraft({ state: "loading" });
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </button>
        ) : undefined
      }
    >
      <div className="flex items-center gap-3 rounded-md bg-surface-2 px-3.5 py-3">
        <Avatar name={to.name} person={to} size={32} />
        <div className="min-w-0 text-[13px] leading-[18px]">
          <div className="truncate font-medium text-text">To {to.name}</div>
          <div className="truncate text-muted">{via ? `Your friend who knows ${target.name}` : roleLine(target) || "Direct message"}</div>
        </div>
      </div>
      {draft.state === "loading" && (
        <p className="mt-6 flex items-center gap-2 text-[14px] text-muted">
          <Spinner size={14} /> Writing the message
        </p>
      )}
      {draft.state === "error" && (
        <p role="alert" className="mt-6 flex items-start gap-2 text-[14px] text-danger">
          <AlertIcon className="mt-[3px] shrink-0" />
          {draft.message}
        </p>
      )}
      {draft.state === "ready" && (
        <>
          <label htmlFor="agent-draft" className="mt-5 block text-[13px] font-medium leading-[18px]">
            Your message
          </label>
          <textarea id="agent-draft" ref={area} value={text} onChange={(e) => setText(e.target.value)} rows={11} className={`${fieldClass} mt-1.5 resize-y`} />
        </>
      )}
    </Modal>
  );
}
