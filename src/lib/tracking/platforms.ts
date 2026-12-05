// View-tracking connectors, one per platform. YouTube works today (public stats with the API key);
// TikTok and Instagram are recognised but not connected yet (they need app review / a paid scraper).
import type { TrackedPlatform } from '../api-client';
import { VIRAL_CONFIG } from '../viral/config';
import { getViralStore } from '../viral/store';
import { YoutubeQuota } from '../viral/collectors/youtube';
import { StoreError } from '../store';

export interface VideoStats {
  platform: TrackedPlatform;
  videoId: string;
  url: string;
  title?: string;
  thumbnailUrl?: string;
  channelId?: string;
  channelTitle?: string;
  publishedAt?: string;
  views?: number; likes?: number; comments?: number;
}

/** A StoreError subclass, so 501 "coming soon" and 503 "not set up" reach the client as-is (not a generic 500). */
export class TrackingError extends StoreError {
  constructor(message: string, status = 400) { super(message, status); }
}

/** Which platform a link is from and its video id, or null when it is not a supported video link. */
export function parseVideoUrl(raw: string): { platform: TrackedPlatform; videoId: string; url: string } | null {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
  const ytId = (s: string | null | undefined) => (s && /^[A-Za-z0-9_-]{11}$/.test(s) ? s : null);
  if (host === 'youtu.be') {
    const id = ytId(u.pathname.split('/')[1]);
    return id ? { platform: 'youtube', videoId: id, url: `https://www.youtube.com/watch?v=${id}` } : null;
  }
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const parts = u.pathname.split('/').filter(Boolean);
    const id = parts[0] === 'watch' ? ytId(u.searchParams.get('v'))
      : ['shorts', 'live', 'embed', 'v'].includes(parts[0]) ? ytId(parts[1]) : null;
    return id ? { platform: 'youtube', videoId: id, url: `https://www.youtube.com/watch?v=${id}` } : null;
  }
  if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) {
    const m = /\/video\/(\d{8,25})/.exec(u.pathname);
    return m ? { platform: 'tiktok', videoId: m[1], url: `https://www.tiktok.com${u.pathname}` } : null;
  }
  if (host === 'instagram.com') {
    const m = /^\/(?:reel|reels|p)\/([A-Za-z0-9_-]{5,40})/.exec(u.pathname);
    return m ? { platform: 'instagram', videoId: m[1], url: `https://www.instagram.com/reel/${m[1]}/` } : null;
  }
  return null;
}

export const PLATFORM_STATUS: Record<TrackedPlatform, { live: boolean; note: string }> = {
  youtube: { live: true, note: 'Views, likes and comments from the YouTube Data API.' }, // live only with YOUTUBE_API_KEY: see platformStatus()
  tiktok: { live: false, note: 'TikTok view tracking is coming soon (needs TikTok app review or a paid data source).' },
  instagram: { live: false, note: 'Instagram view tracking is coming soon (needs a Meta app review).' },
};

/** Status with YouTube marked not live when this server has no API key. */
export function platformStatus(): Record<TrackedPlatform, { live: boolean; note: string }> {
  const hasKey = !!process.env.YOUTUBE_API_KEY?.trim();
  return { ...PLATFORM_STATUS, youtube: hasKey ? PLATFORM_STATUS.youtube : { live: false, note: 'View tracking is not set up on this server yet.' } };
}

const num = (v: unknown): number | undefined => {
  const n = Number(v);
  return v !== undefined && v !== null && v !== '' && Number.isFinite(n) && n >= 0 ? n : undefined;
};

interface YtVideo {
  id: string;
  snippet?: { title?: string; channelId?: string; channelTitle?: string; publishedAt?: string; thumbnails?: Record<string, { url?: string }> };
  statistics?: { viewCount?: string; likeCount?: string; commentCount?: string };
}

/** Stats for up to 50 YouTube videos in one call (1 quota unit, counted in the shared daily YouTube quota). */
export async function fetchYoutube(ids: string[], opts: { fetch?: typeof fetch; key?: string; now?: Date } = {}): Promise<Map<string, VideoStats>> {
  const key = opts.key ?? process.env.YOUTUBE_API_KEY?.trim();
  if (!key) throw new TrackingError('View tracking is not set up on this server (YOUTUBE_API_KEY is missing).', 503);
  const out = new Map<string, VideoStats>();
  const unique = [...new Set(ids)].slice(0, 50);
  if (!unique.length) return out;
  const quota = new YoutubeQuota(getViralStore(), opts.now ?? new Date());
  if (!(await quota.allows('videos'))) throw new TrackingError("Today's YouTube quota is used up. Views refresh again tomorrow.", 429);
  const qs = new URLSearchParams({ part: 'snippet,statistics', id: unique.join(','), maxResults: '50', key });
  let res: Response;
  try {
    res = await (opts.fetch ?? fetch)(`https://www.googleapis.com/youtube/v3/videos?${qs}`);
  } finally {
    await quota.record('videos');
  }
  if (!res.ok) {
    if (res.status === 403) throw new TrackingError('YouTube refused the request (quota or key problem). Try again later.', 503);
    throw new TrackingError(`YouTube answered ${res.status}. Try again later.`, 502);
  }
  const body = (await res.json()) as { items?: YtVideo[] };
  for (const v of body.items ?? []) {
    const th = v.snippet?.thumbnails ?? {};
    out.set(v.id, {
      platform: 'youtube', videoId: v.id, url: `https://www.youtube.com/watch?v=${v.id}`,
      title: v.snippet?.title, channelId: v.snippet?.channelId, channelTitle: v.snippet?.channelTitle,
      publishedAt: v.snippet?.publishedAt,
      thumbnailUrl: th.maxres?.url ?? th.high?.url ?? th.medium?.url ?? th.default?.url,
      views: num(v.statistics?.viewCount), likes: num(v.statistics?.likeCount), comments: num(v.statistics?.commentCount),
    });
  }
  return out;
}

/** Re-check spacing by video age, like the viral tracker (young videos move fast). */
export function nextCheckAfter(publishedAt: string | undefined, now: Date): string {
  const age = publishedAt ? (now.getTime() - Date.parse(publishedAt)) / 3_600_000 : Infinity;
  const row = VIRAL_CONFIG.schedule.table.find((r) => age < r.maxAgeHours);
  const hours = row?.everyHours ?? 24;
  return new Date(now.getTime() + hours * 3_600_000).toISOString();
}
