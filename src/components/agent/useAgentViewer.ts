"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, readIdentity, type UploaderSummary } from "@/lib/api-client";
import type { PersonId } from "@/lib/types";
import { VIEWER_EVENT } from "@/components/shell/ViewerSwitcher";

export interface AgentViewer {
  viewerId: PersonId | null;
  viewerName: string;
  status: "loading" | "ready" | "empty" | "error";
  retry: () => void;
}

/**
 * Who the chat speaks for, without useSearchParams (so it needs no Suspense and drops into any
 * panel): an explicit id wins, then a pick in the sidebar switcher (`weft:viewer`), then
 * ?viewer=, then the identity saved by the upload flow, then the first uploader.
 */
export function useAgentViewer(explicit?: PersonId | null): AgentViewer {
  const [list, setList] = useState<UploaderSummary[] | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [picked, setPicked] = useState<PersonId | null>(null);
  const [hint, setHint] = useState<{ url: string | null; me: string | null }>({ url: null, me: null });

  useEffect(() => {
    const on = (e: Event) => {
      const id = (e as CustomEvent<{ id?: string }>).detail?.id;
      if (typeof id === "string" && id) setPicked(id.trim().toLowerCase());
    };
    window.addEventListener(VIEWER_EVENT, on);
    return () => window.removeEventListener(VIEWER_EVENT, on);
  }, []);

  useEffect(() => {
    let alive = true;
    api
      .uploaders()
      .then((l) => {
        if (!alive) return;
        const url = new URLSearchParams(window.location.search).get("viewer")?.trim().toLowerCase() || null;
        setHint({ url, me: readIdentity()?.uploaderId ?? null });
        setList(l);
        setError(false);
      })
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, [attempt]);

  const viewerId = useMemo<PersonId | null>(() => {
    if (explicit) return explicit;
    if (!list || list.length === 0) return null;
    for (const id of [picked, hint.url, hint.me]) if (id && list.some((u) => u.id === id)) return id;
    return list[0].id;
  }, [explicit, list, picked, hint]);

  const retry = useCallback(() => {
    setError(false);
    setAttempt((n) => n + 1);
  }, []);

  const viewerName = list?.find((u) => u.id === viewerId)?.name ?? "";
  const status: AgentViewer["status"] = explicit ? "ready" : error ? "error" : !list ? "loading" : list.length === 0 ? "empty" : "ready";
  return { viewerId, viewerName, status, retry };
}
