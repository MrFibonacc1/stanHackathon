// Campaign-specific trends (docs/plan/campaign-trends.md).
//
// Each new campaign gets 2-3 YouTube search phrases about its format and genre (not the brand or product
// name: a new product has no videos yet), e.g. an indie hide-and-seek game → "hide and seek multiplayer game
// funny", "prop hunt funny moments", "indie multiplayer game with friends". Claude writes them when
// ANTHROPIC_API_KEY is set; otherwise a keyword fallback builds them from the brief and the category.
// The searches run once, after the campaign is created (1 search each from the daily 100; videos.list 1 unit),
// for short English videos from the last 30 days, most viewed first. The videos go into the viral tracker
// (scored like every other video) and are linked to the campaign, so team sizing and viral features use the
// campaign's own trend first, then the category's.
// Records: <data>/campaign-trends.json (mirrored to Supabase).
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { CAMPAIGN_CATEGORIES, type Campaign, type CampaignCategoryId, type CampaignTrends, type VideoMatch, type ViralVideo } from '../api-client';
import { after } from 'next/server';
import { dataDir, mirrorWrite } from '../data/files';
import { generateText } from '../ai';
import { viralNicheFor } from '../growth/ideas';
import { NICHES } from '../viral/niches';
import { getViralStore } from '../viral/store';
import { readViralEnv } from '../viral/config';
import { rescore, upsertObservations } from '../viral/ingest';
import { toObservation, YoutubeApi, YoutubeQuota, type YtVideo } from '../viral/collectors/youtube';
import { searchTikTok } from '../viral/collectors/tiktok';
import { parseIsoDuration as parseIsoSeconds } from '../viral/collectors/util';
import { gradeCandidates, isEnglish, matchSpec, MIN_GRADE, titleKey, toCandidate, VIDEO_KINDS, WATCH_SCHEMA, watchPrompt, type Candidate, type WatchVerdict } from './relevance';
import { analyzeVideo, ANALYSIS_LIMITS, geminiConfigured, getAnalysis, tooLong, watchVideo } from '../video-analysis';

export const TREND_LIMITS = {
  queries: 3,
  resultsPerQuery: 50,
  /** Six months: long enough for evergreen niches; ranking by views per day still favours what is hot now. */
  windowDays: 180,
  /** A trend video needs at least this many views. Never relaxed: fewer exact results beat padded ones. */
  minViews: 100_000,
  /** At most this many videos from one channel, so one creator does not fill the list. */
  perChannel: 3,
  /** How many of the best candidates are verified by watching. */
  verifyTop: 24,
  /** Vague-titled videos from the product's own search that are watched to decide (rescued when on-topic). */
  rescueTop: 6, rescueWide: 16,
  /** Fewer true matches than this triggers one broader search for the product type. */
  broadenBelow: 6, broadenDays: 730,
  /** Shorts only (YouTube counts up to 3 minutes). */
  maxSeconds: 180,
  /** Keep this many of the day's 100 searches free for the scheduled niche discovery. */
  reserveSearches: 10,
  /** A brand may re-run its campaign's searches at most this often. */
  refreshHours: 24,
} as const;

// ---------------------------------------------------------------- search phrases

const STOP = new Set(('a an and are as at be but by for from has have in into is it its of on or our so that the their them then this to was we will with you your new get make made one more most very just like can all any also about over out up '
  + 'campaign creator creators video videos content post posts brand brands product products launch game games app store steam online play buy free official trailer review best top').split(' '));

/** YouTube video category filter, so "hide and seek" for a game finds gameplay, not playgrounds. */
const YT_CATEGORY: Partial<Record<CampaignCategoryId, string>> = {
  // Only gaming: its category is reliable. Elsewhere creators file videos under People & Blogs, Entertainment,
  // Howto... so a category filter throws away most good results (measured: 7 results for a dog-toy campaign).
  gaming: '20',
};

/** English by YouTube's own language tag, or (no tag) a title in Latin letters. */
export function looksEnglish(v: { snippet?: { title?: string; defaultAudioLanguage?: string; defaultLanguage?: string } }): boolean {
  const lang = (v.snippet?.defaultAudioLanguage ?? v.snippet?.defaultLanguage ?? '').toLowerCase();
  if (lang) return lang.startsWith('en');
  const letters = (v.snippet?.title ?? '').replace(/[^\p{L}]/gu, '');
  if (!letters) return false;
  const latin = letters.replace(/[^A-Za-z\u00C0-\u024F]/g, '').length;
  return latin / letters.length > 0.9;
}

/** Phrases for each category's typical filmable formats (keyword fallback). */
const FORMATS: Record<CampaignCategoryId, [string, string]> = {
  gaming: ['funny moments', 'with friends'], food: ['recipe', 'taste test'], beauty: ['tutorial', 'routine'],
  fitness: ['workout', 'transformation'], tech: ['setup', 'tips'], finance: ['tips', 'explained'],
  comedy: ['skit', 'funny'], music: ['cover', 'reaction'], pets: ['funny', 'cute'], motivation: ['story', 'advice'],
  fashion: ['outfit ideas', 'haul'], travel: ['vlog', 'hidden gems'], education: ['explained', 'in 60 seconds'],
};

const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s'-]+/g, ' ').replace(/\s+/g, ' ').trim();
const words = (s: string) => clean(s).split(' ').filter((w) => w.length > 2 && !STOP.has(w) && !/^\d+$/.test(w));

/** Known genres and formats people search for, per category (first match wins the main phrase). */
const GENRES: Partial<Record<CampaignCategoryId, string[]>> = {
  gaming: ['hide and seek', 'prop hunt', 'battle royale', 'horror game', 'co-op', 'party game', 'racing game', 'puzzle game', 'survival game',
    'sandbox', 'roguelike', 'platformer', 'rhythm game', 'fps', 'shooter', 'speedrun', 'cozy game', 'minecraft', 'roblox', 'mobile game', 'indie game', 'multiplayer'],
  food: ['air fryer', 'meal prep', 'street food', 'mukbang', 'baking', 'coffee', 'cocktail', 'vegan', 'high protein', 'budget meals', 'snack'],
  beauty: ['skincare', 'makeup', 'nail art', 'hair', 'fragrance', 'grwm'],
  fitness: ['home workout', 'gym', 'running', 'yoga', 'pilates', 'calisthenics', 'weight loss', 'protein'],
  tech: ['iphone', 'android', 'laptop', 'desk setup', 'ai tools', 'productivity app', 'gadget', 'smart home', 'coding'],
  finance: ['budgeting', 'investing', 'credit score', 'side hustle', 'saving money', 'crypto', 'student debt'],
  pets: ['dog', 'cat', 'puppy', 'kitten', 'pet hacks'],
  fashion: ['streetwear', 'thrift', 'sneakers', 'capsule wardrobe', 'jewelry'],
  travel: ['budget travel', 'road trip', 'backpacking', 'city guide', 'hotel'],
  education: ['study tips', 'language learning', 'science', 'history', 'math'],
  music: ['guitar', 'piano', 'singing', 'producer', 'beat making', 'dance'],
};

/** Keyword fallback: the brief's genre/format with the category's popular formats, plus the category's own search. */
export function keywordQueries(c: Pick<Campaign, 'title' | 'brief' | 'brand' | 'category'>, extra: string[] = []): string[] {
  const category: CampaignCategoryId = (c.category ?? 'gaming') as CampaignCategoryId;
  const brandWords = new Set(words(c.brand ?? ''));
  const counts = new Map<string, number>();
  const order: string[] = [];
  for (const w of [...words(`${c.title} ${c.brief}`), ...extra.flatMap(words)]) {
    if (brandWords.has(w)) continue;
    if (!counts.has(w)) order.push(w);
    counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  const ranked = order.sort((a, b) => (counts.get(b)! - counts.get(a)!) || order.indexOf(a) - order.indexOf(b));
  const label = (CAMPAIGN_CATEGORIES.find((x) => x.id === category)?.label ?? category).toLowerCase();
  const [f1, f2] = FORMATS[category] ?? ['funny', 'tips'];
  const base = NICHES.find((n) => n.name === viralNicheFor(category))?.youtubeQueries[0] ?? `${label} shorts`;
  const text = ` ${clean([c.title, c.brief, ...extra].join(' '))} `;
  const genres = (GENRES[category] ?? []).filter((g) => text.includes(` ${g} `) || text.includes(` ${g}s `));
  if (genres.length) {
    const noun = category === 'gaming' && !/game|hunt|royale|speedrun|minecraft|roblox|sandbox|roguelike|platformer|fps|shooter|co-op/.test(genres[0]) ? ' game' : '';
    const main = `${genres[0]}${noun}`;
    const second = genres[1] ? `${genres[1]}${genres[1].includes('game') || category !== 'gaming' ? '' : ' game'}` : main;
    return dedupe([`${main} ${f1}`, `${second} ${f2}`, base]).slice(0, TREND_LIMITS.queries);
  }
  const topic = ranked.slice(0, 2).join(' ') || label;
  return dedupe([`${topic} ${f1}`, `${label} ${f2}`, base]).slice(0, TREND_LIMITS.queries);
}

function dedupe(qs: string[]): string[] {
  const seen = new Set<string>();
  return qs.map((q) => clean(q).slice(0, 60)).filter((q) => q.split(' ').length >= 2 && !seen.has(q) && (seen.add(q), true));
}

/** Rejects phrases that name the brand or product, or are not plain search text. */
export function validQueries(raw: unknown, brand: string | undefined): string[] {
  if (!Array.isArray(raw)) return [];
  const brandWords = new Set(words(brand ?? ''));
  return dedupe(raw.filter((q): q is string => typeof q === 'string')
    .map((q) => q.trim())
    .filter((q) => q.length >= 6 && q.length <= 60 && !/https?:|www\.|[#@]/.test(q))
    .filter((q) => !words(q).some((w) => brandWords.has(w))))
    .slice(0, TREND_LIMITS.queries);
}

/** Third search: the product itself. Its viral videos (if it already has any) are the best examples; few views get filtered out. */
export function withProductQuery(qs: string[], c: Pick<Campaign, 'brand' | 'category'>, aiProduct?: string): string[] {
  const name = clean(c.brand ?? '').split(' ').slice(0, 4).join(' ');
  if (name.length < 3) return qs.slice(0, TREND_LIMITS.queries);
  // The model's product phrase when it really contains the brand; else brand + a category word.
  const ai = clean(aiProduct ?? '').slice(0, 60);
  const hasBrand = ai && name.split(' ').filter((w) => w.length > 2).every((w) => ai.includes(w));
  const suffix = c.category === 'gaming' ? 'gameplay' : (CAMPAIGN_CATEGORIES.find((x) => x.id === c.category)?.label ?? '').toLowerCase();
  return [...qs.slice(0, 2), hasBrand ? ai : `${name} ${suffix}`.trim()].slice(0, TREND_LIMITS.queries);
}

const SYSTEM = [
  'You write YouTube search phrases that find the most viewed recent short videos in the same format and genre as a creator marketing campaign.',
  'Rules: phrases are 2 to 5 words, lowercase, the words real viewers type. Shorter, common phrases find more viral videos than long specific ones.',
  '"queries": exactly 2 phrases WITHOUT the brand or product name: the product type plus the format people film (e.g. "prop hunt funny moments", "air fryer recipes", "dog puzzle toy"). Always name the kind of product so results stay in this niche (not real-life activities with the same name).',
  '"product": 1 phrase WITH the brand: the brand name plus 1-2 words that pin down the product (e.g. "lethal company funny moments", "ninja air fryer", "kong dog toy", "cerave vitamin c serum"). Never the brand alone when the name is a common word.',
  'No hashtags, quotes or punctuation.',
  'Reply with JSON only: {"queries":["...","..."],"product":"..."}',
].join(' ');

/** The campaign's search phrases: Claude when available, else the keyword fallback. */
export async function campaignQueries(c: Pick<Campaign, 'title' | 'brief' | 'brand' | 'category'>, extra: { keywords?: string[]; subNiche?: string } = {}): Promise<{ queries: string[]; source: 'ai' | 'keywords' }> {
  const prompt = JSON.stringify({
    campaign: { title: c.title, brief: c.brief.slice(0, 1200), category: c.category, brand: c.brand },
    business: { subNiche: extra.subNiche, keywords: extra.keywords?.slice(0, 12) },
  });
  const text = await generateText({ system: SYSTEM, prompt, maxTokens: 300 });
  if (text) {
    try {
      const json = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')) as { queries?: unknown; product?: unknown };
      const qs = validQueries(json.queries, c.brand).slice(0, 2);
      if (qs.length >= 2) return { queries: withProductQuery(qs, c, typeof json.product === 'string' ? json.product : undefined), source: 'ai' };
    } catch { /* fall back */ }
  }
  return { queries: withProductQuery(keywordQueries(c, [extra.subNiche ?? '', ...(extra.keywords ?? [])]).slice(0, 2), c), source: 'keywords' };
}

// ---------------------------------------------------------------- storage

interface StoredTrends extends Omit<CampaignTrends, 'videos'> { videoIds: string[] }

export { matchSpec, gradeCandidates, MIN_GRADE } from './relevance';
interface TrendsFile { version: 1; campaigns: Record<string, StoredTrends> }

function file(): string { return path.join(dataDir(), 'campaign-trends.json'); }
function load(): TrendsFile {
  try {
    const p = JSON.parse(fs.readFileSync(file(), 'utf8')) as Partial<TrendsFile>;
    return { version: 1, campaigns: p.campaigns && typeof p.campaigns === 'object' ? p.campaigns : {} };
  } catch {
    return { version: 1, campaigns: {} };
  }
}
function save(data: TrendsFile) {
  const target = file();
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, target);
  mirrorWrite(target);
}
const LOCK_KEY = Symbol.for('weft.campaignTrends.lock');
function locked<T>(fn: () => T | Promise<T>): Promise<T> {
  const g = globalThis as unknown as Record<symbol, Promise<unknown> | undefined>;
  const prev = g[LOCK_KEY] ?? Promise.resolve();
  const run = prev.then(fn, fn);
  g[LOCK_KEY] = run.catch(() => undefined);
  return run;
}
async function put(campaignId: string, rec: StoredTrends) {
  await locked(() => { const d = load(); d.campaigns[campaignId] = rec; save(d); });
}

export function storedTrends(campaignId: string): StoredTrends | null {
  return load().campaigns[campaignId] ?? null;
}

export type TrendPlatform = 'youtube' | 'tiktok';
export const TREND_PLATFORMS: TrendPlatform[] = ['youtube', 'tiktok'];
export const isTrendPlatform = (v: unknown): v is TrendPlatform => TREND_PLATFORMS.includes(v as TrendPlatform);

const perDay = (v: ViralVideo) => (v.latestViews ?? 0) / Math.max(1, (Date.now() - Date.parse(v.publishedAt ?? v.firstSeenAt)) / 86_400_000);

/** Every on-topic trend video of the campaign (all platforms), best first, before the limit. */
async function rankedCampaignVideos(campaignId: string): Promise<ViralVideo[]> {
  const rec = storedTrends(campaignId);
  if (!rec?.videoIds.length) return [];
  const ids = new Set(rec.videoIds);
  const m = rec.matches ?? {};
  try {
    // Once YouTube's top results have been watched, only watched-and-confirmed YouTube videos are shown (titles
    // can mislead). TikTok results come from TikTok's own relevance search and are not watched first.
    const anyWatched = Object.entries(m).some(([id, x]) => id.startsWith('youtube:') && x.watched);
    const sorted = (await getViralStore().listVideos())
      .filter((v) => ids.has(v.id) && (v.latestViews ?? 0) >= TREND_LIMITS.minViews && (!m[v.id] || m[v.id].grade >= MIN_GRADE)
        && (v.platform !== 'youtube' || !anyWatched || m[v.id]?.watched))
      // Best in general: views per day across platforms. (TikTok results carry no product grade, so a grade
      // sort would always put YouTube first; the grade still decides what is on-topic enough to show.)
      .sort((a, b) => perDay(b) - perDay(a) || (b.latestViews ?? 0) - (a.latestViews ?? 0));
    // At most a few videos per creator, so one account does not fill the list.
    const perCreator = new Map<string, number>();
    return sorted.filter((v) => {
      const k = v.creatorId ?? v.id;
      const n = (perCreator.get(k) ?? 0) + 1;
      perCreator.set(k, n);
      return n <= TREND_LIMITS.perChannel;
    });
  } catch { return []; }
}

/**
 * The campaign's own trend videos across YouTube and TikTok: on-topic (grade 2+), 100K+ views, best (views per
 * day) first. Pass a platform to get only that platform's best.
 */
export async function campaignVideos(campaignId: string, limit = 20, platform?: TrendPlatform): Promise<ViralVideo[]> {
  const all = await rankedCampaignVideos(campaignId);
  return (platform ? all.filter((v) => v.platform === platform) : all).slice(0, limit);
}

export async function getCampaignTrends(campaign: Campaign, opts: { platform?: TrendPlatform } = {}): Promise<CampaignTrends> {
  const rec = storedTrends(campaign.id);
  if (!rec) {
    // Never searched (demo campaigns, or created before this existed): show what we would search.
    const { queries, source } = { queries: keywordQueries(campaign), source: 'keywords' as const };
    return { campaignId: campaign.id, queries, source, status: 'not_run', perQuery: [], videos: [], platformCounts: { youtube: 0, tiktok: 0 } };
  }
  const { videoIds: _ids, ...rest } = rec;
  void _ids;
  const all = await rankedCampaignVideos(campaign.id);
  const platformCounts = { youtube: all.filter((v) => v.platform === 'youtube').length, tiktok: all.filter((v) => v.platform === 'tiktok').length };
  const videos = (opts.platform ? all.filter((v) => v.platform === opts.platform) : all).slice(0, 12);
  return { ...rest, videos, platformCounts, ...(opts.platform ? { platform: opts.platform } : {}) };
}

/** Adds TikTok results to a campaign's stored trends (merged into each phrase, replacing older TikTok ids). */
export async function attachTikTok(campaignId: string, result: { perQuery: { query: string; videoIds: string[] }[]; status: 'ok' | 'skipped' | 'error'; reason?: string; costUsd: number }, now = new Date()): Promise<void> {
  await locked(() => {
    const d = load();
    const rec = d.campaigns[campaignId];
    if (!rec) return;
    const notTikTok = (id: string) => !id.startsWith('tiktok:');
    const found = result.perQuery.flatMap((p) => p.videoIds);
    const perQuery = rec.perQuery.map((p) => ({ ...p, videoIds: p.videoIds.filter(notTikTok) }));
    for (const p of result.perQuery) {
      const hit = perQuery.find((x) => x.query.toLowerCase() === p.query.toLowerCase());
      if (hit) hit.videoIds.push(...p.videoIds); else perQuery.push({ query: p.query, videoIds: [...p.videoIds] });
    }
    d.campaigns[campaignId] = {
      ...rec, perQuery,
      videoIds: [...new Set([...rec.videoIds.filter(notTikTok), ...found])],
      tiktok: { status: result.status, found: new Set(found).size, costUsd: result.costUsd, ranAt: now.toISOString(), ...(result.reason ? { reason: result.reason } : {}) },
      // A campaign whose YouTube search could not run is still "done" once TikTok found something.
      ...(rec.status !== 'done' && found.length ? { status: 'done' as const } : {}),
      updatedAt: now.toISOString(),
    };
    save(d);
  });
}

/** Runs the campaign's phrases on TikTok (US and CA by default) and links what it finds. Never throws. */
export async function runCampaignTikTok(campaign: Pick<Campaign, 'id' | 'category'>, queries: string[], opts: { now?: Date } = {}): Promise<void> {
  const now = opts.now ?? new Date();
  try {
    const nicheName = viralNicheFor((campaign.category ?? 'gaming') as CampaignCategoryId) ?? undefined;
    const result = await searchTikTok(queries, { nicheName, now });
    if (result.status === 'skipped' && !result.costUsd) {
      // Not connected or over budget: note it, keep whatever TikTok videos were linked before.
      await locked(() => {
        const d = load();
        const rec = d.campaigns[campaign.id];
        if (rec) { d.campaigns[campaign.id] = { ...rec, tiktok: { status: 'skipped', found: 0, costUsd: 0, ranAt: now.toISOString(), reason: result.reason } }; save(d); }
      });
      return;
    }
    await attachTikTok(campaign.id, result, now);
  } catch (err) {
    console.warn(`[weft trends] TikTok search failed: ${(err as Error).message}`);
  }
}

// ---------------------------------------------------------------- running the searches

export interface RunOptions { fetch?: typeof fetch; now?: Date; extra?: { keywords?: string[]; subNiche?: string }; force?: boolean; /** false skips watching the top results (tests). */ verify?: boolean }

/** Writes the search phrases, then runs them on YouTube (when a key and today's quota allow). Never throws. */
export async function runCampaignTrends(campaign: Campaign, opts: RunOptions = {}): Promise<CampaignTrends> {
  const now = opts.now ?? new Date();
  const prev = storedTrends(campaign.id);
  if (prev?.ranAt && !opts.force && now.getTime() - Date.parse(prev.ranAt) < TREND_LIMITS.refreshHours * 3_600_000) {
    return getCampaignTrends(campaign);
  }
  // A re-run writes fresh phrases and replaces the old results (old searches may have used weaker rules).
  const { queries, source } = await campaignQueries(campaign, opts.extra);
  const base: StoredTrends = { campaignId: campaign.id, queries, source, status: 'pending', perQuery: [], videoIds: [], updatedAt: now.toISOString() };
  const env = readViralEnv();
  if (!env.youtubeApiKey) {
    await put(campaign.id, { ...base, perQuery: queries.map((query) => ({ query, videoIds: [] })), status: 'skipped', reason: 'YouTube is not connected on this server yet, so the YouTube searches did not run.' });
    await runCampaignTikTok(campaign, queries, { now });
    return getCampaignTrends(campaign);
  }
  const store = getViralStore();
  const nicheName = viralNicheFor((campaign.category ?? 'gaming') as CampaignCategoryId) ?? undefined;
  const region = env.youtubeSearchRegions[0] ?? 'US';
  const perQuery: StoredTrends['perQuery'] = [];
  const d = await discover(campaign, queries, { now, fetch: opts.fetch, verify: opts.verify });
  for (const q of queries) perQuery.push({ query: q, videoIds: [] });
  const { funnel, spec, sel, searched } = d;
  let reason = d.reason;
  const { kept, grades, watchedOk, verdicts } = sel;
  const all: string[] = [];
  const matches: Record<string, VideoMatch> = {};
  if (kept.length) {
    // Subscriber counts (1 quota unit per 50 channels), so each video can show how far it outgrew its channel.
    const subs = await channelSubscribers([...new Set(kept.map((x) => x.v.snippet?.channelId).filter((x): x is string => !!x))], { now, fetch: opts.fetch });
    const obs = kept.map((x) => {
      const ch = x.v.snippet?.channelId;
      const info = ch ? { platformId: ch, displayName: x.v.snippet?.channelTitle, ...(subs.has(ch) ? { followers: subs.get(ch)! } : {}) } : undefined;
      return toObservation(x.v, { source: 'yt_search', country: region, nicheName }, info);
    });
    const { videoIds } = await upsertObservations(store, obs, now);
    all.push(...videoIds);
    for (const x of kept) {
      const id = `youtube:${x.v.id}`;
      matches[id] = { ...grades.get(x.v.id)!, ...(watchedOk.has(x.v.id) ? { watched: true, ...(verdicts.get(x.v.id)?.shows ? { reason: verdicts.get(x.v.id)!.shows } : {}) } : {}) };
      perQuery.find((p) => p.query === x.cand.query)?.videoIds.push(id);
    }
    try { await rescore(store, { videoIds: all }, now); } catch { /* scores refresh with the next job */ }
  }
  if (!reason && searched > 0 && !kept.length) reason = `No viral videos (100K+ views, in English) truly about ${spec.productType} were found in the last two years.`;
  await put(campaign.id, {
    ...base, perQuery, videoIds: all, matches, matchSpec: spec, funnel: { ...funnel, confirmed: kept.filter((x) => watchedOk.has(x.v.id)).length }, ranAt: now.toISOString(), updatedAt: now.toISOString(),
    status: searched ? 'done' : 'error', ...(reason ? { reason } : {}),
    searchesUsed: searched,
  });
  // The same phrases on TikTok (Apify; budget-guarded, skipped without APIFY_TOKEN).
  await runCampaignTikTok(campaign, queries, { now });
  return getCampaignTrends(campaign);
}

/**
 * The whole search for one campaign, without saving anything: run the phrases, filter, grade, watch, and when
 * fewer than `broadenBelow` true matches are left, one broader search for the product type (e.g. "dog chew toy").
 * `queries` gains the broader phrase when it is used. Used by runCampaignTrends and the evaluation script.
 */
export async function discover(
  campaign: Pick<Campaign, 'title' | 'brief' | 'brand' | 'category'>, queries: string[],
  opts: { now?: Date; fetch?: typeof fetch; verify?: boolean } = {},
): Promise<{ spec: NonNullable<CampaignTrends['matchSpec']>; sel: Selection; funnel: RawCandidates['funnel']; pool: RawCandidates['pool']; searched: number; reason?: string }> {
  const now = opts.now ?? new Date();
  const env = readViralEnv();
  const store = getViralStore();
  const quota = new YoutubeQuota(store, now);
  const api = new YoutubeApi({ store, now, fetch: opts.fetch ?? fetch, env, log: (m: string) => console.log(`[weft trends] ${m}`) }, quota, env.youtubeApiKey!);
  const region = env.youtubeSearchRegions[0] ?? 'US';
  const publishedAfter = new Date(now.getTime() - TREND_LIMITS.windowDays * 86_400_000).toISOString();
  const category = campaign.category as CampaignCategoryId | undefined;
  const verify = opts.verify !== false && geminiConfigured();
  const found = await searchCandidates(queries, category, { api, quota, region, publishedAfter });
  const { funnel, pool } = found;
  let searched = found.searched, reason = found.reason;
  const spec = await matchSpec(campaign);
  let sel = await selectOnTopic(campaign, spec, pool, { verify });
  if (sel.kept.length < TREND_LIMITS.broadenBelow && !reason && searched > 0) {
    // Thin niche: look further back (two years) for the product type and for the brand itself.
    const broad = clean(spec.productType).split(' ').slice(0, 4).join(' ');
    const brand = clean(campaign.brand ?? '').split(' ').slice(0, 4).join(' ');
    const wider = [broad, brand].filter((q, i, a) => q.length >= 4 && a.indexOf(q) === i);
    if (wider.length) {
      const longAgo = new Date(now.getTime() - TREND_LIMITS.broadenDays * 86_400_000).toISOString();
      const more = await searchCandidates(wider, category, { api, quota, region, publishedAfter: longAgo });
      if (more.searched) {
        for (const q of wider.slice(0, more.searched)) if (!queries.includes(q)) queries.push(q);
        searched += more.searched;
        funnel.found += more.funnel.found; funnel.english += more.funnel.english; funnel.viral += more.funnel.viral;
        for (const [id, x] of more.pool) if (!pool.has(id)) pool.set(id, x);
        sel = await selectOnTopic(campaign, spec, pool, { verify, known: sel });
      }
      if (more.reason) reason = more.reason;
    }
    // Still thin: titles in this niche say little ("he loves it"), so watch the most viewed uncertain ones.
    if (verify && sel.kept.length < TREND_LIMITS.broadenBelow) sel = await selectOnTopic(campaign, spec, pool, { verify, known: sel, rescueWide: true });
  }
  funnel.onTopic = sel.kept.length;
  return { spec, sel, funnel, pool, searched, ...(reason ? { reason } : {}) };
}

/** Subscriber counts for channels (hidden counts are left out). Never throws: an empty map on any problem. */
export async function channelSubscribers(ids: string[], opts: { now?: Date; fetch?: typeof fetch } = {}): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const env = readViralEnv();
  if (!env.youtubeApiKey || !ids.length) return out;
  const now = opts.now ?? new Date();
  const store = getViralStore();
  const api = new YoutubeApi({ store, now, fetch: opts.fetch ?? fetch, env, log: () => {} }, new YoutubeQuota(store, now), env.youtubeApiKey);
  try {
    for (let i = 0; i < ids.length; i += 50) {
      const r = await api.call<{ items?: Array<{ id: string; statistics?: { subscriberCount?: string; hiddenSubscriberCount?: boolean } }> }>('channels', { part: 'statistics', id: ids.slice(i, i + 50).join(','), maxResults: 50 });
      for (const c of r.items ?? []) {
        const n = Number(c.statistics?.subscriberCount);
        if (!c.statistics?.hiddenSubscriberCount && Number.isFinite(n) && n > 0) out.set(c.id, n);
      }
    }
  } catch { /* optional extra */ }
  return out;
}

export interface Selection {
  kept: { v: YtVideo; cand: Candidate }[];
  grades: Map<string, VideoMatch>;
  watchedOk: Set<string>;
  /** Every watch verdict so far (kept across a second pass). */
  verdicts: Map<string, WatchVerdict>;
}

/**
 * From the filtered pool to the final list: grade from the text, rank (the product's own videos first, then views),
 * one per near-duplicate title and a few per channel, then WATCH the best ones (Gemini, from the link) and drop
 * anything that is not really on-topic or not in English, whatever its title says. Vague-titled videos found by the
 * product's own search are watched too and rescued when they turn out to be on-topic.
 */
export async function selectOnTopic(
  campaign: Pick<Campaign, 'title' | 'brief' | 'brand' | 'category'>, spec: NonNullable<CampaignTrends['matchSpec']>,
  pool: Map<string, { v: YtVideo; cand: Candidate }>,
  opts: { verify?: boolean; known?: Selection; grade?: typeof gradeCandidates; watch?: typeof watchVideo; /** Thin niche: also watch the most viewed vague-titled videos from every search. */ rescueWide?: boolean } = {},
): Promise<Selection> {
  const grades = new Map(opts.known?.grades ?? []);
  const fresh = [...pool.values()].map((x) => x.cand).filter((c) => !grades.has(c.id));
  for (const [id, g] of await (opts.grade ?? gradeCandidates)(campaign, spec, fresh)) grades.set(id, g);
  const verdicts = new Map(opts.known?.verdicts ?? []);
  const views = (v: YtVideo) => Number(v.statistics?.viewCount ?? 0);
  const rank = () => {
    const ranked = [...pool.values()].filter((x) => (grades.get(x.v.id)?.grade ?? 0) >= MIN_GRADE)
      .sort((a, b) => (grades.get(b.v.id)!.grade - grades.get(a.v.id)!.grade) || views(b.v) - views(a.v));
    const perChannel = new Map<string, number>(), seenTitles = new Set<string>();
    return ranked.filter((x) => {
      const ch = x.v.snippet?.channelId ?? '', key = titleKey(x.v.snippet?.title ?? '');
      if (key && seenTitles.has(key)) return false;
      if ((perChannel.get(ch) ?? 0) >= TREND_LIMITS.perChannel) return false;
      seenTitles.add(key); perChannel.set(ch, (perChannel.get(ch) ?? 0) + 1);
      return true;
    });
  };
  const watchedOk = new Set<string>();
  if (opts.verify) {
    // Watch until the top `verifyTop` are all confirmed (a dropped one lets the next candidate in), at most 3 rounds.
    for (let round = 0; round < 3; round++) {
      const todo = rank().slice(0, TREND_LIMITS.verifyTop).filter((x) => !verdicts.has(x.v.id));
      // Rescue: the product's own search often returns on-topic videos with vague titles ("this is the coolest way to hide").
      const brandWords = clean(campaign.brand ?? '').split(' ').filter((w) => w.length > 2);
      const productQuery = [...new Set([...pool.values()].map((x) => x.cand.query))].find((q) => brandWords.length > 0 && brandWords.every((w) => q.includes(w)));
      const rescue = round === 0 ? [...pool.values()].filter((x) => grades.get(x.v.id)?.grade === 1 && (opts.rescueWide || x.cand.query === productQuery) && !verdicts.has(x.v.id))
        .sort((a, b) => views(b.v) - views(a.v)).slice(0, opts.rescueWide ? TREND_LIMITS.rescueWide : TREND_LIMITS.rescueTop) : [];
      if (!todo.length && !rescue.length) break;
      const got = await verifyByWatching(campaign, spec, [...todo, ...rescue].map((x) => ({ id: x.v.id, title: x.v.snippet?.title ?? '' })), opts.watch);
      for (const x of [...todo, ...rescue]) if (!got.has(x.v.id) && !verdicts.has(x.v.id)) verdicts.set(x.v.id, { onTopic: true, shows: '', language: 'unknown', kind: 'unwatched' }); // unwatchable: keep the text grade
      for (const [id, v] of got) verdicts.set(id, v);
      for (const [id, v] of got) {
        const g = grades.get(id); if (!g) continue;
        const ok = v.onTopic && isEnglish(v.language);
        if (!ok) g.grade = v.onTopic ? 0 : Math.min(g.grade, 1) as VideoMatch['grade'];   // not English → 0; off-topic → 1
        else if (g.grade < MIN_GRADE) g.grade = MIN_GRADE as VideoMatch['grade'];           // rescued
        if (ok && (VIDEO_KINDS as string[]).includes(v.kind)) g.kind = v.kind as VideoMatch['kind'];
      }
    }
    for (const [id, v] of verdicts) if (v.onTopic && isEnglish(v.language)) watchedOk.add(id);
  }
  return { kept: rank(), grades, watchedOk, verdicts };
}

/** Watches each candidate (4 at a time) and returns the verdicts that came back. */
export async function verifyByWatching(
  campaign: Pick<Campaign, 'brand' | 'brief'>, spec: NonNullable<CampaignTrends['matchSpec']>, items: { id: string; title: string }[],
  watch: typeof watchVideo = watchVideo,
): Promise<Map<string, WatchVerdict>> {
  const out = new Map<string, WatchVerdict>();
  let at = 0;
  const worker = async () => {
    while (at < items.length) {
      const it = items[at++];
      try {
        const r = await watch(`https://www.youtube.com/watch?v=${it.id}`, watchPrompt(campaign, spec, it.title), WATCH_SCHEMA);
        const p = r.parsed as Partial<WatchVerdict>;
        if (typeof p?.onTopic === 'boolean') out.set(it.id, { onTopic: p.onTopic, shows: String(p.shows ?? '').slice(0, 300), language: String(p.language ?? ''), kind: String(p.kind ?? 'other') });
      } catch { /* unwatchable: left to the title-based grade */ }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, items.length) }, worker));
  return out;
}

export interface RawCandidates {
  /** Every video YouTube returned, per query (before any filter). */
  raw: { query: string; items: YtVideo[] }[];
  pool: Map<string, { v: YtVideo; cand: Candidate }>;
  funnel: { found: number; english: number; viral: number; onTopic: number };
  searched: number;
  reason?: string;
}

/** English shorts, not made for kids, 100K+ views, from raw search results (pure; also used by the evaluation script). */
export function filterCandidates(raw: RawCandidates['raw']): Pick<RawCandidates, 'pool' | 'funnel'> {
  const funnel = { found: 0, english: 0, viral: 0, onTopic: 0 };
  const pool = new Map<string, { v: YtVideo; cand: Candidate }>();
  for (const { query, items } of raw) {
    funnel.found += items.length;
    const english = items.filter((v) => looksEnglish(v) && v.status?.madeForKids !== true).filter((v) => {
      const sec = parseIsoSeconds(v.contentDetails?.duration);
      return sec === undefined || sec <= TREND_LIMITS.maxSeconds;
    });
    funnel.english += english.length;
    const viral = english.filter((v) => Number(v.statistics?.viewCount ?? 0) >= TREND_LIMITS.minViews);
    funnel.viral += viral.length;
    for (const v of viral) if (!pool.has(v.id)) pool.set(v.id, { v, cand: toCandidate(v, query) });
  }
  return { pool, funnel };
}

/** Runs the YouTube searches for the phrases and returns the filtered candidate pool. */
export async function searchCandidates(
  queries: string[], category: CampaignCategoryId | undefined,
  ctx: { api: YoutubeApi; quota: YoutubeQuota; region: string; publishedAfter: string; order?: 'viewCount' | 'relevance' },
): Promise<RawCandidates> {
  const raw: RawCandidates['raw'] = [];
  let reason: string | undefined, searched = 0;
  for (const q of queries) {
    const left = await ctx.quota.remaining();
    if (left.searches <= TREND_LIMITS.reserveSearches) { reason = "Today's YouTube searches are used up; the rest run tomorrow."; break; }
    try {
      const sr = await ctx.api.call<{ items?: Array<{ id?: { videoId?: string } }> }>('search', {
        part: 'snippet', type: 'video', order: ctx.order ?? 'viewCount', q, publishedAfter: ctx.publishedAfter, regionCode: ctx.region,
        videoDuration: 'short', relevanceLanguage: 'en', maxResults: TREND_LIMITS.resultsPerQuery,
        videoCategoryId: category ? YT_CATEGORY[category] : undefined,
      });
      searched++;
      const ids = [...new Set((sr.items ?? []).map((i) => i.id?.videoId).filter((x): x is string => !!x))];
      if (!ids.length) { raw.push({ query: q, items: [] }); continue; }
      const vr = await ctx.api.call<{ items?: YtVideo[] }>('videos', { part: 'snippet,statistics,contentDetails,status', id: ids.join(','), maxResults: 50 });
      raw.push({ query: q, items: vr.items ?? [] });
    } catch (err) {
      reason = `YouTube stopped: ${(err as Error).message}`.slice(0, 200);
      break;
    }
  }
  return { raw, ...filterCandidates(raw), searched, ...(reason ? { reason } : {}) };
}

/** After a campaign is created: run its trend searches once the response is sent. */
export function scheduleCampaignTrends(campaign: Campaign, extra?: RunOptions['extra']): void {
  const run = async () => {
    try {
      await runCampaignTrends(campaign, { extra });
      await analyzeTopVideos(campaign.id);
    } catch (err) { console.error(`[weft trends] ${campaign.id}: ${(err as Error).message}`); }
  };
  try { after(run); } catch { /* outside a request (scripts, tests) */ }
}

/** Analyses the campaign's top trend videos (cached per video; skipped without a Gemini key). Never throws. */
export async function analyzeTopVideos(campaignId: string, limit: number = ANALYSIS_LIMITS.perCampaign): Promise<number> {
  if (!geminiConfigured()) return 0;
  let done = 0;
  for (const v of (await campaignVideos(campaignId, limit * 2)).filter((x) => (x.platform === 'youtube' || (x.platform === 'tiktok' && !!process.env.APIFY_TOKEN?.trim())) && !x.sample && !tooLong(x)).slice(0, limit)) {
    // Analyses made before speed detection are redone once.
    try { await analyzeVideo(v, { force: !!getAnalysis(v.id) && !getAnalysis(v.id)!.editing?.speedEffects }); done++; } catch (err) { console.warn(`[weft analysis] ${v.id}: ${(err as Error).message}`); }
  }
  return done;
}
