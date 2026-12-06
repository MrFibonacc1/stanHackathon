"use client";

import { ArrowRight, Check, Copy, UserPlus } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { cn } from "@/components/ui/cn";
import type { Invite } from "@/lib/api-client";
import { fetchGeneralLink, joinUrl, useStoredIdentity } from "@/components/invites/shared";

/** The stored member's general invite link, or null (no identity, or invites unavailable). */
function useGeneralLink(): Invite | null {
  const identity = useStoredIdentity();
  const [link, setLink] = useState<{ key: string; invite: Invite } | null>(null);
  const key = identity ? `${identity.uploaderId}|${identity.deleteToken}` : "";
  useEffect(() => {
    if (!identity) return;
    let off = false;
    fetchGeneralLink(identity.uploaderId, identity.deleteToken).then(
      (invite) => !off && setLink({ key, invite }),
      () => {},
    );
    return () => {
      off = true;
    };
  }, [identity, key]);
  return link && link.key === key ? link.invite : null;
}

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
 * Sidebar row: "Invite friends". Pressing it opens a small panel with your referral link (copy),
 * how many joined, and a link to Rewards. Without a stored identity the link points at the upload page.
 */
export function InviteCard({ className }: { className?: string }) {
  const identity = useStoredIdentity();
  const general = useGeneralLink();
  const origin = useOrigin();
  const url = general ? joinUrl(origin, general.code) : `${origin}${INVITE_PATH}`;
  const shown = origin ? url.replace(/^https?:\/\//, "") : `weft${INVITE_PATH}`;
  const { copied, run } = useCopied();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <div ref={box} className={cn("relative", className)}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="dialog"
        data-tour="Invite friends"
        className="flex h-10 w-full items-center gap-2.5 rounded-md px-3 text-[14px] font-medium text-text transition-colors duration-[160ms] hover:bg-surface-2"
      >
        <UserPlus size={17} strokeWidth={1.75} aria-hidden className="text-accent" />
        Invite friends
      </button>
      {open && (
        <div role="dialog" aria-label="Your referral link"
          className="absolute inset-x-0 bottom-full z-40 mb-2 rounded-lg border border-border bg-surface p-3 shadow-md">
          <p className="text-[12px] leading-[17px] text-muted">
            {identity ? "Friends who join with your link get a welcome discount, and you earn a reward." : "Send this to a friend so they can add their data."}
          </p>
          <button
            type="button"
            onClick={() => run(url)}
            disabled={!origin}
            aria-label={copied ? "Invite link copied" : `Copy invite link ${shown}`}
            className="group mt-2.5 flex h-9 w-full items-center gap-2 rounded-sm border border-border bg-surface-2 pl-2.5 pr-2 text-left transition-colors duration-[160ms] hover:border-border-strong"
          >
            <span className="num min-w-0 flex-1 truncate text-[12px] text-muted group-hover:text-text">{shown}</span>
            <span aria-live="polite" className={cn("flex shrink-0 items-center gap-1 text-[12px] font-medium", copied ? "text-success" : "text-text")}>
              {copied ? <Check size={13} strokeWidth={2} aria-hidden /> : <Copy size={13} strokeWidth={1.9} aria-hidden />}
              {copied ? "Copied" : "Copy"}
            </span>
          </button>
          {identity && (
            <Link href="/rewards" onClick={() => setOpen(false)}
              className="mt-2 flex items-center justify-between gap-2 px-0.5 text-[12px] text-muted transition-colors duration-[160ms] hover:text-text">
              <span className="num">{general ? `${general.joinedCount ?? 0} joined` : "Your rewards"}</span>
              <span className="flex items-center gap-1 font-medium">Rewards <ArrowRight size={12} strokeWidth={1.9} aria-hidden /></span>
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

/** Icon-only version for the collapsed rail. */
export function InviteButton({ className }: { className?: string }) {
  const origin = useOrigin();
  const general = useGeneralLink();
  const { copied, run } = useCopied();
  return (
    <button
      type="button"
      onClick={() => run(general ? joinUrl(origin, general.code) : `${origin}${INVITE_PATH}`)}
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
