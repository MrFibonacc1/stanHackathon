// Supabase mirror for the JSON data files (docs/plan/accounts-and-supabase.md section 1).
//
// Every store keeps reading and writing whole JSON files under dataDir(), which is now a per-instance
// cache. Supabase table `weft_files` (path relative to dataDir → content) is the source of truth:
//  - after a store writes or removes a file it calls mirrorWrite / mirrorRemove, which queue an upsert
//    that runs after the response (next/server `after`), or straight away outside a request;
//  - every API route awaits syncData() first, which pulls rows changed since this instance's last pull.
// Without SUPABASE_SECRET_KEY (tests, offline) these are no-ops and the app is the plain file store.
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { after } from 'next/server';
import { adminClient, supabaseAdminConfigured } from '../supabase/admin';

const TABLE = 'weft_files';
/** Rows pulled per page. */
const PAGE = 200;
/** Re-read a little before the last seen time, so a row committed late with an older timestamp is not missed. */
const OVERLAP_MS = 5_000;
/** Don't pull again within this window (many reads in one request, or bursts of requests). */
const MIN_SYNC_GAP_MS = 750;
/**
 * Within this window a read does not wait for Supabase: it serves the local copy and refreshes in the
 * background, so the calls of one page load pay for at most one round trip. Writes on this instance are local
 * at once; a write on another instance shows up here at most this much later.
 */
const FRESH_MS = Math.max(MIN_SYNC_GAP_MS, Number(process.env.WEFT_SYNC_FRESH_MS) || 3_000);

export function dataDir(): string {
  return process.env.WEFT_DATA_DIR ? path.resolve(process.env.WEFT_DATA_DIR) : path.join(process.cwd(), 'data');
}

interface MirrorState {
  pending: Map<string, string | null>;
  flushing: Promise<void> | null;
  syncing: Promise<void> | null;
  /** ISO time of the newest row seen, per data dir. */
  lastSeen: Map<string, string>;
  lastSyncAt: Map<string, number>;
}
const KEY = Symbol.for('weft.data.mirror');
function state(): MirrorState {
  const g = globalThis as unknown as Record<symbol, MirrorState | undefined>;
  return (g[KEY] ??= { pending: new Map(), flushing: null, syncing: null, lastSeen: new Map(), lastSyncAt: new Map() });
}

/** Whether data is mirrored to Supabase in this process. */
export function mirrorEnabled(): boolean {
  return supabaseAdminConfigured() && process.env.WEFT_MIRROR !== 'off';
}

/** Path of `abs` relative to dataDir with forward slashes, or null when it is outside it (seed files, temp files). */
function relPath(abs: string): string | null {
  const rel = path.relative(dataDir(), path.resolve(abs));
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  if (/\.(tmp|lock)$/.test(rel)) return null;
  return rel.split(path.sep).join('/');
}

function schedule() {
  // Start pushing right away (so another instance sees the write within milliseconds), and inside a request
  // also wait for it after the response (Vercel keeps the function alive until it finishes).
  const push = flushData().catch(() => undefined);
  try { after(() => push.then(() => flushData())); } catch { /* scripts and tests: no request scope */ }
}

/** Call right after a store wrote `absFile` (already renamed into place). */
export function mirrorWrite(absFile: string): void {
  if (!mirrorEnabled()) return;
  const rel = relPath(absFile);
  if (!rel) return;
  let content: string;
  try { content = fs.readFileSync(absFile, 'utf8'); } catch { return; }
  state().pending.set(rel, content);
  schedule();
}

/** Call right after a store removed `absFile`. */
export function mirrorRemove(absFile: string): void {
  if (!mirrorEnabled()) return;
  const rel = relPath(absFile);
  if (!rel) return;
  state().pending.set(rel, null);
  schedule();
}

/** Pushes queued writes to Supabase. Safe to call often; failed rows are queued again (unless newer ones arrived). */
export async function flushData(): Promise<void> {
  const s = state();
  while (s.flushing) await s.flushing;
  if (!s.pending.size || !mirrorEnabled()) return;
  const batch = [...s.pending.entries()];
  s.pending.clear();
  s.flushing = (async () => {
    const db = adminClient();
    for (const [p, content] of batch) {
      const row = content === null ? { path: p, content: '', deleted: true } : { path: p, content, deleted: false };
      const { error } = await db.from(TABLE).upsert(row, { onConflict: 'path' });
      if (error) {
        console.error(`[weft data] could not save ${p} to Supabase: ${error.message}`);
        if (!s.pending.has(p)) s.pending.set(p, content);
      }
    }
  })();
  try { await s.flushing; } finally { s.flushing = null; }
}

/** Bumped whenever a pull changes a local file, so in-memory caches (the graph store) re-read at once. */
const VERSION_KEY = Symbol.for('weft.data.version');
function bumpDataVersion() {
  const g = globalThis as unknown as Record<symbol, number | undefined>;
  g[VERSION_KEY] = (g[VERSION_KEY] ?? 0) + 1;
}
export function dataVersion(): number {
  return (globalThis as unknown as Record<symbol, number | undefined>)[VERSION_KEY] ?? 0;
}

/** Writes `content` unless the file already has it; true when it changed. */
function writeLocal(abs: string, content: string): boolean {
  try { if (fs.readFileSync(abs, 'utf8') === content) return false; } catch { /* missing */ }
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  const tmp = `${abs}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, content);
  fs.renameSync(tmp, abs);
  return true;
}

async function pull(db: SupabaseClient, dir: string) {
  const s = state();
  const since = s.lastSeen.get(dir);
  let cursor = since ? new Date(Date.parse(since) - OVERLAP_MS).toISOString() : undefined;
  let newest = since;
  for (;;) {
    let q = db.from(TABLE).select('path, content, deleted, updated_at').order('updated_at', { ascending: true }).order('path').limit(PAGE);
    if (cursor) q = q.gte('updated_at', cursor);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Array<{ path: string; content: string; deleted: boolean; updated_at: string }>;
    for (const r of rows) {
      if (r.path.includes('..') || path.isAbsolute(r.path)) continue;
      if (s.pending.has(r.path)) continue; // our own newer write is on its way up
      const abs = path.join(dir, ...r.path.split('/'));
      if (r.deleted) { if (fs.existsSync(abs)) { fs.rmSync(abs, { force: true }); bumpDataVersion(); } }
      else if (writeLocal(abs, r.content)) bumpDataVersion();
      if (!newest || r.updated_at > newest) newest = r.updated_at;
    }
    if (rows.length < PAGE) break;
    const last = rows[rows.length - 1].updated_at;
    if (cursor === last) {
      // A full page shares one timestamp: fall back to offset paging for this instant.
      cursor = new Date(Date.parse(last) + 1).toISOString();
    } else {
      cursor = last;
    }
  }
  if (newest) s.lastSeen.set(dir, newest);
}

/**
 * Brings this instance's data files up to date with Supabase (first call pulls everything).
 * API routes await it before reading. Errors are logged, never thrown: the local cache still serves.
 */
export async function syncData(opts: { force?: boolean } = {}): Promise<void> {
  if (!mirrorEnabled()) return;
  const s = state();
  const dir = dataDir();
  if (s.syncing) { await s.syncing; if (!opts.force) return; }
  const age = Date.now() - (s.lastSyncAt.get(dir) ?? 0);
  if (!opts.force && age < MIN_SYNC_GAP_MS) return;
  const run = async () => {
    if (s.syncing) return s.syncing;
    s.syncing = (async () => {
      try {
        await pull(adminClient(), dir);
        s.lastSyncAt.set(dir, Date.now());
      } catch (err) {
        console.error(`[weft data] sync from Supabase failed: ${(err as Error).message}`);
      }
    })();
    try { await s.syncing; } finally { s.syncing = null; }
  };
  if (!opts.force && age < FRESH_MS) {
    // Fresh enough to serve now; catch up after the response so the next read is current.
    const refresh = run().catch(() => undefined);
    try { after(() => refresh); } catch { /* scripts and tests: no request scope */ }
    return;
  }
  await run();
}
