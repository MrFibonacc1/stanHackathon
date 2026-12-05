"use client";

import { CircleAlert, Plus } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { Dropzone, LayersPlusIcon } from "@/components/ui/Dropzone";
import { ProgressBar } from "@/components/ui/Spinner";
import { CheckIcon } from "@/components/ui/icons";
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

/** One platform's dropzone, in the Studio card look, with parsing, done and error states. */
export function DropZone({
  title, color, icon, accepts, status, fileNames, result, note, error, progress, onFiles, onClear,
}: DropZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const isError = status === "error";
  const names = fileNames.length > 2 ? `${fileNames.slice(0, 2).join(", ")} +${fileNames.length - 2} more` : fileNames.join(", ");
  const canClear = (status === "done" || isError) && fileNames.length > 0;

  const footer = (
    <>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        aria-label={`Add ${title} files`}
        title="Add files"
        className="grid size-8 shrink-0 place-items-center rounded-full text-muted transition-colors duration-[160ms] hover:bg-surface-2 hover:text-text"
      >
        <Plus size={18} strokeWidth={1.75} aria-hidden />
      </button>
      <span className="flex min-w-0 flex-1 items-center gap-2 text-[13px] text-muted">
        <span aria-hidden className="grid size-5 shrink-0 place-items-center" style={{ color }}>
          {icon}
        </span>
        <span className="truncate">{fileNames.length ? names : title}</span>
      </span>
      {canClear ? (
        <button
          type="button"
          onClick={() => {
            onClear();
            inputRef.current?.focus();
          }}
          className="inline-flex h-8 shrink-0 items-center rounded-pill bg-surface-2 px-3 text-[13px] font-medium text-text transition-colors duration-[160ms] hover:bg-surface-3"
        >
          Clear
        </button>
      ) : (
        <span
          className={cn(
            "inline-flex h-8 shrink-0 items-center rounded-pill px-3 text-[13px] font-medium",
            status === "parsing" ? "bg-surface-2 text-muted" : "bg-surface-2 text-faint",
          )}
        >
          {status === "parsing" ? "Reading…" : "No file yet"}
        </span>
      )}
    </>
  );

  return (
    <Dropzone
      onFiles={onFiles}
      accept={ACCEPT}
      inputRef={inputRef}
      label={`${title}: choose files`}
      tone={isError ? "error" : status === "done" ? "done" : "idle"}
      color={color}
      footer={footer}
      areaClassName="min-h-[248px]"
    >
      {({ over }) =>
        status === "parsing" ? (
          <div className="flex w-full max-w-[260px] flex-col items-center gap-3" aria-live="polite">
            <span className="text-[16px] font-semibold tracking-[-0.01em]">Reading {title}</span>
            <ProgressBar value={progress?.pct} color={color} label={`Reading ${title}`} />
            <span className="num max-w-full truncate text-[12px] text-muted">{progress?.label || "Reading…"}</span>
          </div>
        ) : status === "done" ? (
          <>
            <span className="grid size-11 place-items-center rounded-full bg-success/12 text-success">
              <CheckIcon size={20} />
            </span>
            <span className="mt-1 text-[16px] font-semibold tracking-[-0.01em]">{title}</span>
            {result && <span className="num text-[14px] leading-5 text-text">{result}</span>}
            <span className="max-w-full break-words text-[13px] leading-[18px] text-muted">{note ?? "Read in this browser."}</span>
            <span className="mt-1 text-[13px] text-muted underline decoration-border-strong underline-offset-4">Add or replace files</span>
          </>
        ) : isError ? (
          <div role="alert" className="flex flex-col items-center gap-2">
            <CircleAlert size={26} strokeWidth={1.75} className="text-danger" aria-hidden />
            <span className="max-w-[320px] text-[15px] font-semibold leading-[22px]">{error?.title}</span>
            {error?.action && <span className="max-w-[320px] text-[13px] leading-[19px] text-muted">{error.action}</span>}
            <span className="mt-1 text-[13px] font-medium text-text underline decoration-border-strong underline-offset-4">Try another file</span>
          </div>
        ) : (
          <>
            <span className="text-text">
              <LayersPlusIcon size={44} />
            </span>
            <span className="mt-2 text-[17px] font-semibold leading-6 tracking-[-0.015em]">
              {over ? "Drop to read it" : `Drop your ${title}`}
            </span>
            <span className="text-[14px] leading-5 text-muted">or click to browse</span>
            <span className="mt-2 max-w-[290px] text-[12.5px] leading-[18px] text-faint">{accepts}</span>
          </>
        )
      }
    </Dropzone>
  );
}
