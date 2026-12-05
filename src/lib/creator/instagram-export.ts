// Reads the member's own posts from an Instagram data export, for when no account is connected:
// your_instagram_activity/media/posts_1.json and reels.json (captions + timestamps, no stats).
// Pure: give it the file text, get CreatorPosts for POST /api/creator/analyze ({ posts }).
// The upload parsers do not keep own posts (that would need a shared ParsedUpload change), so the caller reads the file.
import type { CreatorPost } from '../api-client';
import { fixMojibake } from '../parsers/instagram';
import { LIMITS, sanitizePost } from './posts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});

/** True for the export files this reader understands. */
export function isInstagramPostsFile(name: string): boolean {
  return /(^|\/)(posts_\d+|reels)\.json$/i.test(name);
}

function entries(parsed: unknown): unknown[] {
  if (Array.isArray(parsed)) return parsed;
  // reels.json: { "ig_reels_media": [ { "media": [...] } ] }; other variants use a single top-level array.
  for (const v of Object.values(obj(parsed))) if (Array.isArray(v)) return v;
  return [];
}

export function readInstagramExportPosts(text: string, kind: 'post' | 'reel' = 'post'): CreatorPost[] {
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { return []; }
  const out: CreatorPost[] = [];
  const seen = new Set<string>();
  for (const e of entries(parsed)) {
    const entry = obj(e);
    const media = Array.isArray(entry.media) ? entry.media.map(obj) : [entry];
    const first = media[0] ?? {};
    const rawTitle = typeof entry.title === 'string' && entry.title ? entry.title : typeof first.title === 'string' ? first.title : '';
    const caption = fixMojibake(rawTitle);
    const ts = entry.creation_timestamp ?? first.creation_timestamp;
    const uri = typeof first.uri === 'string' ? first.uri : '';
    const key = `${ts ?? ''}|${uri}`;
    const id = `instagram:export-${kind}-${(typeof ts === 'number' ? ts : out.length)}-${uri.split('/').pop()?.replace(/\.\w+$/, '').slice(0, 40) ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const post = sanitizePost({ id, platform: 'instagram', caption, publishedAt: ts });
    if (post) out.push(post);
    if (out.length >= LIMITS.perPlatform) break;
  }
  return out;
}
