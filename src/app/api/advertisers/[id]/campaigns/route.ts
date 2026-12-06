// POST /api/advertisers/[id]/campaigns (NewAdvertiserCampaign + token) -> { campaign, viralFeatures } (top 3)
// GET  /api/advertisers/[id]/campaigns?token -> AdvertiserCampaignSummary[]
// The budget is recorded as a commitment only: no money moves.
import { connection, type NextRequest } from 'next/server';
import { campaignSummaries, createAdvertiserCampaign } from '@/lib/advertisers/campaigns';
import { getProfile } from '@/lib/advertisers/store';
import { scheduleCampaignTrends } from '@/lib/campaign-trends';
import { advertiserFor, jsonBody } from '@/lib/advertisers/http';
import { failFrom, json } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

type Ctx = { params: Promise<{ id: string }> };

export const maxDuration = 300;

export async function GET(request: NextRequest, ctx: Ctx) {
  await syncData();
  await connection();
  try {
    const advertiser = await advertiserFor(request, ctx);
    return json(await campaignSummaries(advertiser.id));
  } catch (err) {
    return failFrom(err);
  }
}

export async function POST(request: Request, ctx: Ctx) {
  await syncData();
  try {
    const parsed = await jsonBody(request);
    if ('error' in parsed) return parsed.error;
    const advertiser = await advertiserFor(request, ctx, parsed.body);
    const created = await createAdvertiserCampaign(advertiser, parsed.body);
    // The campaign's own trend searches (its format and genre), after the response is sent.
    const profile = getProfile(advertiser.id);
    scheduleCampaignTrends(created.campaign, profile ? { keywords: profile.keywords, subNiche: profile.subNiche } : undefined);
    return json(created, 201);
  } catch (err) {
    return failFrom(err);
  }
}
