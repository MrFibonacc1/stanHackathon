// GET /api/campaigns/[id]?viewer -> CampaignDetail
import { connection, type NextRequest } from 'next/server';
import type { CampaignDetail } from '@/lib/api-client';
import { matchCampaign, viewerFit } from '@/lib/campaigns/match';
import { getCampaign } from '@/lib/campaigns/store';
import { getStore } from '@/lib/store';
import { fail, failFrom, json, parseId } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  await syncData();
  await connection();
  try {
    const { id } = await ctx.params;
    const campaign = await getCampaign(id);
    if (!campaign) return fail('That campaign does not exist.', 404);
    const store = getStore();
    const viewerId = await store.resolveViewer(parseId(request.nextUrl.searchParams.get('viewer')));
    if (!viewerId) {
      return json<CampaignDetail>({ campaign, fit: { score: 0, reasons: ['Add your web to see how you fit.'] }, matches: [] });
    }
    const index = await store.getIndex();
    const { matches, total } = matchCampaign(index, viewerId, campaign, 12);
    const detail: CampaignDetail = { campaign, fit: viewerFit(index, viewerId, campaign, total), matches };
    return json(detail);
  } catch (err) {
    return failFrom(err);
  }
}
