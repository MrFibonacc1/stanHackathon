"use client";

import { Check, ChevronsUpDown, Upload } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { api, readIdentity, type UploaderSummary } from "@/lib/api-client";
import { Avatar } from "@/components/ui/Avatar";
import { cn } from "@/components/ui/cn";
import { rememberViewer, useRememberedViewer } from "./viewerMemory";
import { sharedUploaders } from "./uploaders";

/** Window event fired when the viewer is switched here. `detail: { id }`. */
export const VIEWER_EVENT = "weft:viewer";

type Load = { status: "loading" } | { status: "ready"; list: UploaderSummary[] } | { status: "error" };

// One fetch shared by the desktop sidebar and the phone drawer.
let cache: Promise<UploaderSummary[]> | null = null;
function loadUploaders(): Promise<UploaderSummary[]> {
  if (!cache) {
    cache = sharedUploaders().catch((e) => {
      cache = null;
      throw e;
    });
  }
  return cache;
}

/**
 * "View as" account row. Shows who the app is showing the web for and lets you switch.
 * Current viewer = ?viewer= in the URL, else the last persona picked in this tab, else the
 * identity saved by the upload flow, else the first uploader. Switching sets ?viewer= (so it survives navigation through the sidebar) and
 * fires `weft:viewer`. It never overwrites the saved identity: that holds your delete token.
 */
export function ViewerSwitcher({ rail = false }: { rail?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const fromUrl = sp.get("viewer")?.trim().toLowerCase() || null;
  const remembered = useRememberedViewer();

  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [myId, setMyId] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  // Only the site owner's account may view the web as someone else (checked on the server with their token).
  const [canSwitch, setCanSwitch] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    let alive = true;
    loadUploaders()
      .then((list) => {
        if (!alive) return;
        const ident = readIdentity();
        const me = ident?.uploaderId ?? null;
        setMyId(me && list.some((u) => u.id === me) ? me : null);
        setLoad({ status: "ready", list });
        if (ident?.uploaderId && ident.deleteToken) {
          api.canSwitchViewer(ident.uploaderId, ident.deleteToken)
            .then((r) => alive && setCanSwitch(r.canSwitchViewer))
            .catch(() => undefined);
        }
      })
      .catch(() => alive && setLoad({ status: "error" }));
    return () => {
      alive = false;
    };
  }, []);

  // Stay in step with switches made elsewhere (the explorer's own picker, the other drawer copy).
  useEffect(() => {
    const on = (e: Event) => {
      const id = (e as CustomEvent<{ id?: string }>).detail?.id;
      if (typeof id === "string" && id) setPicked(id.toLowerCase());
    };
    window.addEventListener(VIEWER_EVENT, on);
    return () => window.removeEventListener(VIEWER_EVENT, on);
  }, []);

  const list = useMemo(() => (load.status === "ready" ? load.list : []), [load]);
  const viewerId = useMemo(() => {
    if (!list.length) return null;
    if (!canSwitch && myId) return myId; // signed in, not the owner: always yourself
    for (const id of canSwitch ? [picked, fromUrl, remembered, myId] : []) if (id && list.some((u) => u.id === id)) return id;
    return list[0].id;
  }, [list, picked, fromUrl, remembered, myId, canSwitch]);

  // A persona in the URL becomes the remembered one, so links without ?viewer= keep it.
  useEffect(() => {
    if (canSwitch && fromUrl && list.some((u) => u.id === fromUrl)) rememberViewer(fromUrl);
  }, [fromUrl, list, canSwitch]);
  const viewer = list.find((u) => u.id === viewerId) ?? null;
  const isMe = viewer !== null && viewer.id === myId;

  // Close on outside click and Escape.
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  const choose = (id: string) => {
    setOpen(false);
    if (!canSwitch) return;
    btnRef.current?.focus();
    if (id === viewerId) return;
    setPicked(id);
    rememberViewer(id);
    window.dispatchEvent(new CustomEvent(VIEWER_EVENT, { detail: { id } }));
    if (pathname !== "/upload") {
      const next = new URLSearchParams(sp.toString());
      next.set("viewer", id);
      router.replace(`${pathname}?${next.toString()}`, { scroll: false });
    }
  };

  if (load.status !== "ready" || list.length === 0) {
    const label = load.status === "loading" ? "Loading people" : load.status === "error" ? "Web unavailable" : "No web yet";
    return (
      <div className={cn("flex h-12 items-center gap-3 rounded-md px-2", rail && "rail:justify-center rail:px-0")}>
        <span className="size-8 shrink-0 rounded-full bg-surface-3" aria-hidden />
        <div className={cn("min-w-0 flex-1", rail && "rail:hidden")}>
          <p className="truncate text-[13px] text-muted">{label}</p>
          {load.status !== "loading" && (
            <Link href="/upload" className="text-[12px] font-medium text-text underline decoration-border underline-offset-2 hover:decoration-text">
              Add your data
            </Link>
          )}
        </div>
      </div>
    );
  }

  return (
    <div ref={wrapRef} className="relative">
      <button
        ref={btnRef}
        type="button"
        onClick={() => (canSwitch || !myId) && setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`Viewing as ${viewer?.name ?? "nobody"}. Switch person.`}
        title={rail ? `Viewing as ${viewer?.name}` : undefined}
        className={cn(
          "flex h-12 w-full items-center gap-3 rounded-md px-2 text-left transition-colors duration-[160ms] hover:bg-surface-2",
          open && "bg-surface-2",
          rail && "rail:justify-center rail:px-0",
        )}
      >
        <Avatar name={viewer?.name ?? "?"} size={32} you={isMe} person={viewer ? { ...viewer, isUploader: true } : undefined} />
        <span className={cn("min-w-0 flex-1", rail && "rail:hidden")}>
          <span className="block truncate text-[14px] font-medium leading-[18px] text-text">{viewer?.name}</span>
          <span className="block truncate text-[12px] leading-4 text-muted">{isMe ? "You" : "Viewing as"}</span>
        </span>
        {(canSwitch || !myId) && <ChevronsUpDown size={16} strokeWidth={1.75} className={cn("shrink-0 text-faint", rail && "rail:hidden")} aria-hidden />}
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label="View the web as"
          className={cn(
            "absolute bottom-full left-0 z-50 mb-2 w-[248px] overflow-hidden rounded-lg border border-border bg-surface p-1.5 shadow-md",
            "animate-[fade_140ms_ease-out_both]",
          )}
        >
          {canSwitch && <p className="px-2.5 pb-1.5 pt-1 text-[12px] font-medium text-muted">View the web as</p>}
          {canSwitch && <div className="max-h-[280px] overflow-y-auto">
            {list.map((u) => {
              const on = u.id === viewerId;
              const mine = u.id === myId;
              return (
                <button
                  key={u.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={on}
                  onClick={() => choose(u.id)}
                  className={cn(
                    "flex h-11 w-full items-center gap-2.5 rounded-md px-2 text-left transition-colors duration-[120ms] hover:bg-surface-2",
                    on && "bg-surface-2",
                  )}
                >
                  <Avatar name={u.name} person={{ ...u, isUploader: true }} size={26} you={mine} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium leading-[18px]">
                      {u.name}
                      {mine && <span className="ml-1.5 font-normal text-accent">You</span>}
                    </span>
                    {u.headline && <span className="block truncate text-[12px] leading-4 text-muted">{u.headline}</span>}
                  </span>
                  {on && <Check size={15} strokeWidth={2} className="shrink-0 text-text" aria-hidden />}
                </button>
              );
            })}
          </div>}
          {!myId && (
            <Link
              href="/upload"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="mt-1 flex h-10 items-center gap-2.5 rounded-md border-t border-border px-2 pt-1 text-[13px] font-medium text-text hover:bg-surface-2"
            >
              <Upload size={15} strokeWidth={1.75} className="text-muted" aria-hidden />
              Add your own data
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
