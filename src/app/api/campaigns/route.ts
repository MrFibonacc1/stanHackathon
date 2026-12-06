// GET /api/campaigns?viewer -> CampaignListItem[]   |   POST /api/campaigns (NewCampaign) -> Campaign
import { connection, type NextRequest } from 'next/server';
import type { Campaign, CampaignListItem } from '@/lib/api-client';
import { nicheMatchTotal, viewerFit } from '@/lib/campaigns/match';
import { CAMPAIGN_LIMITS, CampaignError, createCampaign, listCampaigns } from '@/lib/campaigns/store';
import { getStore } from '@/lib/store';
import { fail, failFrom, json, parseId, readBodyCapped } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';
import { scheduleCampaignTrends } from '@/lib/campaign-trends';

// Room for the automatic AI cover, which is made after the response is sent.
export const maxDuration = 300;

export async function GET(request: NextRequest) {
  await syncData();
  await connection();
  try {
    const store = getStore();
    const viewerId = await store.resolveViewer(parseId(request.nextUrl.searchParams.get('viewer')));
    const campaigns = await listCampaigns();
    if (!viewerId) {
      // No webs yet: the board still lists, with nothing to match against.
      return json<CampaignListItem[]>(campaigns.map((campaign) => ({
        campaign, fit: { score: 0, reasons: ['Add your web to see how you fit.'] }, matchCount: 0,
      })));
    }
    const index = await store.getIndex();
    // Match counts depend only on (viewer, niche) and are cached per index, so ~26 campaigns cost a few niches.
    const items: CampaignListItem[] = campaigns.map((campaign) => {
      const total = nicheMatchTotal(index, viewerId, campaign.niche);
      return { campaign, fit: viewerFit(index, viewerId, campaign, total), matchCount: total };
    });
    return json(items);
  } catch (err) {
    return failFrom(err);
  }
}

export async function POST(request: Request) {
  await syncData();
  try {
    const text = await readBodyCapped(request, CAMPAIGN_LIMITS.maxBodyBytes);
    if (text === null) return fail('That campaign is too long.', 413);
    let body: unknown;
    try { body = JSON.parse(text); } catch { return fail('Body must be valid JSON.', 400); }
    const campaign: Campaign = await createCampaign(body);
    scheduleCampaignTrends(campaign);
    return json(campaign, 201);
  } catch (err) {
    if (err instanceof CampaignError) return fail(err.message, err.status);
    return failFrom(err);
  }
}
