// ViralStore: pluggable storage for the viral video tracker.
// MemoryViralStore holds everything in memory (tests, sample generation); JsonViralStore adds
// persistence under <WEFT_DATA_DIR or ./data>/viral/*.json with atomic writes, reloading when
// another process (the CLI, a cron call) changed the files. A Postgres store can implement the
// same interface later (db/viral-schema.sql).
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { CollectorRun, VideoPlatform, VideoSnapshot, ViralCreator, ViralVideo } from '../api-client';
import { VIRAL_CONFIG } from './config';
import { mirrorWrite } from '../data/files';

export interface IgHashtagUsage {
  name: string;               // lowercase, without '#'
  hashtagId?: string;         // cached ig_hashtag_search result
  firstQueriedAt: string;     // start of the current rolling 7-day window for this hashtag
  lastQueriedAt: string;
}
export interface YoutubeUsage { day: string; units: number; searches: number }
export interface VideoFilter { platform?: VideoPlatform; sample?: boolean; ids?: string[] }

export interface ViralStore {
  getVideo(id: string): Promise<ViralVideo | null>;
  /** Videos (without the `creator` join), optionally filtered. Order unspecified. */
  listVideos(filter?: VideoFilter): Promise<ViralVideo[]>;
  /** Inserts or replaces by id. */
  putVideos(videos: ViralVideo[]): Promise<void>;
  /** Removes videos and their snapshots, then creators no video references. */
  deleteVideos(ids: string[]): Promise<number>;
  getCreator(id: string): Promise<ViralCreator | null>;
  listCreators(ids?: string[]): Promise<ViralCreator[]>;
  putCreators(creators: ViralCreator[]): Promise<void>;
  /** Oldest first. */
  getSnapshots(videoId: string): Promise<VideoSnapshot[]>;
  getSnapshotsFor(videoIds: string[]): Promise<Map<string, VideoSnapshot[]>>;
  appendSnapshots(snaps: VideoSnapshot[]): Promise<void>;

  startRun(platform: VideoPlatform | 'all', job: string, now?: Date): Promise<CollectorRun>;
  finishRun(run: CollectorRun): Promise<CollectorRun>;
  /** Newest first. */
  listRuns(limit?: number): Promise<CollectorRun[]>;

  /** YouTube units/searches used in the current Pacific day (resets at midnight America/Los_Angeles). */
  getYoutubeUsage(now?: Date): Promise<YoutubeUsage>;
  recordYoutubeUsage(units: number, searches: number, now?: Date): Promise<YoutubeUsage>;
  /** Sum of costUsd over TikTok runs started this calendar month (UTC). */
  getTiktokSpendThisMonth(now?: Date): Promise<number>;
  getIgHashtag(name: string): Promise<IgHashtagUsage | null>;
  /** Records a query of `name` (and caches its id). Restarts its 7-day window when the old one expired. */
  recordIgHashtag(name: string, hashtagId?: string, now?: Date): Promise<IgHashtagUsage>;
  /** Unique hashtags whose window started in the last 7 days (Instagram allows 30). */
  countIgHashtagsLast7Days(now?: Date): Promise<number>;

  /** Non-sample videos of `platform` with nextCheckAt <= now, most overdue first. */
  videosDueForCheck(platform: VideoPlatform, now: Date, limit: number): Promise<ViralVideo[]>;
}

export interface ViralData {
  videos: Record<string, ViralVideo>;
  creators: Record<string, ViralCreator>;
  snapshots: Record<string, VideoSnapshot[]>;
  runs: CollectorRun[];
  nextRunId: number;
  youtube: YoutubeUsage;
  igHashtags: Record<string, IgHashtagUsage>;
}
type Part = 'videos' | 'creators' | 'snapshots' | 'runs' | 'ledger';

const DAY_MS = 86_400_000;

export function emptyViralData(): ViralData {
  return { videos: {}, creators: {}, snapshots: {}, runs: [], nextRunId: 1, youtube: { day: '', units: 0, searches: 0 }, igHashtags: {} };
}

/** YYYY-MM-DD of `now` in the YouTube quota time zone (Pacific). */
export function pacificDay(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: VIRAL_CONFIG.youtube.quotaTimeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
}
function igKey(name: string): string {
  return name.trim().replace(/^#/, '').toLowerCase();
}

export class MemoryViralStore implements ViralStore {
  protected data: ViralData;
  constructor(data?: ViralData) { this.data = data ?? emptyViralData(); }

  /** Hook for persistence: called before every read. */
  protected sync(): void {}
  /** Hook for persistence: called after a mutation with the parts that changed. */
  protected persist(parts: Part[]): void { void parts; }

  async getVideo(id: string) {
    this.sync();
    const v = this.data.videos[id];
    return v ? { ...v } : null;
  }
  async listVideos(filter: VideoFilter = {}) {
    this.sync();
    const src = filter.ids ? filter.ids.map((id) => this.data.videos[id]).filter(Boolean) : Object.values(this.data.videos);
    return src
      .filter((v) => (!filter.platform || v.platform === filter.platform) && (filter.sample === undefined || !!v.sample === filter.sample))
      .map((v) => ({ ...v }));
  }
  async putVideos(videos: ViralVideo[]) {
    if (!videos.length) return;
    this.sync();
    for (const v of videos) {
      const { creator: _join, ...rest } = v;
      void _join;
      this.data.videos[v.id] = rest;
    }
    this.persist(['videos']);
  }
  async deleteVideos(ids: string[]) {
    this.sync();
    let n = 0;
    for (const id of ids) {
      if (this.data.videos[id]) { delete this.data.videos[id]; n++; }
      delete this.data.snapshots[id];
    }
    const used = new Set(Object.values(this.data.videos).map((v) => v.creatorId).filter(Boolean));
    for (const cid of Object.keys(this.data.creators)) if (!used.has(cid)) delete this.data.creators[cid];
    this.persist(['videos', 'snapshots', 'creators']);
    return n;
  }
  async getCreator(id: string) {
    this.sync();
    const c = this.data.creators[id];
    return c ? { ...c } : null;
  }
  async listCreators(ids?: string[]) {
    this.sync();
    const src = ids ? ids.map((id) => this.data.creators[id]).filter(Boolean) : Object.values(this.data.creators);
    return src.map((c) => ({ ...c }));
  }
  async putCreators(creators: ViralCreator[]) {
    if (!creators.length) return;
    this.sync();
    for (const c of creators) this.data.creators[c.id] = { ...c };
    this.persist(['creators']);
  }
  async getSnapshots(videoId: string) {
    this.sync();
    return (this.data.snapshots[videoId] ?? []).map((s) => ({ ...s }));
  }
  async getSnapshotsFor(videoIds: string[]) {
    this.sync();
    const out = new Map<string, VideoSnapshot[]>();
    for (const id of videoIds) out.set(id, (this.data.snapshots[id] ?? []).map((s) => ({ ...s })));
    return out;
  }
  async appendSnapshots(snaps: VideoSnapshot[]) {
    if (!snaps.length) return;
    this.sync();
    for (const s of snaps) {
      const arr = (this.data.snapshots[s.videoId] ??= []);
      arr.push({ ...s });
      if (arr.length > 1 && arr[arr.length - 2].capturedAt > s.capturedAt) arr.sort((a, b) => a.capturedAt.localeCompare(b.capturedAt));
    }
    this.persist(['snapshots']);
  }

  async startRun(platform: VideoPlatform | 'all', job: string, now = new Date()) {
    this.sync();
    const run: CollectorRun = {
      id: this.data.nextRunId++, platform, job, startedAt: now.toISOString(), items: 0, costUsd: 0, quotaUnits: 0, status: 'running',
    };
    this.data.runs.push(run);
    const cutoff = new Date(now.getTime() - VIRAL_CONFIG.runRetentionDays * DAY_MS).toISOString();
    this.data.runs = this.data.runs.filter((r) => r.startedAt >= cutoff);
    this.persist(['runs']);
    return { ...run };
  }
  async finishRun(run: CollectorRun) {
    this.sync();
    const i = this.data.runs.findIndex((r) => r.id === run.id);
    if (i >= 0) this.data.runs[i] = { ...run };
    else this.data.runs.push({ ...run });
    this.persist(['runs']);
    return { ...run };
  }
  async listRuns(limit = 20) {
    this.sync();
    return [...this.data.runs].sort((a, b) => b.startedAt.localeCompare(a.startedAt) || b.id - a.id).slice(0, limit).map((r) => ({ ...r }));
  }

  async getYoutubeUsage(now = new Date()) {
    this.sync();
    const day = pacificDay(now);
    return this.data.youtube.day === day ? { ...this.data.youtube } : { day, units: 0, searches: 0 };
  }
  async recordYoutubeUsage(units: number, searches: number, now = new Date()) {
    this.sync();
    const day = pacificDay(now);
    const cur = this.data.youtube.day === day ? this.data.youtube : { day, units: 0, searches: 0 };
    this.data.youtube = { day, units: cur.units + Math.max(0, units), searches: cur.searches + Math.max(0, searches) };
    this.persist(['ledger']);
    return { ...this.data.youtube };
  }
  async getTiktokSpendThisMonth(now = new Date()) {
    this.sync();
    const month = now.toISOString().slice(0, 7);
    return this.data.runs
      .filter((r) => r.startedAt.slice(0, 7) === month)
      .reduce((sum, r) => sum + (r.costByPlatform?.tiktok ?? (r.platform === 'tiktok' ? r.costUsd || 0 : 0)), 0);
  }
  async getIgHashtag(name: string) {
    this.sync();
    const h = this.data.igHashtags[igKey(name)];
    return h ? { ...h } : null;
  }
  async recordIgHashtag(name: string, hashtagId?: string, now = new Date()) {
    this.sync();
    const key = igKey(name);
    const iso = now.toISOString();
    const prev = this.data.igHashtags[key];
    const expired = !prev || now.getTime() - Date.parse(prev.firstQueriedAt) >= 7 * DAY_MS;
    const next: IgHashtagUsage = {
      name: key, hashtagId: hashtagId ?? prev?.hashtagId, firstQueriedAt: expired ? iso : prev.firstQueriedAt, lastQueriedAt: iso,
    };
    this.data.igHashtags[key] = next;
    this.persist(['ledger']);
    return { ...next };
  }
  async countIgHashtagsLast7Days(now = new Date()) {
    this.sync();
    const t = now.getTime();
    return Object.values(this.data.igHashtags).filter((h) => t - Date.parse(h.firstQueriedAt) < 7 * DAY_MS).length;
  }

  async videosDueForCheck(platform: VideoPlatform, now: Date, limit: number) {
    this.sync();
    const iso = now.toISOString();
    return Object.values(this.data.videos)
      .filter((v) => v.platform === platform && !v.sample && v.nextCheckAt && v.nextCheckAt <= iso)
      .sort((a, b) => a.nextCheckAt!.localeCompare(b.nextCheckAt!) || a.id.localeCompare(b.id))
      .slice(0, Math.max(0, limit))
      .map((v) => ({ ...v }));
  }
}

// ---------------------------------------------------------------- JSON persistence

const FILES: Record<Part, string> = {
  videos: 'videos.json', creators: 'creators.json', snapshots: 'snapshots.json', runs: 'runs.json', ledger: 'ledger.json',
};
const SIGNATURE_TTL_MS = 500;

export function viralDataDir(): string {
  const base = process.env.WEFT_DATA_DIR ? path.resolve(process.env.WEFT_DATA_DIR) : path.join(process.cwd(), 'data');
  return path.join(base, 'viral');
}
function writeAtomic(file: string, contents: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, contents);
  fs.renameSync(tmp, file);
  mirrorWrite(file);
}
function readJson<T>(file: string): T | null {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) as T; } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') console.warn(`[weft viral] unreadable ${file}: ${(err as Error).message}`);
    return null;
  }
}

export class JsonViralStore extends MemoryViralStore {
  /** Last seen size+mtime per file. Updated per file on write, so another process's change to a file we did
   * not write still shows up as a difference and triggers a reload (instead of being overwritten later). */
  private signature: Partial<Record<Part, string>> = {};
  private checkedAt = 0;
  constructor(readonly dir: string = viralDataDir()) { super(); this.reload(); }
  /** Runtime data path; ignored by the bundler's file tracing (it is not part of the build). */
  private file(p: Part): string {
    return path.join(/*turbopackIgnore: true*/ this.dir, FILES[p]);
  }

  private fileSignature(p: Part): string {
    try { const st = fs.statSync(this.file(p)); return `${st.size}:${st.mtimeMs}`; } catch { return '-'; }
  }
  private signatureOf(parts: Part[] = Object.keys(FILES) as Part[]): Partial<Record<Part, string>> {
    return Object.fromEntries(parts.map((p) => [p, this.fileSignature(p)]));
  }
  private changedOnDisk(): boolean {
    return (Object.keys(FILES) as Part[]).some((p) => this.fileSignature(p) !== this.signature[p]);
  }
  private reload() {
    const d = emptyViralData();
    const obj = <T extends object>(v: unknown, fallback: T): T => (v && typeof v === 'object' && !Array.isArray(v) ? (v as T) : fallback);
    d.videos = obj(readJson(this.file('videos')), d.videos);
    d.creators = obj(readJson(this.file('creators')), d.creators);
    d.snapshots = obj(readJson(this.file('snapshots')), d.snapshots);
    const runs = readJson<{ runs?: CollectorRun[]; nextRunId?: number }>(this.file('runs'));
    if (runs && Array.isArray(runs.runs)) {
      d.runs = runs.runs;
      d.nextRunId = Math.max(runs.nextRunId ?? 1, ...d.runs.map((r) => r.id + 1));
    }
    const ledger = readJson<{ youtube?: YoutubeUsage; igHashtags?: Record<string, IgHashtagUsage> }>(this.file('ledger'));
    if (ledger?.youtube) d.youtube = ledger.youtube;
    if (ledger?.igHashtags) d.igHashtags = obj(ledger.igHashtags, d.igHashtags);
    this.data = d;
    this.signature = this.signatureOf();
    this.checkedAt = Date.now();
  }
  protected override sync() {
    if (Date.now() - this.checkedAt < SIGNATURE_TTL_MS) return;
    this.checkedAt = Date.now();
    if (this.changedOnDisk()) this.reload();
  }
  protected override persist(parts: Part[]) {
    for (const p of new Set(parts)) {
      const body = p === 'runs' ? { runs: this.data.runs, nextRunId: this.data.nextRunId }
        : p === 'ledger' ? { youtube: this.data.youtube, igHashtags: this.data.igHashtags }
          : this.data[p];
      writeAtomic(this.file(p), JSON.stringify(body));
    }
    this.signature = { ...this.signature, ...this.signatureOf([...new Set(parts)]) };
    this.checkedAt = Date.now();
  }
}

const GLOBAL_KEY = Symbol.for('weft.viral.store');

/** Process-wide JSON store for the current data dir (a changed WEFT_DATA_DIR gets a fresh one). */
export function getViralStore(): ViralStore {
  const g = globalThis as unknown as Record<symbol, JsonViralStore | undefined>;
  const dir = viralDataDir();
  let s = g[GLOBAL_KEY];
  if (!s || s.dir !== dir) { s = new JsonViralStore(dir); g[GLOBAL_KEY] = s; }
  return s;
}
