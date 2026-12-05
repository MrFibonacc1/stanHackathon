import type { CampaignCategoryId, ContentFormat, ContentTone, CreatorPlatform, CreatorPost } from "@/lib/api-client";
import { CAMPAIGN_CATEGORIES } from "@/lib/api-client";

export const PLATFORMS: { id: CreatorPlatform; label: string; color: string; letter: string }[] = [
  { id: "tiktok", label: "TikTok", color: "#111111", letter: "T" },
  { id: "youtube", label: "YouTube", color: "#e5302d", letter: "Y" },
  { id: "instagram", label: "Instagram", color: "#d6337a", letter: "I" },
];
export const PLATFORM_BY_ID = new Map(PLATFORMS.map((p) => [p.id, p]));

export const FORMAT_LABELS: Record<ContentFormat, string> = {
  skit: "Skits", tutorial: "Tutorials", vlog: "Vlogs", review: "Reviews", talking_head: "Talking to camera",
  montage: "Montages", challenge: "Challenges", interview: "Interviews", other: "Other formats",
};
export const TONE_LABELS: Record<ContentTone, string> = {
  funny: "Funny", informative: "Informative", inspiring: "Inspiring", calm: "Calm",
  dramatic: "Dramatic", edgy: "Edgy", wholesome: "Wholesome",
};

const CATEGORY_LABEL = new Map(CAMPAIGN_CATEGORIES.map((c) => [c.id, c.label]));
export function categoryLabel(id: CampaignCategoryId): string {
  return CATEGORY_LABEL.get(id) ?? id;
}

export function pct(share: number): string {
  return `${Math.round(Math.max(0, Math.min(1, share)) * 100)}%`;
}

export function compact(n: number | undefined): string | null {
  if (n === undefined || !Number.isFinite(n)) return null;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1).replace(/\.0$/, "")}K`;
  return String(Math.round(n));
}

function platformOf(url: string): CreatorPlatform | null {
  const u = url.toLowerCase();
  if (u.includes("tiktok.com")) return "tiktok";
  if (u.includes("youtube.com") || u.includes("youtu.be")) return "youtube";
  if (u.includes("instagram.com")) return "instagram";
  return null;
}

function num(raw: string): number {
  const m = raw.toLowerCase().replace(/,/g, "").match(/^([\d.]+)\s*([km])?$/);
  if (!m) return NaN;
  const base = parseFloat(m[1]);
  return Math.round(base * (m[2] === "m" ? 1_000_000 : m[2] === "k" ? 1_000 : 1));
}

function hashStr(s: string): string {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/**
 * One post per non-empty line: a caption, a link, or both. Counts are optional and can be
 * written anywhere on the line as "12k views", "3.4k likes", "120 comments".
 */
export function parsePastedPosts(text: string, fallback: CreatorPlatform): CreatorPost[] {
  const posts: CreatorPost[] = [];
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  lines.forEach((line, i) => {
    let rest = line;
    const stat = (word: string): number | undefined => {
      const re = new RegExp(`([\\d.,]+\\s*[kKmM]?)\\s*${word}\\b`);
      const m = rest.match(re);
      if (!m) return undefined;
      rest = rest.replace(m[0], " ");
      const n = num(m[1].trim());
      return Number.isFinite(n) ? n : undefined;
    };
    const views = stat("(?:views?|plays?)");
    const likes = stat("likes?");
    const comments = stat("comments?");
    const urlMatch = rest.match(/https?:\/\/\S+/);
    const url = urlMatch?.[0];
    if (url) rest = rest.replace(url, " ");
    const caption = rest.replace(/\s*[|·•]\s*/g, " ").replace(/\s+/g, " ").trim();
    if (!caption && !url) return;
    const hashtags = Array.from(new Set((caption.match(/#[\p{L}\p{N}_]+/gu) ?? []).map((h) => h.slice(1).toLowerCase())));
    const platform = (url && platformOf(url)) || fallback;
    posts.push({
      id: `${platform}:paste-${i}-${hashStr(line)}`,
      platform,
      url,
      caption: caption ? caption.slice(0, 500) : undefined,
      hashtags,
      views, likes, comments,
    });
  });
  return posts;
}

export const SAMPLE_CAPTIONS = [
  "POV: it's 8:59 and your 9am lecture is across campus #studentlife #uoft 240k views",
  "When the group project member finally replies at 3am #college #skit 180k views 21k likes",
  "Types of people in the library during exam season #studentlife #comedy 310k views",
  "Me explaining to my mom why I need another iced coffee #university #funny 95k views",
  "Dorm cooking with $5: instant ramen glow up #studentlife 60k views",
  "Best free study spots in Toronto nobody talks about #toronto #torontolife 70k views",
  "Rating Toronto's viral cafes as a broke student #toronto #cafe 52k views",
  "The 5 stages of getting your grades back #skit #studentlife 205k views",
].join("\n");
