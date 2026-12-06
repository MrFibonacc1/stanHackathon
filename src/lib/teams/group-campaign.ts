// The campaign a group belongs to: a brand campaign, or a growth campaign (ids "g_...") shown as one so the
// same group code (invite, accept, Find match, compatibility) works for both. A growth group has no payout,
// no budget and no credit minimum; its niche is the growth campaign's category.
import { CAMPAIGN_CATEGORIES, type Campaign, type GrowthCampaign } from '../api-client';
import { getCampaign } from '../campaigns/store';
import { getGrowthCampaign, isGrowthId } from '../growth';
import type { PersonId } from '../types';

export { isGrowthId };

export function growthAsCampaign(g: GrowthCampaign): Campaign {
  const cat = CAMPAIGN_CATEGORIES.find((c) => c.id === g.category);
  return {
    id: g.id,
    title: `${g.owner.name.split(/\s+/)[0]}'s ${(cat?.label ?? 'growth').toLowerCase()} growth campaign`,
    brand: g.owner.name,
    brief: g.goal ?? '',
    niche: cat?.field ?? 'creator_media',
    reward: 'A growth collab: no payout',
    introBonus: '',
    createdAt: g.createdAt,
    createdBy: g.owner.id,
    category: g.category,
    platforms: g.platforms,
    teamSize: 4,
  };
}

/** Where a group's campaign page lives. */
export const groupHref = (campaignId: string) => (isGrowthId(campaignId) ? `/campaigns/grow/${campaignId}` : `/campaigns/${campaignId}`);

/** `prefer`: for a growth campaign, its matched partners (they come first in "Find match"). */
export async function groupCampaign(id: string): Promise<{ campaign: Campaign; prefer?: PersonId[] } | null> {
  if (isGrowthId(id)) {
    const g = getGrowthCampaign(id);
    return g ? { campaign: growthAsCampaign(g), prefer: [g.owner.id, ...g.matches.map((m) => m.partner.id)] } : null;
  }
  const campaign = await getCampaign(id);
  return campaign ? { campaign } : null;
}
