'use client';

import { api, type UploaderSummary } from '@/lib/api-client';

/** One /api/uploaders request shared by every component that asks within a few seconds. */
let shared: { at: number; p: Promise<UploaderSummary[]> } | null = null;
/** The last list we got, reused right away on the next page (refreshed in the background). */
let last: { at: number; list: UploaderSummary[] } | null = null;

export function sharedUploaders(): Promise<UploaderSummary[]> {
  const now = Date.now();
  if (shared && now - shared.at < 5000) return shared.p;
  const p = api.uploaders();
  shared = { at: now, p };
  p.then((list) => { last = { at: Date.now(), list }; }, () => { if (shared?.p === p) shared = null; });
  return p;
}

/** The list from a recent load (last 5 minutes), so a page can render before the fresh one arrives. */
export function peekUploaders(): UploaderSummary[] | null {
  return last && Date.now() - last.at < 5 * 60_000 ? last.list : null;
}
