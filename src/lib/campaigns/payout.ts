// Per-view earnings for a campaign: one function used by the creator's home, the brand pages and the budget
// check, so all three always agree. No money moves; these are estimates.
//
// Rates: a campaign may set a rate per platform (platformRates: TikTok, Instagram, YouTube, X), each with an
// optional minimum (paid once a creator has a video with views on that platform) and maximum (cap per creator on
// that platform). Without platformRates the single ratePer1k applies to every video. Results the brand recorded
// (no platform) use the campaign's main rate.
import type { Campaign, CampaignPlatform, PlatformRate, TrackedPlatform } from '../api-client';

const money = (n: number) => Math.round(n * 100) / 100;

/** The rate terms for videos on `platform`, or null when the campaign does not pay for that platform. */
export function rateFor(c: Pick<Campaign, 'platformRates' | 'ratePer1k'>, platform: CampaignPlatform | TrackedPlatform | null): PlatformRate | null {
  if (c.platformRates?.length) {
    if (!platform) {
      // Recorded results have no platform: use the highest rate (the campaign's headline rate), no min/max.
      const top = c.platformRates.reduce((a, b) => (b.ratePer1k > a.ratePer1k ? b : a));
      return { platform: top.platform, ratePer1k: top.ratePer1k };
    }
    return c.platformRates.find((r) => r.platform === platform) ?? null;
  }
  return typeof c.ratePer1k === 'number' && c.ratePer1k > 0 ? { platform: (platform ?? 'youtube') as CampaignPlatform, ratePer1k: c.ratePer1k } : null;
}

export interface CreatorWork {
  /** Views the brand recorded for this creator (wins over tracked videos when present). */
  recordedViews?: number;
  /** The creator's tracked videos for this campaign. */
  videos: { platform: TrackedPlatform; views?: number }[];
}

/** One creator's estimated earnings on a per-view campaign (before any team split). */
export function creatorEarnings(c: Pick<Campaign, 'platformRates' | 'ratePer1k'>, work: CreatorWork): number {
  if (typeof work.recordedViews === 'number') {
    const r = rateFor(c, null);
    return r ? money((work.recordedViews / 1000) * r.ratePer1k) : 0;
  }
  const byPlatform = new Map<TrackedPlatform, number>();
  for (const v of work.videos) byPlatform.set(v.platform, (byPlatform.get(v.platform) ?? 0) + Math.max(0, v.views ?? 0));
  let total = 0;
  for (const [platform, views] of byPlatform) {
    const r = rateFor(c, platform);
    if (!r || views <= 0) continue;
    let earned = (views / 1000) * r.ratePer1k;
    if (typeof r.minUsd === 'number') earned = Math.max(earned, r.minUsd);
    if (typeof r.maxUsd === 'number') earned = Math.min(earned, r.maxUsd);
    total += earned;
  }
  return money(total);
}

/** Views that count: recorded results, else tracked views on platforms the campaign pays for. */
export function countedViews(c: Pick<Campaign, 'platformRates' | 'ratePer1k'>, work: CreatorWork): number {
  if (typeof work.recordedViews === 'number') return work.recordedViews;
  return work.videos.filter((v) => rateFor(c, v.platform)).reduce((t, v) => t + Math.max(0, v.views ?? 0), 0);
}

export { money as roundUsd };
