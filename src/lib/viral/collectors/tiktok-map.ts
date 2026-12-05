// Defensive mapping of TikTok Apify actor items. Field names vary between actors
// (clockworks, apidojo, data_xplorer, ...), so every field tries several variants.
import { toIso, toNum, toStr } from './util';

type Rec = Record<string, unknown>;

export interface MappedTikTok {
  platformId: string;
  url: string;
  title?: string;
  thumbnailUrl?: string;
  publishedAt?: string;
  durationSec?: number;
  country?: string;
  views?: number;
  likes?: number;
  comments?: number;
  shares?: number;
  creator?: { platformId: string; handle?: string; displayName?: string; followers?: number };
}

function isRec(v: unknown): v is Rec {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Read a dotted path from an object. */
function at(obj: unknown, path: string): unknown {
  let cur: unknown = obj;
  for (const k of path.split('.')) {
    if (!isRec(cur)) return undefined;
    cur = cur[k];
  }
  return cur;
}

function firstNum(obj: unknown, paths: string[]): number | undefined {
  for (const p of paths) {
    const n = toNum(at(obj, p));
    if (n !== undefined) return n;
  }
  return undefined;
}

function firstStr(obj: unknown, paths: string[]): string | undefined {
  for (const p of paths) {
    const v = at(obj, p);
    const s = toStr(v);
    if (s !== undefined) return s;
    if (Array.isArray(v) && v.length) {
      const s0 = toStr(v[0]);
      if (s0 !== undefined) return s0;
    }
  }
  return undefined;
}

const VIDEO_URL_RE = /tiktok\.com\/@([^/?#]+)\/video\/(\d+)/i;

/** Map one actor item; returns undefined when it has no usable id or URL. */
export function mapTikTokItem(raw: unknown): MappedTikTok | undefined {
  if (!isRec(raw)) return undefined;
  // Some actors nest the video under "item"/"video"/"aweme_info".
  const it: Rec = isRec(raw.aweme_info) ? raw.aweme_info : isRec(raw.item) && (raw.item.id || raw.item.aweme_id) ? raw.item : raw;

  let url = firstStr(it, ['webVideoUrl', 'web_video_url', 'videoUrl', 'video_url', 'url', 'link', 'shareUrl', 'share_url', 'postUrl', 'tiktokUrl']);
  if (url && !/^https?:\/\//i.test(url)) url = undefined;
  if (url && !/tiktok\.com/i.test(url)) url = undefined; // CDN/media links are not watch pages
  const fromUrl = url ? VIDEO_URL_RE.exec(url) : null;

  let id = firstStr(it, ['id', 'aweme_id', 'awemeId', 'video_id', 'videoId', 'itemId', 'item_id', 'postId']);
  if (id && !/^\d+$/.test(id)) id = fromUrl?.[2] ?? id;
  if (!id && fromUrl) id = fromUrl[2];

  const handle =
    firstStr(it, ['authorMeta.name', 'authorMeta.uniqueId', 'author.uniqueId', 'author.unique_id', 'author.username', 'author.name', 'author_unique_id', 'authorUsername', 'username', 'creator.handle']) ??
    (typeof it.author === 'string' ? it.author : undefined) ??
    fromUrl?.[1];

  if (!url && id && handle) url = `https://www.tiktok.com/@${handle.replace(/^@/, '')}/video/${id}`;
  if (!id || !url) return undefined;

  const creatorId = firstStr(it, ['authorMeta.id', 'author.id', 'author.uid', 'author_id', 'authorId', 'creator.id']) ?? (handle ? handle.replace(/^@/, '') : undefined);
  const creator = creatorId
    ? {
        platformId: creatorId,
        handle: handle?.replace(/^@/, ''),
        displayName: firstStr(it, ['authorMeta.nickName', 'authorMeta.nickname', 'author.nickname', 'author.nickName', 'author.displayName', 'author_nickname', 'nickname']),
        followers: firstNum(it, ['authorMeta.fans', 'authorMeta.followers', 'authorStats.followerCount', 'author.followerCount', 'author.followers', 'author.follower_count', 'author.fans', 'author.stats.followerCount', 'author_follower_count', 'followerCount', 'follower_count']),
      }
    : undefined;

  return {
    platformId: id,
    url,
    title: firstStr(it, ['text', 'desc', 'description', 'caption', 'title']),
    thumbnailUrl: firstStr(it, ['videoMeta.coverUrl', 'videoMeta.originalCoverUrl', 'covers.default', 'covers', 'cover', 'coverUrl', 'cover_url', 'video.cover', 'video.originCover', 'thumbnail', 'thumbnailUrl', 'image']),
    publishedAt: toIso(at(it, 'createTimeISO') ?? at(it, 'createTime') ?? at(it, 'create_time') ?? at(it, 'createdAt') ?? at(it, 'created_at') ?? at(it, 'publishedAt') ?? at(it, 'timestamp')),
    durationSec: firstNum(it, ['videoMeta.duration', 'video.duration', 'duration', 'durationSec']),
    country: firstStr(it, ['countryCode', 'country_code', 'country', 'region'])?.toUpperCase().slice(0, 2),
    views: firstNum(it, ['playCount', 'play_count', 'plays', 'views', 'viewCount', 'view_count', 'stats.playCount', 'statistics.play_count', 'stats.views']),
    likes: firstNum(it, ['diggCount', 'digg_count', 'likes', 'likeCount', 'like_count', 'hearts', 'stats.diggCount', 'statistics.digg_count', 'stats.likes']),
    comments: firstNum(it, ['commentCount', 'comment_count', 'comments', 'stats.commentCount', 'statistics.comment_count']),
    shares: firstNum(it, ['shareCount', 'share_count', 'shares', 'stats.shareCount', 'statistics.share_count']),
    creator,
  };
}
