'use client';

import { api, type UploaderSummary } from '@/lib/api-client';

/** One /api/uploaders request shared by every component that asks within a few seconds. */
let shared: { at: number; p: Promise<UploaderSummary[]> } | null = null;
export function sharedUploaders(): Promise<UploaderSummary[]> {
  const now = Date.now();
  if (shared && now - shared.at < 5000) return shared.p;
  const p = api.uploaders();
  shared = { at: now, p };
  p.catch(() => { if (shared?.p === p) shared = null; });
  return p;
}
