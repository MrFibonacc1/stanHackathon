// GET /api/campaigns/[id]/team?viewer -> CampaignTeam (the viewer's team: joined, picked for, or suggested)
import { connection, type NextRequest } from 'next/server';
import { getCampaign } from '@/lib/campaigns/store';
import { getStore } from '@/lib/store';
import { fail, failFrom, json, parseId } from '@/lib/store/http';
import { teamView } from '@/lib/teams';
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
    if (!viewerId) return fail('No webs have been uploaded yet.', 404);
    return json(await teamView(campaign, viewerId, { index: await store.getIndex() }));
  } catch (err) {
    return failFrom(err);
  }
}
