"use client";

import { ArrowRight, Check, Copy, UserPlus } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { cn } from "@/components/ui/cn";
import { useStoredIdentity } from "@/components/invites/shared";

const noop = () => () => {};
const INVITE_PATH = "/upload";

function useOrigin(): string {
  return useSyncExternalStore(noop, () => window.location.origin, () => "");
}

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

function useCopied() {
  const [copied, setCopied] = useState(false);
  const t = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(t.current), []);
  const run = async (text: string) => {
    if (!(await copy(text))) return;
    setCopied(true);
    window.clearTimeout(t.current);
    t.current = window.setTimeout(() => setCopied(false), 1600);
  };
  return { copied, run };
}

/**
 * Sidebar promo. With a stored identity it leads to your invites and rewards (invite links are made
 * per person, from their card in your web); without one it copies a link to the upload page.
 */
export function InviteCard({ className }: { className?: string }) {
  const identity = useStoredIdentity();
  const origin = useOrigin();
  const url = `${origin}${INVITE_PATH}`;
  const shown = origin ? url.replace(/^https?:\/\//, "") : `weft${INVITE_PATH}`;
  const { copied, run } = useCopied();

  return (
    <div className={cn("rounded-lg border border-border bg-surface p-3.5 shadow-sm dark:bg-surface-2/60", className)}>
      <div className="flex items-start gap-2.5">
        <span className="grid size-7 shrink-0 place-items-center rounded-sm bg-accent-soft text-accent">
          <UserPlus size={15} strokeWidth={1.9} aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-[13px] font-semibold leading-[18px] text-text">Invite friends to your web</p>
          <p className="mt-0.5 text-[12px] leading-[17px] text-muted">
            {identity ? "Invite people from your web. When they join, you earn a referral reward." : "Every friend who adds their data brings new paths."}
          </p>
        </div>
      </div>
      {identity ? (
        <Link
          href="/rewards"
          className="group mt-3 flex h-8 w-full items-center justify-between gap-2 rounded-sm border border-border bg-surface-2 pl-2.5 pr-2 text-[12px] font-medium text-muted transition-colors duration-[160ms] hover:border-border-strong hover:text-text dark:bg-surface-3/60"
        >
          Your invites and rewards
          <ArrowRight size={13} strokeWidth={1.9} aria-hidden />
        </Link>
      ) : (
      <button
        type="button"
        onClick={() => run(url)}
        disabled={!origin}
        aria-label={copied ? "Invite link copied" : `Copy invite link ${shown}`}
        className="group mt-3 flex h-8 w-full items-center gap-2 rounded-sm border border-border bg-surface-2 pl-2.5 pr-2 text-left transition-colors duration-[160ms] hover:border-border-strong dark:bg-surface-3/60"
      >
        <span className="num min-w-0 flex-1 truncate text-[11.5px] text-muted group-hover:text-text">{shown}</span>
        <span aria-live="polite" className={cn("flex items-center gap-1 text-[11.5px] font-medium", copied ? "text-success" : "text-faint group-hover:text-text")}>
          {copied ? <Check size={13} strokeWidth={2} aria-hidden /> : <Copy size={13} strokeWidth={1.9} aria-hidden />}
          {copied ? "Copied" : null}
        </span>
      </button>
      )}
    </div>
  );
}

/** Icon-only version for the collapsed rail. */
export function InviteButton({ className }: { className?: string }) {
  const origin = useOrigin();
  const { copied, run } = useCopied();
  return (
    <button
      type="button"
      onClick={() => run(`${origin}${INVITE_PATH}`)}
      disabled={!origin}
      aria-label={copied ? "Invite link copied" : "Copy invite link"}
      title={copied ? "Copied" : "Copy invite link"}
      className={cn(
        "grid size-10 place-items-center rounded-md text-muted transition-colors duration-[160ms] hover:bg-surface-2 hover:text-text",
        copied && "text-success hover:text-success",
        className,
      )}
    >
      {copied ? <Check size={19} strokeWidth={1.9} aria-hidden /> : <UserPlus size={19} strokeWidth={1.75} aria-hidden />}
    </button>
  );
}
