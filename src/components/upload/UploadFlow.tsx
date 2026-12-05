"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useRef, useState, type FormEvent } from "react";
import { api, writeIdentity } from "@/lib/api-client";
import { finalizeUpload, parseFiles, type ParseSummary } from "@/lib/parsers";
import type { ParsedUpload } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { ToggleChip } from "@/components/ui/Chip";
import { Input } from "@/components/ui/Input";
import { Spinner } from "@/components/ui/Spinner";
import { AlertIcon, ArrowRightIcon, InstagramIcon, LinkedInIcon, LockIcon } from "@/components/ui/icons";
import { Compass, FlaskConical } from "lucide-react";
import { InviteBanner, useUploadInvite } from "@/components/invites/InviteBanner";
import { BuildOverlay } from "./BuildOverlay";
import { DropZone, type ZoneMessage, type ZoneStatus } from "./DropZone";
import { HowTo } from "./HowTo";
import { Preview } from "./Preview";

type Platform = "linkedin" | "instagram";
type Partial_ = Pick<ParsedUpload, "linkedin" | "instagram" | "stats">;
interface Parsed { partial: Partial_; summary: ParseSummary }

const LI_COLOR = "var(--l-linkedin)";
const IG_COLOR = "var(--l-ig-followers)";

const NICHES = [
  "Fintech", "AI", "Software", "Design", "Startups", "Marketing", "Creator economy", "E-commerce",
  "Health", "Education", "Climate", "Gaming", "Music", "Film", "Fashion", "Food", "Fitness",
];

/** Bundled fake exports. The coordinator copies `sample-data/` to `public/samples/`. */
const SAMPLE_ZIPS = [
  "/samples/Basic_LinkedInDataExport_12-05-2026.zip",
  "/samples/instagram-jordan.avery-2026-12-05-aB3xK9Qz.zip",
];
const SAMPLE_LOOSE = [
  "/samples/linkedin/Connections.csv",
  "/samples/linkedin/Profile.csv",
  "/samples/linkedin/Positions.csv",
  "/samples/linkedin/Education.csv",
  "/samples/linkedin/Skills.csv",
  "/samples/linkedin/Invitations.csv",
  "/samples/linkedin/messages.csv",
  "/samples/linkedin/Endorsement_Received_Info.csv",
  "/samples/linkedin/Endorsement_Given_Info.csv",
  "/samples/linkedin/Recommendations_Received.csv",
  "/samples/linkedin/Recommendations_Given.csv",
  "/samples/instagram/connections/followers_and_following/followers_1.json",
  "/samples/instagram/connections/followers_and_following/following.json",
  "/samples/instagram/your_instagram_activity/likes/liked_posts.json",
  "/samples/instagram/your_instagram_activity/likes/liked_comments.json",
  "/samples/instagram/your_instagram_activity/comments/post_comments_1.json",
  "/samples/instagram/your_instagram_activity/comments/reels_comments.json",
  "/samples/instagram/your_instagram_activity/story_interactions/story_likes.json",
  "/samples/instagram/ads_information/instagram_ads_and_businesses/other_categories_used_to_reach_you.json",
  "/samples/instagram/personal_information/personal_information/personal_information.json",
];
const SAMPLE_ME = { name: "Jordan Avery", linkedin: "https://www.linkedin.com/in/jordan-avery", instagram: "jordan.avery" };

const OK_EXT = /\.(zip|csv|json|html?)$/i;
const fileKey = (f: File) => `${f.name}:${f.size}`;
const n = (v: number) => v.toLocaleString("en-US");
const plural = (v: number, one: string, many: string) => `${n(v)} ${v === 1 ? one : many}`;

function validLinkedIn(raw: string): boolean {
  const v = raw.trim();
  if (!v) return false;
  if (/linkedin\.com\/in\/[^/?#\s]+/i.test(v)) return true;
  return !/[\s/]/.test(v) && !v.includes(".") && /^[\p{L}\p{N}%_-]{3,100}$/u.test(v);
}
function validInstagram(raw: string): boolean {
  const v = raw.trim().replace(/^@/, "");
  if (!v) return false;
  if (/instagram\.com\/(_u\/)?[a-z0-9._]{1,30}/i.test(v)) return true;
  return /^[a-z0-9._]{1,30}$/i.test(v);
}

/** Problems we can name before parsing: empty files and file types no export contains. */
function precheck(files: File[], platform: Platform): { ok: File[]; problem: ZoneMessage | null } {
  const ok: File[] = [];
  let problem: ZoneMessage | null = null;
  for (const f of files) {
    if (f.size === 0) {
      problem = { title: `${f.name} is empty.`, action: "The download may have been cut short. Download the export again and drop the new file." };
    } else if (!OK_EXT.test(f.name)) {
      const ext = f.name.includes(".") ? `.${f.name.split(".").pop()}` : "that kind of";
      problem = {
        title: `We cannot read ${ext} files.`,
        action:
          platform === "linkedin"
            ? "We need the .zip from LinkedIn’s email, or Connections.csv from inside it."
            : "We need the .zip from Instagram, or followers_1.json and following.json from inside it.",
      };
    } else ok.push(f);
  }
  return { ok, problem };
}

export function UploadFlow({ inviteCode }: { inviteCode?: string } = {}) {
  const router = useRouter();
  const invite = useUploadInvite(inviteCode);
  const [thanks, setThanks] = useState<string | null>(null);
  const [files, setFiles] = useState<Record<Platform, File[]>>({ linkedin: [], instagram: [] });
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [parsing, setParsing] = useState(false);
  const [progress, setProgress] = useState<{ pct: number; label: string } | null>(null);
  const [precheckError, setPrecheckError] = useState<Record<Platform, ZoneMessage | null>>({ linkedin: null, instagram: null });
  const [sampleState, setSampleState] = useState<"idle" | "loading" | "error">("idle");
  const [isSample, setIsSample] = useState(false);

  const [name, setName] = useState("");
  const [linkedin, setLinkedin] = useState("");
  const [instagram, setInstagram] = useState("");
  const [niches, setNiches] = useState<string[]>([]);
  const [consent, setConsent] = useState(false);
  const [tried, setTried] = useState(false);
  const [phase, setPhase] = useState<"form" | "building">("form");
  const [submitError, setSubmitError] = useState<string | null>(null);

  const runId = useRef(0);
  const touched = useRef({ name: false, linkedin: false, instagram: false });
  const formRef = useRef<HTMLDivElement>(null);

  const run = useCallback(async (next: Record<Platform, File[]>, sample = false) => {
    const all = [...next.linkedin, ...next.instagram];
    const id = ++runId.current;
    if (all.length === 0) {
      setParsed(null);
      setParsing(false);
      setProgress(null);
      return;
    }
    setParsing(true);
    setProgress({ pct: 0, label: "Opening files" });
    setSubmitError(null);
    let result: Parsed;
    try {
      result = await parseFiles(all, (pct, label) => {
        if (runId.current === id) setProgress({ pct, label });
      });
    } catch (err) {
      // parseFiles is written not to throw; this is a last line of defence.
      result = {
        partial: { stats: { rowsSeen: 0, rowsDropped: 0 } },
        summary: { files: [], warnings: [err instanceof Error ? err.message : "The files could not be read."], guess: {} },
      };
    }
    if (runId.current !== id) return;
    setParsed(result);
    setParsing(false);
    setProgress(null);

    // Prefill from what the files say, without overwriting anything the person typed.
    const g = result.summary.guess as ParseSummary["guess"] & { linkedin?: string };
    const liGuess = g.linkedin ? `https://www.linkedin.com/in/${g.linkedin}` : sample ? SAMPLE_ME.linkedin : "";
    const igGuess = g.instagram ?? (sample ? SAMPLE_ME.instagram : "");
    const nameGuess = g.name ?? (sample ? SAMPLE_ME.name : "");
    if (!touched.current.name && nameGuess) setName(nameGuess);
    if (!touched.current.linkedin && liGuess && result.summary.linkedin) setLinkedin(liGuess);
    if (!touched.current.instagram && igGuess && result.summary.instagram) setInstagram(igGuess);
  }, []);

  const addFiles = (platform: Platform, incoming: File[]) => {
    const { ok, problem } = precheck(incoming, platform);
    setPrecheckError((p) => ({ ...p, [platform]: problem }));
    if (ok.length === 0) return;
    const seen = new Set(files[platform].map(fileKey));
    // A new .zip replaces what was there; loose files add up (Connections.csv, then Positions.csv...).
    const replacing = ok.some((f) => /\.zip$/i.test(f.name));
    const next = { ...files, [platform]: replacing ? ok : [...files[platform], ...ok.filter((f) => !seen.has(fileKey(f)))] };
    setFiles(next);
    setIsSample(false);
    void run(next);
  };

  const clearZone = (platform: Platform) => {
    const next = { ...files, [platform]: [] };
    setFiles(next);
    setPrecheckError((p) => ({ ...p, [platform]: null }));
    void run(next);
  };

  const loadSamples = async () => {
    setSampleState("loading");
    const grab = async (url: string): Promise<File | null> => {
      try {
        const res = await fetch(url);
        const type = res.headers.get("content-type") ?? "";
        if (!res.ok || type.includes("text/html")) return null;
        const blob = await res.blob();
        if (blob.size === 0) return null;
        return new File([blob], decodeURIComponent(url.split("/").pop() ?? "sample"), { type: blob.type });
      } catch {
        return null;
      }
    };
    let got = (await Promise.all(SAMPLE_ZIPS.map(grab))).filter((f): f is File => f !== null);
    if (got.length < SAMPLE_ZIPS.length) {
      const loose = (await Promise.all(SAMPLE_LOOSE.map(grab))).filter((f): f is File => f !== null);
      if (loose.length > got.length) got = loose;
    }
    if (got.length === 0) {
      setSampleState("error");
      return;
    }
    const isIg = (f: File) => /^(instagram-|followers|following|liked_|post_comments|reels_comments|story_likes|other_categories|personal_information)/i.test(f.name);
    const next = { linkedin: got.filter((f) => !isIg(f)), instagram: got.filter(isIg) };
    touched.current = { name: false, linkedin: false, instagram: false };
    setName("");
    setLinkedin("");
    setInstagram("");
    setFiles(next);
    setPrecheckError({ linkedin: null, instagram: null });
    setIsSample(true);
    setSampleState("idle");
    await run(next, true);
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  /* ---------- derived state ---------- */

  const summary = parsed?.summary;
  const li = summary?.linkedin;
  const ig = summary?.instagram;
  const liPeople = li?.connections ?? 0;
  const igPeople = (ig?.followers ?? 0) + (ig?.following ?? 0);
  const hasData = liPeople + igPeople > 0;

  const extra = useMemo(() => {
    const l = parsed?.partial.linkedin;
    const companies = new Set<string>();
    const schools = new Set<string>();
    for (const c of l?.connections ?? []) if (c.company) companies.add(c.company.trim().toLowerCase());
    for (const p of l?.positions ?? []) if (p.company) companies.add(p.company.trim().toLowerCase());
    for (const e of l?.education ?? []) if (e.school) schools.add(e.school.trim().toLowerCase());
    return { companies: companies.size, schools: schools.size };
  }, [parsed]);

  const zone = (platform: Platform): { status: ZoneStatus; error: ZoneMessage | null; result?: string; note?: string } => {
    const own = files[platform];
    const other: Platform = platform === "linkedin" ? "instagram" : "linkedin";
    const people = platform === "linkedin" ? liPeople : igPeople;
    const found = platform === "linkedin" ? Boolean(li) : Boolean(ig);
    const pre = precheckError[platform];
    if (parsing && own.length > 0) return { status: "parsing", error: null };
    if (people > 0) {
      const result =
        platform === "linkedin"
          ? plural(li!.connections, "connection", "connections")
          : `${plural(ig!.followers, "follower", "followers")} · ${n(ig!.following)} following`;
      const note = own.length === 0 ? "Found in the files on the other side." : undefined;
      return { status: "done", error: null, result, note };
    }
    if (pre && (own.length === 0 || !parsed)) return { status: "error", error: pre };
    if (own.length === 0 || !parsed) return { status: "idle", error: null };

    // Files were dropped here but gave us nobody for this platform. Say why.
    const warn = summary!.warnings;
    const names = own.map((f) => f.name).join(" ");
    const otherFound = other === "linkedin" ? liPeople > 0 : igPeople > 0;
    if (found) {
      return {
        status: "error",
        error: {
          title: platform === "linkedin" ? "We found the file, but there are no connections in it." : "We found the files, but the lists are empty.",
          action:
            platform === "linkedin"
              ? "Request the export again with “Connections” ticked."
              : "Export again with “Followers and following” ticked and date range set to All time.",
        },
      };
    }
    if (platform === "instagram" && (/\.html?(\s|$)/i.test(names) || warn.some((w) => /html/i.test(w)))) {
      return {
        status: "error",
        error: {
          title: "This Instagram export is HTML. We need JSON.",
          action: "Request it again and set Format to JSON (and Date range to All time) before you start the export.",
        },
      };
    }
    if (otherFound && files[other].length === 0) {
      return {
        status: "error",
        error: {
          title: platform === "linkedin" ? "That was an Instagram file." : "That was a LinkedIn file.",
          action: `No problem: we counted it on the other side. Drop your ${platform === "linkedin" ? "LinkedIn" : "Instagram"} export here when you have it.`,
        },
      };
    }
    const specific = warn.find((w) => own.some((f) => w.includes(f.name)));
    return {
      status: "error",
      error:
        platform === "linkedin"
          ? {
              title: "This looks like the wrong file.",
              action: specific ?? "We need the .zip from LinkedIn’s email, or Connections.csv from inside it.",
            }
          : {
              title: "This looks like the wrong file.",
              action: specific ?? "We need the Instagram .zip, or followers_1.json and following.json from inside it.",
            },
    };
  };

  const liZone = zone("linkedin");
  const igZone = zone("instagram");

  const liOk = validLinkedIn(linkedin);
  const igOk = validInstagram(instagram);
  const errors = {
    name: name.trim() ? null : "Add the name people know you by.",
    linkedin: linkedin.trim() && !liOk ? "That does not look like a profile link. It should look like linkedin.com/in/your-name." : null,
    instagram: instagram.trim() && !igOk ? "Handles use letters, numbers, dots and underscores only." : null,
    identity: liOk || igOk ? null : "Add at least one: your LinkedIn profile link or your Instagram handle.",
    consent: consent ? null : "Tick the box to continue.",
  };
  const formValid = !errors.name && !errors.linkedin && !errors.instagram && !errors.identity && !errors.consent;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    setSubmitError(null);
    if (!parsed || !hasData) return;
    if (!formValid) {
      formRef.current?.querySelector<HTMLElement>("[aria-invalid='true'], input[type='checkbox']:not(:checked)")?.focus();
      return;
    }
    let payload: ParsedUpload;
    try {
      const g = parsed.summary.guess;
      payload = finalizeUpload(parsed.partial, {
        name: name.trim(),
        linkedin: liOk ? linkedin.trim() : undefined,
        instagram: igOk ? instagram.trim() : undefined,
        headline: g.headline,
        location: g.location,
        niches,
      });
      if (invite.s === "valid") payload = { ...payload, inviteCode: invite.code };
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Something in the form is not right. Check your profile link and handle.");
      return;
    }
    setPhase("building");
    const started = Date.now();
    try {
      const res = await api.upload(payload);
      writeIdentity({ uploaderId: res.uploaderId, deleteToken: res.deleteToken, name: payload.uploader.name });
      if (res.invite) {
        const who = res.invite.inviterName.trim().split(/\s+/)[0] || res.invite.inviterName;
        const pct = res.invite.welcomeDiscountPct;
        setThanks(`Thanks for joining through ${who}'s invite.${pct ? ` Your ${pct}% welcome discount is earned (pending).` : ""} ${who} gets the credit for inviting you.`);
      }
      // Hold the status screen long enough to read (1.2s, or 2.8s with a thank-you line), never longer than needed.
      const wait = Math.max(0, (res.invite ? 2800 : 1200) - (Date.now() - started));
      window.setTimeout(() => router.push("/explore"), wait);
    } catch (err) {
      setPhase("form");
      const msg = err instanceof Error ? err.message : "";
      setSubmitError(
        `We could not save your web${msg ? ` (${msg})` : ""}. Nothing was lost: your files are still loaded here. Try again in a moment.`,
      );
    }
  };

  const buildLines = [
    `Linking ${n(liPeople + igPeople)} people`,
    "Finding shared schools and companies",
    "Measuring distances",
  ];

  return (
    <>
      {phase === "building" && <BuildOverlay lines={buildLines} note={thanks} />}
      <InviteBanner state={invite} />

      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-14 pb-28 md:pb-0">
        {/* 1. files */}
        <section aria-labelledby="files-title">
          <StepHeading id="files-title" num="01" title="Add your files" hint="One is enough. Both gives you a fuller web." />
          <div className="mt-6 grid gap-6 md:grid-cols-2 md:gap-4">
            <div className="flex flex-col gap-3">
              <DropZone
                title="LinkedIn export"
                color={LI_COLOR}
                icon={<LinkedInIcon size={16} />}
                accepts={<>The <span className="num text-text">.zip</span> from LinkedIn, or <span className="num text-text">Connections.csv</span> from inside it.</>}
                status={liZone.status}
                error={liZone.error}
                result={liZone.result}
                note={liZone.note}
                fileNames={files.linkedin.map((f) => f.name)}
                progress={progress}
                onFiles={(f) => addFiles("linkedin", f)}
                onClear={() => clearZone("linkedin")}
              />
              <HowTo platform="linkedin" color={LI_COLOR} />
            </div>
            <div className="flex flex-col gap-3">
              <DropZone
                title="Instagram export"
                color={IG_COLOR}
                icon={<InstagramIcon size={16} />}
                accepts={<>The <span className="num text-text">.zip</span> from Instagram (JSON format), or <span className="num text-text">followers_1.json</span> and <span className="num text-text">following.json</span>.</>}
                status={igZone.status}
                error={igZone.error}
                result={igZone.result}
                note={igZone.note}
                fileNames={files.instagram.map((f) => f.name)}
                progress={progress}
                onFiles={(f) => addFiles("instagram", f)}
                onClear={() => clearZone("instagram")}
              />
              <HowTo platform="instagram" color={IG_COLOR} />
            </div>
          </div>

          <div className="mt-6 flex flex-col gap-4 rounded-lg border border-border bg-surface-2/60 p-4 sm:flex-row sm:items-center sm:justify-between dark:bg-surface">
            <div className="min-w-0">
              <p className="text-[14px] font-semibold leading-5">Waiting on your export?</p>
              <p className="mt-0.5 text-[13px] leading-[18px] text-muted">Use our made-up sample files, or look around the demo web.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={loadSamples}
                disabled={sampleState === "loading" || parsing}
                className="inline-flex h-10 items-center gap-2 rounded-pill border border-border bg-surface px-4 text-[14px] font-medium text-text shadow-sm transition-colors duration-[160ms] hover:bg-surface-2 disabled:text-faint dark:bg-surface-2 dark:hover:bg-surface-3"
              >
                {sampleState === "loading" ? <Spinner size={14} /> : <FlaskConical size={16} strokeWidth={1.75} className="text-muted" aria-hidden />}
                Try with sample files
              </button>
              <Link
                href="/explore?demo=1"
                className="inline-flex h-10 items-center gap-2 rounded-pill border border-border bg-surface px-4 text-[14px] font-medium text-text shadow-sm transition-colors duration-[160ms] hover:bg-surface-2 dark:bg-surface-2 dark:hover:bg-surface-3"
              >
                <Compass size={16} strokeWidth={1.75} className="text-muted" aria-hidden />
                Explore the demo web
              </Link>
            </div>
          </div>
          {sampleState === "error" && (
            <p role="alert" className="mt-3 flex gap-2 text-[13px] leading-[18px] text-danger">
              <AlertIcon className="mt-px shrink-0" />
              <span>
                The sample files could not be loaded. You can still{" "}
                <Link href="/explore?demo=1" className="underline underline-offset-4">explore the demo web</Link> without uploading.
              </span>
            </p>
          )}

          <p className="mt-4 flex items-start gap-2.5 px-1 text-[13px] leading-[19px] text-muted">
            <LockIcon className="mt-px shrink-0" />
            <span>
              Files are read in this browser tab. We keep names, companies, job titles and public profile links only.
              Emails and phone numbers never leave your device. If you add your LinkedIn messages or Instagram DMs,
              likes and comments, they are read here only to count how often you interact with each person. DM and
              message text never leaves your device.
            </span>
          </p>
        </section>

        {/* 2. preview */}
        {summary && summary.files.length + summary.warnings.length > 0 && !parsing && (
          <section aria-labelledby="preview-title" className="animate-rise">
            <StepHeading
              id="preview-title"
              num="02"
              title="What we found"
              hint={isSample ? "These are made-up sample files for a fictional person, Jordan Avery." : undefined}
            />
            <div className="mt-6">
              <Preview summary={summary} extra={extra} />
            </div>
          </section>
        )}

        {/* 3. about you */}
        {hasData && !parsing && (
          <section aria-labelledby="you-title" className="animate-rise scroll-mt-6" ref={formRef}>
            <StepHeading
              id="you-title"
              num="03"
              title="Which one is you?"
              hint="Exports list everyone you know, but not which profile is yours. Your own link or handle is how your web joins other people’s."
            />
            <div className="mt-6 flex flex-col gap-6 rounded-lg border border-border bg-surface p-5 shadow-sm sm:p-6">
              <Input
                label="Your name"
                name="name"
                autoComplete="name"
                value={name}
                onChange={(e) => {
                  touched.current.name = true;
                  setName(e.target.value);
                }}
                error={tried ? errors.name : null}
                required
              />
              <div className="grid gap-6 md:grid-cols-2 md:gap-4">
                <Input
                  label="Your LinkedIn profile link"
                  name="linkedin"
                  inputMode="url"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="linkedin.com/in/your-name"
                  value={linkedin}
                  onChange={(e) => {
                    touched.current.linkedin = true;
                    setLinkedin(e.target.value);
                  }}
                  error={errors.linkedin}
                  hint="Open your LinkedIn profile and copy the address."
                />
                <Input
                  label="Your Instagram handle"
                  name="instagram"
                  prefix="@"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="your.handle"
                  value={instagram.replace(/^@/, "")}
                  onChange={(e) => {
                    touched.current.instagram = true;
                    setInstagram(e.target.value);
                  }}
                  error={errors.instagram}
                />
              </div>
              <p
                className={`-mt-2 text-[13px] leading-[18px] ${tried && errors.identity ? "text-danger" : "text-muted"}`}
                role={tried && errors.identity ? "alert" : undefined}
              >
                {tried && errors.identity ? errors.identity : "At least one of the two is needed. Both is better."}
              </p>

              <fieldset>
                <legend className="text-[13px] font-medium leading-[18px] text-text">
                  Your niches <span className="font-normal text-muted">· optional</span>
                </legend>
                <p className="mt-1 text-[13px] leading-[18px] text-muted">Pick what you work on or care about. We show how close you are to each.</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {NICHES.map((nc) => (
                    <ToggleChip
                      key={nc}
                      selected={niches.includes(nc)}
                      onClick={() => setNiches((cur) => (cur.includes(nc) ? cur.filter((x) => x !== nc) : [...cur, nc]))}
                    >
                      {nc}
                    </ToggleChip>
                  ))}
                </div>
              </fieldset>

              <div className="border-t border-border pt-6">
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                    aria-describedby="consent-more"
                    className="mt-px size-5 shrink-0 cursor-pointer rounded-[5px] accent-[var(--primary)]"
                  />
                  <span className="text-[15px] leading-[22px]">
                    I agree that my contact list will be used to build a shared web visible to other members.
                  </span>
                </label>
                <p id="consent-more" className="mt-2 pl-8 text-[13px] leading-[18px] text-muted">
                  We send names, companies, job titles and public profile links or usernames. Emails, phone numbers,
                  birth dates, addresses and messages are dropped in your browser and never leave this device. You can
                  delete your data later.
                </p>
                {tried && errors.consent && (
                  <p role="alert" className="mt-2 pl-8 text-[13px] leading-[18px] text-danger">
                    {errors.consent}
                  </p>
                )}
              </div>
            </div>
          </section>
        )}

        {submitError && (
          <p role="alert" className="flex gap-3 rounded-lg border border-danger/40 bg-danger/[0.05] px-4 py-3 text-[13px] leading-[18px]">
            <AlertIcon className="mt-px shrink-0 text-danger" />
            <span>
              {submitError}{" "}
              <Link href="/explore?demo=1" className="underline underline-offset-4">
                Explore the demo web meanwhile
              </Link>
            </span>
          </p>
        )}

        {/* actions: sticky bar on phones */}
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-bg/90 px-4 py-3 backdrop-blur-md md:static md:rounded-lg md:border md:bg-surface md:px-4 md:py-3 md:shadow-sm md:backdrop-blur-none">
          <div className="flex items-center gap-4 md:justify-between">
            <p className="hidden text-[13px] leading-[18px] text-muted md:block">
              {hasData
                ? formValid
                  ? "Ready when you are."
                  : "Fill in the last step above to continue."
                : "Add at least one file to continue."}
            </p>
            <Button type="submit" size="lg" disabled={!hasData || parsing || phase === "building"} className="w-full md:w-auto">
              Build my web <ArrowRightIcon />
            </Button>
          </div>
        </div>
      </form>
    </>
  );
}

function StepHeading({ id, num, title, hint }: { id: string; num: string; title: string; hint?: string }) {
  return (
    <div>
      <div className="flex items-center gap-3">
        <span className="num grid size-7 shrink-0 place-items-center rounded-full bg-surface-2 text-[12px] text-muted">{Number(num)}</span>
        <h2 id={id} className="text-[22px] font-semibold leading-7 tracking-[-0.025em]">
          {title}
        </h2>
      </div>
      {hint && <p className="mt-2 max-w-[620px] text-[15px] leading-[23px] text-muted md:pl-10">{hint}</p>}
    </div>
  );
}
