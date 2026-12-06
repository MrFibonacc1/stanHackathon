// What a creator delivered for a campaign: the brand's recorded results (latest) or their tracked videos.
// Shared by the creator home, the brand pages and the budget check (with payout.ts) so they always agree.
import type { Campaign } from '../api-client';
import type { PersonId } from '../types';
import { allRecords } from '../credit';
import { allTracked } from '../tracking';
import { countedViews, creatorEarnings, type CreatorWork } from './payout';

export function workOf(campaignId: string, personId: PersonId): CreatorWork {
  const o = allRecords().outcomes.filter((x) => x.campaignId === campaignId && x.creator === personId)
    .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))[0];
  const videos = allTracked().filter((v) => v.personId === personId && v.campaignId === campaignId && v.status !== 'removed')
    .map((v) => ({ platform: v.platform, views: v.views }));
  return { ...(typeof o?.views === 'number' ? { recordedViews: o.views } : {}), videos };
}

/** Estimated earnings and counted views of a group of creators (e.g. a team) on a per-view campaign. */
export function groupEarnings(c: Pick<Campaign, 'id' | 'platformRates' | 'ratePer1k'>, people: PersonId[]): { usd: number; views: number } {
  let usd = 0, views = 0;
  for (const pid of new Set(people)) {
    const w = workOf(c.id, pid);
    usd += creatorEarnings(c, w);
    views += countedViews(c, w);
  }
  return { usd: Math.round(usd * 100) / 100, views };
}
