// GET /api/campaigns/[id]/viral-tips -> CampaignViralTips (from the analyses of the campaign's trending videos)
import { connection } from 'next/server';
import { getCampaign } from '@/lib/campaigns/store';
import { campaignVideos } from '@/lib/campaign-trends';
import { topVideosFor } from '@/lib/advertisers/features';
import { ANALYSIS_LIMITS, tipsFrom, tooLong } from '@/lib/video-analysis';
import type { CampaignCategoryId } from '@/lib/api-client';
import { syncData } from '@/lib/data/files';
import { fail, failFrom, json } from '@/lib/store/http';

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  await syncData();
  try {
    const { id } = await ctx.params;
    const campaign = await getCampaign(id);
    if (!campaign) return fail('That campaign does not exist.', 404);
    let videos = await campaignVideos(campaign.id, ANALYSIS_LIMITS.perCampaign * 2);
    if (!videos.length && campaign.category) videos = await topVideosFor(campaign.category as CampaignCategoryId);
    const usable = videos.filter((v) => !v.sample && !tooLong(v));
    return json(tipsFrom(campaign.id, usable.map((v) => v.id), new Map(usable.map((v) => [v.id, v]))));
  } catch (err) {
    return failFrom(err);
  }
}
