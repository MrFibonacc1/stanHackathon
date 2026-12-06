"use client";

import { ArrowUp, Building2, Compass, Gamepad2, HeartHandshake, Palette, RotateCw, Sparkles, Square, Target, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { AGENT_MAX_CHARS, AGENT_MAX_MESSAGES, api, type AgentChatMessage, type AgentEvent, type AgentPerson, type AgentRequest } from "@/lib/api-client";
import type { PersonId } from "@/lib/types";
import { Badge, PillButton, Spinner, buttonClass, cn } from "@/components/ui";
import { AlertIcon } from "@/components/ui/icons";
import { Markdown } from "./Markdown";
import { mockAgentStream } from "./mock";
import { DraftDialog, PersonCard, ToolSteps, type ToolStep } from "./parts";
import { TopicCard, detectTopics, type Topic } from "./TopicCards";
import { useAgentViewer } from "./useAgentViewer";

/**
 * "Ask Stan": chat with an agent that searches the whole web of people, finds the path and the
 * best introducer, and says how to connect.
 *
 * Props
 * - `variant`  'page' (default): full-height column, max 760px, for /ask.
 *              'panel': compact, fills its parent's height; for a side panel (e.g. the explorer).
 * - `viewerId` optional: whose web to search. Omit to follow the app (sidebar switcher event,
 *              ?viewer=, saved identity, then the first uploader). The chat resets when it changes.
 * - `onShowInWeb(personId)` optional: called by a person card's "Show in web". Omit to link to
 *              /explore?viewer=…&focus=….
 * - `onDraft(person, via?)` optional: called by "Draft"; `via` is the introducer when the person is
 *              2+ steps away. Omit to open the built-in draft dialog (api.draft, edit, copy).
 * - `className` optional: extra classes on the root.
 *
 * Dev only: `?mock=1` in the URL plays a scripted answer instead of calling /api/agent.
 */
export interface AgentChatProps {
  variant?: "page" | "panel";
  viewerId?: PersonId | null;
  onShowInWeb?: (personId: PersonId) => void;
  onDraft?: (person: AgentPerson["person"], via?: AgentPerson["via"]) => void;
  className?: string;
}

type UserTurn = { id: string; role: "user"; content: string };
type AssistantTurn = {
  id: string;
  role: "assistant";
  status: "streaming" | "done" | "error" | "stopped";
  /** Everything said, for the request history (done.reply once finished). */
  text: string;
  /** Text and tool calls in the order they streamed: AI mode interleaves them. */
  parts: Part[];
  people: AgentPerson[];
  suggestions: string[];
  source?: "ai" | "basic";
  error?: string;
  /** Rich cards for this answer, when the question was about gaps or the niche. */
  topics: Topic[];
};
type Turn = UserTurn | AssistantTurn;
type Part = { kind: "text"; text: string } | { kind: "tools"; steps: ToolStep[] };

/** Basic mode ends its reply with a key hint; the badge says that already. */
const BASIC_NOTE = /\s*\(Basic mode:[^)]*\)\s*$/;

const settleParts = (parts: Part[]): Part[] =>
  parts.map((p) => (p.kind === "tools" ? { ...p, steps: p.steps.map((s) => (s.status === "running" ? { ...s, status: "done" as const } : s)) } : p));

function addTool(parts: Part[], step: ToolStep): Part[] {
  let found = false;
  const next = parts.map((p) => {
    if (p.kind !== "tools" || !p.steps.some((s) => s.id === step.id)) return p;
    found = true;
    return { ...p, steps: p.steps.map((s) => (s.id === step.id ? { ...s, ...step, summary: step.summary ?? s.summary } : s)) };
  });
  if (found) return next;
  const lastPart = parts[parts.length - 1];
  if (lastPart?.kind === "tools") return [...parts.slice(0, -1), { ...lastPart, steps: [...lastPart.steps, step] }];
  return [...parts, { kind: "tools", steps: [step] }];
}

function addText(parts: Part[], text: string): Part[] {
  const lastPart = parts[parts.length - 1];
  if (lastPart?.kind === "text") return [...parts.slice(0, -1), { kind: "text", text: lastPart.text + text }];
  return [...parts, { kind: "text", text }];
}

const STARTERS: { label: string; Icon: LucideIcon }[] = [
  { label: "A designer who works in fintech", Icon: Palette },
  { label: "Someone at Shopify", Icon: Building2 },
  { label: "Creators who make game videos", Icon: Gamepad2 },
  { label: "Who should I reconnect with?", Icon: HeartHandshake },
  { label: "What are my gaps?", Icon: Compass },
  { label: "What's my niche?", Icon: Target },
];

const noSubscribe = () => () => {};
/** Dev only: true when the URL has ?mock=1. False on the server, so hydration matches. */
function useMockFlag() {
  return useSyncExternalStore(
    noSubscribe,
    () => process.env.NODE_ENV !== "production" && new URLSearchParams(window.location.search).get("mock") === "1",
    () => false,
  );
}

/** The request history: the last AGENT_MAX_MESSAGES turns that carry text, starting with a user turn. */
function toMessages(turns: Turn[], next: string): AgentChatMessage[] {
  const all: AgentChatMessage[] = [];
  for (const t of turns) {
    if (t.role === "user") all.push({ role: "user", content: t.content });
    else if ((t.status === "done" || t.status === "stopped") && t.text.trim()) all.push({ role: "assistant", content: t.text });
  }
  all.push({ role: "user", content: next });
  const out = all.slice(-AGENT_MAX_MESSAGES);
  while (out.length > 1 && out[0].role !== "user") out.shift();
  return out;
}

function friendlyError(message: string | undefined): string {
  if (!message) return "Something went wrong. Try again.";
  if (/\(404\)/.test(message)) return "Ask Stan is not available on this server yet.";
  if (/failed to fetch|network/i.test(message)) return "Could not reach Stan Campaigns. Check your connection and try again.";
  return message;
}

export function AgentChat({ variant = "page", viewerId: explicitViewer, onShowInWeb, onDraft, className }: AgentChatProps) {
  const panel = variant === "panel";
  const viewer = useAgentViewer(explicitViewer);
  const viewerId = viewer.viewerId;

  const [chat, setChat] = useState<{ viewer: PersonId | null; turns: Turn[] }>({ viewer: null, turns: [] });
  const [input, setInput] = useState("");
  const [draftFor, setDraftFor] = useState<AgentPerson | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const seqRef = useRef(0);
  const idRef = useRef(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const stickRef = useRef(true);
  const mockFlag = useMockFlag();

  // A different viewer is a different conversation: drop it and cancel any answer in flight.
  const turns = useMemo(() => (chat.viewer === viewerId ? chat.turns : []), [chat, viewerId]);
  useEffect(() => {
    seqRef.current++;
    abortRef.current?.abort();
    abortRef.current = null;
  }, [viewerId]);
  useEffect(() => () => abortRef.current?.abort(), []);

  const last = turns[turns.length - 1];
  const streaming = last?.role === "assistant" && last.status === "streaming";

  const send = useCallback(
    async (raw: string, base?: Turn[]) => {
      const content = raw.trim().slice(0, AGENT_MAX_CHARS);
      if (!content || !viewerId || streaming) return;
      const prior = base ?? turns;
      const messages = toMessages(prior, content);
      const uid = `u${++idRef.current}`;
      const aid = `a${++idRef.current}`;
      const fresh: AssistantTurn = { id: aid, role: "assistant", status: "streaming", text: "", parts: [], people: [], suggestions: [], topics: detectTopics(content) };
      setChat({ viewer: viewerId, turns: [...prior, { id: uid, role: "user", content }, fresh] });
      setInput("");
      stickRef.current = true;

      const ctrl = new AbortController();
      abortRef.current = ctrl;
      const token = ++seqRef.current;
      const patch = (f: (t: AssistantTurn) => AssistantTurn) => {
        if (seqRef.current !== token) return;
        setChat((c) => ({ ...c, turns: c.turns.map((t) => (t.id === aid && t.role === "assistant" ? f(t) : t)) }));
      };
      let ended = false;
      const onEvent = (e: AgentEvent) => {
        if (e.type === "tool") {
          patch((t) => {
            const step: ToolStep = { id: e.id, name: e.name, label: e.label, status: e.status, summary: e.summary };
            return { ...t, parts: addTool(t.parts, step) };
          });
        } else if (e.type === "delta") {
          patch((t) => ({ ...t, text: t.text + e.text, parts: addText(t.parts, e.text) }));
        } else if (e.type === "done") {
          ended = true;
          patch((t) => ({
            ...t,
            status: "done",
            text: e.reply?.trim() ? e.reply : t.text,
            // The reply is the streamed text; only show it when nothing streamed.
            parts: settleParts(t.text.trim() || !e.reply?.trim() ? t.parts : addText(t.parts, e.reply)),
            // One card per person: a person found by two tools would otherwise repeat (and clash as a React key).
            people: (e.people ?? []).filter((p, i, all) => all.findIndex((q) => q.person.id === p.person.id) === i),
            suggestions: e.suggestions ?? [],
            source: e.source,
          }));
        } else if (e.type === "error") {
          ended = true;
          patch((t) => ({ ...t, status: "error", error: friendlyError(e.message), parts: settleParts(t.parts) }));
        }
      };

      const request: AgentRequest = { viewer: viewerId, messages };
      try {
        await (mockFlag ? mockAgentStream : api.agentStream)(request, onEvent, ctrl.signal);
        if (!ended) patch((t) => ({ ...t, status: "error", error: "The answer stopped early. Try again.", parts: settleParts(t.parts) }));
      } catch (err) {
        if (ctrl.signal.aborted) patch((t) => ({ ...t, status: "stopped", parts: settleParts(t.parts) }));
        else patch((t) => ({ ...t, status: "error", error: friendlyError(err instanceof Error ? err.message : undefined), parts: settleParts(t.parts) }));
      } finally {
        if (abortRef.current === ctrl) abortRef.current = null;
      }
    },
    [viewerId, streaming, turns, mockFlag],
  );

  // /ask?q=… (from Momo): ask it once, as soon as the viewer is known.
  const askedRef = useRef(false);
  useEffect(() => {
    if (askedRef.current || !viewerId || panel) return;
    const q = new URLSearchParams(window.location.search).get('q')?.trim();
    if (!q) return;
    askedRef.current = true;
    void Promise.resolve().then(() => send(q));
  }, [viewerId, panel, send]);

  const stop = () => abortRef.current?.abort();

  const retry = (aid: string) => {
    const i = turns.findIndex((t) => t.id === aid);
    const user = turns[i - 1];
    if (i < 1 || user?.role !== "user") return;
    void send(user.content, turns.slice(0, i - 1));
  };

  const submit = () => {
    if (streaming) return;
    void send(input);
    inputRef.current?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  // Grow the field with its text, up to a cap.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, panel ? 140 : 200)}px`;
  }, [input, panel]);

  // Follow the answer while it streams, unless the reader scrolled up.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el && stickRef.current) el.scrollTop = el.scrollHeight;
  }, [turns]);
  const onScroll = () => {
    const el = scrollRef.current;
    if (el) stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  const draft = (item: AgentPerson) => {
    const via = item.hop !== null && item.hop >= 2 ? item.via : undefined;
    if (onDraft) onDraft(item.person, via);
    else if (viewerId) setDraftFor(item);
  };

  const near = input.length >= AGENT_MAX_CHARS * 0.8;
  const canSend = !!viewerId && input.trim().length > 0 && !streaming;
  const col = panel ? "w-full px-3" : "mx-auto w-full max-w-[760px] px-4 md:px-6";

  return (
    <div className={cn("flex h-full min-h-0 flex-col", className)}>
      <div ref={scrollRef} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {turns.length === 0 ? (
          <div className={cn(col, "flex min-h-full flex-col items-center justify-center text-center", panel ? "py-8" : "py-12")}>
            <span aria-hidden className={cn("grid place-items-center rounded-full border border-border bg-surface text-text shadow-sm", panel ? "mb-4 size-10" : "mb-6 size-12")}>
              <Sparkles size={panel ? 18 : 20} strokeWidth={1.75} />
            </span>
            <h1 className={cn("display text-balance text-text", panel ? "text-[24px] leading-[30px]" : "text-[34px] leading-[40px] md:text-[44px] md:leading-[50px]")}>
              Who do you want to meet?
            </h1>
            <p className={cn("mt-3 max-w-[460px] text-balance text-muted", panel ? "text-[14px] leading-[20px]" : "text-[15px] leading-[23px] md:text-[16px] md:leading-[24px]")}>
              Describe them in your own words. Stan Campaigns searches your web, finds the path, and tells you which friend can introduce you.
            </p>
            <div className={cn("mt-8 flex flex-wrap justify-center gap-2", panel ? "mt-6 flex-col items-stretch" : "max-w-[620px]")}>
              {STARTERS.map(({ label, Icon }) => (
                <PillButton
                  key={label}
                  icon={<Icon size={16} strokeWidth={1.75} aria-hidden />}
                  onClick={() => void send(label)}
                  disabled={!viewerId}
                  className={cn(panel && "justify-start")}
                >
                  {label}
                </PillButton>
              ))}
            </div>
          </div>
        ) : (
          <div className={cn(col, "space-y-7 pb-6", panel ? "pt-4" : "pt-6 md:pt-10")}>
            {turns.map((t, i) =>
              t.role === "user" ? (
                <div key={t.id} className="flex justify-end">
                  <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-[20px] rounded-br-[6px] bg-surface-2 px-4 py-2.5 text-[15px] leading-[22px] text-text">
                    {t.content}
                  </p>
                </div>
              ) : (
                <AssistantMessage
                  key={t.id}
                  turn={t}
                  isLast={i === turns.length - 1}
                  viewerId={viewerId}
                  onShowInWeb={onShowInWeb}
                  onDraft={draft}
                  onRetry={() => retry(t.id)}
                  onSuggest={(s) => void send(s)}
                />
              ),
            )}
          </div>
        )}
      </div>

      {/* composer */}
      <div className={cn(col, "shrink-0", panel ? "pb-3 pt-1" : "pb-4 pt-2 md:pb-6")}>
        {viewer.status === "error" && (
          <p role="alert" className="mb-2 flex items-center gap-2 text-[13px] text-danger">
            <AlertIcon className="shrink-0" /> Could not load your web.
            <button type="button" onClick={viewer.retry} className="font-medium underline underline-offset-2">
              Try again
            </button>
          </p>
        )}
        {viewer.status === "empty" && (
          <p className="mb-2 text-[13px] text-muted">
            No web yet.{" "}
            <Link href="/upload" className="font-medium text-accent hover:underline">
              Add your data
            </Link>{" "}
            to start asking.
          </p>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className={cn(
            "rounded-xl border border-border bg-surface shadow-sm transition-[border-color,box-shadow] duration-[160ms]",
            "hover:border-border-strong focus-within:border-accent focus-within:shadow-[0_0_0_3px_color-mix(in_srgb,var(--accent)_22%,transparent)]",
          )}
        >
          <label htmlFor={panel ? "agent-input-panel" : "agent-input"} className="sr-only">
            Ask Stan
          </label>
          <textarea
            id={panel ? "agent-input-panel" : "agent-input"}
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value.slice(0, AGENT_MAX_CHARS))}
            onKeyDown={onKeyDown}
            rows={1}
            maxLength={AGENT_MAX_CHARS}
            placeholder={panel ? "Ask about anyone in your web" : "Describe who you want to meet"}
            className={cn(
              "block w-full resize-none bg-transparent text-[15px] leading-6 text-text outline-none placeholder:text-faint",
              panel ? "min-h-[48px] px-4 pt-3" : "min-h-[56px] px-5 pt-4",
            )}
          />
          <div className={cn("flex items-center justify-between gap-3", panel ? "px-2.5 pb-2.5" : "px-3 pb-3")}>
            <span className={cn("min-w-0 truncate text-[12px] text-faint", panel ? "pl-1.5" : "pl-2")}>
              {viewer.viewerName ? `Searching ${viewer.viewerName}'s web` : viewer.status === "loading" ? "Loading your web…" : ""}
              {mockFlag && <span className="ml-2 rounded-pill bg-surface-2 px-1.5 py-0.5 text-muted">mock</span>}
            </span>
            <span className="flex shrink-0 items-center gap-2.5">
              {near && (
                <span className={cn("num text-[12px]", input.length >= AGENT_MAX_CHARS ? "text-danger" : "text-faint")} aria-live="polite">
                  {input.length}/{AGENT_MAX_CHARS}
                </span>
              )}
              {streaming ? (
                <button
                  type="button"
                  onClick={stop}
                  aria-label="Stop"
                  title="Stop"
                  className="grid size-9 place-items-center rounded-full bg-primary text-primary-ink transition-opacity duration-150 hover:opacity-85"
                >
                  <Square size={12} fill="currentColor" strokeWidth={0} aria-hidden />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!canSend}
                  aria-label="Send"
                  title="Send (Enter)"
                  className="grid size-9 place-items-center rounded-full bg-primary text-primary-ink transition-[opacity,background-color,color] duration-150 hover:opacity-85 disabled:bg-surface-3 disabled:text-faint"
                >
                  <ArrowUp size={18} strokeWidth={2.25} aria-hidden />
                </button>
              )}
            </span>
          </div>
        </form>
        {!panel && <p className="mt-2.5 hidden text-center sm:block text-[12px] leading-4 text-faint">Stan Campaigns only knows people in your web. Check the path before you ask for an intro.</p>}
      </div>

      {draftFor && viewerId && <DraftDialog item={draftFor} viewerId={viewerId} onClose={() => setDraftFor(null)} />}
    </div>
  );
}

function AssistantMessage({
  turn,
  isLast,
  viewerId,
  onShowInWeb,
  onDraft,
  onRetry,
  onSuggest,
}: {
  turn: AssistantTurn;
  isLast: boolean;
  viewerId: PersonId | null;
  onShowInWeb?: (personId: PersonId) => void;
  onDraft: (item: AgentPerson) => void;
  onRetry: () => void;
  onSuggest: (s: string) => void;
}) {
  const working = turn.status === "streaming";
  const lastPart = turn.parts[turn.parts.length - 1];
  const running = turn.parts.some((p) => p.kind === "tools" && p.steps.some((s) => s.status === "running"));
  const thinking = working && !running && lastPart?.kind !== "text";
  const usedTools = turn.parts.some((p) => p.kind === "tools");
  return (
    <div className="min-w-0" aria-busy={working}>
      {turn.parts.map((p, i) => {
        if (p.kind === "tools") return <ToolSteps key={i} steps={p.steps} working={working && i === turn.parts.length - 1} />;
        const text = turn.source === "basic" ? p.text.replace(BASIC_NOTE, "") : p.text;
        return text.trim() ? <Markdown key={i} text={text} className="mb-3 break-words text-[15px] leading-[24px] text-text last:mb-0" /> : null;
      })}
      {turn.topics.length > 0 && turn.status !== "error" && (
        <div className="mt-3 flex flex-col gap-3">
          {turn.topics.map((tp) => (
            <TopicCard key={tp} topic={tp} viewerId={viewerId} />
          ))}
        </div>
      )}
      {thinking && (
        <p className="flex items-center gap-2 text-[14px] text-muted">
          <Spinner size={14} label="Thinking" /> {usedTools ? "Writing the answer" : "Thinking"}
        </p>
      )}

      {turn.status === "error" && (
        <div role="alert" className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-danger/25 bg-danger/[0.05] px-3.5 py-2.5">
          <span className="flex min-w-0 flex-1 items-start gap-2 text-[14px] leading-5 text-danger">
            <AlertIcon className="mt-0.5 shrink-0" />
            {turn.error}
          </span>
          <button type="button" onClick={onRetry} className={buttonClass("secondary", "sm", "gap-1.5")}>
            <RotateCw size={13} aria-hidden /> Retry
          </button>
        </div>
      )}
      {turn.status === "stopped" && (
        <div className="mt-2 flex items-center gap-3">
          <p className="text-[13px] text-faint">Stopped.</p>
          {isLast && (
            <button type="button" onClick={onRetry} className={buttonClass("secondary", "sm", "gap-1.5")}>
              <RotateCw size={13} aria-hidden /> Retry
            </button>
          )}
        </div>
      )}

      {turn.people.length > 0 && (
        <div className="@container mt-4">
          <div className={cn("grid gap-3", turn.people.length > 1 && "@xl:grid-cols-2")}>
            {turn.people.map((p) => (
              <PersonCard key={p.person.id} item={p} viewerId={viewerId} onShowInWeb={onShowInWeb} onDraft={onDraft} />
            ))}
          </div>
        </div>
      )}

      {turn.status === "done" && (turn.source === "basic" || (isLast && turn.suggestions.length > 0)) && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {turn.source === "basic" && (
            <span title="Add an AI key for full answers" aria-label="Basic mode. Add an AI key for full answers" className="cursor-help">
              <Badge tone="outline" className="h-6">Basic mode</Badge>
            </span>
          )}
          {isLast &&
            turn.suggestions.map((s) => (
              <PillButton key={s} size="sm" onClick={() => onSuggest(s)} className="max-w-full truncate">
                {s}
              </PillButton>
            ))}
        </div>
      )}
    </div>
  );
}

/** The compact variant, for a side panel. Same props as AgentChat minus `variant`. */
export function AgentChatPanel(props: Omit<AgentChatProps, "variant">) {
  return <AgentChat {...props} variant="panel" />;
}
