"use client";

import { useId, useRef, useState, type DragEvent, type ReactNode } from "react";
import { cn } from "./cn";

/** Two stacked rounded squares with a plus: the Studio dropzone mark. */
export function LayersPlusIcon({ size = 40, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden className={className}>
      <rect x="11" y="5" width="22" height="22" rx="6" stroke="currentColor" strokeWidth="1.75" opacity="0.45" />
      <rect x="6" y="11" width="23" height="23" rx="6.5" fill="var(--surface)" stroke="currentColor" strokeWidth="1.75" />
      <path d="M17.5 18v9M13 22.5h9" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}

export type DropzoneTone = "idle" | "error" | "done";

export interface DropzoneProps {
  onFiles: (files: File[]) => void;
  accept?: string;
  multiple?: boolean;
  disabled?: boolean;
  /** Bold label, e.g. "Drop your LinkedIn export". */
  title?: ReactNode;
  /** Muted line under it. Defaults to "or click to browse". */
  hint?: ReactNode;
  icon?: ReactNode;
  /** Replaces the default icon + title + hint inside the dashed area. */
  children?: ReactNode | ((state: { over: boolean }) => ReactNode);
  /** Row inside the card, under the dashed area (Studio's "+ … [action]" row). */
  footer?: ReactNode;
  tone?: DropzoneTone;
  /** Colour for the drag-over tint, e.g. "var(--l-linkedin)". Defaults to the accent. */
  color?: string;
  /** Accessible name for the hidden file input. */
  label?: string;
  inputRef?: React.Ref<HTMLInputElement>;
  className?: string;
  areaClassName?: string;
}

/**
 * Studio-style dropzone: a radius-24 card holding a dashed radius-16 area. The whole dashed
 * area is a <label> for a hidden file input, so click, keyboard and drop all work.
 */
export function Dropzone({
  onFiles,
  accept,
  multiple = true,
  disabled = false,
  title = "Drop files here",
  hint = "or click to browse",
  icon,
  children,
  footer,
  tone = "idle",
  color = "var(--accent)",
  label,
  inputRef,
  className,
  areaClassName,
}: DropzoneProps) {
  const inputId = useId();
  const [over, setOver] = useState(false);
  const depth = useRef(0);

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    depth.current = 0;
    setOver(false);
    if (disabled) return;
    const files = Array.from(e.dataTransfer?.files ?? []);
    if (files.length) onFiles(files);
  };

  const content =
    typeof children === "function" ? children({ over }) : children ?? (
      <>
        <span className="text-text">{icon ?? <LayersPlusIcon />}</span>
        <span className="mt-1 text-[16px] font-semibold leading-6 tracking-[-0.01em] text-text">
          {over ? "Drop to add" : title}
        </span>
        {hint && <span className="text-[14px] leading-5 text-muted">{hint}</span>}
      </>
    );

  return (
    <div className={cn("rounded-xl border border-border bg-surface p-2 shadow-sm", className)}>
      <label
        htmlFor={inputId}
        onDragEnter={(e) => {
          e.preventDefault();
          depth.current += 1;
          if (!disabled) setOver(true);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDragLeave={() => {
          depth.current = Math.max(0, depth.current - 1);
          if (depth.current === 0) setOver(false);
        }}
        onDrop={onDrop}
        className={cn(
          "relative flex min-h-[220px] flex-col items-center justify-center gap-1.5 rounded-lg border-[1.5px] border-dashed px-6 py-8 text-center",
          "transition-[background-color,border-color] duration-[160ms] ease-weft",
          "has-[:focus-visible]:border-solid has-[:focus-visible]:border-accent has-[:focus-visible]:shadow-[0_0_0_3px_color-mix(in_srgb,var(--accent)_30%,transparent)]",
          disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer",
          tone === "error"
            ? "border-danger/60 bg-danger/[0.04]"
            : over
              ? "border-solid"
              : "border-border-strong bg-surface-2/50 hover:bg-surface-2 dark:bg-surface-2",
          areaClassName,
        )}
        style={over && tone !== "error" ? { borderColor: color, background: `color-mix(in srgb, ${color} 7%, var(--surface))` } : undefined}
      >
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          multiple={multiple}
          accept={accept}
          disabled={disabled}
          aria-label={label}
          className="sr-only"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = "";
            if (files.length) onFiles(files);
          }}
        />
        {content}
      </label>
      {footer && <div className="flex min-h-12 items-center gap-2 px-2 pb-1 pt-2">{footer}</div>}
    </div>
  );
}
