"use client";

import { ClipboardPaste, Wand2 } from "lucide-react";
import { useId, useMemo, useState } from "react";
import type { CreatorPlatform, CreatorPost } from "@/lib/api-client";
import { Button } from "@/components/ui/Button";
import { ToggleChip } from "@/components/ui/Chip";
import { fieldClass } from "@/components/ui/Input";
import { Spinner } from "@/components/ui/Spinner";
import { cn } from "@/components/ui/cn";
import { PLATFORMS, SAMPLE_CAPTIONS, parsePastedPosts } from "./parse";

/** Paste captions or links instead of connecting. Works without any platform login. */
export function PastePanel({
  analyzing,
  error,
  onAnalyze,
}: {
  analyzing: boolean;
  error: string | null;
  onAnalyze: (posts: CreatorPost[], bio: string) => void;
}) {
  const postsId = useId();
  const bioId = useId();
  const [text, setText] = useState("");
  const [bio, setBio] = useState("");
  const [platform, setPlatform] = useState<CreatorPlatform>("tiktok");
  const posts = useMemo(() => parsePastedPosts(text, platform), [text, platform]);
  const tooFew = posts.length > 0 && posts.length < 3;

  return (
    <section aria-labelledby="paste-title" className="rounded-lg border border-border bg-surface p-4 shadow-sm sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-md bg-surface-2 text-muted">
          <ClipboardPaste size={18} aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 id="paste-title" className="text-[17px] font-semibold tracking-[-0.01em]">Or paste your posts</h2>
          <p className="mt-1 text-[14px] leading-[21px] text-muted">
            One post per line: the caption, a link, or both. Add counts like &ldquo;120k views&rdquo; or &ldquo;8k likes&rdquo; so your best posts count more.
          </p>
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor={postsId} className="text-[13px] font-medium">Posts</label>
          <button
            type="button"
            className="text-[13px] font-medium text-accent hover:underline"
            onClick={() => setText(SAMPLE_CAPTIONS)}
          >
            Fill with sample posts
          </button>
        </div>
        <textarea
          id={postsId}
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={8}
          placeholder={"POV: your 9am is across campus #studentlife 240k views\nhttps://www.tiktok.com/@you/video/123 · 18k likes"}
          className={cn(fieldClass, "h-auto min-h-[176px] resize-y border-border py-2.5 text-[14px] leading-[21px] outline-none hover:border-border-strong")}
        />
        <p className="text-[12px] text-muted" aria-live="polite">
          {posts.length === 0
            ? "30 to 50 posts gives the clearest result; 8 is enough to try."
            : `${posts.length} post${posts.length === 1 ? "" : "s"} read${tooFew ? " · add at least 3" : ""}`}
        </p>
      </div>

      <fieldset className="mt-4">
        <legend className="mb-1.5 text-[13px] font-medium">Lines without a link are from</legend>
        <div className="flex flex-wrap gap-2">
          {PLATFORMS.map((p) => (
            <ToggleChip key={p.id} selected={platform === p.id} onClick={() => setPlatform(p.id)} dot={p.color}>
              {p.label}
            </ToggleChip>
          ))}
        </div>
      </fieldset>

      <div className="mt-4 flex flex-col gap-1.5">
        <label htmlFor={bioId} className="text-[13px] font-medium">
          Bio <span className="font-normal text-muted">(optional)</span>
        </label>
        <textarea
          id={bioId}
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          rows={2}
          placeholder="UofT student · skits about campus life · Toronto"
          className={cn(fieldClass, "h-auto resize-y border-border py-2.5 text-[14px] leading-[21px] outline-none hover:border-border-strong")}
        />
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-md bg-danger/[0.06] px-3.5 py-2.5 text-[13px] leading-[19px] text-danger">
          {error}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button onClick={() => onAnalyze(posts, bio.trim())} disabled={analyzing || posts.length < 3} className="max-sm:w-full">
          {analyzing ? <Spinner size={15} label="Analysing" /> : <Wand2 size={16} aria-hidden />}
          {analyzing ? "Reading your posts…" : "Analyse my niche"}
        </Button>
      </div>
    </section>
  );
}
