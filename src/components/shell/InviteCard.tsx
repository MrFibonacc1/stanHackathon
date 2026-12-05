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
 * Sidebar promo. With a stored identity it copies your general invite link (joins earn rewards)
 * and shows how many joined; without one it copies a link to the upload page.
 */
export function InviteCard({ className }: { className?: string }) {
  const identity = useStoredIdentity();
  const general = useGeneralLink();
  const origin = useOrigin();
  const url = general ? joinUrl(origin, general.code) : `${origin}${INVITE_PATH}`;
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
            {identity ? "Share your link. When friends join with it, you earn a referral reward and they get a welcome discount." : "Every friend who adds their data brings new paths."}
          </p>
        </div>
      </div>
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
      {identity && (
        <Link
          href="/rewards"
          className="mt-2 flex items-center justify-between gap-2 px-0.5 text-[12px] text-muted transition-colors duration-[160ms] hover:text-text"
        >
          <span className="num">{general ? `${general.joinedCount ?? 0} joined` : "Your rewards"}</span>
          <span className="flex items-center gap-1 font-medium">
            Rewards <ArrowRight size={12} strokeWidth={1.9} aria-hidden />
          </span>
        </Link>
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
