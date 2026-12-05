"use client";

import { UserPlus } from "lucide-react";
import { useEffect, useState } from "react";
import { api, type PublicInvite } from "@/lib/api-client";
import { firstName, isOff } from "./shared";

export type UploadInvite =
  | { s: "none" }
  | { s: "loading"; code: string }
  | { s: "valid"; code: string; invite: PublicInvite }
  | { s: "inactive"; code: string; reason: "unknown" | "expired" | "joined" | "off" | "error" };

/** Looks up the invite carried by /upload?invite=<code>. Only a valid, open invite is sent with the upload. */
export function useUploadInvite(code: string | undefined): UploadInvite {
  const [state, setState] = useState<UploadInvite>(code ? { s: "loading", code } : { s: "none" });
  useEffect(() => {
    if (!code) return;
    let off = false;
    api
      .invite(code)
      .then((invite) => {
        if (off) return;
        setState(invite.status === "sent" ? { s: "valid", code, invite } : { s: "inactive", code, reason: invite.status });
      })
      .catch(async (e) => {
        if (off) return;
        if (!isOff(e)) return setState({ s: "inactive", code, reason: "error" });
        const live = await api.rewardTerms().then(() => true, () => false);
        if (!off) setState({ s: "inactive", code, reason: live ? "unknown" : "off" });
      });
    return () => {
      off = true;
    };
  }, [code]);
  return state;
}

/** Small "Invited by …" line above the upload form. */
export function InviteBanner({ state }: { state: UploadInvite }) {
  if (state.s === "none" || state.s === "loading") return null;
  const text =
    state.s === "valid"
      ? `Invited by ${state.invite.inviterName}${state.invite.requesterName ? `, so you can meet ${firstName(state.invite.requesterName)}` : ""}. Add your data and they get the credit${state.invite.reward.joinerDiscountPct ? `, and you get a ${state.invite.reward.joinerDiscountPct}% welcome discount` : ""}.`
      : state.reason === "expired"
        ? "This invite link has expired, but you can still add your data."
        : state.reason === "joined"
          ? "This invite link was already used. You can still add your data."
          : state.reason === "off"
            ? "Invites are being switched on. You can still add your data now."
            : "We could not find this invite, but you can still add your data.";
  return (
    <div
      role="status"
      className="mx-auto mb-8 flex max-w-[620px] items-start gap-3 rounded-lg border border-border bg-surface px-4 py-3 text-[14px] leading-[21px] shadow-sm"
    >
      <span className={state.s === "valid" ? "mt-0.5 text-accent" : "mt-0.5 text-faint"}>
        <UserPlus size={17} strokeWidth={1.8} aria-hidden />
      </span>
      <span className={state.s === "valid" ? "text-text" : "text-muted"}>{text}</span>
    </div>
  );
}
