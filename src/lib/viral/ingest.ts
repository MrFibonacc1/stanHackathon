// Write path shared by every collector: upsert creators and videos, append snapshots, set the next
// check; and rescoring of the platform + niche cohorts a job touched.
import type { VideoPlatform, VideoSnapshot, VideoSource, ViralCreator, ViralVideo } from '../api-client';
import { VIRAL_CONFIG } from './config';
import { nicheByName } from './niches';
import { cohortKey, computeMetrics, inScoringWindow, scoreCohort, topByScore, type CohortScore } from './score';
import { nextCheckAt } from './schedule';
import type { ViralStore } from './store';

export interface Observation {
  platform: VideoPlatform; platformId: string; url: string; source: VideoSource;
  title?: string; thumbnailUrl?: string; publishedAt?: string; durationSec?: number; isShort?: boolean;
  country?: string; nicheName?: string;
  views?: number; likes?: number; comments?: number; shares?: number;
  /** For Instagram, `medianViews` holds the creator's median likes (Instagram has no views). */
  creator?: { platformId: string; handle?: string; displayName?: string; followers?: number; medianViews?: number };
}

const PLATFORMS: readonly VideoPlatform[] = ['youtube', 'tiktok', 'instagram'];

export function videoIdFor(platform: VideoPlatform, platformId: string): string { return `${platform}:${platformId}`; }
export function creatorIdFor(platform: VideoPlatform, platformId: string): string { return `${platform}:${platformId}`; }

function count(n: unknown): number | undefined {
  const v = typeof n === 'string' && n.trim() !== '' ? Number(n) : n;
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : undefined;
}
function text(s: unknown, max = 300): string | undefined {
  if (typeof s !== 'string') return undefined;
  const t = s.replace(/\s+/g, ' ').trim().slice(0, max);
  return t || undefined;
}
function isoOrUndef(s: unknown): string | undefined {
  if (typeof s !== 'string') return undefined;
  const t = Date.parse(s);
  return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
}
function httpUrl(s: unknown): string | undefined {
  if (typeof s !== 'string') return undefined;
  try { const u = new URL(s); return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : undefined; } catch { return undefined; }
}
function country(s: unknown): string | undefined {
  return typeof s === 'string' && /^[A-Za-z]{2}$/.test(s.trim()) ? s.trim().toUpperCase() : undefined;
}

/**
 * Upserts each observation (creator + video), appends a snapshot when any stat is present, and sets
 * nextCheckAt from the age schedule. Invalid observations (no platform id or http(s) url) are skipped.
 * Returns the ids of the videos written, in first-seen order, without duplicates.
 */
export async function upsertObservations(store: ViralStore, obs: Observation[], now: Date = new Date()): Promise<{ videoIds: string[] }> {
  const iso = now.toISOString();
  const videos = new Map<string, ViralVideo>();
  const creators = new Map<string, ViralCreator>();
  const snaps: VideoSnapshot[] = [];
  const valid = obs.filter((o) => o && PLATFORMS.includes(o.platform) && text(o.platformId, 200) && httpUrl(o.url));
  const existingVideos = new Map((await store.listVideos({ ids: [...new Set(valid.map((o) => videoIdFor(o.platform, text(o.platformId, 200)!)))] })).map((v) => [v.id, v]));
  const creatorIds = [...new Set(valid.filter((o) => o.creator && text(o.creator.platformId, 200)).map((o) => creatorIdFor(o.platform, text(o.creator!.platformId, 200)!)))];
  const existingCreators = new Map((await store.listCreators(creatorIds)).map((c) => [c.id, c]));

  for (const o of valid) {
    const id = videoIdFor(o.platform, text(o.platformId, 200)!);
    let creatorId: string | undefined;
    if (o.creator && text(o.creator.platformId, 200)) {
      creatorId = creatorIdFor(o.platform, text(o.creator.platformId, 200)!);
      const prev = creators.get(creatorId) ?? existingCreators.get(creatorId);
      creators.set(creatorId, {
        id: creatorId, platform: o.platform,
        handle: text(o.creator.handle, 100) ?? prev?.handle,
        displayName: text(o.creator.displayName, 150) ?? prev?.displayName,
        followers: count(o.creator.followers) ?? prev?.followers,
        medianViews: count(o.creator.medianViews) ?? prev?.medianViews,
        updatedAt: iso,
      });
    }
    const prev = videos.get(id) ?? existingVideos.get(id);
    const durationSec = count(o.durationSec) ?? prev?.durationSec;
    const derivedShort = o.isShort ?? (o.platform === 'tiktok' ? true
      : o.platform === 'youtube' && durationSec !== undefined ? durationSec <= VIRAL_CONFIG.youtube.shortMaxSeconds : undefined);
    const views = count(o.views), likes = count(o.likes), comments = count(o.comments), shares = count(o.shares);
    const sample = o.source === 'sample';
    const v: ViralVideo = {
      ...prev,
      id, platform: o.platform,
      url: httpUrl(o.url)!,
      title: text(o.title) ?? prev?.title,
      thumbnailUrl: httpUrl(o.thumbnailUrl) ?? prev?.thumbnailUrl,
      creatorId: creatorId ?? prev?.creatorId,
      nicheId: prev?.nicheId ?? nicheByName(o.nicheName)?.id,
      country: prev?.country ?? country(o.country),
      isShort: derivedShort ?? prev?.isShort,
      durationSec,
      publishedAt: isoOrUndef(o.publishedAt) ?? prev?.publishedAt,
      firstSeenAt: prev?.firstSeenAt ?? iso,
      source: prev?.source ?? o.source,
      latestViews: views ?? prev?.latestViews,
      latestLikes: likes ?? prev?.latestLikes,
      latestComments: comments ?? prev?.latestComments,
      latestShares: shares ?? prev?.latestShares,
      sample: sample || prev?.sample || undefined,
    };
    delete v.creator;
    v.nextCheckAt = nextCheckAt(v, now);
    if (v.nextCheckAt === undefined) delete v.nextCheckAt;
    videos.set(id, v);
    if ([views, likes, comments, shares].some((x) => x !== undefined)) {
      const s: VideoSnapshot = { videoId: id, capturedAt: iso };
      if (views !== undefined) s.views = views;
      if (likes !== undefined) s.likes = likes;
      if (comments !== undefined) s.comments = comments;
      if (shares !== undefined) s.shares = shares;
      // one snapshot per video per batch (the last observation wins)
      const i = snaps.findIndex((x) => x.videoId === id);
      if (i >= 0) snaps[i] = s; else snaps.push(s);
    }
  }
  await store.putCreators([...creators.values()]);
  await store.putVideos([...videos.values()]);
  await store.appendSnapshots(snaps);
  return { videoIds: [...videos.keys()] };
}

// ---------------------------------------------------------------- scoring against the store

export interface CohortResult { members: ViralVideo[]; scores: Map<string, CohortScore> }

/** Scores every in-window video of the given cohort keys. */
export async function scoreCohorts(store: ViralStore, all: ViralVideo[], keys: Set<string>, now: Date): Promise<Map<string, CohortResult>> {
  const groups = new Map<string, ViralVideo[]>();
  for (const v of all) {
    const k = cohortKey(v);
    if (!keys.has(k) || !inScoringWindow(v, now)) continue;
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(v);
  }
  const ids = [...groups.values()].flat().map((v) => v.id);
  const snaps = await store.getSnapshotsFor(ids);
  const creators = new Map((await store.listCreators([...new Set([...groups.values()].flat().map((v) => v.creatorId).filter((x): x is string => !!x))])).map((c) => [c.id, c]));
  const out = new Map<string, CohortResult>();
  for (const [k, members] of groups) {
    const withMetrics = members.map((v) => {
      const m = computeMetrics(v, v.creatorId ? creators.get(v.creatorId) : undefined, snaps.get(v.id) ?? [], now);
      Object.assign(v, m);
      return { id: v.id, metrics: m, platform: v.platform, views: v.latestViews };
    });
    out.set(k, { members, scores: scoreCohort(withMetrics) });
  }
  return out;
}

/**
 * Rescores the cohorts (platform + niche, last 7 days) containing `videoIds` (or every cohort with `all`),
 * writes velocity/outlier/engagement/score/isViral, and recomputes nextCheckAt for the touched videos
 * (keeping videos older than 7 days alive when they are in their platform's top 1% score).
 */
export async function rescore(store: ViralStore, opts: { videoIds?: string[]; all?: boolean }, now: Date = new Date()): Promise<{ scored: number; cohorts: number }> {
  const all = await store.listVideos();
  const touched = new Set(opts.videoIds ?? []);
  const keys = new Set(all.filter((v) => opts.all || touched.has(v.id)).map(cohortKey));
  if (!keys.size) return { scored: 0, cohorts: 0 };
  const results = await scoreCohorts(store, all, keys, now);
  const changed = new Map<string, ViralVideo>();
  for (const { members, scores } of results.values()) {
    for (const v of members) {
      const s = scores.get(v.id)!;
      v.viralScore = s.viralScore;
      v.isViral = s.isViral;
      changed.set(v.id, v);
    }
  }
  if (touched.size) {
    const byId = new Map(all.map((v) => [v.id, changed.get(v.id) ?? v]));
    const snaps = await store.getSnapshotsFor([...touched].filter((id) => byId.has(id)));
    for (const platform of ['youtube', 'tiktok', 'instagram'] as const) {
      const pool = [...byId.values()].filter((v) => v.platform === platform && !v.sample);
      const top = topByScore(pool, VIRAL_CONFIG.schedule.topFraction);
      for (const v of pool) {
        if (!touched.has(v.id)) continue;
        const last = snaps.get(v.id)?.at(-1)?.capturedAt;
        const from = last ? new Date(last) : now;
        const next = nextCheckAt(v, from, { top: top.has(v.id) });
        if (next !== v.nextCheckAt) {
          if (next) v.nextCheckAt = next; else delete v.nextCheckAt;
          changed.set(v.id, v);
        }
      }
    }
  }
  await store.putVideos([...changed.values()]);
  return { scored: [...results.values()].reduce((n, r) => n + r.members.length, 0), cohorts: results.size };
}
