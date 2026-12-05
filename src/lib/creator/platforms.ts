// Platform readers over Nango's proxy, official APIs only:
//  - TikTok Display API: GET /v2/user/info/, POST /v2/video/list/ (fields in the query, cursor paging, max 20 per page)
//  - YouTube Data API v3: channels?mine=true -> uploads playlist -> playlistItems -> videos (stats);
//    subscriptions?mine=true and videos?myRating=like as context only
//  - Instagram API with Instagram Login: /me (biography), /me/media
// Responses are mapped defensively: anything missing or oddly typed is skipped. At most 50 posts per platform.
import type { CreatorPlatform, CreatorPost } from '../api-client';
import { integrationId, type ProxyClient } from './nango';
import { LIMITS, sanitizePost } from './posts';

export interface PlatformRead {
  platform: CreatorPlatform;
  bio?: string;
  posts: CreatorPost[];
  /** Subscribed channel titles and liked video titles (YouTube): context for tagging, not the member's posts. */
  interests: string[];
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const s = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const clean = (posts: (CreatorPost | null)[]) => posts.filter((p): p is CreatorPost => !!p).slice(0, LIMITS.perPlatform);

// ---------- TikTok ----------

export const TIKTOK_USER_FIELDS = 'open_id,display_name,bio_description,username,follower_count,video_count';
export const TIKTOK_VIDEO_FIELDS = 'id,title,video_description,cover_image_url,share_url,create_time,view_count,like_count,comment_count,share_count';

export function mapTikTokUser(body: unknown): { bio?: string } {
  const user = obj(obj(obj(body).data).user);
  return { bio: s(user.bio_description) };
}
export function mapTikTokVideos(body: unknown): { posts: CreatorPost[]; cursor?: number; hasMore: boolean } {
  const data = obj(obj(body).data);
  const posts = arr(data.videos).map((v) => {
    const o = obj(v);
    const id = s(o.id) ?? (typeof o.id === 'number' ? String(o.id) : undefined);
    if (!id) return null;
    return sanitizePost({
      id: `tiktok:${id}`, platform: 'tiktok', url: o.share_url, title: o.title, caption: o.video_description ?? o.title,
      coverUrl: o.cover_image_url, publishedAt: o.create_time,
      views: o.view_count, likes: o.like_count, comments: o.comment_count, shares: o.share_count,
    });
  });
  const cursor = typeof data.cursor === 'number' ? data.cursor : undefined;
  return { posts: clean(posts), cursor, hasMore: data.has_more === true };
}

async function readTikTok(client: ProxyClient, connectionId: string): Promise<PlatformRead> {
  const providerConfigKey = integrationId('tiktok');
  const user = await client.get({ endpoint: '/v2/user/info/', providerConfigKey, connectionId, params: { fields: TIKTOK_USER_FIELDS } });
  const posts: CreatorPost[] = [];
  let cursor: number | undefined;
  for (let page = 0; page < 3 && posts.length < LIMITS.perPlatform; page++) {
    const res = await client.post({
      endpoint: '/v2/video/list/', providerConfigKey, connectionId, params: { fields: TIKTOK_VIDEO_FIELDS },
      data: { max_count: 20, ...(cursor !== undefined ? { cursor } : {}) },
    });
    const mapped = mapTikTokVideos(res.data);
    posts.push(...mapped.posts);
    if (!mapped.hasMore || mapped.cursor === undefined) break;
    cursor = mapped.cursor;
  }
  return { platform: 'tiktok', ...mapTikTokUser(user.data), posts: posts.slice(0, LIMITS.perPlatform), interests: [] };
}

// ---------- YouTube ----------

export function mapYouTubeChannel(body: unknown): { bio?: string; uploadsPlaylist?: string } {
  const ch = obj(arr(obj(body).items)[0]);
  return {
    bio: s(obj(ch.snippet).description),
    uploadsPlaylist: s(obj(obj(ch.contentDetails).relatedPlaylists).uploads),
  };
}
export function mapYouTubePlaylistItems(body: unknown): string[] {
  return arr(obj(body).items)
    .map((it) => s(obj(obj(it).contentDetails).videoId) ?? s(obj(obj(obj(it).snippet).resourceId).videoId))
    .filter((id): id is string => !!id);
}
function bestThumb(thumbs: unknown): string | undefined {
  const t = obj(thumbs);
  for (const k of ['maxres', 'standard', 'high', 'medium', 'default']) {
    const url = s(obj(t[k]).url);
    if (url) return url;
  }
  return undefined;
}
export function mapYouTubeVideos(body: unknown): CreatorPost[] {
  return clean(arr(obj(body).items).map((v) => {
    const o = obj(v);
    const id = s(o.id);
    if (!id) return null;
    const sn = obj(o.snippet), st = obj(o.statistics);
    return sanitizePost({
      id: `youtube:${id}`, platform: 'youtube', url: `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`,
      title: sn.title, caption: sn.description, hashtags: arr(sn.tags), coverUrl: bestThumb(sn.thumbnails), publishedAt: sn.publishedAt,
      views: st.viewCount, likes: st.likeCount, comments: st.commentCount,
    });
  }));
}
export function mapYouTubeTitles(body: unknown): string[] {
  return arr(obj(body).items).map((it) => s(obj(obj(it).snippet).title)).filter((t): t is string => !!t).slice(0, 50);
}

async function readYouTube(client: ProxyClient, connectionId: string): Promise<PlatformRead> {
  const providerConfigKey = integrationId('youtube');
  const base = { providerConfigKey, connectionId };
  const channel = mapYouTubeChannel((await client.get({ ...base, endpoint: '/youtube/v3/channels', params: { part: 'snippet,contentDetails', mine: 'true' } })).data);
  let posts: CreatorPost[] = [];
  if (channel.uploadsPlaylist) {
    const items = await client.get({ ...base, endpoint: '/youtube/v3/playlistItems', params: { part: 'contentDetails', playlistId: channel.uploadsPlaylist, maxResults: LIMITS.perPlatform } });
    const ids = mapYouTubePlaylistItems(items.data).slice(0, LIMITS.perPlatform);
    if (ids.length) {
      const videos = await client.get({ ...base, endpoint: '/youtube/v3/videos', params: { part: 'snippet,statistics', id: ids.join(','), maxResults: LIMITS.perPlatform } });
      posts = mapYouTubeVideos(videos.data);
    }
  }
  // Context only; a failure here never fails the read.
  const interests: string[] = [];
  const optional = async (endpoint: string, params: Record<string, string | number>) => {
    try { interests.push(...mapYouTubeTitles((await client.get({ ...base, endpoint, params })).data)); } catch { /* scope missing or quota */ }
  };
  await optional('/youtube/v3/subscriptions', { part: 'snippet', mine: 'true', maxResults: 50 });
  await optional('/youtube/v3/videos', { part: 'snippet', myRating: 'like', maxResults: 50 });
  return { platform: 'youtube', bio: channel.bio, posts, interests: interests.slice(0, 100) };
}

// ---------- Instagram ----------

export const INSTAGRAM_MEDIA_FIELDS = 'id,caption,media_type,media_url,permalink,thumbnail_url,timestamp,like_count,comments_count';

export function mapInstagramMe(body: unknown): { bio?: string } {
  return { bio: s(obj(body).biography) };
}
export function mapInstagramMedia(body: unknown): CreatorPost[] {
  return clean(arr(obj(body).data).map((m) => {
    const o = obj(m);
    const id = s(o.id);
    if (!id) return null;
    const cover = s(o.thumbnail_url) ?? (o.media_type === 'IMAGE' ? s(o.media_url) : undefined);
    return sanitizePost({
      id: `instagram:${id}`, platform: 'instagram', url: o.permalink, caption: o.caption, coverUrl: cover, publishedAt: o.timestamp,
      likes: o.like_count, comments: o.comments_count,
    });
  }));
}

async function readInstagram(client: ProxyClient, connectionId: string): Promise<PlatformRead> {
  const providerConfigKey = integrationId('instagram');
  const me = await client.get({ endpoint: '/me', providerConfigKey, connectionId, params: { fields: 'id,username,biography' } });
  const media = await client.get({ endpoint: '/me/media', providerConfigKey, connectionId, params: { fields: INSTAGRAM_MEDIA_FIELDS, limit: LIMITS.perPlatform } });
  return { platform: 'instagram', ...mapInstagramMe(me.data), posts: mapInstagramMedia(media.data), interests: [] };
}

export async function readPlatform(client: ProxyClient, platform: CreatorPlatform, connectionId: string): Promise<PlatformRead> {
  if (platform === 'tiktok') return readTikTok(client, connectionId);
  if (platform === 'youtube') return readYouTube(client, connectionId);
  return readInstagram(client, connectionId);
}
