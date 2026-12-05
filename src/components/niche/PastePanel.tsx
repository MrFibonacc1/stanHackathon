"use client";

import { ClipboardPaste, FileArchive, Wand2, X } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import type { CreatorPlatform, CreatorPost } from "@/lib/api-client";
import { Button } from "@/components/ui/Button";
import { ToggleChip } from "@/components/ui/Chip";
import { fieldClass } from "@/components/ui/Input";
import { Spinner } from "@/components/ui/Spinner";
import { cn } from "@/components/ui/cn";
import { ImportError, MAX_POSTS, readInstagramExport, type ImportResult } from "./instagramImport";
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
  const pasted = useMemo(() => parsePastedPosts(text, platform), [text, platform]);
  const fileRef = useRef<HTMLInputElement>(null);
  const [imported, setImported] = useState<ImportResult | null>(null);
  const [importing, setImporting] = useState(false);
  const [importErr, setImportErr] = useState<string | null>(null);
  const posts = useMemo(() => [...pasted, ...(imported?.posts ?? [])].slice(0, MAX_POSTS), [pasted, imported]);
  const tooFew = posts.length > 0 && posts.length < 3;

  async function onFiles(list: FileList | null) {
    const files = Array.from(list ?? []);
    if (fileRef.current) fileRef.current.value = "";
    if (files.length === 0) return;
    setImporting(true);
    setImportErr(null);
    try {
      const res = await readInstagramExport(files);
      if (res.posts.length === 0) {
        setImported(null);
        setImportErr(`No posts with captions found in ${res.files.join(", ")}. Stan Campaigns needs captions to read your niche.`);
      } else {
        setImported(res);
      }
    } catch (e) {
      setImported(null);
      setImportErr(e instanceof ImportError ? e.message : "Could not read that file. Pick the Instagram export zip, posts_1.json or reels.json.");
    } finally {
      setImporting(false);
    }
  }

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
          {pasted.length === 0
            ? "30 to 50 posts gives the clearest result; 8 is enough to try."
            : `${pasted.length} post${pasted.length === 1 ? "" : "s"} read${tooFew ? " · add at least 3" : ""}`}
        </p>
      </div>

      <div className="mt-4 rounded-md border border-dashed border-border p-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={fileRef}
            type="file"
            accept=".zip,.json,application/zip,application/json"
            multiple
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => onFiles(e.target.files)}
          />
          <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()} disabled={importing} className="max-sm:w-full">
            {importing ? <Spinner size={14} label="Reading" /> : <FileArchive size={15} aria-hidden />}
            {importing ? "Reading your export…" : "Import from my Instagram export"}
          </Button>
          <p className="min-w-0 flex-1 basis-[220px] text-[12px] leading-[17px] text-muted">
            The zip Instagram emails you, or posts_1.json and reels.json from it. It is read here in your browser; captions are only sent when you press Analyse.
          </p>
        </div>
        <div aria-live="polite">
          {imported && (
            <div className="mt-3 flex items-start gap-2 rounded-md bg-surface-2 px-3 py-2 text-[13px] leading-[19px]">
              <p className="min-w-0 flex-1">
                <span className="font-medium">
                  {imported.posts.length} Instagram post{imported.posts.length === 1 ? "" : "s"} found
                </span>{" "}
                <span className="break-words text-muted">in {imported.files.join(", ")}. Still only in this browser.</span>
              </p>
              <button
                type="button"
                onClick={() => setImported(null)}
                className="-m-1 grid size-7 shrink-0 place-items-center rounded-md text-muted hover:bg-surface hover:text-text"
                aria-label="Remove the imported posts"
              >
                <X size={14} aria-hidden />
              </button>
            </div>
          )}
          {importErr && (
            <p role="alert" className="mt-3 rounded-md bg-danger/[0.06] px-3 py-2 text-[13px] leading-[19px] text-danger">
              {importErr}
            </p>
          )}
        </div>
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
          maxLength={500}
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
        {posts.length > 0 && <span className="text-[13px] text-muted num">{posts.length} post{posts.length === 1 ? "" : "s"} will be sent</span>}
      </div>
    </section>
  );
}
