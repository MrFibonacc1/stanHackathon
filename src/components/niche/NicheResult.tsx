"use client";

import { ArrowRight, Check, ExternalLink, Pencil, RotateCcw, Sparkles, Undo2, X } from "lucide-react";
import { useId, useState } from "react";
import {
  CAMPAIGN_CATEGORIES,
  api,
  type CampaignCategoryId,
  type CreatorPost,
  type NicheCorrection,
  type NicheProfile,
  type NicheShare,
} from "@/lib/api-client";
import { Motif, groupHue } from "@/components/campaigns/Cover";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Chip, ToggleChip } from "@/components/ui/Chip";
import { fieldClass } from "@/components/ui/Input";
import { Spinner } from "@/components/ui/Spinner";
import { cn } from "@/components/ui/cn";
import { PlatformMark } from "./ConnectCards";
import { FORMAT_LABELS, PLATFORM_BY_ID, TONE_LABELS, categoryLabel, compact, pct } from "./parse";
import { errText, type Subject } from "./shared";

export function nicheColor(id: CampaignCategoryId, strong = true): string {
  return `oklch(${strong ? 0.6 : 0.72} 0.15 ${groupHue(id)})`;
}

function shareTitle(s: NicheShare): string {
  const label = s.label || categoryLabel(s.niche);
  const sub = s.subNiche?.trim();
  // The keyword tagger can echo the category ("tech" under Tech); show the proper label then.
  return sub && sub.toLowerCase() !== label.toLowerCase() ? sub : label;
}

function campaignsHref(niche: CampaignCategoryId, subject: Subject): string {
  const q = subject.demo ? `?viewer=${encodeURIComponent(subject.id)}` : "";
  return `/campaigns${q}#row-${niche}`;
}

function fmtDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function NicheResult({
  profile,
  subject,
  onSaved,
  justSaved,
}: {
  profile: NicheProfile;
  subject: Subject;
  onSaved: (p: NicheProfile) => void;
  justSaved: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const main = profile.main;
  const shares = [main, ...profile.secondary];
  const label = categoryLabel(main.niche);

  return (
    <div className="flex flex-col gap-6">
      {/* headline card */}
      <section aria-labelledby="niche-headline" className="overflow-hidden rounded-lg border border-border bg-surface shadow-sm">
        <div
          className="relative isolate overflow-hidden px-5 py-6 text-white sm:px-6 sm:py-7"
          style={{ background: `linear-gradient(135deg, oklch(0.52 0.15 ${groupHue(main.niche)}), oklch(0.38 0.13 ${groupHue(main.niche) - 14}))` }}
        >
          <span aria-hidden className="pointer-events-none absolute -right-6 top-1/2 -z-10 h-[170%] -translate-y-1/2 rotate-[-10deg] text-white/20" style={{ aspectRatio: "1" }}>
            <Motif group={main.niche} className="size-full" strokeWidth={1.1} />
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-black/20 px-2.5 text-[11px] font-medium uppercase tracking-[0.08em] backdrop-blur-sm">
              <Sparkles size={12} aria-hidden /> {profile.source === "ai" ? "AI tagged" : "Keyword tagged"}
            </span>
            {profile.corrected && (
              <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-white/90 px-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-black">
                <Check size={12} strokeWidth={2.4} aria-hidden /> Corrected
              </span>
            )}
          </div>
          <h2 id="niche-headline" className="mt-4 max-w-[90%] text-[28px] font-bold leading-[32px] tracking-[-0.035em] [text-wrap:balance] sm:text-[36px] sm:leading-[40px]">
            You&apos;re a {label} creator
          </h2>
          <p className="mt-2 max-w-[560px] text-[14px] leading-[21px] text-white/85">{profile.summary}</p>
          <p className="mt-3 text-[12px] text-white/70">
            {profile.postsAnalyzed} post{profile.postsAnalyzed === 1 ? "" : "s"} read
            {profile.platforms.length > 0 && ` · ${profile.platforms.map((p) => PLATFORM_BY_ID.get(p)?.label ?? p).join(", ")}`}
            {profile.updatedAt && ` · updated ${fmtDate(profile.updatedAt)}`}
          </p>
        </div>

        <div className="flex flex-col gap-5 p-5 sm:p-6">
          {justSaved && (
            <p role="status" className="flex items-center gap-2 rounded-md bg-success/10 px-3.5 py-2.5 text-[13px] text-success">
              <Check size={15} strokeWidth={2.4} aria-hidden /> Saved. Your corrections also teach future tagging.
            </p>
          )}

          {editing ? (
            <CorrectForm
              profile={profile}
              subject={subject}
              onCancel={() => setEditing(false)}
              onSaved={(p) => {
                setEditing(false);
                onSaved(p);
              }}
            />
          ) : (
            <>
              <ShareBars shares={shares} />
              <div className="grid gap-4 sm:grid-cols-2">
                <ChipGroup title="Formats" items={profile.formats.slice(0, 4).map((f) => ({ key: f.format, label: FORMAT_LABELS[f.format] ?? f.format, share: f.share }))} />
                <ChipGroup title="Tone" items={profile.tones.slice(0, 4).map((t) => ({ key: t.tone, label: TONE_LABELS[t.tone] ?? t.tone, share: t.share }))} />
              </div>
              <div className="flex flex-wrap gap-2 border-t border-border pt-4">
                <ButtonLink href={campaignsHref(main.niche, subject)} className="max-sm:w-full">
                  See campaigns for {label} <ArrowRight size={16} aria-hidden />
                </ButtonLink>
                <Button variant="secondary" onClick={() => setEditing(true)} className="max-sm:w-full">
                  <Pencil size={15} aria-hidden /> Not quite right? Correct it
                </Button>
              </div>
            </>
          )}
        </div>
      </section>

      {/* evidence */}
      {shares.map((s, i) =>
        s.examples.length > 0 ? (
          <section key={s.niche + i} aria-label={`Example posts for ${shareTitle(s)}`}>
            <h3 className="mb-3 flex items-center gap-2 text-[14px] font-semibold">
              <span aria-hidden className="size-2 rounded-full" style={{ background: nicheColor(s.niche) }} />
              {i === 0 ? "Why we think so" : shareTitle(s)}
              <span className="font-normal text-muted">· {categoryLabel(s.niche)} {pct(s.share)}</span>
            </h3>
            <div className="grid gap-3 sm:grid-cols-3">
              {s.examples.slice(0, 3).map((p) => (
                <ExamplePost key={p.id} post={p} />
              ))}
            </div>
          </section>
        ) : null,
      )}
    </div>
  );
}

function ShareBars({ shares }: { shares: NicheShare[] }) {
  return (
    <div>
      <h3 className="label-caps mb-3">Your niche</h3>
      <ul className="flex flex-col gap-3.5">
        {shares.map((s, i) => (
          <li key={s.niche + i}>
            <div className="mb-1.5 flex items-baseline justify-between gap-3">
              <div className="min-w-0">
                <span className={cn("text-[15px]", i === 0 ? "font-semibold" : "font-medium")}>{shareTitle(s)}</span>{" "}
                <span className="ml-1 text-[12px] text-muted">
                  {[shareTitle(s).toLowerCase() !== categoryLabel(s.niche).toLowerCase() && categoryLabel(s.niche), i === 0 && "main"].filter(Boolean).join(" · ")}
                </span>
              </div>
              <span className="num shrink-0 text-[15px] font-semibold">{pct(s.share)}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden>
              <div
                className="h-full rounded-full transition-[width] duration-[600ms] ease-weft"
                style={{ width: pct(s.share), background: nicheColor(s.niche, i === 0) }}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ChipGroup({ title, items }: { title: string; items: { key: string; label: string; share: number }[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <h3 className="label-caps mb-2">{title}</h3>
      <div className="flex flex-wrap gap-1.5">
        {items.map((it) => (
          <Chip key={it.key}>
            {it.label} <span className="num text-muted">{pct(it.share)}</span>
          </Chip>
        ))}
      </div>
    </div>
  );
}

function ExamplePost({ post }: { post: CreatorPost }) {
  const p = PLATFORM_BY_ID.get(post.platform);
  const stats = [
    compact(post.views) && `${compact(post.views)} views`,
    compact(post.likes) && `${compact(post.likes)} likes`,
    !post.views && compact(post.comments) && `${compact(post.comments)} comments`,
  ].filter(Boolean) as string[];
  const text = post.title || post.caption || post.url || "Untitled post";
  return (
    <article className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4 shadow-sm">
      <div className="flex items-center gap-2">
        <PlatformMark platform={post.platform} size={22} />
        <span className="text-[12px] font-medium text-muted">{p?.label ?? post.platform}</span>
        {post.url && (
          <a href={post.url} target="_blank" rel="noopener noreferrer" className="ml-auto text-muted hover:text-text" aria-label="Open the post">
            <ExternalLink size={14} aria-hidden />
          </a>
        )}
      </div>
      <p className="line-clamp-4 break-words text-[14px] leading-[20px]">{text}</p>
      <div className="mt-auto text-[12px] text-muted num">{stats.length ? stats.join(" · ") : "No counts given"}</div>
    </article>
  );
}

/* ---------- correction ---------- */

type SecondaryEdit = { name: string; removed: boolean };

function CorrectForm({
  profile,
  subject,
  onCancel,
  onSaved,
}: {
  profile: NicheProfile;
  subject: Subject;
  onCancel: () => void;
  onSaved: (p: NicheProfile) => void;
}) {
  const subId = useId();
  const [niche, setNiche] = useState<CampaignCategoryId>(profile.main.niche);
  const [sub, setSub] = useState(profile.main.subNiche ?? "");
  const [sec, setSec] = useState<SecondaryEdit[]>(profile.secondary.map((s) => ({ name: s.subNiche ?? "", removed: false })));
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const mainChanged = niche !== profile.main.niche || sub.trim() !== (profile.main.subNiche ?? "").trim();
  const secChanged = sec.some((e, i) => e.removed || e.name.trim() !== (profile.secondary[i].subNiche ?? "").trim());
  const dirty = mainChanged || secChanged;

  async function save() {
    setSaving(true);
    setErr(null);
    try {
      const steps: NicheCorrection[] = [];
      if (mainChanged) steps.push({ main: { niche, subNiche: sub.trim() || undefined } });
      profile.secondary.forEach((s, i) => {
        const e = sec[i];
        if (e.removed) {
          // Its example posts belong to the main niche instead.
          for (const p of s.examples) steps.push({ postId: p.id, niche, subNiche: sub.trim() || undefined });
        } else if (e.name.trim() && e.name.trim() !== (s.subNiche ?? "").trim()) {
          for (const p of s.examples) steps.push({ postId: p.id, niche: s.niche, subNiche: e.name.trim() });
        }
      });
      let latest: NicheProfile | null = null;
      for (const c of steps) latest = await api.correctNiche(subject.id, subject.token, c);
      if (latest) onSaved(latest);
      else onCancel();
    } catch (e) {
      setErr(errText(e, "Could not save. Try again."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <fieldset>
        <legend className="mb-2 text-[13px] font-medium">Main niche</legend>
        <div className="flex flex-wrap gap-2">
          {CAMPAIGN_CATEGORIES.map((c) => (
            <ToggleChip key={c.id} selected={niche === c.id} onClick={() => setNiche(c.id)} dot={nicheColor(c.id)}>
              {c.label}
            </ToggleChip>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={subId} className="text-[13px] font-medium">What you make, in a few words</label>
        <div className={cn(fieldClass, "border-border hover:border-border-strong")}>
          <input
            id={subId}
            value={sub}
            maxLength={60}
            onChange={(e) => setSub(e.target.value)}
            placeholder="student life skits"
            className="w-full min-w-0 bg-transparent text-[15px] outline-none"
          />
        </div>
      </div>

      {profile.secondary.length > 0 && (
        <div>
          <div className="mb-2 text-[13px] font-medium">Other niches</div>
          <ul className="flex flex-col gap-2">
            {profile.secondary.map((s, i) => {
              const e = sec[i];
              return (
                <li key={s.niche + i} className="flex items-center gap-2">
                  <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: nicheColor(s.niche) }} />
                  <div className={cn(fieldClass, "h-10 min-w-0 flex-1 border-border", e.removed && "opacity-50")}>
                    <input
                      aria-label={`Rename ${categoryLabel(s.niche)} niche`}
                      value={e.name}
                      disabled={e.removed}
                      maxLength={60}
                      placeholder={categoryLabel(s.niche)}
                      onChange={(ev) => setSec(sec.map((x, j) => (j === i ? { ...x, name: ev.target.value } : x)))}
                      className={cn("w-full min-w-0 bg-transparent text-[14px] outline-none", e.removed && "line-through")}
                    />
                    <span className="num shrink-0 pl-2 text-[12px] text-muted">{pct(s.share)}</span>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setSec(sec.map((x, j) => (j === i ? { ...x, removed: !x.removed } : x)))}
                    aria-label={e.removed ? `Keep ${categoryLabel(s.niche)}` : `Remove ${categoryLabel(s.niche)}`}
                  >
                    {e.removed ? <Undo2 size={14} aria-hidden /> : <X size={14} aria-hidden />}
                    <span className="max-sm:hidden">{e.removed ? "Keep" : "Remove"}</span>
                  </Button>
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-[12px] leading-[17px] text-muted">Removing a niche moves its example posts into your main niche.</p>
        </div>
      )}

      {err && (
        <p role="alert" className="rounded-md bg-danger/[0.06] px-3.5 py-2.5 text-[13px] leading-[19px] text-danger">{err}</p>
      )}

      <div className="flex flex-wrap gap-2 border-t border-border pt-4">
        <Button onClick={save} disabled={!dirty || saving} className="max-sm:w-full">
          {saving ? <Spinner size={15} label="Saving" /> : <Check size={16} aria-hidden />} Save correction
        </Button>
        <Button variant="ghost" onClick={onCancel} disabled={saving} className="max-sm:w-full">
          <RotateCcw size={15} aria-hidden /> Cancel
        </Button>
      </div>
    </div>
  );
}

