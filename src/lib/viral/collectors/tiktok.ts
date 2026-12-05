// TikTok collector via Apify (logged-out public data only): tt:trends, tt:hashtags and the TikTok
// re-check by URL. Every actor call is guarded by the monthly budget and capped with maxItems /
// maxTotalChargeUsd so a single run cannot overshoot; the run's actual usageTotalUsd is reported.
import { ApifyClient } from 'apify-client';
import type { ViralVideo } from '../../api-client';
import { VIRAL_CONFIG, type ViralEnv } from '../config';
import { upsertObservations, type Observation } from '../ingest';
import { registerJob, registerRecheck, type JobContext, type JobResult } from '../jobs';
import { NICHES } from '../niches';
import { mapTikTokItem, type MappedTikTok } from './tiktok-map';
import { redact } from './util';

export const DEFAULT_PRICE_PER_RESULT_USD = 0.001;
export const TRENDS_PER_COUNTRY = 50;
const WAIT_SECS = 300;

/** Content tags passed to the trends actor (one per seed niche). */
export const TREND_CONTENT_TAGS = NICHES.map((n) => n.label);

// ---------------------------------------------------------------- Apify client (injectable)

/** The documented subset of apify-client this collector uses. */
export interface ApifyRunLike { id?: string; status?: string; defaultDatasetId: string; usageTotalUsd?: number | null }
export interface ApifyLike {
  actor(id: string): { call(input?: Record<string, unknown>, options?: { maxItems?: number; maxTotalChargeUsd?: number; waitSecs?: number; log?: null }): Promise<ApifyRunLike> };
  dataset(id: string): { listItems(options?: { limit?: number; clean?: boolean }): PromiseLike<{ items: unknown[] }> };
}
type ApifyFactory = (token: string) => ApifyLike;
const defaultFactory: ApifyFactory = (token) => new ApifyClient({ token }) as unknown as ApifyLike;
let factory: ApifyFactory = defaultFactory;
/** Tests inject a fake client; pass nothing to restore the real one. */
export function setApifyClientFactory(f?: ApifyFactory): void { factory = f ?? defaultFactory; }

// ---------------------------------------------------------------- budget

export function pricePerResult(env: ViralEnv, source: Record<string, string | undefined> = process.env): number {
  const fromEnv = (env as ViralEnv & { tiktokPricePerResultUsd?: number }).tiktokPricePerResultUsd;
  if (typeof fromEnv === 'number' && fromEnv > 0) return fromEnv;
  const n = Number(source.TIKTOK_PRICE_PER_RESULT_USD);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_PRICE_PER_RESULT_USD;
}

/** Extra actor input from env JSON (e.g. APIFY_TIKTOK_TRENDS_INPUT), for actors whose input differs. */
function inputOverride(name: string): Record<string, unknown> {
  const raw = process.env[name];
  if (!raw) return {};
  try { const v = JSON.parse(raw); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; }
}

class BudgetSkip extends Error {}

class TikTokRunner {
  costUsd = 0;
  private client: ApifyLike;
  private price: number;
  constructor(private ctx: JobContext, private spentBefore: number) {
    this.client = factory(ctx.env.apifyToken!);
    this.price = pricePerResult(ctx.env);
  }
  get remaining(): number { return this.ctx.env.tiktokMonthlyBudgetUsd - this.spentBefore - this.costUsd; }

  /** Runs `actorId` for at most `maxItems` results, or throws BudgetSkip when the estimate does not fit. */
  async run(actorId: string, input: Record<string, unknown>, maxItems: number): Promise<unknown[]> {
    const estimate = round(maxItems * this.price);
    for (let attempt = 0; attempt < 2; attempt++) {
      if (estimate > this.remaining + 1e-9) {
        throw new BudgetSkip(
          `TikTok budget: ${actorId} estimate $${estimate.toFixed(3)} would pass the $${this.ctx.env.tiktokMonthlyBudgetUsd} monthly budget ($${(this.spentBefore + this.costUsd).toFixed(3)} spent).`,
        );
      }
      try {
        const run = await this.client.actor(actorId).call(input, { maxItems, maxTotalChargeUsd: estimate, waitSecs: WAIT_SECS, log: null });
        const usage = typeof run.usageTotalUsd === 'number' && Number.isFinite(run.usageTotalUsd) ? run.usageTotalUsd : undefined;
        // A run still going after waitSecs keeps charging (up to maxTotalChargeUsd): count the cap, not the usage so far.
        const unfinished = run.status === 'READY' || run.status === 'RUNNING';
        const cost = usage === undefined ? estimate : unfinished ? Math.max(usage, estimate) : usage;
        this.costUsd += cost;
        if (run.status && run.status !== 'SUCCEEDED') this.ctx.log(`${actorId} finished with status ${run.status}; reading what it saved`);
        const { items } = await this.client.dataset(run.defaultDatasetId).listItems({ limit: maxItems, clean: true });
        return (items ?? []).slice(0, maxItems);
      } catch (err) {
        if (err instanceof BudgetSkip) throw err;
        const msg = redact(err instanceof Error ? err.message : String(err), [this.ctx.env.apifyToken]);
        if (attempt === 1) throw new Error(`Apify ${actorId} failed: ${msg}`);
        // A failed call may still have been charged: count the cap before deciding to retry.
        this.costUsd += estimate;
        this.ctx.log(`Apify ${actorId} failed, retrying once: ${msg}`);
      }
    }
    return [];
  }
}

function round(n: number): number { return Math.round(n * 1e6) / 1e6; }

async function begin(ctx: JobContext): Promise<TikTokRunner | JobResult> {
  if (!ctx.env.apifyToken) return { items: 0, status: 'skipped', reason: 'APIFY_TOKEN is not set.' };
  const spent = await ctx.store.getTiktokSpendThisMonth(ctx.now);
  return new TikTokRunner(ctx, spent);
}

// ---------------------------------------------------------------- niche inference

const TAG_TO_NICHE = new Map<string, string>();
for (const n of NICHES) {
  TAG_TO_NICHE.set(n.name, n.name);
  TAG_TO_NICHE.set(n.label.toLowerCase(), n.name);
  for (const t of n.tiktokHashtags) TAG_TO_NICHE.set(t.toLowerCase(), n.name);
}

/** Niche of an actor item: the hashtag it was searched by, an industry/tag field, or its hashtags. */
export function inferNiche(raw: unknown, title?: string): string | undefined {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const candidates: unknown[] = [
    (r.searchHashtag as Record<string, unknown> | undefined)?.name, r.input, r.hashtag, r.searchQuery, r.industry, r.industryName, r.category, r.contentTag,
  ];
  if (Array.isArray(r.hashtags)) for (const h of r.hashtags) candidates.push(typeof h === 'string' ? h : (h as Record<string, unknown>)?.name);
  for (const m of (title ?? '').matchAll(/#([\p{L}\p{N}_]+)/gu)) candidates.push(m[1]);
  for (const c of candidates) {
    if (typeof c !== 'string') continue;
    const hit = TAG_TO_NICHE.get(c.replace(/^#/, '').trim().toLowerCase());
    if (hit) return hit;
  }
  return undefined;
}

function toObs(m: MappedTikTok, source: Observation['source'], extra: { country?: string; nicheName?: string }): Observation {
  return {
    platform: 'tiktok', platformId: m.platformId, url: m.url, source,
    title: m.title, thumbnailUrl: m.thumbnailUrl, publishedAt: m.publishedAt, durationSec: m.durationSec, isShort: true,
    country: m.country ?? extra.country, nicheName: extra.nicheName,
    views: m.views, likes: m.likes, comments: m.comments, shares: m.shares, creator: m.creator,
  };
}

function finish(r: TikTokRunner, touched: Set<string>, reason?: string): JobResult {
  return { items: touched.size, costUsd: round(r.costUsd), touchedVideoIds: [...touched], reason };
}

/**
 * A budget skip before anything was spent is a `skipped` run; any other failure still returns the
 * money already spent (runJob drops costUsd when a job throws, which would undercount the budget).
 */
function failed(r: TikTokRunner, touched: Set<string>, err: unknown): JobResult {
  const reason = (err as Error).message;
  if (err instanceof BudgetSkip && r.costUsd === 0 && !touched.size) return { items: 0, costUsd: 0, status: 'skipped', reason };
  // A budget stop mid-run is a normal finish; anything else is reported as an error, keeping its cost.
  return { ...finish(r, touched, reason), status: err instanceof BudgetSkip ? 'ok' : 'error' };
}

// ---------------------------------------------------------------- jobs

export async function ttTrends(ctx: JobContext): Promise<JobResult> {
  const r = await begin(ctx);
  if (!(r instanceof TikTokRunner)) return r;
  const touched = new Set<string>();
  for (const country of ctx.env.tiktokTrendsCountries) {
    const input = {
      country, countryCode: country, period: '7', contentTags: TREND_CONTENT_TAGS,
      resultsLimit: TRENDS_PER_COUNTRY, maxItems: TRENDS_PER_COUNTRY,
      ...inputOverride('APIFY_TIKTOK_TRENDS_INPUT'),
    };
    try {
      const items = await r.run(ctx.env.tiktokTrendsActor, input, TRENDS_PER_COUNTRY);
      const obs = items.flatMap((raw) => {
        const m = mapTikTokItem(raw);
        return m ? [toObs(m, 'tt_trends', { country, nicheName: inferNiche(raw, m.title) })] : [];
      });
      const { videoIds } = await upsertObservations(ctx.store, obs, ctx.now);
      videoIds.forEach((id) => touched.add(id));
      ctx.log(`trends ${country}: ${items.length} items, ${videoIds.length} videos`);
    } catch (err) {
      ctx.log((err as Error).message);
      return failed(r, touched, err);
    }
  }
  return finish(r, touched);
}

export async function ttHashtags(ctx: JobContext): Promise<JobResult> {
  const r = await begin(ctx);
  if (!(r instanceof TikTokRunner)) return r;
  const perNiche = VIRAL_CONFIG.tiktok.hashtagVideosPerNiche;
  const touched = new Set<string>();
  const hashtags = [...new Set(NICHES.flatMap((n) => n.tiktokHashtags))];
  // ~15 videos per niche, split across the niche's hashtags.
  const perTag = Math.max(1, Math.ceil(perNiche / Math.max(1, Math.max(...NICHES.map((n) => n.tiktokHashtags.length)))));
  const maxItems = hashtags.length * perTag;
  const input = {
    hashtags, resultsPerPage: perTag, maxItems,
    shouldDownloadVideos: false, shouldDownloadCovers: false, shouldDownloadSubtitles: false, shouldDownloadSlideshowImages: false,
    ...inputOverride('APIFY_TIKTOK_HASHTAG_INPUT'),
  };
  try {
    const items = await r.run(ctx.env.tiktokHashtagActor, input, maxItems);
    const obs = items.flatMap((raw) => {
      const m = mapTikTokItem(raw);
      return m ? [toObs(m, 'tt_hashtag', { nicheName: inferNiche(raw, m.title) })] : [];
    });
    const { videoIds } = await upsertObservations(ctx.store, obs, ctx.now);
    videoIds.forEach((id) => touched.add(id));
    ctx.log(`hashtags: ${items.length} items, ${videoIds.length} videos`);
  } catch (err) {
    return failed(r, touched, err);
  }
  return finish(r, touched);
}

export async function ttRecheck(ctx: JobContext, due: ViralVideo[]): Promise<JobResult> {
  const r = await begin(ctx);
  if (!(r instanceof TikTokRunner)) return r;
  const videos = due.filter((v) => v.platform === 'tiktok');
  if (!videos.length) return { items: 0 };
  const touched = new Set<string>();
  try {
    const items = await r.run(ctx.env.tiktokUrlActor, {
      postURLs: videos.map((v) => v.url), resultsPerPage: 1,
      shouldDownloadVideos: false, shouldDownloadCovers: false,
      ...inputOverride('APIFY_TIKTOK_URL_INPUT'),
    }, videos.length);
    const byPid = new Map(videos.map((v) => [v.id.replace(/^tiktok:/, ''), v]));
    const obs: Observation[] = [];
    const seen = new Set<string>();
    for (const raw of items) {
      const m = mapTikTokItem(raw);
      const prev = m && byPid.get(m.platformId);
      if (!m || !prev || seen.has(m.platformId)) continue;
      seen.add(m.platformId);
      obs.push({ ...toObs(m, prev.source, {}), url: prev.url });
    }
    // Not returned (removed/private): upsert without stats so nextCheckAt moves on.
    for (const [pid, prev] of byPid) if (!seen.has(pid)) obs.push({ platform: 'tiktok', platformId: pid, url: prev.url, source: prev.source });
    const { videoIds } = await upsertObservations(ctx.store, obs, ctx.now);
    videoIds.filter((id) => seen.has(id.replace(/^tiktok:/, ''))).forEach((id) => touched.add(id));
  } catch (err) {
    return failed(r, touched, err);
  }
  return finish(r, touched);
}

registerJob('tt:trends', 'tiktok', ttTrends);
registerJob('tt:hashtags', 'tiktok', ttHashtags);
registerRecheck('tiktok', ttRecheck);
