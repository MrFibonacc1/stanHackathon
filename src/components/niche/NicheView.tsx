"use client";

import { RefreshCw, Target } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, type CreatorPlatform, type CreatorPost, type NicheProfile, type UploaderSummary } from "@/lib/api-client";
import { useStoredIdentity } from "@/components/invites/shared";
import { Button, ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Panel";
import { Spinner } from "@/components/ui/Spinner";
import { ConnectCards, type ConnState } from "./ConnectCards";
import { NicheResult } from "./NicheResult";
import { PastePanel } from "./PastePanel";
import { NICHE_OFF, errText, isDenied, isOff, type Subject } from "./shared";

type ProfileState =
  | { s: "loading" }
  | { s: "none" }
  | { s: "ready"; profile: NicheProfile }
  | { s: "off" }
  | { s: "error"; msg: string };

/** /niche: connect accounts or paste posts, see the detected niche with evidence, and correct it. */
export function NicheView() {
  const sp = useSearchParams();
  const viewerParam = sp.get("viewer")?.trim().toLowerCase() || null;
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

  // You, with your token; or, in demo "view as" mode, the seed persona on screen.
  const subject: Subject | null | undefined = useMemo(() => {
    if (identity === undefined) return undefined;
    const me = identity ? { id: identity.uploaderId, token: identity.deleteToken, name: identity.name, demo: false } : null;
    if (!viewerParam || (me && viewerParam === me.id)) return me;
    if (!uploaders) return undefined;
    const seed = uploaders.find((u) => u.id === viewerParam && u.isSeed);
    return seed ? { id: seed.id, token: "", name: seed.name, demo: true } : me;
  }, [identity, viewerParam, uploaders]);

  return (
    <div className="mx-auto w-full max-w-[880px] pb-10">
      <header className="mb-8 mt-2 md:mb-10">
        <h1 className="display text-[34px] leading-[1.05] md:text-[48px]">Your niche</h1>
        <p className="mt-3 max-w-[580px] text-[15px] leading-[23px] text-muted">
          Weft reads your recent posts, tags each one, and weighs your best performers most. You see what you&apos;re known for, with the posts that prove it, and you can fix it.
        </p>
      </header>

      {subject === undefined ? (
        <Centered><Spinner size={20} label="Loading" /></Centered>
      ) : subject === null ? (
        <EmptyState
          icon={<Target />}
          title="Add your data first"
          actions={<ButtonLink href="/upload">Add your data</ButtonLink>}
        >
          Your niche is saved to your own web, so Weft needs that first. Add your LinkedIn or Instagram export; it takes about a minute.
        </EmptyState>
      ) : (
        <NicheBody key={`${subject.id}|${subject.token}`} subject={subject} />
      )}
    </div>
  );
}

function NicheBody({ subject }: { subject: Subject }) {
  const [profile, setProfile] = useState<ProfileState>({ s: "loading" });
  const [conn, setConn] = useState<ConnState>({ s: "loading" });
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeErr, setAnalyzeErr] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const [showInputs, setShowInputs] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let off = false;
    api
      .nicheProfile(subject.id)
      .then((p) => !off && setProfile(p ? { s: "ready", profile: p } : { s: "none" }))
      .catch((e) => !off && setProfile(isOff(e) ? { s: "off" } : { s: "error", msg: errText(e) }));
    return () => {
      off = true;
    };
  }, [subject.id, reloadKey]);

  const loadConnections = useCallback(() => {
    api
      .creatorConnections(subject.id, subject.token)
      .then((data) => setConn({ s: "ready", data }))
      .catch((e) => setConn(isOff(e) ? { s: "off" } : isDenied(e) ? { s: "denied" } : { s: "error", msg: errText(e) }));
  }, [subject.id, subject.token]);
  useEffect(() => {
    if (subject.demo) return;
    loadConnections();
  }, [loadConnections, subject.demo]);

  async function analyze(opts: { posts?: CreatorPost[]; bio?: string; platforms?: CreatorPlatform[] }) {
    setAnalyzing(true);
    setAnalyzeErr(null);
    setJustSaved(false);
    try {
      // `bio` rides along in the request body (the server reads it when present).
      const body = opts.bio ? opts : { posts: opts.posts, platforms: opts.platforms };
      const p = await api.analyzeNiche(subject.id, subject.token, body);
      setProfile({ s: "ready", profile: p });
      setShowInputs(false);
      // The main panel scrolls, not the window.
      requestAnimationFrame(() => document.getElementById("niche-headline")?.scrollIntoView({ behavior: "smooth", block: "center" }));
    } catch (e) {
      setAnalyzeErr(isDenied(e) && subject.demo ? "Demo personas can't save a niche. Add your own data to try it on your posts." : errText(e, "Could not analyse your posts. Try again."));
    } finally {
      setAnalyzing(false);
    }
  }

  const inputs = (
    <div className="flex flex-col gap-6">
      <ConnectCards
        subject={subject}
        state={subject.demo ? { s: "denied" } : conn}
        onRefresh={loadConnections}
        analyzing={analyzing}
        onAnalyze={(platforms) => analyze({ platforms })}
      />
      <PastePanel analyzing={analyzing} error={analyzeErr} onAnalyze={(posts, bio) => analyze({ posts, bio })} />
    </div>
  );

  return (
    <div className="flex flex-col gap-8">
      {subject.demo && (
        <p className="-mt-4 rounded-md bg-surface-2 px-3.5 py-2.5 text-[13px] leading-[19px] text-muted">
          Demo: showing {subject.name ?? "this persona"}&apos;s niche.
        </p>
      )}

      {profile.s === "loading" ? (
        <Centered><Spinner size={20} label="Loading your niche" /></Centered>
      ) : profile.s === "error" ? (
        <EmptyState
          title="Could not load your niche"
          actions={
            <Button variant="secondary" onClick={() => { setProfile({ s: "loading" }); setReloadKey((k) => k + 1); }}>
              <RefreshCw size={15} aria-hidden /> Try again
            </Button>
          }
        >
          {profile.msg}
        </EmptyState>
      ) : profile.s === "ready" ? (
        <>
          <NicheResult
            profile={profile.profile}
            subject={subject}
            justSaved={justSaved}
            onSaved={(p) => {
              setProfile({ s: "ready", profile: p });
              setJustSaved(true);
            }}
          />
          <section aria-label="Update your niche" className="border-t border-border pt-6">
            {showInputs ? (
              inputs
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-[14px] text-muted">Posted something new? Run it again with fresh posts.</p>
                <Button variant="secondary" onClick={() => setShowInputs(true)}>
                  <RefreshCw size={15} aria-hidden /> Analyse again
                </Button>
              </div>
            )}
          </section>
        </>
      ) : (
        <>
          {profile.s === "off" && (
            <p className="-mt-2 rounded-md bg-surface-2 px-3.5 py-2.5 text-[13px] leading-[19px] text-muted">{NICHE_OFF}</p>
          )}
          {inputs}
        </>
      )}
    </div>
  );
}

function Centered({ children }: { children: ReactNode }) {
  return <div className="flex justify-center py-16">{children}</div>;
}
