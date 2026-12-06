// Viral video tracker: every tunable in one place (docs/plan/viral-tracker.md).
// Env is parsed into a typed ViralEnv at call time, so routes and tests can pass their own.

export interface ViralEnv {
  youtubeApiKey?: string;
  /** ISO country codes used for YouTube mostPopular charts. */
  youtubeRegions: string[];
  /** Countries yt:discover searches. Defaults to the first of youtubeRegions: results overlap a lot between countries and searches are the scarce quota. */
  youtubeSearchRegions: string[];
  apifyToken?: string;
  tiktokTrendsActor: string;
  tiktokHashtagActor: string;
  tiktokUrlActor: string;
  tiktokTrendsCountries: string[];
  /** Countries the campaign TikTok search runs in (TIKTOK_SEARCH_COUNTRIES, default US,CA). */
  tiktokSearchCountries: string[];
  tiktokMonthlyBudgetUsd: number;
  /** Estimated Apify price per TikTok result, used by the budget guard before a run. */
  tiktokPricePerResultUsd: number;
  igUserId?: string;
  igAccessToken?: string;
  enableInstagram: boolean;
  adminPassword?: string;
  /** Reserved for a later Postgres store; unused by the JSON store. */
  supabaseUrl?: string;
  supabaseServiceRoleKey?: string;
}

function str(v: string | undefined): string | undefined {
  const s = v?.trim();
  return s ? s : undefined;
}
function list(v: string | undefined, fallback: string[]): string[] {
  const out = (v ?? '').split(',').map((s) => s.trim().toUpperCase()).filter((s) => /^[A-Z]{2}$/.test(s));
  return out.length ? [...new Set(out)] : fallback;
}
function num(v: string | undefined, fallback: number): number {
  const n = Number(v);
  return v !== undefined && v.trim() !== '' && Number.isFinite(n) && n >= 0 ? n : fallback;
}

export function readViralEnv(source: Record<string, string | undefined> = process.env): ViralEnv {
  const youtubeRegions = list(source.YOUTUBE_REGIONS, ['US', 'CA', 'GB']);
  return {
    youtubeApiKey: str(source.YOUTUBE_API_KEY),
    youtubeRegions,
    youtubeSearchRegions: list(source.YOUTUBE_SEARCH_REGIONS, youtubeRegions.slice(0, 1)),
    apifyToken: str(source.APIFY_TOKEN),
    tiktokTrendsActor: str(source.APIFY_TIKTOK_TRENDS_ACTOR) ?? 'data_xplorer/tiktok-trends',
    tiktokHashtagActor: str(source.APIFY_TIKTOK_HASHTAG_ACTOR) ?? 'clockworks/tiktok-hashtag-scraper',
    tiktokUrlActor: str(source.APIFY_TIKTOK_URL_ACTOR) ?? 'clockworks/tiktok-video-scraper',
    tiktokTrendsCountries: list(source.TIKTOK_TRENDS_COUNTRIES, ['US', 'JP', 'VN', 'TH', 'ID']),
    tiktokSearchCountries: list(source.TIKTOK_SEARCH_COUNTRIES, ['US', 'CA']),
    tiktokMonthlyBudgetUsd: num(source.TIKTOK_MONTHLY_BUDGET_USD, 5),
    tiktokPricePerResultUsd: num(source.TIKTOK_PRICE_PER_RESULT_USD, 0.005),
    igUserId: str(source.IG_USER_ID),
    igAccessToken: str(source.IG_ACCESS_TOKEN),
    enableInstagram: str(source.ENABLE_INSTAGRAM)?.toLowerCase() === 'true',
    adminPassword: str(source.ADMIN_PASSWORD),
    supabaseUrl: str(source.VIRAL_SUPABASE_URL),
    supabaseServiceRoleKey: str(source.VIRAL_SUPABASE_SERVICE_ROLE_KEY),
  };
}

/** Whether each platform can run, with a plain reason when it cannot. */
export function platformAvailability(env: ViralEnv) {
  return {
    youtube: env.youtubeApiKey ? { enabled: true } : { enabled: false, reason: 'YOUTUBE_API_KEY is not set.' },
    tiktok: env.apifyToken ? { enabled: true } : { enabled: false, reason: 'APIFY_TOKEN is not set.' },
    instagram: !env.enableInstagram
      ? { enabled: false, reason: 'ENABLE_INSTAGRAM is not true.' }
      : !env.igUserId || !env.igAccessToken
        ? { enabled: false, reason: 'IG_USER_ID and IG_ACCESS_TOKEN must both be set.' }
        : { enabled: true },
  } as const;
}

export const VIRAL_CONFIG = {
  /** viralScore = velocity·pct + outlier·pct + engagement·pct (percentiles 0..1, weights sum to 100). */
  weights: { velocity: 50, outlier: 30, engagement: 20 },
  /** Percentile cohorts: same platform and niche, published (or first seen) within this many days. */
  cohortDays: 7,
  viral: {
    /** isViral when outlierRatio >= this. */
    outlierRatio: 10,
    /** ...or the video is in the top this-fraction of velocity in its cohort. */
    topVelocityFraction: 0.05,
    /** The velocity rule needs at least this many videos in the cohort. */
    minCohortForVelocity: 10,
    /**
     * A video with a known view count below its platform's floor is never viral, however large its
     * multiple (10x of a channel that gets 30 views is not viral). 100K views is roughly the top 1% of
     * YouTube Shorts and the top 4-6% of TikTok videos (viral.app benchmark of 3.3M videos, 2026).
     * Instagram's hashtag API returns no view count, so it has no floor.
     */
    minViews: { youtube: 100_000, tiktok: 100_000 } as Partial<Record<'youtube' | 'tiktok' | 'instagram', number>>,
  },
  /** First-sighting velocity divides by at least this many hours, so a minutes-old video does not explode. */
  minVelocityHours: 0.5,
  /** Re-check schedule by video age (hours). Last row's interval applies up to maxAgeHours; after that stop. */
  schedule: {
    table: [
      { maxAgeHours: 6, everyHours: 1 },
      { maxAgeHours: 48, everyHours: 3 },
      { maxAgeHours: 24 * 7, everyHours: 12 },
    ],
    /** Older than 7 days: stop, unless the video is in the top 1% score of its platform. */
    topFraction: 0.01,
    topEveryHours: 24,
    /** Even top videos stop being re-checked after this age. */
    topMaxAgeHours: 24 * 30,
  },
  /** Videos each platform's re-check may take per hourly run. */
  recheckBudget: { youtube: 200, tiktok: 30, instagram: 50 },
  youtube: {
    dailyUnits: 10_000,
    dailySearches: 100,
    /** Quota resets at midnight in this zone. */
    quotaTimeZone: 'America/Los_Angeles',
    shortMaxSeconds: 180,
    /** yt:discover looks at videos published within this many hours (a breakout often takes off on day two). */
    discoverWindowHours: 48,
    /** search.list videoDuration: 'short' is under 4 minutes, which keeps livestreams and long videos out. */
    searchDuration: 'short',
    /** search.list relevanceLanguage. */
    searchLanguage: 'en',
    /** Category charts fetched by yt:charts (1 unit each): YouTube's mostPopular chart only covers Music and Gaming (and Movies) since July 2025. */
    chartCategories: { '10': 'music', '20': 'gaming' } as Record<string, string>,
  },
  /** searchPerQuery: TikTok videos per campaign phrase per country (3 phrases x 2 countries x 10 = 60 results, about $0.30). */
  tiktok: { hashtagVideosPerNiche: 15, searchPerQuery: 10 },
  instagram: { uniqueHashtagsPer7Days: 30, mediaLimit: 50, graphVersion: process.env.IG_GRAPH_VERSION?.trim() || 'v23.0' },
  feed: { defaultLimit: 30, maxLimit: 100, nicheTop: 5 },
  /** Kept in the JSON store; older runs are pruned (month-to-date spend needs ~31 days). */
  runRetentionDays: 40,
} as const;

export type ViralConfig = typeof VIRAL_CONFIG;
