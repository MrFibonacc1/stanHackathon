// View tracking (docs/plan/view-tracking.md): creators add the link of a video they made (optionally for a
// campaign); the server reads its views now and on a schedule, keeps snapshots, and marks it verified when
// the video's channel is the one the creator connected with "Connect YouTube" (read-only Google sign-in).
// Tracked views feed the home dashboard and per-view payout estimates. No money moves.
// Records: <WEFT_DATA_DIR or ./data>/tracking.json (mirrored to Supabase).
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import type { TrackedVideo, TrackedPlatform } from '../api-client';
import type { PersonId } from '../types';
import { dataDir, mirrorWrite } from '../data/files';
import { checkMember } from '../store';
import { getCampaign } from '../campaigns/store';
import { fetchYoutube, nextCheckAfter, parseVideoUrl, PLATFORM_STATUS, platformStatus, TrackingError, type VideoStats } from './platforms';
import { connectedChannelFor } from './connections';
import { DEMO_TRACKED, demoTrackedEnabled } from './seed';

export { TrackingError, parseVideoUrl, PLATFORM_STATUS, platformStatus };

export const TRACKING_LIMITS = { perPerson: 50, maxRecords: 20_000, snapshots: 200, manualRefreshMinutes: 10 } as const;

interface StoredTracked extends TrackedVideo { personId: PersonId; lastManualRefreshAt?: string }
interface TrackingFile { version: 1; videos: StoredTracked[] }

function file(): string { return path.join(dataDir(), 'tracking.json'); }
export function loadTracking(): TrackingFile {
  try {
    const p = JSON.parse(fs.readFileSync(file(), 'utf8')) as Partial<TrackingFile>;
    return { version: 1, videos: Array.isArray(p.videos) ? p.videos : [] };
  } catch {
    return { version: 1, videos: [] };
  }
}
function save(data: TrackingFile) {
  const target = file();
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, target);
  mirrorWrite(target);
}
const LOCK_KEY = Symbol.for('weft.tracking.lock');
function locked<T>(fn: () => T | Promise<T>): Promise<T> {
  const g = globalThis as unknown as Record<symbol, Promise<unknown> | undefined>;
  const prev = g[LOCK_KEY] ?? Promise.resolve();
  const run = prev.then(fn, fn);
  g[LOCK_KEY] = run.catch(() => undefined);
  return run;
}

function member(idRaw: unknown, token: unknown): PersonId {
  if (typeof idRaw !== 'string' || !idRaw.trim()) throw new TrackingError('Missing "viewer".');
  const m = checkMember(idRaw.trim().toLowerCase(), typeof token === 'string' ? token : null);
  if (!m) throw new TrackingError('Upload your data first, then add your videos.', 403);
  if (!m.isSeed && !m.tokenOk) throw new TrackingError('That token does not match this member.', 403);
  return m.id;
}

const view = (v: StoredTracked): TrackedVideo => {
  const { personId: _p, lastManualRefreshAt: _l, ...rest } = v;
  void _p; void _l;
  return rest;
};

function apply(v: StoredTracked, s: VideoStats, now: Date, verifiedChannel: string | null) {
  const at = now.toISOString();
  v.title = s.title ?? v.title;
  v.thumbnailUrl = s.thumbnailUrl ?? v.thumbnailUrl;
  v.channelId = s.channelId ?? v.channelId;
  v.channelTitle = s.channelTitle ?? v.channelTitle;
  v.publishedAt = s.publishedAt ?? v.publishedAt;
  v.views = s.views ?? v.views;
  v.likes = s.likes ?? v.likes;
  v.comments = s.comments ?? v.comments;
  v.lastCheckedAt = at;
  v.nextCheckAt = nextCheckAfter(v.publishedAt, now);
  v.verified = !!verifiedChannel && !!v.channelId && v.channelId === verifiedChannel;
  v.snapshots = [...(v.snapshots ?? []), { at, views: v.views ?? null, likes: v.likes ?? null, comments: v.comments ?? null }].slice(-TRACKING_LIMITS.snapshots);
  v.status = 'tracking';
  delete v.error;
}

/** POST /api/tracking { viewer, token?, url, campaignId? } */
export async function trackVideo(body: unknown, deps: { fetch?: typeof fetch; now?: Date } = {}): Promise<TrackedVideo> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new TrackingError('Send a JSON object.');
  const b = body as Record<string, unknown>;
  const personId = member(b.viewer, b.token);
  const link = typeof b.url === 'string' ? parseVideoUrl(b.url) : null;
  if (!link) throw new TrackingError('Paste a YouTube video link (TikTok and Instagram links are recognised but not tracked yet).');
  const status = PLATFORM_STATUS[link.platform];
  if (!status.live) throw new TrackingError(status.note, 501);
  let campaignId: string | undefined;
  if (b.campaignId !== undefined && b.campaignId !== null && b.campaignId !== '') {
    if (typeof b.campaignId !== 'string' || !(await getCampaign(b.campaignId))) throw new TrackingError('That campaign does not exist.', 404);
    campaignId = b.campaignId;
  }
  const now = deps.now ?? new Date();
  const stats = (await fetchYoutube([link.videoId], { fetch: deps.fetch, now })).get(link.videoId);
  if (!stats) throw new TrackingError('That video was not found, or it is private.', 404);
  const channel = await connectedChannelFor(personId).catch(() => null);

  return locked(() => {
    const data = loadTracking();
    let v = data.videos.find((x) => x.personId === personId && x.platform === link.platform && x.videoId === link.videoId);
    if (!v) {
      if (data.videos.filter((x) => x.personId === personId).length >= TRACKING_LIMITS.perPerson) throw new TrackingError(`You can track up to ${TRACKING_LIMITS.perPerson} videos.`, 429);
      if (data.videos.length >= TRACKING_LIMITS.maxRecords) throw new TrackingError('Tracking is full for now. Try again later.', 429);
      const other = data.videos.find((x) => x.platform === link.platform && x.videoId === link.videoId && x.personId !== personId && x.verified);
      if (other && !(channel && stats.channelId === channel)) throw new TrackingError('Another creator has already verified this video as theirs.', 409);
      v = {
        id: `trk_${randomBytes(6).toString('hex')}`, personId, platform: link.platform, videoId: link.videoId, url: link.url,
        addedAt: now.toISOString(), verified: false, status: 'tracking', snapshots: [],
      } as StoredTracked;
      data.videos.push(v);
    }
    if (campaignId) v.campaignId = campaignId;
    apply(v, stats, now, channel);
    save(data);
    return view(v);
  });
}

/** Real tracked videos plus the demo ones (read paths only; never refreshed or saved). */
export function allTracked(): StoredTracked[] {
  const real = loadTracking().videos;
  if (!demoTrackedEnabled()) return real;
  const taken = new Set(real.map((v) => v.id));
  return [...real, ...DEMO_TRACKED.filter((d) => !taken.has(d.id))];
}

/** GET /api/tracking?viewer */
export function trackedFor(viewerRaw: unknown, token: unknown): TrackedVideo[] {
  const personId = member(viewerRaw, token);
  return allTracked().filter((v) => v.personId === personId).sort((a, b) => (b.views ?? 0) - (a.views ?? 0)).map(view);
}
/** Tracked videos of a person (no auth: for server-side views like the dashboard). */
export function trackedOf(personId: PersonId): TrackedVideo[] {
  return allTracked().filter((v) => v.personId === personId).map(view);
}

/** DELETE /api/tracking { viewer, token?, id } */
export async function untrackVideo(body: unknown): Promise<{ removed: boolean }> {
  const b = (body ?? {}) as Record<string, unknown>;
  const personId = member(b.viewer, b.token);
  return locked(() => {
    const data = loadTracking();
    const before = data.videos.length;
    data.videos = data.videos.filter((v) => !(v.personId === personId && v.id === b.id));
    const removed = data.videos.length !== before;
    if (removed) save(data);
    return { removed };
  });
}

/**
 * Re-checks YouTube videos: the viewer's own (POST /api/tracking/refresh, at most every 10 minutes per video),
 * or every due video (the `track:refresh` job). 1 quota unit per 50 videos.
 */
export async function refreshTracked(opts: { personId?: PersonId; dueOnly?: boolean; fetch?: typeof fetch; now?: Date; limit?: number } = {}): Promise<{ refreshed: number; quotaUnits: number }> {
  const now = opts.now ?? new Date();
  const snapshot = loadTracking().videos.filter((v) => v.platform === 'youtube' && v.status !== 'removed'
    && (!opts.personId || v.personId === opts.personId)
    && (!opts.dueOnly || !v.nextCheckAt || v.nextCheckAt <= now.toISOString())
    && (!opts.personId || !v.lastManualRefreshAt || now.getTime() - Date.parse(v.lastManualRefreshAt) >= TRACKING_LIMITS.manualRefreshMinutes * 60_000))
    .slice(0, opts.limit ?? 500);
  const ids = [...new Set(snapshot.map((v) => v.videoId))];
  const stats = new Map<string, VideoStats>();
  let units = 0;
  for (let i = 0; i < ids.length; i += 50) {
    const got = await fetchYoutube(ids.slice(i, i + 50), { fetch: opts.fetch, now });
    units++;
    for (const [k, s] of got) stats.set(k, s);
  }
  const channels = new Map<PersonId, string | null>();
  for (const pid of new Set(snapshot.map((v) => v.personId))) channels.set(pid, await connectedChannelFor(pid).catch(() => null));
  return locked(() => {
    const data = loadTracking();
    let refreshed = 0;
    for (const v of data.videos) {
      if (!snapshot.some((s) => s.id === v.id)) continue;
      const s = stats.get(v.videoId);
      if (s) { apply(v, s, now, channels.get(v.personId) ?? null); refreshed++; }
      else { v.status = 'removed'; v.error = 'The video is gone or private now.'; v.lastCheckedAt = now.toISOString(); }
      if (opts.personId) v.lastManualRefreshAt = now.toISOString();
    }
    if (snapshot.length) save(data);
    return { refreshed, quotaUnits: units };
  });
}

/** Latest tracked views per campaign for a person (for payout estimates). */
export function trackedViewsByCampaign(personId: PersonId): Map<string, number> {
  const out = new Map<string, number>();
  for (const v of allTracked()) {
    if (v.personId !== personId || !v.campaignId || typeof v.views !== 'number') continue;
    out.set(v.campaignId, (out.get(v.campaignId) ?? 0) + v.views);
  }
  return out;
}

export type { TrackedPlatform };
