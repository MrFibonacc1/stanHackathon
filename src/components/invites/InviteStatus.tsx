"use client";

import { useEffect, useState, type ReactNode } from "react";
import { api, type InviteChannel, type InviteTargetStatus } from "@/lib/api-client";
import type { PersonId } from "@/lib/types";
import { firstName, useStoredIdentity } from "./shared";

const VIA: Record<InviteChannel, string> = { linkedin: "LinkedIn", text: "text", email: "email", share: "share", copy: "a copied link" };

function ago(iso?: string): string {
  if (!iso) return "";
  const days = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
}

/**
 * Where you stand with inviting this person: not yet (shows `children`, the invite button), invited and when,
 * joined with your invite, expired, or already a member. Re-checks when `version` changes (after a send).
 */
export function InviteStatusGate({ target, viewerId, viewerIsSeed, version = 0, onInvite, children }: {
  target: { id: PersonId; name: string };
  viewerId?: PersonId | null;
  viewerIsSeed?: boolean;
  version?: number;
  onInvite: () => void;
  children: ReactNode;
}) {
  const identity = useStoredIdentity();
  const asMe = !!identity && (!viewerId || viewerId === identity.uploaderId);
  const sender = asMe && identity ? { id: identity.uploaderId, token: identity.deleteToken } : viewerIsSeed && viewerId ? { id: viewerId, token: "" } : null;
  const senderId = sender?.id, senderToken = sender?.token;
  const [st, setSt] = useState<{ key: string; status: InviteTargetStatus } | null>(null);
  const key = `${senderId}|${target.id}|${version}`;

  useEffect(() => {
    if (!senderId) return;
    let alive = true;
    api.inviteStatus(senderId, senderToken ?? "", target.id).then((s) => { if (alive) setSt({ key, status: s }); }, () => {});
    return () => { alive = false; };
  }, [senderId, senderToken, target.id, key]);

  const s = st && st.key === key ? st.status : null;
  const first = firstName(target.name);
  if (!s || s.status === "none") return <>{children}</>;
  if (s.status === "member") return <p className="wx-note">{first} is already on Stan Campaigns.</p>;

  const lastVia = s.invite?.sends?.length ? s.invite.sends[s.invite.sends.length - 1].via : undefined;
  const others = s.othersInvited > 0 ? <p className="wx-note">{s.othersInvited} {s.othersInvited === 1 ? "other person" : "others"} invited them too.</p> : null;

  if (s.status === "joined") {
    return <p className="wx-note" style={{ color: "var(--success)" }}>✓ {first} joined with your invite. Your referral reward is recorded.</p>;
  }
  if (s.status === "expired") {
    return (
      <div>
        <p className="wx-note">Your invite to {first} expired.</p>
        <button type="button" className="wx-btn wx-draft" onClick={onInvite}>Invite again</button>
        {others}
      </div>
    );
  }
  // sent
  const when = s.invite?.lastSentAt ? `Invited · ${ago(s.invite.lastSentAt)}${lastVia ? ` · via ${VIA[lastVia]}` : ""}` : "Invite link ready, not sent yet";
  return (
    <div>
      <p className="wx-note"><strong>{when}</strong>. Waiting for {first} to join.</p>
      <button type="button" className="wx-btn wx-draft" onClick={onInvite}>{s.invite?.lastSentAt ? "Send again" : "Send it"}</button>
      {others}
    </div>
  );
}
