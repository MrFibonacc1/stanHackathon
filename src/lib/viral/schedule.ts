// Re-check schedule by video age (pure). docs/plan/viral-tracker.md "Re-check schedule".
import type { ViralVideo } from '../api-client';
import { VIRAL_CONFIG } from './config';

const HOUR_MS = 3_600_000;

/** Age reference: publish time when known, else when we first saw it. */
export function videoBirth(video: Pick<ViralVideo, 'publishedAt' | 'firstSeenAt'>): number {
  const p = video.publishedAt ? Date.parse(video.publishedAt) : NaN;
  return Number.isFinite(p) ? p : Date.parse(video.firstSeenAt);
}

/** Hours until the next check, or undefined when the video should stop being re-checked. */
export function checkIntervalHours(ageHours: number, opts: { top?: boolean } = {}): number | undefined {
  const s = VIRAL_CONFIG.schedule;
  const age = Math.max(0, ageHours);
  for (const row of s.table) if (age < row.maxAgeHours) return row.everyHours;
  if (opts.top && age < s.topMaxAgeHours) return s.topEveryHours;
  return undefined;
}

/**
 * When to check `video` next, measured from `now` (its last check).
 * age < 6 h → 1 h; 6–48 h → 3 h; 2–7 d → 12 h; ≥ 7 d → stop (undefined) unless `top` (top 1% score), then daily up to 30 d.
 */
export function nextCheckAt(
  video: Pick<ViralVideo, 'publishedAt' | 'firstSeenAt'>, now: Date, opts: { top?: boolean } = {},
): string | undefined {
  const ageHours = (now.getTime() - videoBirth(video)) / HOUR_MS;
  const every = checkIntervalHours(ageHours, opts);
  return every === undefined ? undefined : new Date(now.getTime() + every * HOUR_MS).toISOString();
}
