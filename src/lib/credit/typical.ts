// Typical views for a campaign's niche: the yardstick for the performance factor.
// The viral tracker's median for the niche when it has enough real (non-sample) videos; otherwise a
// built-in table of rough per-niche medians for one sponsored short. The tracker follows trending content, so
// its median is kept within 1/4..4x of the table value. Snapshotted onto each outcome
// when it is recorded, so later tracker changes do not rewrite past scores.
import { nicheByName } from '../viral/niches';
import { getViralStore } from '../viral/store';

/** Built-in fallback (views of one sponsored short video), a placeholder until enough real stats exist. */
export const TYPICAL_VIEWS: Record<string, number> = {
  comedy: 25_000, pets: 22_000, gaming: 18_000, music: 16_000, food: 15_000, beauty: 14_000,
  fitness: 12_000, fashion: 12_000, travel: 11_000, tech: 10_000, motivation: 9_000, finance: 8_000,
  education: 7_000,
};
export const DEFAULT_TYPICAL_VIEWS = 12_000;
/** Real tracker videos needed before its median replaces the table. */
export const MIN_TRACKER_VIDEOS = 8;

export function median(values: number[]): number {
  const v = [...values].sort((a, b) => a - b);
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

/** Typical views for a campaign category (a CAMPAIGN_CATEGORIES id), and where the number came from. */
export async function typicalViewsFor(category: string | undefined): Promise<{ views: number; source: 'tracker' | 'table' }> {
  const fallback = { views: (category && TYPICAL_VIEWS[category]) || DEFAULT_TYPICAL_VIEWS, source: 'table' as const };
  const niche = nicheByName(category);
  if (!niche) return fallback;
  try {
    const videos = await getViralStore().listVideos({ sample: false });
    const views = videos
      .filter((v) => v.nicheId === niche.id && !v.sample && typeof v.latestViews === 'number' && v.latestViews > 0)
      .map((v) => v.latestViews!);
    if (views.length < MIN_TRACKER_VIDEOS) return fallback;
    const m = Math.min(fallback.views * 4, Math.max(fallback.views / 4, median(views)));
    return { views: Math.round(m), source: 'tracker' };
  } catch {
    return fallback;
  }
}
