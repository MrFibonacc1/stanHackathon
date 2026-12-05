"use client";

import { ArrowRight, Clock, Gift, Sparkles } from "lucide-react";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, type PublicInvite } from "@/lib/api-client";
import { Wordmark } from "@/components/shell/Wordmark";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { ButtonLink } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { INVITES_OFF, firstName, fmtUsd, isOff } from "./shared";

type Load =
  | { s: "loading" }
  | { s: "ready"; invite: PublicInvite }
  | { s: "unknown" }
  | { s: "off" }
  | { s: "error"; msg: string };

function fmtDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** Landing page for /join/<code>: who invited you, why, what Stan Campaigns is, and the way in. */
export function JoinView() {
  const params = useParams<{ code: string }>();
  const code = decodeURIComponent(params?.code ?? "");
  const [load, setLoad] = useState<Load>({ s: "loading" });

  useEffect(() => {
    let off = false;
    api
      .invite(code)
      .then((invite) => !off && setLoad({ s: "ready", invite }))
      .catch(async (e) => {
        if (off) return;
        if (!isOff(e)) return setLoad({ s: "error", msg: e instanceof Error ? e.message : "Could not load this invite." });
        // 404 means either an unknown code or invites not switched on yet; the terms route tells them apart.
        const live = await api.rewardTerms().then(() => true, () => false);
        if (!off) setLoad(live ? { s: "unknown" } : { s: "off" });
      });
    return () => {
      off = true;
    };
  }, [code]);

  // The route's metadata says only "Invite"; name the tab after what the page actually shows.
  const tabTitle =
    load.s === "ready"
      ? load.invite.status === "sent"
        ? `${firstName(load.invite.inviterName)} invited you`
        : load.invite.status === "joined" ? "Invite used" : "Invite expired"
      : load.s === "unknown" ? "Invite not found" : null;
  useEffect(() => {
    if (!tabTitle) return;
    document.title = `${tabTitle} · Stan Campaigns`;
  }, [tabTitle]);

  return (
    <div className="flex min-h-dvh flex-col bg-bg text-text">
      <header className="mx-auto flex h-16 w-full max-w-[1040px] items-center justify-between px-4 md:px-6">
        <Wordmark href="/" />
        <ThemeToggle compact />
      </header>
      <main className="mx-auto flex w-full max-w-[560px] flex-1 flex-col justify-center px-4 pb-20 pt-6 md:pt-10">
        {load.s === "loading" ? (
          <div className="grid place-items-center py-24">
            <Spinner size={20} label="Loading your invite" />
          </div>
        ) : load.s === "ready" ? (
          <Invite invite={load.invite} code={code} />
        ) : (
          <Problem load={load} />
        )}
      </main>
    </div>
  );
}

function Invite({ invite, code }: { invite: PublicInvite; code: string }) {
  const inviter = firstName(invite.inviterName);
  const requester = invite.requesterName ? firstName(invite.requesterName) : null;
  const t = invite.reward;
  const notFinal = t.final ? "" : " · amounts not final";
  const general = invite.kind === "general";

  if (invite.status !== "sent") {
    const joined = invite.status === "joined";
    return (
      <Problem
        load={{ s: "error", msg: "" }}
        title={joined ? "This invite has been used" : "This invite has expired"}
        body={
          joined
            ? `Someone already joined Stan Campaigns with ${inviter}'s link. If that was you, your web is ready.`
            : `${inviter}'s invite ran out${invite.expiresAt ? ` on ${fmtDate(invite.expiresAt)}` : ""}. You can still add your data, or ask ${inviter} for a fresh link.`
        }
        primary={joined ? { href: "/explore", label: "Open your web" } : { href: "/upload", label: "Add your data" }}
      />
    );
  }

  return (
    <div className="animate-rise">
      <p className="text-[15px] text-muted">Hi {(!general && invite.targetFirstName) || "there"},</p>
      <h1 className="display mt-2 text-[36px] leading-[1.05] md:text-[52px]">
        {inviter} invited you to Stan Campaigns
      </h1>
      <p className="mt-4 text-[17px] leading-[26px] text-text/90">
        {requester ? `${inviter} thinks you should meet ${requester}.` : general ? `${inviter} uses Stan Campaigns to find warm intros and wants you in their web.` : `${inviter} wants you in their web.`}
      </p>

      {invite.note && (
        <blockquote className="mt-6 rounded-lg border border-border bg-surface p-4 text-[15px] leading-[23px] shadow-sm">
          <p className="whitespace-pre-line">{invite.note}</p>
          <footer className="mt-2 text-[13px] text-muted">{invite.inviterName}</footer>
        </blockquote>
      )}

      {t.joinerDiscountPct > 0 && (
        <div className="mt-6 flex items-center gap-3 rounded-lg border border-accent/30 bg-accent-soft px-4 py-3">
          <span className="num text-[22px] font-semibold leading-7 text-accent">{t.joinerDiscountPct}%</span>
          <span className="text-[14px] leading-[20px]">
            <b className="font-semibold">Welcome discount for you</b>
            <span className="block text-[12.5px] text-muted">Yours when you join with this link{t.final ? "" : " · amount not final"}. Discounts do not stack.</span>
          </span>
        </div>
      )}

      <div className="mt-6 flex flex-col gap-3 rounded-lg border border-border bg-surface-2/60 p-4 dark:bg-surface">
        <p className="flex items-start gap-3 text-[14px] leading-[21px]">
          <Sparkles size={17} strokeWidth={1.8} className="mt-0.5 shrink-0 text-accent" aria-hidden />
          <span>
            <b className="font-semibold">What Stan Campaigns is.</b>{" "}
            <span className="text-muted">
              It maps who you know across LinkedIn and Instagram and finds the warmest way to anyone through friends. Your export files are read in your browser, and you can delete your web any time.
            </span>
          </span>
        </p>
        <p className="flex items-start gap-3 text-[14px] leading-[21px]">
          <Gift size={17} strokeWidth={1.8} className="mt-0.5 shrink-0 text-muted" aria-hidden />
          <span className="text-muted">
            When you join with this link, {inviter} earns a {fmtUsd(t.inviterUsd)} referral reward
            {requester ? ` and ${requester} gets ${t.requesterDiscountPct}% off` : ""}
            {general ? ", as long as you are new to Stan Campaigns and add at least 10 connections or follows" : ""}
            {notFinal}.
          </span>
        </p>
      </div>

      <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
        <ButtonLink href={`/upload?invite=${encodeURIComponent(code)}`} size="lg" className="w-full sm:w-auto">
          Join with your data <ArrowRight size={17} aria-hidden />
        </ButtonLink>
        <ButtonLink href="/explore?demo=1" variant="ghost" size="lg" className="w-full sm:w-auto">
          Look around the demo first
        </ButtonLink>
      </div>
      {invite.expiresAt && (
        <p className="mt-4 flex items-center gap-1.5 text-[12.5px] text-faint">
          <Clock size={13} aria-hidden /> Link works until {fmtDate(invite.expiresAt)}
        </p>
      )}
    </div>
  );
}

function Problem({
  load,
  title,
  body,
  primary,
}: {
  load: Exclude<Load, { s: "loading" } | { s: "ready" }>;
  title?: string;
  body?: string;
  primary?: { href: string; label: string };
}) {
  const t =
    title ??
    (load.s === "off" ? "Invites are on their way" : load.s === "unknown" ? "We could not find this invite" : "Something went wrong");
  const b =
    body ??
    (load.s === "off"
      ? `${INVITES_OFF} You can still add your data now.`
      : load.s === "unknown"
        ? "The link may be mistyped or cut short. Ask the person who sent it for a fresh one, or add your data without it."
        : load.s === "error"
          ? `${load.msg || "Could not load this invite."} Try again in a moment.`
          : "");
  const p = primary ?? { href: "/upload", label: "Add your data" };
  return (
    <div className="animate-rise text-center">
      <h1 className="display text-[32px] leading-[1.08] md:text-[44px]">{t}</h1>
      <p className="mx-auto mt-3 max-w-[440px] text-[15px] leading-[23px] text-muted">{b}</p>
      <div className="mt-8 flex flex-col justify-center gap-2 sm:flex-row">
        <ButtonLink href={p.href} size="lg">{p.label}</ButtonLink>
        <ButtonLink href="/" variant="secondary" size="lg">What is Stan Campaigns?</ButtonLink>
      </div>
    </div>
  );
}
