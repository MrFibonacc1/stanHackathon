"use client";

import { Check, Copy, Link2, Mail, MessageSquare, UserPlus, X } from "lucide-react";
import { LinkedInIcon } from "@/components/ui/icons";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api, type Invite, type InviteChannel, type InviteTargetStatus } from "@/lib/api-client";
import type { PersonId } from "@/lib/types";
import { Button, buttonClass } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { cn } from "@/components/ui/cn";
import { errText, firstName, joinUrl, termsLine, termsOf, useCopied, useOrigin, useRewardTerms, useStoredIdentity } from "./shared";

export interface InviteDialogProps {
  target: { id: PersonId; name: string };
  /** The member who wanted to meet the target, when the viewer is inviting on their behalf. */
  requestedBy?: { id: PersonId; name: string };
  /** Whose web is on screen; when it is not the stored identity the viewer is in "view as" mode. */
  viewerId?: PersonId | null;
  viewerName?: string;
  /** Demo personas may invite without a token, so "view as" a seed persona can invite as them. */
  viewerIsSeed?: boolean;
  onClose: () => void;
  /** Called after a send button is pressed (the invite now has a new send). */
  onSent?: (invite: Invite) => void;
}

const NOTE_MAX = 280;

function defaultNote(target: string, requester?: string): string {
  const t = firstName(target);
  return requester
    ? `Hi ${t}, ${firstName(requester)} would love to meet you, and I think you two would get on. I use Stan Campaigns to see who I know; if you join through my link we can sort the intro there.`
    : `Hi ${t}, I use Stan Campaigns to see who I know and find warm intros. It would be great to have you in my web; here is my invite.`;
}

/** "Invite to Stan Campaigns": write a short note, create the invite, then copy the /join link. */
export function InviteDialog({ target, requestedBy, viewerId, viewerName, viewerIsSeed, onClose, onSent }: InviteDialogProps) {
  const titleId = useId();
  const identity = useStoredIdentity();
  const terms = useRewardTerms();
  const origin = useOrigin();
  const [note, setNote] = useState(() => defaultNote(target.name, requestedBy?.name));
  const [state, setState] = useState<{ s: "idle" } | { s: "busy" } | { s: "ready"; invite: Invite } | { s: "error"; msg: string }>({ s: "idle" });
  const { copied, copy } = useCopied();
  const dialogRef = useRef<HTMLDivElement>(null);
  const first = firstName(target.name);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    dialogRef.current?.querySelector<HTMLElement>("textarea, a[href], button:not([data-close])")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        e.preventDefault();
        onClose();
      }
      if (e.key === "Tab" && dialogRef.current) {
        const els = dialogRef.current.querySelectorAll<HTMLElement>("button:not(:disabled), textarea, input, a[href]");
        if (!els.length) return;
        const a = els[0], b = els[els.length - 1];
        if (e.shiftKey && document.activeElement === a) {
          e.preventDefault();
          b.focus();
        } else if (!e.shiftKey && document.activeElement === b) {
          e.preventDefault();
          a.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      prev?.focus?.();
    };
  }, [onClose]);

  // Who the invite comes from: you (with your token), or the demo persona on screen (no token needed).
  const asMe = !!identity && (!viewerId || viewerId === identity.uploaderId);
  const asSeed = !asMe && !!viewerIsSeed && !!viewerId;
  const sender = asMe && identity ? { id: identity.uploaderId, token: identity.deleteToken } : asSeed && viewerId ? { id: viewerId, token: "" } : null;
  const viewingAs = !sender && !!identity;
  const [contact, setContact] = useState<InviteTargetStatus["contact"]>({});
  const [toast, setToast] = useState<string | null>(null);
  const senderId = sender?.id, senderToken = sender?.token;
  useEffect(() => {
    if (!senderId) return;
    let alive = true;
    api.inviteStatus(senderId, senderToken ?? "", target.id).then((st) => { if (alive) setContact(st.contact ?? {}); }, () => {});
    return () => { alive = false; };
  }, [senderId, senderToken, target.id]);

  /** Records the send (fire and forget) so the person panel can show "Invited · via LinkedIn". */
  const markSent = (via: InviteChannel) => {
    if (state.s !== "ready" || !sender) return;
    api.markInviteSent(state.invite.code, { inviter: sender.id, inviterToken: sender.token, via }).then((inv) => onSent?.(inv), () => {});
  };
  const flash = (msg: string) => { setToast(msg); window.setTimeout(() => setToast(null), 2600); };

  const create = async () => {
    if (!sender) return;
    setState({ s: "busy" });
    try {
      const invite = await api.createInvite({
        inviter: sender.id,
        inviterToken: sender.token,
        target: target.id,
        requestedBy: requestedBy?.id,
        note: note.trim() ? note.trim().slice(0, NOTE_MAX) : undefined,
      });
      // Re-creating returns the existing invite, with the note it was sent with.
      if (invite.note) setNote(invite.note);
      setState({ s: "ready", invite });
    } catch (e) {
      setState({ s: "error", msg: errText(e, "Could not create the invite. Try again.") });
    }
  };

  const link = state.s === "ready" ? joinUrl(origin, state.invite.code) : "";
  const message = note.trim() ? `${note.trim()}\n\n${link}` : link;
  const line = termsLine(termsOf(terms), { you: true, welcome: true, requester: requestedBy ? firstName(requestedBy.name) : undefined });

  // Portalled to <body> so host styles (the explorer's button reset) do not leak in.
  return createPortal(
    <div
      className="fixed inset-0 z-[70] grid place-items-center bg-[var(--scrim,rgba(0,0,0,.28))] p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex max-h-full w-full max-w-[480px] flex-col gap-5 overflow-y-auto rounded-xl border border-border bg-surface p-5 text-text shadow-md sm:p-6"
      >
        <header className="flex items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-md bg-accent-soft text-accent">
            <UserPlus size={18} strokeWidth={1.9} aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-[19px] font-bold leading-6 tracking-[-0.02em]">
              Invite {first} to Stan Campaigns
            </h2>
            <p className="mt-0.5 text-[13px] leading-[18px] text-muted">{target.name} is in your web but not on Stan Campaigns yet.</p>
          </div>
          <button
            type="button"
            data-close
            onClick={onClose}
            aria-label="Close"
            className="grid size-8 shrink-0 place-items-center rounded-sm text-muted hover:bg-surface-2 hover:text-text"
          >
            <X size={18} strokeWidth={1.8} aria-hidden />
          </button>
        </header>

        {identity === undefined ? (
          <div className="grid h-24 place-items-center"><Spinner size={18} label="Loading" /></div>
        ) : !sender && !identity ? (
          <div className="flex flex-col gap-4">
            <p className="text-[14px] leading-[21px] text-muted">
              Invites are sent from you, so Stan Campaigns needs to know who you are. Add your own LinkedIn or Instagram export first; it takes about a minute, and your invite links will work from then on.
            </p>
            <div className="flex flex-wrap gap-2">
              <Link href="/upload" className={buttonClass("primary", "md")}>Add your data</Link>
              <Button variant="secondary" onClick={onClose}>Not now</Button>
            </div>
          </div>
        ) : viewingAs ? (
          <div className="flex flex-col gap-4">
            <p className="text-[14px] leading-[21px] text-muted">
              You are looking at {viewerName ? `${firstName(viewerName)}'s` : "someone else's"} web. Invites go out from you{identity.name ? ` (${identity.name})` : ""}, so switch back to your own web to invite people from it.
            </p>
            <div className="flex flex-wrap gap-2">
              <a href={`/explore?viewer=${encodeURIComponent(identity.uploaderId)}`} className={buttonClass("primary", "md")}>Open my web</a>
              <Button variant="secondary" onClick={onClose}>Close</Button>
            </div>
          </div>
        ) : (
          <>
            {asSeed && (
              <p className="-mt-2 rounded-md bg-surface-2 px-3 py-2 text-[12.5px] leading-[18px] text-muted">
                Demo: this invite comes from {viewerName ?? "the person you are viewing as"}, and any reward goes to them.
              </p>
            )}
            <label className="flex flex-col gap-1.5">
              <span className="flex items-baseline justify-between text-[13px] font-medium text-muted">
                <span>A short note to send {first}</span>
                <span className="num text-[11.5px] text-faint">{note.length}/{NOTE_MAX}</span>
              </span>
              <textarea
                value={note}
                maxLength={NOTE_MAX}
                rows={4}
                onChange={(e) => setNote(e.target.value)}
                readOnly={state.s === "ready"}
                className="w-full resize-none rounded-md border border-border bg-surface-2 px-3.5 py-3 text-[14px] leading-[21px] outline-none transition-[border-color,box-shadow] focus:border-border-strong focus:bg-surface focus:ring-[3px] focus:ring-accent/30 read-only:text-muted"
              />
              {state.s === "ready" && <span className="text-[12px] text-faint">The note is saved with the invite and shown on the join page.</span>}
            </label>

            {state.s === "ready" ? (
              <div className="flex flex-col gap-2">
                <span className="text-[13px] font-medium text-muted">Invite link · works for 30 days</span>
                <div className="flex h-10 items-center gap-2 rounded-md border border-border bg-surface-2 pl-3 pr-1">
                  <Link2 size={15} strokeWidth={1.8} className="shrink-0 text-faint" aria-hidden />
                  <span className="num min-w-0 flex-1 truncate text-[13px]">{link.replace(/^https?:\/\//, "")}</span>
                  <button
                    type="button"
                    onClick={() => { void copy("link", link); markSent("copy"); }}
                    className="flex h-8 items-center gap-1.5 rounded-sm px-2.5 text-[13px] font-medium text-muted hover:bg-surface hover:text-text"
                  >
                    {copied === "link" ? <Check size={14} className="text-success" aria-hidden /> : <Copy size={14} aria-hidden />}
                    {copied === "link" ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>
            ) : state.s === "error" ? (
              <p role="alert" className="rounded-md bg-surface-2 px-3 py-2.5 text-[13px] leading-[19px] text-muted">{state.msg}</p>
            ) : null}

            <p className="flex items-start gap-2 text-[12.5px] leading-[18px] text-muted">
              <span aria-hidden className="mt-[5px] size-1.5 shrink-0 rounded-full bg-accent" />
              <span>{line}. Earned when {first} joins with your link.</span>
            </p>

            <div className="flex flex-wrap justify-end gap-2">
              {state.s === "ready" ? (
                <div className="flex w-full flex-col gap-2">
                  <span className="text-[13px] font-medium text-muted">Send it to {first}</span>
                  <div className="grid grid-cols-2 gap-2">
                    {contact.linkedinUrl && (
                      <Button className="col-span-2" onClick={async () => {
                        // Start the copy and open the tab in the same click, so the browser allows the new tab.
                        const copying = copy("msg", message);
                        window.open(contact.linkedinUrl, "_blank", "noopener,noreferrer");
                        await copying;
                        flash("Message copied, paste it in LinkedIn");
                        markSent("linkedin");
                      }}>
                        <LinkedInIcon size={16} />Send on LinkedIn
                      </Button>
                    )}
                    <Button variant="secondary" onClick={async () => {
                      const nav = navigator as Navigator & { share?: (d: { text: string }) => Promise<void> };
                      if (nav.share) {
                        try { await nav.share({ text: message }); markSent("share"); } catch { /* cancelled */ }
                      } else {
                        window.location.href = `sms:?&body=${encodeURIComponent(message)}`;
                        markSent("text");
                      }
                    }}>
                      <MessageSquare size={16} aria-hidden />Text / share
                    </Button>
                    <Button variant="secondary" onClick={() => {
                      window.location.href = `mailto:?subject=${encodeURIComponent("Join me on Stan Campaigns")}&body=${encodeURIComponent(message)}`;
                      markSent("email");
                    }}>
                      <Mail size={16} aria-hidden />Email
                    </Button>
                    <Button variant="ghost" className="col-span-2" onClick={() => { void copy("msg", message); markSent("copy"); }}>
                      {copied === "msg" ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
                      {copied === "msg" ? "Copied" : "Copy note and link"}
                    </Button>
                  </div>
                  {toast && <p role="status" className="text-center text-[12.5px] text-success">{toast}</p>}
                  <div className="flex justify-end"><Button variant="secondary" size="sm" onClick={onClose}>Done</Button></div>
                </div>
              ) : (
                <>
                  <Button variant="secondary" onClick={onClose}>Cancel</Button>
                  <Button onClick={create} disabled={state.s === "busy"}>
                    {state.s === "busy" ? <Spinner size={15} label="Creating" /> : <Link2 size={16} aria-hidden />}
                    {state.s === "error" ? "Try again" : "Create invite link"}
                  </Button>
                </>
              )}
            </div>
            <p className={cn("-mt-2 text-right text-[12px] text-faint", state.s !== "ready" && "hidden")}>Each button opens the app for you to send it; we note how you sent it.</p>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
