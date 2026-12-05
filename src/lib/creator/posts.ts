// Shared helpers for creator posts: sanitising pasted/fetched posts and the fixed enums.
// Privacy (docs/plan/creator-niche.md): keep only what tagging needs, captions capped at 500 chars.
import {
  CAMPAIGN_CATEGORIES, type CampaignCategoryId, type ContentFormat, type ContentTone, type CreatorPlatform, type CreatorPost,
} from '../api-client';

export const CREATOR_PLATFORMS: readonly CreatorPlatform[] = ['tiktok', 'youtube', 'instagram'];
export const NICHE_IDS: readonly CampaignCategoryId[] = CAMPAIGN_CATEGORIES.map((c) => c.id);
export const FORMATS: readonly ContentFormat[] = ['skit', 'tutorial', 'vlog', 'review', 'talking_head', 'montage', 'challenge', 'interview', 'other'];
export const TONES: readonly ContentTone[] = ['funny', 'informative', 'inspiring', 'calm', 'dramatic', 'edgy', 'wholesome'];

export const LIMITS = {
  caption: 500,
  title: 200,
  subNiche: 40,
  hashtags: 30,
  /** Posts read per connected platform. */
  perPlatform: 50,
  /** Posts accepted in one analyze request (pasted or uploaded). */
  pasted: 100,
  maxBodyBytes: 300_000,
  corrections: 50,
} as const;

export const isPlatform = (v: unknown): v is CreatorPlatform => typeof v === 'string' && (CREATOR_PLATFORMS as readonly string[]).includes(v);
export const isNiche = (v: unknown): v is CampaignCategoryId => typeof v === 'string' && (NICHE_IDS as readonly string[]).includes(v);
export const isFormat = (v: unknown): v is ContentFormat => typeof v === 'string' && (FORMATS as readonly string[]).includes(v);
export const isTone = (v: unknown): v is ContentTone => typeof v === 'string' && (TONES as readonly string[]).includes(v);

export function nicheLabel(id: CampaignCategoryId): string {
  return CAMPAIGN_CATEGORIES.find((c) => c.id === id)?.label ?? id;
}

function str(v: unknown, max: number): string | undefined {
  if (typeof v !== 'string') return undefined;
  const s = v.replace(/\s+/g, ' ').trim();
  return s ? s.slice(0, max) : undefined;
}
function count(v: unknown): number | undefined {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.floor(n) : undefined;
}
function httpUrl(v: unknown): string | undefined {
  if (typeof v !== 'string' || v.length > 2000) return undefined;
  try {
    const u = new URL(v.trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : undefined;
  } catch { return undefined; }
}
function isoDate(v: unknown): string | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) {
    const ms = v < 1e12 ? v * 1000 : v;
    return new Date(ms).toISOString();
  }
  if (typeof v !== 'string' || !v.trim()) return undefined;
  const t = Date.parse(v);
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
}

/** Lowercase hashtags without '#', from the caption plus any given list. */
export function extractHashtags(text: string | undefined, extra: unknown = []): string[] {
  const out: string[] = [];
  const add = (raw: string) => {
    const tag = raw.replace(/^#/, '').trim().toLowerCase();
    if (tag && tag.length <= 60 && /^[\p{L}\p{N}_]+$/u.test(tag) && !out.includes(tag)) out.push(tag);
  };
  if (Array.isArray(extra)) for (const t of extra) if (typeof t === 'string') add(t.replace(/\s+/g, ''));
  for (const m of (text ?? '').matchAll(/#([\p{L}\p{N}_]+)/gu)) add(m[1]);
  return out.slice(0, LIMITS.hashtags);
}

export function platformFromUrl(url: string | undefined): CreatorPlatform | undefined {
  if (!url) return undefined;
  if (/tiktok\.com/i.test(url)) return 'tiktok';
  if (/youtube\.com|youtu\.be/i.test(url)) return 'youtube';
  if (/instagram\.com/i.test(url)) return 'instagram';
  return undefined;
}

/**
 * Cleans one post from any source. Returns null when there is nothing to tag (no caption, title or hashtags).
 * Ids missing from pasted posts are derived from the content, so a correction sticks across re-analysis.
 */
export function sanitizePost(raw: unknown, fallbackPlatform?: CreatorPlatform): CreatorPost | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const url = httpUrl(r.url);
  const platform = isPlatform(r.platform) ? r.platform : platformFromUrl(url) ?? fallbackPlatform ?? 'instagram';
  const title = str(r.title, LIMITS.title);
  const caption = str(r.caption, LIMITS.caption);
  const hashtags = extractHashtags(caption ?? title, r.hashtags);
  if (!caption && !title && hashtags.length === 0) return null;
  let id = str(r.id, 200);
  if (id && !id.includes(':')) id = `${platform}:${id}`;
  if (!id) {
    const h = stableId(`${url ?? ''}|${title ?? ''}|${caption ?? ''}`);
    id = `${platform}:p-${h}`;
  }
  const post: CreatorPost = { id, platform, hashtags };
  if (url) post.url = url;
  if (title) post.title = title;
  if (caption) post.caption = caption;
  const cover = httpUrl(r.coverUrl);
  if (cover) post.coverUrl = cover;
  const at = isoDate(r.publishedAt);
  if (at) post.publishedAt = at;
  for (const k of ['views', 'likes', 'comments', 'shares'] as const) {
    const n = count(r[k]);
    if (n !== undefined) post[k] = n;
  }
  return post;
}

/** Text the taggers read: title, caption and hashtags. */
export function postText(p: CreatorPost): string {
  return [p.title, p.caption, p.hashtags.map((h) => `#${h}`).join(' ')].filter(Boolean).join(' \n');
}

/** Stable 12-hex-char id from text (two 32-bit FNV-1a passes). Not for security; runs in the browser too. */
function stableId(text: string): string {
  let a = 0x811c9dc5, b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x01000193 ^ 0x2f) >>> 0;
  }
  return (a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0')).slice(0, 12);
}
