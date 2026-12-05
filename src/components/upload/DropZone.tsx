"use client";

import { useId, useRef, useState, type DragEvent, type ReactNode } from "react";
import { ProgressBar } from "@/components/ui/Spinner";
import { AlertIcon, CheckIcon, UploadIcon } from "@/components/ui/icons";
import { cn } from "@/components/ui/cn";

export type ZoneStatus = "idle" | "parsing" | "done" | "error";

export interface ZoneMessage {
  title: string;
  /** What to do next. */
  action?: string;
}

interface DropZoneProps {
  title: string;
  color: string;
  icon: ReactNode;
  accepts: ReactNode;
  status: ZoneStatus;
  fileNames: string[];
  /** One-line result, e.g. "118 connections". */
  result?: string;
  note?: string;
  error?: ZoneMessage | null;
  progress?: { pct: number; label: string } | null;
  onFiles: (files: File[]) => void;
  onClear: () => void;
}

const ACCEPT = ".zip,.csv,.json,.html,.htm,application/zip,application/x-zip-compressed,text/csv,application/json";

export function DropZone({
  title, color, icon, accepts, status, fileNames, result, note, error, progress, onFiles, onClear,
}: DropZoneProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const depth = useRef(0);

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    depth.current = 0;
    setOver(false);
    const files = Array.from(e.dataTransfer?.files ?? []);
    if (files.length) onFiles(files);
  };

  const isError = status === "error";
  const names = fileNames.length > 2 ? `${fileNames.slice(0, 2).join(", ")} +${fileNames.length - 2} more` : fileNames.join(", ");

  return (
    <div className="relative">
      <label
        htmlFor={inputId}
        onDragEnter={(e) => {
          e.preventDefault();
          depth.current += 1;
          setOver(true);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDragLeave={() => {
          depth.current = Math.max(0, depth.current - 1);
          if (depth.current === 0) setOver(false);
        }}
        onDrop={onDrop}
        className={cn(
          "relative flex h-[280px] cursor-pointer flex-col items-center justify-center gap-3 overflow-hidden rounded-[12px] border px-6 text-center",
          "transition-colors duration-[160ms] ease-weft",
          "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent",
          isError ? "border-solid border-danger" : over ? "border-solid" : "border-dashed border-border hover:border-faint",
        )}
        style={{
          background: over ? `color-mix(in srgb, ${color} 8%, var(--surface-2))` : "var(--surface-2)",
          borderColor: !isError && over ? color : undefined,
        }}
      >
        <span aria-hidden className="absolute inset-x-0 top-0 h-0.5" style={{ background: isError ? "var(--danger)" : color }} />
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          multiple
          accept={ACCEPT}
          className="sr-only"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = "";
            if (files.length) onFiles(files);
          }}
        />

        {status === "parsing" ? (
          <div className="flex w-full max-w-[280px] flex-col items-center gap-4" aria-live="polite">
            <span style={{ color }}>{icon}</span>
            <span className="text-[15px] font-medium">{title}</span>
            <ProgressBar value={progress?.pct} color={color} label={`Reading ${title}`} />
            <span className="num max-w-full truncate text-[12px] text-muted">{progress?.label || "Reading…"}</span>
          </div>
        ) : status === "done" ? (
          <>
            <span className="grid size-10 place-items-center rounded-full border border-border bg-surface" style={{ color }}>
              <CheckIcon />
            </span>
            <span className="text-[15px] font-medium">{title}</span>
            {result && <span className="num text-[13px] leading-[18px] text-text">{result}</span>}
            <span className="max-w-full break-words text-[13px] leading-[18px] text-muted">{note ?? names}</span>
            <span className="mt-1 text-[13px] text-muted underline decoration-border underline-offset-4">Add or replace files</span>
          </>
        ) : isError ? (
          <div role="alert" className="flex flex-col items-center gap-3">
            <span className="text-danger">
              <AlertIcon size={20} />
            </span>
            <span className="max-w-[320px] text-[15px] font-medium leading-[22px]">{error?.title}</span>
            {error?.action && <span className="max-w-[320px] text-[13px] leading-[18px] text-muted">{error.action}</span>}
            <span className="mt-1 text-[13px] text-text underline decoration-faint underline-offset-4">Try another file</span>
          </div>
        ) : (
          <>
            <span className="grid size-10 place-items-center rounded-full border border-border bg-surface" style={{ color }}>
              {icon}
            </span>
            <span className="text-[17px] font-medium leading-[26px]">{title}</span>
            <span className="max-w-[300px] text-[13px] leading-[18px] text-muted">{accepts}</span>
            <span className="mt-1 inline-flex items-center gap-2 text-[13px] text-text">
              <UploadIcon className="text-muted" />
              {over ? "Drop to read it" : "Drop files here, or click to browse"}
            </span>
          </>
        )}
      </label>
      {(status === "done" || isError) && fileNames.length > 0 && (
        <button
          type="button"
          onClick={() => {
            onClear();
            inputRef.current?.focus();
          }}
          className="absolute right-3 top-4 rounded-full border border-border bg-surface px-3 py-1.5 text-[12px] text-muted transition-colors duration-[160ms] hover:text-text"
        >
          Clear
        </button>
      )}
    </div>
  );
}
