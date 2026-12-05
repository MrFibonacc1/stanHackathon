"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ApiError, IDENTITY_KEY, api, type Invite, type RewardTerms, type StoredIdentity } from "@/lib/api-client";
import type { PersonId } from "@/lib/types";

/** Shown whenever the invite routes answer 404 (the backend is not switched on yet). */
export const INVITES_OFF = "Invites are being switched on. Try again in a little while.";

export function isOff(e: unknown): boolean {
  return e instanceof ApiError && e.status === 404;
}

export function errText(e: unknown, fallback = "Something went wrong. Try again."): string {
  if (isOff(e)) return INVITES_OFF;
  return e instanceof Error && e.message ? e.message : fallback;
}

export function firstName(name: string | undefined): string {
  return (name ?? "").trim().split(/\s+/)[0] || "them";
}

export function fmtUsd(n: number): string {
  return Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`;
}

const NOT_FINAL = "amounts not final";

/**
 * One-line reward terms. Amounts always come from the server; while `final` is false
 * they are called placeholders. Never says anything about money moving.
 */
export function termsLine(t: RewardTerms | null, opts: { requester?: string; you?: boolean; welcome?: boolean } = {}): string {
  if (!t) return "A referral reward when they join · amounts not final";
  const parts = [`${fmtUsd(t.inviterUsd)} referral reward${opts.you ? " for you" : ""}`];
  if (opts.welcome && t.joinerDiscountPct) parts.push(`${t.joinerDiscountPct}% welcome discount for them`);
  if (opts.requester !== undefined) parts.push(`${t.requesterDiscountPct}% off for ${opts.requester || "them"}`);
  if (!t.final) parts.push(NOT_FINAL);
  return parts.join(" · ");
}

/** General terms for pages that are not about one invite. */
export function termsSummary(t: RewardTerms | null): string {
  if (!t) return "Invite people from your web. When they join, you earn a referral reward.";
  return `${fmtUsd(t.inviterUsd)} referral reward for each person who joins through you · ${t.requesterDiscountPct}% off for whoever asked for the intro${t.final ? "" : ` · ${NOT_FINAL}`}`;
}

/** The rules, in plain words, for the rewards page and the sidebar card. */
export function rulesList(t: RewardTerms | null): string[] {
  const reward = t ? `a ${fmtUsd(t.inviterUsd)} referral reward` : "a referral reward";
  const cap = t?.generalMonthlyCap ?? 10;
  const welcome = t?.joinerDiscountPct ?? 20;
  const rules = [
    "Your general link works for anyone and lasts 90 days. Links made for one person last 30 days.",
    `From your general link you earn ${reward} only when the person is genuinely new to Stan Campaigns and uploads at least 10 connections or follows, up to ${cap} a month.`,
    `Everyone who joins through an invite gets a ${welcome}% welcome discount.`,
    "Discounts do not stack: your best one applies.",
  ];
  if (!t || !t.final) rules.push("Amounts are not final yet. Rewards are tracked here; nothing is sent to you yet.");
  return rules;
}

/** A member's single reusable general link: created on first request, the same link after that. */
const generalCache = new Map<string, Promise<Invite>>();
export function fetchGeneralLink(inviter: PersonId, token: string, fresh = false): Promise<Invite> {
  const key = `${inviter}|${token}`;
  let p = fresh ? undefined : generalCache.get(key);
  if (!p) {
    p = api.createInvite({ inviter, inviterToken: token });
    p.catch(() => generalCache.delete(key));
    generalCache.set(key, p);
  }
  return p;
}

export type TermsState = { status: "loading" } | { status: "ready"; terms: RewardTerms } | { status: "off" } | { status: "error" };

let termsCache: Promise<RewardTerms> | null = null;

/** Reward terms from the server, fetched once per page load. */
export function useRewardTerms(): TermsState {
  const [state, setState] = useState<TermsState>({ status: "loading" });
  useEffect(() => {
    let off = false;
    termsCache ??= api.rewardTerms();
    termsCache
      .then((terms) => !off && setState({ status: "ready", terms }))
      .catch((e) => {
        termsCache = null;
        if (!off) setState({ status: isOff(e) ? "off" : "error" });
      });
    return () => {
      off = true;
    };
  }, []);
  return state;
}

export function termsOf(s: TermsState): RewardTerms | null {
  return s.status === "ready" ? s.terms : null;
}

// ---- the stored identity (uploader id + delete token), reactive across tabs and the "view as" switcher
const subscribe = (cb: () => void) => {
  window.addEventListener("storage", cb);
  window.addEventListener("weft:viewer", cb);
  window.addEventListener("weft:identity", cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener("weft:viewer", cb);
    window.removeEventListener("weft:identity", cb);
  };
};
const rawIdentity = () => {
  try {
    return window.localStorage.getItem(IDENTITY_KEY);
  } catch {
    return null;
  }
};

/** `undefined` during server render / first paint, `null` when this browser has no identity. */
export function useStoredIdentity(): StoredIdentity | null | undefined {
  const raw = useSyncExternalStore(subscribe, rawIdentity, () => undefined);
  return useMemo(() => {
    if (raw === undefined) return undefined;
    if (!raw) return null;
    try {
      const id = JSON.parse(raw) as StoredIdentity;
      return id?.uploaderId && id.deleteToken ? id : null;
    } catch {
      return null;
    }
  }, [raw]);
}

const noop = () => () => {};
export function useOrigin(): string {
  return useSyncExternalStore(noop, () => window.location.origin, () => "");
}

export function joinUrl(origin: string, code: string): string {
  return `${origin}/join/${encodeURIComponent(code)}`;
}

export async function copyText(text: string): Promise<boolean> {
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

/** `copied` flips back after a moment; `copy(key, text)` lets one hook serve several buttons. */
export function useCopied() {
  const [copied, setCopied] = useState<string | null>(null);
  const t = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(t.current), []);
  const copy = async (key: string, text: string) => {
    if (!(await copyText(text))) return false;
    setCopied(key);
    window.clearTimeout(t.current);
    t.current = window.setTimeout(() => setCopied(null), 1600);
    return true;
  };
  return { copied, copy };
}
