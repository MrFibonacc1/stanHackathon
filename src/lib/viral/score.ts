// Viral scoring (pure). docs/plan/viral-tracker.md "Score".
//   velocity   = Δviews / Δhours between the last two snapshots (first sighting: views / hours since published)
//   outlier    = views / creator median views, else / followers
//   engagement = (likes + comments + shares) / views
// Instagram has no views: likes stand in for views in velocity and outlier, and
//   engagement = (likes + comments) / followers, else likes velocity.
//   viralScore = wV·velocityPct + wO·outlierPct + wE·engagementPct, percentiles within platform + niche, last 7 days.
import type { ScoreBreakdown, VideoSnapshot, ViralCreator, ViralVideo } from '../api-client';
import { VIRAL_CONFIG } from './config';
import { videoBirth } from './schedule';

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

export interface VideoMetrics { velocityPerHour?: number; outlierRatio?: number; engagementRate?: number }
type Weights = { velocity: number; outlier: number; engagement: number };

function pos(n: number | undefined): n is number { return typeof n === 'number' && Number.isFinite(n) && n > 0; }
function fin(n: number | undefined): n is number { return typeof n === 'number' && Number.isFinite(n); }

/** The count that drives velocity and outlier: views, or likes on Instagram. */
function reach(platform: ViralVideo['platform'], s: { views?: number; likes?: number }): number | undefined {
  return platform === 'instagram' ? s.likes : s.views;
}

export function computeVelocity(
  video: Pick<ViralVideo, 'platform' | 'publishedAt' | 'firstSeenAt' | 'latestViews' | 'latestLikes'>,
  snapshots: VideoSnapshot[], now: Date,
): number | undefined {
  const pts = snapshots
    .map((s) => ({ t: Date.parse(s.capturedAt), v: reach(video.platform, s) }))
    .filter((p): p is { t: number; v: number } => Number.isFinite(p.t) && fin(p.v))
    .sort((a, b) => a.t - b.t);
  if (pts.length >= 2) {
    const b = pts[pts.length - 1];
    // last earlier point with a positive time gap
    for (let i = pts.length - 2; i >= 0; i--) {
      const dh = (b.t - pts[i].t) / HOUR_MS;
      if (dh > 0) return Math.max(0, (b.v - pts[i].v) / dh);
    }
  }
  const last = pts[pts.length - 1];
  const value = last?.v ?? reach(video.platform, { views: video.latestViews, likes: video.latestLikes });
  if (!fin(value)) return undefined;
  if (!video.publishedAt || !Number.isFinite(Date.parse(video.publishedAt))) return undefined;
  const at = last?.t ?? now.getTime();
  const hours = Math.max(VIRAL_CONFIG.minVelocityHours, (at - Date.parse(video.publishedAt)) / HOUR_MS);
  return Math.max(0, value / hours);
}

export function computeMetrics(
  video: ViralVideo, creator: Pick<ViralCreator, 'followers' | 'medianViews'> | null | undefined,
  snapshots: VideoSnapshot[], now: Date,
): VideoMetrics {
  const velocityPerHour = computeVelocity(video, snapshots, now);
  const r = reach(video.platform, { views: video.latestViews, likes: video.latestLikes });
  let outlierRatio: number | undefined;
  if (fin(r)) {
    if (pos(creator?.medianViews)) outlierRatio = r / creator.medianViews;
    else if (pos(creator?.followers)) outlierRatio = r / creator.followers;
  }
  let engagementRate: number | undefined;
  const { latestLikes: l, latestComments: c, latestShares: s } = video;
  if (video.platform === 'instagram') {
    if (pos(creator?.followers) && (fin(l) || fin(c))) engagementRate = ((l ?? 0) + (c ?? 0)) / creator.followers;
    else engagementRate = velocityPerHour;
  } else if (pos(video.latestViews) && (fin(l) || fin(c) || fin(s))) {
    engagementRate = ((l ?? 0) + (c ?? 0) + (s ?? 0)) / video.latestViews;
  }
  return { velocityPerHour, outlierRatio, engagementRate };
}

/**
 * Mid-rank percentile of `x` among `values` (0 = lowest, 1 = highest; ties share the middle).
 * A cohort of one gives 0.5. Values must include x.
 */
export function percentileRank(values: number[], x: number): number {
  const n = values.length;
  if (n <= 1) return 0.5;
  let below = 0, equal = 0;
  for (const v of values) { if (v < x) below++; else if (v === x) equal++; }
  return (below + Math.max(0, equal - 1) / 2) / (n - 1);
}

export interface CohortMember { id: string; metrics: VideoMetrics; platform?: 'youtube' | 'tiktok' | 'instagram'; views?: number }
export interface CohortScore {
  viralScore: number; isViral: boolean;
  velocityPercentile: number; outlierPercentile: number; engagementPercentile: number;
  /** 0-based rank by velocity, highest first (undefined without a velocity). */
  velocityRank?: number;
  cohortSize: number;
}

/**
 * isViral: outlier >= 10, or within the top 5% velocity of a cohort large enough to judge. When the
 * view count is known and under the platform's floor, the video is not viral whatever its multiple.
 */
export function isViral(
  outlierRatio: number | undefined, velocityRank: number | undefined, cohortSize: number,
  size?: { platform?: 'youtube' | 'tiktok' | 'instagram'; views?: number },
): boolean {
  const v = VIRAL_CONFIG.viral;
  const floor = size?.platform ? v.minViews[size.platform] : undefined;
  if (floor !== undefined && fin(size?.views) && size.views < floor) return false;
  if (fin(outlierRatio) && outlierRatio >= v.outlierRatio) return true;
  if (velocityRank === undefined || cohortSize < v.minCohortForVelocity) return false;
  return velocityRank < Math.ceil(cohortSize * v.topVelocityFraction);
}

export function viralScore(p: { velocity: number; outlier: number; engagement: number }, weights: Weights = VIRAL_CONFIG.weights): number {
  const s = weights.velocity * p.velocity + weights.outlier * p.outlier + weights.engagement * p.engagement;
  return Math.round(Math.min(100, Math.max(0, s)) * 10) / 10;
}

/** Scores one cohort (callers guarantee same platform + niche + window). Missing metrics score percentile 0. */
export function scoreCohort(members: CohortMember[], weights: Weights = VIRAL_CONFIG.weights): Map<string, CohortScore> {
  const n = members.length;
  const vals = (k: keyof VideoMetrics) => members.map((m) => m.metrics[k]).filter(fin);
  const vel = vals('velocityPerHour'), out = vals('outlierRatio'), eng = vals('engagementRate');
  const byVelocity = members.filter((m) => fin(m.metrics.velocityPerHour))
    .sort((a, b) => b.metrics.velocityPerHour! - a.metrics.velocityPerHour! || a.id.localeCompare(b.id));
  const rank = new Map(byVelocity.map((m, i) => [m.id, i]));
  const result = new Map<string, CohortScore>();
  for (const m of members) {
    const pct = (arr: number[], x: number | undefined) => (fin(x) ? percentileRank(arr, x) : 0);
    const velocityPercentile = pct(vel, m.metrics.velocityPerHour);
    const outlierPercentile = pct(out, m.metrics.outlierRatio);
    const engagementPercentile = pct(eng, m.metrics.engagementRate);
    const velocityRank = rank.get(m.id);
    result.set(m.id, {
      viralScore: viralScore({ velocity: velocityPercentile, outlier: outlierPercentile, engagement: engagementPercentile }, weights),
      isViral: isViral(m.metrics.outlierRatio, velocityRank, n, { platform: m.platform, views: m.views }),
      velocityPercentile, outlierPercentile, engagementPercentile, velocityRank, cohortSize: n,
    });
  }
  return result;
}

/** Cohort key: platform + niche (+ sample flag, so demo data never mixes with real data). */
export function cohortKey(v: Pick<ViralVideo, 'platform' | 'nicheId' | 'sample'>): string {
  return `${v.platform}|${v.nicheId ?? 'none'}|${v.sample ? 'sample' : 'real'}`;
}
/** Within the scoring window (published, or first seen, in the last 7 days). */
export function inScoringWindow(v: Pick<ViralVideo, 'publishedAt' | 'firstSeenAt'>, now: Date): boolean {
  return now.getTime() - videoBirth(v) < VIRAL_CONFIG.cohortDays * DAY_MS;
}

export function toBreakdown(s: CohortScore, weights: Weights = VIRAL_CONFIG.weights): ScoreBreakdown {
  return {
    velocityPercentile: s.velocityPercentile, outlierPercentile: s.outlierPercentile, engagementPercentile: s.engagementPercentile,
    weights: { ...weights }, cohortSize: s.cohortSize,
  };
}

/** Ids in the top `fraction` by viralScore (at least one when any video has a score). */
export function topByScore(videos: Pick<ViralVideo, 'id' | 'viralScore'>[], fraction: number): Set<string> {
  const scored = videos.filter((v) => fin(v.viralScore)).sort((a, b) => b.viralScore! - a.viralScore! || a.id.localeCompare(b.id));
  return new Set(scored.slice(0, Math.ceil(scored.length * fraction)).map((v) => v.id));
}
