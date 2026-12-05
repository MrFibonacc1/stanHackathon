// Read side: ranked feed, video detail with score breakdown, niches with top videos, status.
import type {
  ScoreBreakdown, VideoPlatform, ViralFeed, ViralFeedQuery, ViralNiche, ViralSort, ViralStatus, ViralVideo, ViralVideoDetail,
} from '../api-client';
import { platformAvailability, readViralEnv, VIRAL_CONFIG, type ViralEnv } from './config';
import { scoreCohorts } from './ingest';
import { NICHES, nicheById, nicheByName } from './niches';
import { cohortKey, toBreakdown } from './score';
import { videoBirth } from './schedule';
import type { ViralStore } from './store';

const HOUR_MS = 3_600_000;
const PLATFORMS: readonly VideoPlatform[] = ['youtube', 'tiktok', 'instagram'];
const SORTS: readonly ViralSort[] = ['score', 'velocity', 'newest'];

/** Parses the `/api/viral` query string (as sent by api.viralFeed). Unknown values are ignored. */
export function parseFeedQuery(sp: URLSearchParams): ViralFeedQuery {
  const q: ViralFeedQuery = {};
  const platform = sp.get('platform');
  if (platform && (PLATFORMS as readonly string[]).includes(platform)) q.platform = platform as VideoPlatform;
  const niche = sp.get('niche')?.trim().toLowerCase();
  if (niche) q.niche = niche.slice(0, 40);
  const country = sp.get('country')?.trim().toUpperCase();
  if (country && /^[A-Z]{2}$/.test(country)) q.country = country;
  const window = sp.get('window');
  if (window === '24h' || window === '7d') q.window = window;
  const flag = (k: string) => ['1', 'true'].includes(sp.get(k) ?? '');
  if (flag('shorts')) q.shortsOnly = true;
  if (flag('viral')) q.viralOnly = true;
  const sort = sp.get('sort');
  if (sort && (SORTS as readonly string[]).includes(sort)) q.sort = sort as ViralSort;
  const int = (k: string) => { const n = Number(sp.get(k)); return sp.get(k) !== null && sp.get(k) !== '' && Number.isFinite(n) ? Math.floor(n) : undefined; };
  const limit = int('limit'), offset = int('offset');
  if (limit !== undefined) q.limit = limit;
  if (offset !== undefined) q.offset = offset;
  return q;
}

async function withCreators(store: ViralStore, videos: ViralVideo[]): Promise<ViralVideo[]> {
  const ids = [...new Set(videos.map((v) => v.creatorId).filter((x): x is string => !!x))];
  const creators = new Map((await store.listCreators(ids)).map((c) => [c.id, c]));
  return videos.map((v) => {
    const c = v.creatorId ? creators.get(v.creatorId) : undefined;
    return c ? { ...v, creator: { handle: c.handle, displayName: c.displayName, followers: c.followers } } : v;
  });
}

function byScore(a: ViralVideo, b: ViralVideo) {
  return (b.viralScore ?? -1) - (a.viralScore ?? -1) || (b.velocityPerHour ?? -1) - (a.velocityPerHour ?? -1) || a.id.localeCompare(b.id);
}
function byVelocity(a: ViralVideo, b: ViralVideo) {
  return (b.velocityPerHour ?? -1) - (a.velocityPerHour ?? -1) || byScore(a, b);
}
function byNewest(a: ViralVideo, b: ViralVideo) {
  return videoBirth(b) - videoBirth(a) || a.id.localeCompare(b.id);
}

/** Feed: filters, sorts (score | velocity | newest) and paginates. Window defaults to 7 days. */
export async function getFeed(store: ViralStore, q: ViralFeedQuery = {}, now: Date = new Date()): Promise<ViralFeed> {
  const limit = Math.min(VIRAL_CONFIG.feed.maxLimit, Math.max(1, q.limit ?? VIRAL_CONFIG.feed.defaultLimit));
  const offset = Math.max(0, q.offset ?? 0);
  let nicheId: number | undefined;
  if (q.niche) {
    const n = nicheByName(q.niche);
    if (!n) return { videos: [], total: 0, sampleData: false, updatedAt: await lastUpdated(store) };
    nicheId = n.id;
  }
  const windowMs = (q.window === '24h' ? 24 : 24 * VIRAL_CONFIG.cohortDays) * HOUR_MS;
  const all = await store.listVideos({ platform: q.platform });
  const matched = all.filter((v) =>
    (nicheId === undefined || v.nicheId === nicheId)
    && (!q.country || v.country === q.country)
    && (!q.shortsOnly || v.isShort === true)
    && (!q.viralOnly || v.isViral === true)
    && now.getTime() - videoBirth(v) < windowMs);
  matched.sort(q.sort === 'velocity' ? byVelocity : q.sort === 'newest' ? byNewest : byScore);
  const page = await withCreators(store, matched.slice(offset, offset + limit));
  return { videos: page, total: matched.length, sampleData: page.some((v) => v.sample === true), updatedAt: await lastUpdated(store) };
}

async function lastUpdated(store: ViralStore): Promise<string | undefined> {
  const runs = await store.listRuns(50);
  return runs.find((r) => r.finishedAt && (r.status === 'ok'))?.finishedAt;
}

/** Breakdown of the video's current score against its cohort (undefined when outside the 7-day window). */
export async function getBreakdown(store: ViralStore, video: ViralVideo, now: Date = new Date()): Promise<ScoreBreakdown | undefined> {
  const key = cohortKey(video);
  const all = await store.listVideos({ platform: video.platform });
  const res = (await scoreCohorts(store, all, new Set([key]), now)).get(key);
  const s = res?.scores.get(video.id);
  return s ? toBreakdown(s) : undefined;
}

export async function getVideoDetail(store: ViralStore, id: string, now: Date = new Date()): Promise<ViralVideoDetail | null> {
  const v = await store.getVideo(id);
  if (!v) return null;
  const [video] = await withCreators(store, [v]);
  const [snapshots, breakdown] = await Promise.all([store.getSnapshots(id), getBreakdown(store, v, now)]);
  const niche = nicheById(v.nicheId);
  return { video, snapshots, ...(breakdown ? { breakdown } : {}), ...(niche ? { niche } : {}) };
}

/** All niches with their top videos by score (last 7 days, every platform). */
export async function getNiches(store: ViralStore, now: Date = new Date()): Promise<(ViralNiche & { top: ViralVideo[] })[]> {
  const windowMs = VIRAL_CONFIG.cohortDays * 24 * HOUR_MS;
  const recent = (await store.listVideos()).filter((v) => now.getTime() - videoBirth(v) < windowMs).sort(byScore);
  const out: (ViralNiche & { top: ViralVideo[] })[] = [];
  for (const n of NICHES) {
    const top = await withCreators(store, recent.filter((v) => v.nicheId === n.id).slice(0, VIRAL_CONFIG.feed.nicheTop));
    out.push({ ...n, top });
  }
  return out;
}

export async function getStatus(store: ViralStore, env: ViralEnv = readViralEnv(), now: Date = new Date()): Promise<ViralStatus> {
  const [yt, spent, igUsed, runs, sample, all] = await Promise.all([
    store.getYoutubeUsage(now), store.getTiktokSpendThisMonth(now), store.countIgHashtagsLast7Days(now), store.listRuns(20),
    store.listVideos({ sample: true }), store.listVideos({}),
  ]);
  const countries = [...new Set([
    ...env.youtubeRegions, ...env.tiktokTrendsCountries,
    ...all.map((v) => v.country).filter((c): c is string => typeof c === 'string' && /^[A-Z]{2}$/.test(c)),
  ])].sort();
  const avail = platformAvailability(env);
  const platforms = Object.fromEntries(PLATFORMS.map((p) => [p, { ...avail[p] }])) as ViralStatus['platforms'];
  return {
    sampleData: sample.length > 0,
    platforms,
    youtubeQuota: { usedToday: yt.units, limit: VIRAL_CONFIG.youtube.dailyUnits, searchesToday: yt.searches, searchLimit: VIRAL_CONFIG.youtube.dailySearches },
    tiktokBudget: { spentThisMonthUsd: Math.round(spent * 10000) / 10000, budgetUsd: env.tiktokMonthlyBudgetUsd },
    instagramHashtags: { usedThisWeek: igUsed, limit: VIRAL_CONFIG.instagram.uniqueHashtagsPer7Days },
    countries,
    recentRuns: runs,
  };
}
