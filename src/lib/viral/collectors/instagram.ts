// Instagram collector (Graph API hashtag search): ig:hashtags, behind ENABLE_INSTAGRAM.
// ig_hashtag_search ids are cached in the store; Instagram allows 30 unique hashtags per rolling
// 7 days, so a hashtag outside its current window is refused once 30 are in use. No views and no
// usernames come back; niches come from the hashtag queried, never from the caption.
import type { ViralVideo } from '../../api-client';
import { platformAvailability, VIRAL_CONFIG } from '../config';
import { upsertObservations, type Observation } from '../ingest';
import { registerJob, registerRecheck, type JobContext, type JobResult } from '../jobs';
import { NICHES } from '../niches';
import { getJson, HttpError, redact } from './util';

export const DEFAULT_GRAPH_VERSION = 'v23.0';
export const IG_MEDIA_FIELDS = 'id,caption,media_type,like_count,comments_count,permalink,timestamp';
const DAY_MS = 86_400_000;
/** Graph error codes for app/user rate limits: stop the run. */
const RATE_LIMIT_CODES = new Set([4, 17, 32, 613]);

export function graphBase(): string {
  const v = (VIRAL_CONFIG.instagram as { graphVersion?: string }).graphVersion ?? process.env.IG_GRAPH_VERSION ?? DEFAULT_GRAPH_VERSION;
  return `https://graph.facebook.com/${v}`;
}

interface IgMedia { id?: string; caption?: string; media_type?: string; like_count?: number; comments_count?: number; permalink?: string; timestamp?: string }
interface IgPage { data?: IgMedia[]; paging?: { next?: string } }

class StopError extends Error {}

function skipReason(ctx: JobContext): string | undefined {
  const a = platformAvailability(ctx.env).instagram;
  return a.enabled ? undefined : (a as { reason?: string }).reason ?? 'Instagram is not enabled.';
}

export async function igHashtags(ctx: JobContext): Promise<JobResult> {
  const skip = skipReason(ctx);
  if (skip) return { items: 0, status: 'skipped', reason: skip };
  const { igUserId: userId, igAccessToken: token } = ctx.env as { igUserId: string; igAccessToken: string };
  const base = graphBase();
  const limitTags = VIRAL_CONFIG.instagram.uniqueHashtagsPer7Days;
  const mediaLimit = VIRAL_CONFIG.instagram.mediaLimit;

  const get = async <T>(url: string): Promise<T> => {
    try {
      return await getJson<T>(ctx.fetch, url, [token]);
    } catch (err) {
      const code = err instanceof HttpError ? (err.body as { error?: { code?: number } } | undefined)?.error?.code : undefined;
      if (code !== undefined && RATE_LIMIT_CODES.has(code)) throw new StopError(`Instagram rate limit: ${(err as Error).message}`);
      throw err;
    }
  };
  const qs = (p: Record<string, string | number>) => new URLSearchParams({ ...Object.fromEntries(Object.entries(p).map(([k, v]) => [k, String(v)])), access_token: token }).toString();

  const touched = new Set<string>();
  const notes: string[] = [];
  const refused: string[] = [];
  for (const niche of NICHES) {
    for (const rawTag of niche.instagramHashtags) {
      const tag = rawTag.replace(/^#/, '').trim().toLowerCase();
      try {
        const usage = await ctx.store.getIgHashtag(tag);
        const inWindow = !!usage && ctx.now.getTime() - Date.parse(usage.firstQueriedAt) < 7 * DAY_MS;
        if (!inWindow && (await ctx.store.countIgHashtagsLast7Days(ctx.now)) >= limitTags) {
          refused.push(tag);
          continue;
        }
        let hashtagId = usage?.hashtagId;
        if (!hashtagId) {
          const res = await get<{ data?: { id?: string }[] }>(`${base}/ig_hashtag_search?${qs({ user_id: userId, q: tag })}`);
          hashtagId = res.data?.[0]?.id;
        }
        await ctx.store.recordIgHashtag(tag, hashtagId, ctx.now);
        if (!hashtagId) { notes.push(`#${tag}: no hashtag id`); continue; }

        const obs: Observation[] = [];
        for (const [edge, source] of [['top_media', 'ig_top'], ['recent_media', 'ig_recent']] as const) {
          let url: string | undefined = `${base}/${encodeURIComponent(hashtagId)}/${edge}?${qs({ user_id: userId, fields: IG_MEDIA_FIELDS, limit: mediaLimit })}`;
          for (let page = 0; url && page < 2; page++) {
            const res: IgPage = await get<IgPage>(url);
            for (const m of res.data ?? []) {
              if (!m.id || !m.permalink) continue;
              if (m.media_type && m.media_type !== 'VIDEO' && m.media_type !== 'REELS') continue; // short-form video only
              obs.push({
                platform: 'instagram', platformId: m.id, url: m.permalink, source,
                title: m.caption, publishedAt: m.timestamp, isShort: true, nicheName: niche.name,
                likes: m.like_count, comments: m.comments_count,
              });
            }
            url = page === 0 ? res.paging?.next : undefined; // follow paging.next at most once
          }
        }
        const { videoIds } = await upsertObservations(ctx.store, obs, ctx.now);
        videoIds.forEach((id) => touched.add(id));
        ctx.log(`#${tag}: ${videoIds.length} videos`);
      } catch (err) {
        if (err instanceof StopError) { notes.push(err.message); return done(); }
        notes.push(`#${tag}: ${redact((err as Error).message ?? String(err), [token])}`);
        ctx.log(`#${tag} failed: ${redact((err as Error).message ?? String(err), [token])}`);
      }
    }
  }
  return done();

  function done(): JobResult {
    if (refused.length) notes.unshift(`Instagram 30-hashtags-per-7-days limit reached; skipped ${refused.map((t) => `#${t}`).join(', ')}`);
    return { items: touched.size, touchedVideoIds: [...touched], reason: notes.length ? notes.join('; ') : undefined };
  }
}

/**
 * Hashtag media cannot be re-fetched by id through the Graph API (not owned by the app user); stats refresh
 * when a video reappears in ig:hashtags. Upserting without stats moves nextCheckAt on so they stop being due.
 */
export async function igRecheck(ctx: JobContext, due: ViralVideo[]): Promise<JobResult> {
  const vids = due.filter((v) => v.platform === 'instagram');
  await upsertObservations(ctx.store, vids.map((v) => ({ platform: 'instagram', platformId: v.id.replace(/^instagram:/, ''), url: v.url, source: v.source })), ctx.now);
  return { items: 0, reason: vids.length ? `Instagram media are refreshed by ig:hashtags, not re-fetched (${vids.length} deferred).` : undefined };
}

registerJob('ig:hashtags', 'instagram', igHashtags);
registerRecheck('instagram', igRecheck);
