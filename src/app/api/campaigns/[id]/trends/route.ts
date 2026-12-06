// GET /api/campaigns/[id]/trends[?platform=youtube|tiktok] -> CampaignTrends (what was searched and the best videos found,
// across YouTube and TikTok, or only the given platform)
// POST { advertiserId } (brand token in x-weft-token) -> re-run the searches (at most once a day)
import { connection } from 'next/server';
import { getCampaign } from '@/lib/campaigns/store';
import { getCampaignTrends, isTrendPlatform, runCampaignTrends } from '@/lib/campaign-trends';
import { requireAdvertiser, getProfile } from '@/lib/advertisers/store';
import { syncData } from '@/lib/data/files';
import { fail, failFrom, json, readBodyCapped } from '@/lib/store/http';

// Searching, grading and watching the top results can take a couple of minutes (done after the response).
export const maxDuration = 300;

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  await syncData();
  try {
    const { id } = await ctx.params;
    const campaign = await getCampaign(id);
    if (!campaign) return fail('That campaign does not exist.', 404);
    const platform = new URL(request.url).searchParams.get('platform');
    if (platform && platform !== 'all' && !isTrendPlatform(platform)) return fail('platform must be youtube, tiktok or all.');
    return json(await getCampaignTrends(campaign, { platform: isTrendPlatform(platform) ? platform : undefined }));
  } catch (err) {
    return failFrom(err);
  }
}

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  await syncData();
  try {
    const { id } = await ctx.params;
    const campaign = await getCampaign(id);
    if (!campaign) return fail('That campaign does not exist.', 404);
    const text = await readBodyCapped(request, 2_000);
    if (text === null) return fail('Request is too large.', 413);
    let body: { advertiserId?: unknown };
    try { body = JSON.parse(text || '{}'); } catch { return fail('Body must be valid JSON.'); }
    if (!campaign.advertiserId || body.advertiserId !== campaign.advertiserId) return fail('Only the brand that runs this campaign can refresh its trends.', 403);
    if (campaign.isSeed) return fail('Demo campaigns are not searched.', 403);
    requireAdvertiser(campaign.advertiserId, request.headers.get('x-weft-token'));
    const profile = getProfile(campaign.advertiserId);
    return json(await runCampaignTrends(campaign, { extra: profile ? { keywords: profile.keywords, subNiche: profile.subNiche } : undefined }));
  } catch (err) {
    return failFrom(err);
  }
}
