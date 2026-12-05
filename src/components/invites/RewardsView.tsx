"use client";

import { Check, Copy, Gift, UserPlus } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ApiError, api, type Invite, type RewardEntry, type RewardsSummary, type UploaderSummary } from "@/lib/api-client";
import type { PersonId } from "@/lib/types";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { cn } from "@/components/ui/cn";
import { INVITES_OFF, errText, firstName, fmtUsd, isOff, joinUrl, termsSummary, useCopied, useOrigin, useStoredIdentity } from "./shared";

type Subject = { id: PersonId; token: string; name?: string; demo: boolean };
type Load = { s: "loading" } | { s: "ready"; data: RewardsSummary } | { s: "off" } | { s: "denied" } | { s: "error"; msg: string };

function fmtDate(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** /rewards: invites you sent, who joined, and the rewards you have earned (pending; no money moves yet). */
export function RewardsView() {
  const sp = useSearchParams();
  const viewerParam = sp.get("viewer");
  const identity = useStoredIdentity();
  const [uploaders, setUploaders] = useState<UploaderSummary[] | null>(null);
  useEffect(() => {
    if (!viewerParam) return;
    let off = false;
    api.uploaders().then((u) => !off && setUploaders(u), () => !off && setUploaders([]));
    return () => {
      off = true;
    };
  }, [viewerParam]);

  // You, with your token; or, in demo "view as" mode, the seed persona on screen (no token needed).
  const subject: Subject | null | undefined = useMemo(() => {
    if (identity === undefined) return undefined;
    const me = identity ? { id: identity.uploaderId, token: identity.deleteToken, name: identity.name, demo: false } : null;
    if (!viewerParam || (me && viewerParam === me.id)) return me;
    if (!uploaders) return undefined;
    const seed = uploaders.find((u) => u.id === viewerParam && u.isSeed);
    return seed ? { id: seed.id, token: "", name: seed.name, demo: true } : me;
  }, [identity, viewerParam, uploaders]);

  const key = subject ? `${subject.id}|${subject.token}` : "";
  const [load, setLoad] = useState<{ key: string; v: Load }>({ key: "", v: { s: "loading" } });
  useEffect(() => {
    if (!subject) return;
    let off = false;
    api
      .rewards(subject.id, subject.token)
      .then((data) => !off && setLoad({ key, v: { s: "ready", data } }))
      .catch((e) => {
        if (off) return;
        const v: Load = isOff(e) ? { s: "off" } : e instanceof ApiError && (e.status === 401 || e.status === 403) ? { s: "denied" } : { s: "error", msg: errText(e) };
        setLoad({ key, v });
      });
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key covers the subject
  }, [key]);
  const state: Load = load.key === key ? load.v : { s: "loading" };

  return (
    <div className="mx-auto w-full max-w-[880px]">
      <header className="mb-8 mt-2 md:mb-10">
        <h1 className="display text-[34px] leading-[1.05] md:text-[48px]">Rewards</h1>
        <p className="mt-3 max-w-[560px] text-[15px] leading-[23px] text-muted">
          Invite people from your web who are not on Weft yet. When they join with your link, you earn a referral reward.
        </p>
      </header>

      {subject === undefined ? (
        <Centered><Spinner size={20} label="Loading" /></Centered>
      ) : subject === null ? (
        <Notice
          title="Add your data to start inviting"
          body="Invites and rewards belong to you, so Weft needs your own web first. Add your LinkedIn or Instagram export; it takes about a minute."
          action={<ButtonLink href="/upload">Add your data</ButtonLink>}
        />
      ) : state.s === "loading" ? (
        <Centered><Spinner size={20} label="Loading your rewards" /></Centered>
      ) : state.s === "off" ? (
        <Notice title="Invites are on their way" body={INVITES_OFF} />
      ) : state.s === "denied" ? (
        <Notice
          title="We could not confirm it is you"
          body="This browser's saved key for your web did not match. Add your data again from this browser to get a fresh one."
          action={<ButtonLink href="/upload">Add your data</ButtonLink>}
        />
      ) : state.s === "error" ? (
        <Notice title="Could not load your rewards" body={state.msg} />
      ) : (
        <Summary data={state.data} subject={subject} />
      )}
    </div>
  );
}

function Summary({ data, subject }: { data: RewardsSummary; subject: Subject }) {
  const origin = useOrigin();
  const { copied, copy } = useCopied();
  const invites = data.invitesSent;
  const joined = invites.filter((i) => i.status === "joined").length;
  const pending = invites.filter((i) => i.status === "sent").length;
  const byInvite = useMemo(() => new Map(invites.map((i) => [i.id, i])), [invites]);
  const earned = data.entries.filter((e) => e.status === "earned");
  const waiting = data.entries.filter((e) => e.status === "pending");
  const t = data.terms;

  return (
    <div className="flex flex-col gap-10">
      {subject.demo && (
        <p className="-mt-4 rounded-md bg-surface-2 px-3.5 py-2.5 text-[13px] leading-[19px] text-muted">
          Demo: showing {subject.name ?? "this persona"}&apos;s invites and rewards.
        </p>
      )}

      <section aria-label="Summary" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Invites sent" value={String(invites.length)} />
        <Stat label="Joined" value={String(joined)} />
        <Stat label="Waiting to join" value={String(pending)} />
        <Stat label="Earned (pending)" value={fmtUsd(data.earnedUsd)} hint={data.pendingUsd ? `${fmtUsd(data.pendingUsd)} more if everyone joins` : undefined} />
      </section>

      <p className="-mt-6 flex items-start gap-2 text-[13px] leading-[19px] text-muted">
        <Gift size={15} strokeWidth={1.8} className="mt-0.5 shrink-0 text-accent" aria-hidden />
        <span>
          {termsSummary(t)}. Rewards are tracked here; nothing is sent to you yet{data.discountPct ? `. Your best discount: ${data.discountPct}% off` : ""}.
        </span>
      </p>

      <section>
        <SectionTitle title="Earned rewards" count={earned.length} />
        {earned.length === 0 && waiting.length === 0 ? (
          <Empty>No rewards yet. They appear when someone you invite joins.</Empty>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface shadow-sm">
            {[...earned, ...waiting].map((e) => (
              <RewardRow key={e.id} entry={e} invite={byInvite.get(e.inviteId)} />
            ))}
          </ul>
        )}
      </section>

      <section>
        <SectionTitle title="Your invite links" count={invites.length} />
        <p className="-mt-1 mb-3 text-[13px] leading-[19px] text-muted">
          Each link is made for one person. To invite someone new, open them in Your web and choose Invite to Weft.
        </p>
        {invites.length === 0 ? (
          <Empty action={<ButtonLink href={subject.demo ? `/explore?viewer=${encodeURIComponent(subject.id)}` : "/explore"} variant="secondary" size="sm"><UserPlus size={15} aria-hidden /> Find someone to invite</ButtonLink>}>
            You have not invited anyone yet.
          </Empty>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface shadow-sm">
            {invites.map((i) => {
              const url = joinUrl(origin, i.code);
              return (
                <li key={i.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-[14px] font-medium">
                      {i.target.name}
                      <StatusBadge invite={i} />
                    </p>
                    <p className="mt-0.5 truncate text-[12.5px] text-muted">
                      {i.requestedBy ? `For ${firstName(i.requestedBy.name)} · ` : ""}
                      {i.status === "joined" ? `Joined ${fmtDate(i.joinedAt)}` : i.status === "expired" ? `Expired ${fmtDate(i.expiresAt)}` : `Sent ${fmtDate(i.createdAt)} · works until ${fmtDate(i.expiresAt)}`}
                    </p>
                  </div>
                  {i.status === "sent" && (
                    <button
                      type="button"
                      onClick={() => copy(i.id, url)}
                      className="flex h-8 min-w-0 items-center gap-2 self-start rounded-sm border border-border bg-surface-2 px-2.5 text-[12px] text-muted hover:border-border-strong hover:text-text sm:self-auto"
                      aria-label={`Copy invite link for ${i.target.name}`}
                    >
                      <span className="num max-w-[220px] truncate">{url.replace(/^https?:\/\//, "")}</span>
                      {copied === i.id ? <Check size={13} className="shrink-0 text-success" aria-hidden /> : <Copy size={13} className="shrink-0" aria-hidden />}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function RewardRow({ entry, invite }: { entry: RewardEntry; invite?: Invite }) {
  const what = entry.kind === "referral" ? `${fmtUsd(entry.amountUsd ?? 0)} referral reward` : `${entry.discountPct ?? 0}% off`;
  const why =
    entry.kind === "referral"
      ? invite ? `For inviting ${invite.target.name}` : "For an invite"
      : invite ? `${invite.target.name} joined through ${firstName(invite.inviter.name)}'s invite` : "From an intro you asked for";
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3">
      <span className={cn("grid size-8 shrink-0 place-items-center rounded-md", entry.status === "earned" ? "bg-success/10 text-success" : "bg-surface-2 text-faint")}>
        <Gift size={16} strokeWidth={1.8} aria-hidden />
      </span>
      <div className="min-w-0 flex-1 basis-[180px]">
        <p className="text-[14px] font-medium">{what}</p>
        <p className="truncate text-[12.5px] text-muted">{why}</p>
      </div>
      {entry.status === "earned" ? (
        <Badge tone="success" className="ml-11 sm:ml-0">Earned (pending) {fmtDate(entry.earnedAt)}</Badge>
      ) : (
        <Badge tone="neutral" className="ml-11 sm:ml-0">Waiting for them to join</Badge>
      )}
    </li>
  );
}

function StatusBadge({ invite }: { invite: Invite }) {
  if (invite.status === "joined") return <Badge tone="success">Joined</Badge>;
  if (invite.status === "expired") return <Badge tone="outline">Expired</Badge>;
  return <Badge tone="accent">Sent</Badge>;
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface p-4 shadow-sm">
      <p className="text-[12.5px] text-muted">{label}</p>
      <p className="num mt-1 text-[26px] font-semibold leading-8 tracking-[-0.02em]">{value}</p>
      {hint && <p className="mt-0.5 text-[11.5px] leading-4 text-faint">{hint}</p>}
    </div>
  );
}

function SectionTitle({ title, count }: { title: string; count: number }) {
  return (
    <h2 className="mb-3 flex items-baseline gap-2 text-[18px] font-semibold tracking-[-0.01em]">
      {title} <span className="num text-[13px] font-normal text-faint">{count}</span>
    </h2>
  );
}

function Empty({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed border-border-strong px-4 py-5 text-[14px] text-muted sm:flex-row sm:items-center sm:justify-between">
      <span>{children}</span>
      {action}
    </div>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="grid place-items-center py-24">{children}</div>;
}

function Notice({ title, body, action }: { title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-border bg-surface p-6 shadow-sm">
      <h2 className="text-[18px] font-semibold tracking-[-0.01em]">{title}</h2>
      <p className="mt-1.5 max-w-[520px] text-[14px] leading-[21px] text-muted">{body}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
