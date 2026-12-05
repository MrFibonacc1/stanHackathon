// Job registry and runner. Collectors register themselves (./collectors imports each one);
// runJob writes a collector_runs row, gives the job a fetch that retries a failed call once,
// and rescores the cohorts the job touched.
import { timingSafeEqual } from 'node:crypto';
import type { CollectorRun, VideoPlatform, ViralVideo } from '../api-client';
import { readViralEnv, VIRAL_CONFIG, type ViralEnv } from './config';
import { rescore } from './ingest';
import { getViralStore, type ViralStore } from './store';
// Collectors register their jobs and re-checks on import (circular by design; see registry()).
import './collectors';

export interface JobContext { store: ViralStore; now: Date; fetch: typeof fetch; env: ViralEnv; log: (msg: string) => void }
export interface JobResult {
  items: number; costUsd?: number; quotaUnits?: number;
  /** 'error' lets a job report a failure while keeping the money it already spent (a throw loses it). */
  status?: 'ok' | 'skipped' | 'error'; reason?: string; touchedVideoIds?: string[];
  /** Spend per platform when one job touches several; defaults to the job's own platform. */
  costByPlatform?: Partial<Record<VideoPlatform, number>>;
}
export type JobFn = (ctx: JobContext) => Promise<JobResult>;
/** Re-checks the given due videos of one platform (already limited to that platform's budget). */
export type RecheckFn = (ctx: JobContext, videos: ViralVideo[]) => Promise<JobResult>;

interface JobEntry { name: string; platform: VideoPlatform | 'all'; fn: JobFn }
interface Registry { jobs: Map<string, JobEntry>; rechecks: Map<VideoPlatform, RecheckFn> }

// No module-level constants here: collectors import this module while it is still evaluating.
function registry(): Registry {
  const g = globalThis as unknown as Record<symbol, Registry | undefined>;
  return (g[Symbol.for('weft.viral.jobs')] ??= { jobs: new Map(), rechecks: new Map() });
}

export function registerJob(name: string, platform: VideoPlatform | 'all', fn: JobFn): void {
  registry().jobs.set(name, { name, platform, fn });
}
export function registerRecheck(platform: VideoPlatform, fn: RecheckFn): void {
  registry().rechecks.set(platform, fn);
}
export function listJobs(): { name: string; platform: VideoPlatform | 'all' }[] {
  return [...registry().jobs.values()].map(({ name, platform }) => ({ name, platform }));
}
export function hasJob(name: string): boolean { return registry().jobs.has(name); }

export class UnknownJobError extends Error {
  constructor(name: string) { super(`Unknown job "${name}".`); this.name = 'UnknownJobError'; }
}

/** Calls `fn`, and once more if it throws. */
export async function retryOnce<T>(fn: () => Promise<T>, log?: (msg: string) => void): Promise<T> {
  try { return await fn(); } catch (err) {
    log?.(`retrying after error: ${(err as Error).message}`);
    return await fn();
  }
}

/** A fetch that retries once on a network error, 429 or 5xx. */
export function retryingFetch(base: typeof fetch, log?: (msg: string) => void): typeof fetch {
  return (async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    try {
      const res = await base(input, init);
      if (res.status !== 429 && res.status < 500) return res;
      log?.(`retrying after HTTP ${res.status}`);
    } catch (err) {
      if ((err as Error).name === 'AbortError') throw err;
      log?.(`retrying after network error: ${(err as Error).message}`);
    }
    return base(input, init);
  }) as typeof fetch;
}

function errorMessage(err: unknown): string {
  return ((err as Error)?.message || String(err)).replace(/\s+/g, ' ').slice(0, 500);
}

export async function runJob(name: string, opts: Partial<JobContext> = {}): Promise<CollectorRun> {
  const entry = registry().jobs.get(name);
  if (!entry) throw new UnknownJobError(name);
  const store = opts.store ?? getViralStore();
  const now = opts.now ?? new Date();
  const log = opts.log ?? ((msg: string) => console.log(`[viral ${name}] ${msg}`));
  const ctx: JobContext = { store, now, env: opts.env ?? readViralEnv(), log, fetch: retryingFetch(opts.fetch ?? globalThis.fetch, log) };
  const run = await store.startRun(entry.platform, name, now);
  try {
    const result = await entry.fn(ctx);
    run.items = result.items ?? 0;
    run.costUsd = result.costUsd ?? 0;
    const byPlatform = result.costByPlatform ?? (entry.platform !== 'all' && run.costUsd ? { [entry.platform]: run.costUsd } : undefined);
    if (byPlatform) run.costByPlatform = byPlatform;
    run.quotaUnits = result.quotaUnits ?? 0;
    run.status = result.status ?? 'ok';
    if (result.reason) run.error = result.reason;
    if (result.touchedVideoIds?.length) {
      const r = await rescore(store, { videoIds: result.touchedVideoIds }, opts.now ?? new Date());
      log(`rescored ${r.scored} videos in ${r.cohorts} cohorts`);
    }
  } catch (err) {
    run.status = 'error';
    run.error = errorMessage(err);
    log(`failed: ${run.error}`);
  }
  run.finishedAt = new Date(Math.max(Date.now(), now.getTime())).toISOString();
  return store.finishRun(run);
}

// ---------------------------------------------------------------- built-in jobs

registerJob('score', 'all', async ({ store, now }) => {
  const r = await rescore(store, { all: true }, now);
  return { items: r.scored };
});

registerJob('recheck', 'all', async (ctx) => {
  const reg = registry();
  let items = 0, costUsd = 0, quotaUnits = 0;
  const costByPlatform: Partial<Record<VideoPlatform, number>> = {};
  const touched: string[] = [];
  const notes: string[] = [];
  // Instagram media cannot be re-fetched by id through the Graph API, so it is not re-checked.
  for (const platform of ['youtube', 'tiktok'] as const) {
    const due = await ctx.store.videosDueForCheck(platform, ctx.now, VIRAL_CONFIG.recheckBudget[platform]);
    if (!due.length) continue;
    const fn = reg.rechecks.get(platform);
    if (!fn) { notes.push(`${platform}: no re-check registered (${due.length} due)`); continue; }
    try {
      const r = await fn(ctx, due);
      items += r.items ?? 0; costUsd += r.costUsd ?? 0; quotaUnits += r.quotaUnits ?? 0;
      if (r.costUsd) costByPlatform[platform] = (costByPlatform[platform] ?? 0) + r.costUsd;
      touched.push(...(r.touchedVideoIds ?? []));
      if (r.status === 'skipped' || r.reason) notes.push(`${platform}: ${r.reason ?? 'skipped'}`);
    } catch (err) {
      // one platform failing must not stop the others
      notes.push(`${platform}: ${errorMessage(err)}`);
    }
  }
  return { items, costUsd, quotaUnits, costByPlatform, touchedVideoIds: touched, reason: notes.length ? notes.join('; ') : undefined };
});

/** Constant-time check of `Authorization: Bearer <ADMIN_PASSWORD>`. */
export function checkAdminAuth(authorization: string | null | undefined, password: string | undefined): 'ok' | 'unset' | 'denied' {
  if (!password) return 'unset';
  const m = /^Bearer\s+(.+)$/i.exec(authorization?.trim() ?? '');
  if (!m) return 'denied';
  const a = Buffer.from(m[1].trim()), b = Buffer.from(password);
  // compare equal-length buffers so timing does not reveal the length either
  const same = timingSafeEqual(Buffer.concat([a, Buffer.alloc(Math.max(0, b.length - a.length))]).subarray(0, Math.max(a.length, b.length)),
    Buffer.concat([b, Buffer.alloc(Math.max(0, a.length - b.length))]).subarray(0, Math.max(a.length, b.length)));
  return same && a.length === b.length ? 'ok' : 'denied';
}
