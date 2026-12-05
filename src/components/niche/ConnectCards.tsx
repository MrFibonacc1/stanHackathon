"use client";

import { Check, Link2, Lock } from "lucide-react";
import { useState } from "react";
import { api, type CreatorConnections, type CreatorPlatform } from "@/lib/api-client";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { cn } from "@/components/ui/cn";
import { PLATFORMS } from "./parse";
import { errText, type Subject } from "./shared";

export type ConnState =
  | { s: "loading" }
  | { s: "ready"; data: CreatorConnections }
  | { s: "off" }
  | { s: "denied" }
  | { s: "error"; msg: string };

export function PlatformMark({ platform, size = 32 }: { platform: CreatorPlatform; size?: number }) {
  const p = PLATFORMS.find((x) => x.id === platform)!;
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-md font-bold text-white ring-1 ring-inset ring-white/15"
      style={{ background: p.color, width: size, height: size, fontSize: size * 0.44 }}
    >
      {p.letter}
    </span>
  );
}

/** Why the connect buttons are off, in plain words, or null when they work. */
function disabledReason(state: ConnState, subject: Subject): string | null {
  if (state.s === "off") return "Account connections are being switched on. Paste your posts below in the meantime.";
  if (state.s === "denied") return "We could not confirm it is you from this browser. Add your data again to get a fresh key.";
  if (state.s === "error") return state.msg;
  if (state.s === "ready" && !state.data.available) {
    // One shared reason reads better once, under the cards, than three times.
    const reasons = new Set(state.data.platforms.map((p) => p.reason).filter(Boolean));
    return reasons.size === 1 ? [...reasons][0]! : "Account logins are not set up on this server yet. Paste your posts below instead.";
  }
  if (subject.demo) return "Connecting accounts needs your own web. Demo personas can paste posts below instead.";
  return null;
}

export function ConnectCards({
  subject,
  state,
  onRefresh,
  onAnalyze,
  analyzing,
}: {
  subject: Subject;
  state: ConnState;
  onRefresh: () => void;
  onAnalyze: (platforms: CreatorPlatform[]) => void;
  analyzing: boolean;
}) {
  const [busy, setBusy] = useState<CreatorPlatform | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const reason = disabledReason(state, subject);
  const rows = state.s === "ready" ? state.data.platforms : [];
  const connected = rows.filter((r) => r.connected).map((r) => r.platform);
  const sharedReason = state.s === "ready" && !state.data.available && new Set(rows.map((r) => r.reason)).size === 1;

  async function connect(platform: CreatorPlatform) {
    setErr(null);
    setBusy(platform);
    try {
      const { connectSessionToken } = await api.creatorConnectSession(subject.id, subject.token, platform);
      const { default: Nango } = await import("@nangohq/frontend");
      const nango = new Nango();
      const ui = nango.openConnectUI({
        sessionToken: connectSessionToken,
        detectClosedAuthWindow: true,
        themeOverride: document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light",
        onEvent: (event) => {
          if (event.type === "connect") {
            onRefresh();
          } else if (event.type === "error") {
            setErr(event.payload.errorMessage || "The login did not finish. Try again.");
          } else if (event.type === "close") {
            setBusy(null);
            onRefresh();
            ui.close();
          }
        },
      });
    } catch (e) {
      setErr(errText(e, "Could not open the login. Try again."));
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="connect-title">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="connect-title" className="text-[17px] font-semibold tracking-[-0.01em]">Connect your accounts</h2>
          <p className="mt-1 text-[14px] leading-[21px] text-muted">
            Official login popups. Stan Campaigns reads your bio and last 30 to 50 posts; it never sees your password.
          </p>
        </div>
        {connected.length > 0 && (
          <Button size="sm" onClick={() => onAnalyze(connected)} disabled={analyzing}>
            {analyzing ? <Spinner size={14} label="Analysing" /> : null}
            Analyse connected accounts
          </Button>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {PLATFORMS.map((p) => {
          const row = rows.find((r) => r.platform === p.id);
          const isOn = !!row?.connected;
          return (
            <div key={p.id} className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4 shadow-sm">
              <div className="flex items-center gap-3">
                <PlatformMark platform={p.id} />
                <div className="min-w-0 flex-1">
                  <div className="text-[15px] font-semibold">{p.label}</div>
                  <div className="text-[12px] text-muted">
                    {state.s === "loading" ? "Checking…" : isOn ? "Connected" : "Not connected"}
                  </div>
                </div>
                {isOn && (
                  <Badge tone="success">
                    <Check size={12} strokeWidth={2.4} aria-hidden /> On
                  </Badge>
                )}
              </div>
              {row?.reason && !isOn && !sharedReason && <p className="text-[12px] leading-[17px] text-muted">{row.reason}</p>}
              <Button
                variant={isOn ? "secondary" : "primary"}
                size="sm"
                className="w-full"
                disabled={!!reason || (!!row?.reason && !isOn) || state.s !== "ready" || busy !== null}
                onClick={() => connect(p.id)}
              >
                {busy === p.id ? <Spinner size={14} label="Opening login" /> : reason ? <Lock size={14} aria-hidden /> : <Link2 size={14} aria-hidden />}
                {isOn ? "Reconnect" : `Connect ${p.label}`}
              </Button>
            </div>
          );
        })}
      </div>

      {(reason || err) && (
        <p
          role={err ? "alert" : undefined}
          className={cn(
            "mt-3 rounded-md px-3.5 py-2.5 text-[13px] leading-[19px]",
            err ? "bg-danger/[0.06] text-danger" : "bg-surface-2 text-muted",
          )}
        >
          {err ?? reason}
        </p>
      )}
    </section>
  );
}
