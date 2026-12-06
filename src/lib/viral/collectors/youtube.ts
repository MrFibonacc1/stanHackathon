// YouTube Data API v3 collector: yt:discover, yt:charts and the YouTube re-check.
// Every call goes through YoutubeQuota, which refuses a call that would pass the daily unit or
// search limit (reset at midnight Pacific, tracked in the store) and records usage after the call.
import type { ViralVideo } from '../../api-client';
import { VIRAL_CONFIG, type ViralEnv } from '../config';
import { upsertObservations, type Observation } from '../ingest';
import { registerJob, registerRecheck, type JobContext, type JobResult } from '../jobs';
import { NICHES } from '../niches';
import type { ViralStore } from '../store';
import { chunk, getJson, HttpError, median, parseIsoDuration, toNum } from './util';

export const YT_BASE = 'https://www.googleapis.com/youtube/v3';
// search.list has its own daily bucket (100 calls, 1 each) since June 2026 and no longer draws on the
// 10,000 general units, so it costs 0 units here; the search count is tracked and capped separately.
export const YT_COST = { search: 0, videos: 1, channels: 1, playlistItems: 1 } as const;
type Endpoint = keyof typeof YT_COST;

/** yt:discover leaves this many units for charts and re-checks. */
const DISCOVER_RESERVE_UNITS = 500;
/** Median-views lookups (2 units per channel) only while more than this many units remain today. */
const MEDIAN_MIN_REMAINING_UNITS = 5_000;
const MEDIAN_LOOKUPS_PER_RUN = 20;
const MEDIAN_SAMPLE_UPLOADS = 15;

/** mostPopular categoryId → niche, where one fits. */
const CHART_CATEGORY_NICHE: Record<string, string> = { '10': 'music', '20': 'gaming', '23': 'comedy', '28': 'tech', '15': 'pets', '26': 'beauty' };

const QUOTA_REASONS = new Set(['quotaExceeded', 'dailyLimitExceeded', 'dailyLimitExceededUnreg', 'rateLimitExceeded', 'userRateLimitExceeded']);

export class QuotaRefusedError extends Error {
  constructor(message: string) { super(message); this.name = 'QuotaRefusedError'; }
}
/** YouTube answered 403 (quota exhausted or forbidden): stop calling for the day. */
export class YoutubeStopError extends Error {
  constructor(message: string, readonly quota: boolean) { super(message); this.name = 'YoutubeStopError'; }
}

export class YoutubeQuota {
  /** Units this tracker spent (for the run row). */
  spent = 0;
  constructor(private store: ViralStore, private now: Date) {}

  async remaining(): Promise<{ units: number; searches: number }> {
    const u = await this.store.getYoutubeUsage(this.now);
    return { units: VIRAL_CONFIG.youtube.dailyUnits - u.units, searches: VIRAL_CONFIG.youtube.dailySearches - u.searches };
  }
  /** Whether a call to `endpoint` fits, optionally keeping `reserve` units free. */
  async allows(endpoint: Endpoint, reserve = 0): Promise<boolean> {
    const r = await this.remaining();
    if (YT_COST[endpoint] + reserve > r.units) return false;
    if (endpoint === 'search' && r.searches < 1) return false;
    return true;
  }
  async record(endpoint: Endpoint) {
    this.spent += YT_COST[endpoint];
    await this.store.recordYoutubeUsage(YT_COST[endpoint], endpoint === 'search' ? 1 : 0, this.now);
  }
  /** Marks the day's quota as used up (after a quotaExceeded answer). */
  async exhaust() {
    const u = await this.store.getYoutubeUsage(this.now);
    await this.store.recordYoutubeUsage(
      Math.max(0, VIRAL_CONFIG.youtube.dailyUnits - u.units),
      Math.max(0, VIRAL_CONFIG.youtube.dailySearches - u.searches),
      this.now,
    );
  }
}

export class YoutubeApi {
  constructor(private ctx: JobContext, readonly quota: YoutubeQuota, private key: string) {}

  async call<T>(endpoint: Endpoint, params: Record<string, string | number | undefined>, reserve = 0): Promise<T> {
    if (!(await this.quota.allows(endpoint, reserve))) {
      throw new QuotaRefusedError(`YouTube quota: ${endpoint}.list (${YT_COST[endpoint]} units) would pass today's limit.`);
    }
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') qs.set(k, String(v));
    qs.set('key', this.key);
    const url = `${YT_BASE}/${endpoint}?${qs}`;
    try {
      return await getJson<T>(this.ctx.fetch, url, [this.key]);
    } catch (err) {
      if (err instanceof HttpError && err.status === 403) {
        const quota = !err.reason || QUOTA_REASONS.has(err.reason);
        if (quota) await this.quota.exhaust();
        throw new YoutubeStopError(`YouTube stopped for the day: ${err.message}`, quota);
      }
      throw err;
    } finally {
      // Google charges the call whether or not it succeeded (network errors aside, which is a small over-count).
      await this.quota.record(endpoint);
    }
  }
}

// ---------------------------------------------------------------- response shapes (subset)

interface YtThumb { url?: string }
export interface YtVideo {
  id: string;
  snippet?: { title?: string; channelId?: string; channelTitle?: string; publishedAt?: string; categoryId?: string; thumbnails?: Record<string, YtThumb>; defaultAudioLanguage?: string; defaultLanguage?: string; tags?: string[]; description?: string };
  status?: { madeForKids?: boolean };
  statistics?: { viewCount?: string; likeCount?: string; commentCount?: string };
  contentDetails?: { duration?: string };
}
interface YtChannel {
  id: string;
  snippet?: { title?: string; customUrl?: string };
  statistics?: { subscriberCount?: string; hiddenSubscriberCount?: boolean };
  contentDetails?: { relatedPlaylists?: { uploads?: string } };
}
interface YtList<T> { items?: T[]; nextPageToken?: string }
interface YtSearchItem { id?: { videoId?: string } }
interface YtPlaylistItem { contentDetails?: { videoId?: string } }

export function videoUrl(id: string): string {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;
}
function bestThumb(t?: Record<string, YtThumb>): string | undefined {
  return t?.maxres?.url ?? t?.high?.url ?? t?.medium?.url ?? t?.standard?.url ?? t?.default?.url;
}
export function isShortDuration(sec: number | undefined): boolean | undefined {
  return sec === undefined ? undefined : sec <= VIRAL_CONFIG.youtube.shortMaxSeconds;
}

interface ChannelInfo { platformId: string; handle?: string; displayName?: string; followers?: number; medianViews?: number }

export function toObservation(
  v: YtVideo,
  extra: Pick<Observation, 'source' | 'country' | 'nicheName'>,
  channel?: ChannelInfo,
): Observation {
  const durationSec = parseIsoDuration(v.contentDetails?.duration);
  const channelId = v.snippet?.channelId;
  return {
    platform: 'youtube',
    platformId: v.id,
    url: videoUrl(v.id),
    source: extra.source,
    country: extra.country,
    nicheName: extra.nicheName,
    title: v.snippet?.title,
    thumbnailUrl: bestThumb(v.snippet?.thumbnails),
    publishedAt: v.snippet?.publishedAt,
    durationSec,
    isShort: isShortDuration(durationSec),
    views: toNum(v.statistics?.viewCount),
    likes: toNum(v.statistics?.likeCount),
    comments: toNum(v.statistics?.commentCount),
    creator: channelId ? (channel ?? { platformId: channelId, displayName: v.snippet?.channelTitle }) : undefined,
  };
}

/** Per-run channel cache: channels.list (≤50 ids, 1 unit) plus optional median views of recent uploads. */
class Channels {
  private cache = new Map<string, ChannelInfo>();
  private uploads = new Map<string, string>();
  private medianLookups = 0;
  constructor(private api: YoutubeApi, private store: ViralStore, private reserve: number) {}

  async load(ids: string[]): Promise<Map<string, ChannelInfo>> {
    const missing = [...new Set(ids)].filter((id) => !this.cache.has(id));
    for (const batch of chunk(missing, 50)) {
      const res = await this.api.call<YtList<YtChannel>>('channels', { part: 'snippet,statistics,contentDetails', id: batch.join(','), maxResults: 50 }, this.reserve);
      for (const c of res.items ?? []) {
        this.cache.set(c.id, {
          platformId: c.id,
          handle: c.snippet?.customUrl?.replace(/^@/, ''),
          displayName: c.snippet?.title,
          followers: c.statistics?.hiddenSubscriberCount ? undefined : toNum(c.statistics?.subscriberCount),
        });
        const up = c.contentDetails?.relatedPlaylists?.uploads;
        if (up) this.uploads.set(c.id, up);
      }
    }
    await this.addMedians(ids);
    return new Map(ids.filter((id) => this.cache.has(id)).map((id) => [id, this.cache.get(id)!]));
  }

  /** Median views of a channel's recent uploads, only for creators without one and while quota is plentiful. */
  private async addMedians(ids: string[]) {
    const known = new Map((await this.store.listCreators(ids.map((id) => `youtube:${id}`))).map((c) => [c.id, c]));
    for (const id of new Set(ids)) {
      const info = this.cache.get(id);
      const uploads = this.uploads.get(id);
      if (!info || !uploads || info.medianViews !== undefined || known.get(`youtube:${id}`)?.medianViews !== undefined) continue;
      if (this.medianLookups >= MEDIAN_LOOKUPS_PER_RUN) return;
      const r = await this.api.quota.remaining();
      if (r.units - 2 < MEDIAN_MIN_REMAINING_UNITS) return;
      this.medianLookups++;
      // optional extra: a hidden or deleted uploads playlist (404) must not fail the whole job
      let pl: YtList<YtPlaylistItem>;
      try {
        pl = await this.api.call<YtList<YtPlaylistItem>>('playlistItems', { part: 'contentDetails', playlistId: uploads, maxResults: MEDIAN_SAMPLE_UPLOADS });
      } catch (err) {
        if (err instanceof QuotaRefusedError || err instanceof YoutubeStopError) throw err;
        continue;
      }
      const vids = (pl.items ?? []).map((p) => p.contentDetails?.videoId).filter((x): x is string => !!x);
      if (!vids.length) continue;
      const vs = await this.api.call<YtList<YtVideo>>('videos', { part: 'statistics', id: vids.join(','), maxResults: 50 });
      const m = median((vs.items ?? []).map((v) => toNum(v.statistics?.viewCount)).filter((n): n is number => n !== undefined));
      if (m !== undefined) info.medianViews = Math.round(m);
    }
  }
}

// ---------------------------------------------------------------- jobs

function missingKey(env: ViralEnv): JobResult | undefined {
  return env.youtubeApiKey ? undefined : { items: 0, status: 'skipped', reason: 'YOUTUBE_API_KEY is not set.' };
}

/** Turns a stop/refusal into a reason; rethrows anything else. */
function stopReason(err: unknown): string {
  if (err instanceof QuotaRefusedError || err instanceof YoutubeStopError) return err.message;
  throw err;
}

/** Which of a niche's queries this run uses (rotates every 6 hours so each query gets a turn). */
export function queryFor(queries: readonly string[], now: Date): string | undefined {
  if (!queries.length) return undefined;
  return queries[Math.floor(now.getTime() / (6 * 3_600_000)) % queries.length];
}

export async function ytDiscover(ctx: JobContext): Promise<JobResult> {
  const skip = missingKey(ctx.env);
  if (skip) return skip;
  const quota = new YoutubeQuota(ctx.store, ctx.now);
  const api = new YoutubeApi(ctx, quota, ctx.env.youtubeApiKey!);
  const channels = new Channels(api, ctx.store, DISCOVER_RESERVE_UNITS);
  const touched = new Set<string>();
  const publishedAfter = new Date(ctx.now.getTime() - VIRAL_CONFIG.youtube.discoverWindowHours * 3_600_000).toISOString();
  let reason: string | undefined;
  let searches = 0;

  outer: for (const niche of NICHES) {
    const q = queryFor(niche.youtubeQueries, ctx.now);
    if (!q) continue;
    for (const region of ctx.env.youtubeSearchRegions) {
      // search + videos + channels must all fit, keeping the reserve for charts and re-checks
      const r = await quota.remaining();
      if (r.searches < 1 || r.units < YT_COST.search + 2 + DISCOVER_RESERVE_UNITS) {
        reason = `YouTube quota: stopped after ${searches} searches (${r.units} units, ${r.searches} searches left today).`;
        break outer;
      }
      try {
        const sr = await api.call<YtList<YtSearchItem>>('search', {
          part: 'snippet', type: 'video', order: 'viewCount', publishedAfter, regionCode: region, maxResults: 50, q,
          videoDuration: VIRAL_CONFIG.youtube.searchDuration, relevanceLanguage: VIRAL_CONFIG.youtube.searchLanguage,
        }, DISCOVER_RESERVE_UNITS);
        searches++;
        const ids = [...new Set((sr.items ?? []).map((i) => i.id?.videoId).filter((x): x is string => !!x))];
        if (!ids.length) continue;
        const vr = await api.call<YtList<YtVideo>>('videos', { part: 'snippet,statistics,contentDetails', id: ids.slice(0, 50).join(','), maxResults: 50 });
        const vids = vr.items ?? [];
        const ch = await channels.load(vids.map((v) => v.snippet?.channelId).filter((x): x is string => !!x));
        const obs = vids.map((v) => toObservation(v, { source: 'yt_search', country: region, nicheName: niche.name }, ch.get(v.snippet?.channelId ?? '')));
        const { videoIds } = await upsertObservations(ctx.store, obs, ctx.now);
        videoIds.forEach((id) => touched.add(id));
        ctx.log(`${niche.name}/${region}: ${videoIds.length} videos`);
      } catch (err) {
        reason = stopReason(err);
        ctx.log(reason);
        break outer;
      }
    }
  }
  return { items: touched.size, quotaUnits: quota.spent, touchedVideoIds: [...touched], reason };
}

export async function ytCharts(ctx: JobContext): Promise<JobResult> {
  const skip = missingKey(ctx.env);
  if (skip) return skip;
  const quota = new YoutubeQuota(ctx.store, ctx.now);
  const api = new YoutubeApi(ctx, quota, ctx.env.youtubeApiKey!);
  const channels = new Channels(api, ctx.store, 0);
  const touched = new Set<string>();
  let reason: string | undefined;
  // The overall chart, then one chart per supported category (1 unit each instead of a search).
  const charts: Array<{ categoryId?: string; niche?: string }> = [
    {}, ...Object.entries(VIRAL_CONFIG.youtube.chartCategories).map(([categoryId, niche]) => ({ categoryId, niche })),
  ];
  outer: for (const region of ctx.env.youtubeRegions) {
    for (const chart of charts) {
      try {
        const vr = await api.call<YtList<YtVideo>>('videos', {
          part: 'snippet,statistics,contentDetails', chart: 'mostPopular', regionCode: region, maxResults: 50, videoCategoryId: chart.categoryId,
        });
        const vids = vr.items ?? [];
        const ch = await channels.load(vids.map((v) => v.snippet?.channelId).filter((x): x is string => !!x));
        const obs = vids.map((v) => toObservation(v, {
          source: 'yt_chart', country: region, nicheName: chart.niche ?? CHART_CATEGORY_NICHE[v.snippet?.categoryId ?? ''],
        }, ch.get(v.snippet?.channelId ?? '')));
        const { videoIds } = await upsertObservations(ctx.store, obs, ctx.now);
        videoIds.forEach((id) => touched.add(id));
        ctx.log(`chart ${region}${chart.niche ? ` ${chart.niche}` : ''}: ${videoIds.length} videos`);
      } catch (err) {
        // A category chart that a country does not have is skipped, not an error.
        if (chart.categoryId && err instanceof HttpError && (err.reason === 'videoChartNotFound' || err.status === 404)) {
          ctx.log(`chart ${region} ${chart.niche}: not available`);
          continue;
        }
        reason = stopReason(err);
        ctx.log(reason);
        break outer;
      }
    }
  }
  return { items: touched.size, quotaUnits: quota.spent, touchedVideoIds: [...touched], reason };
}

export async function ytRecheck(ctx: JobContext, due: ViralVideo[]): Promise<JobResult> {
  const skip = missingKey(ctx.env);
  if (skip) return skip;
  const quota = new YoutubeQuota(ctx.store, ctx.now);
  const api = new YoutubeApi(ctx, quota, ctx.env.youtubeApiKey!);
  const touched: string[] = [];
  let reason: string | undefined;
  for (const batch of chunk(due.filter((v) => v.platform === 'youtube'), 50)) {
    const byPid = new Map(batch.map((v) => [v.id.replace(/^youtube:/, ''), v]));
    try {
      const vr = await api.call<YtList<YtVideo>>('videos', { part: 'statistics', id: [...byPid.keys()].join(','), maxResults: 50 });
      const seen = new Set<string>();
      const obs: Observation[] = [];
      for (const v of vr.items ?? []) {
        const prev = byPid.get(v.id);
        if (!prev) continue;
        seen.add(v.id);
        obs.push({
          platform: 'youtube', platformId: v.id, url: prev.url, source: prev.source,
          views: toNum(v.statistics?.viewCount), likes: toNum(v.statistics?.likeCount), comments: toNum(v.statistics?.commentCount),
        });
      }
      // Removed/private videos: no stats, but upserting moves nextCheckAt on so they stop being due.
      for (const [pid, prev] of byPid) if (!seen.has(pid)) obs.push({ platform: 'youtube', platformId: pid, url: prev.url, source: prev.source });
      const { videoIds } = await upsertObservations(ctx.store, obs, ctx.now);
      touched.push(...videoIds.filter((id) => seen.has(id.replace(/^youtube:/, ''))));
    } catch (err) {
      reason = stopReason(err);
      ctx.log(reason);
      break;
    }
  }
  return { items: touched.length, quotaUnits: quota.spent, touchedVideoIds: touched, reason };
}

registerJob('yt:discover', 'youtube', ytDiscover);
registerJob('yt:charts', 'youtube', ytCharts);
registerRecheck('youtube', ytRecheck);
