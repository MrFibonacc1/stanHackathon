// GET /api/campaigns/[id]/group?viewer -> CampaignGroup (the viewer's group for this campaign and their invites)
import { connection, type NextRequest } from 'next/server';
import { groupCampaign } from '@/lib/teams/group-campaign';
import { fail, failFrom, json, parseId } from '@/lib/store/http';
import { groupView } from '@/lib/teams/group';
import { syncData } from '@/lib/data/files';

export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  await syncData();
  await connection();
  try {
    const { id } = await ctx.params;
    const found = await groupCampaign(id);
    if (!found) return fail('That campaign does not exist.', 404);
    const { campaign } = found;
    const viewer = parseId(request.nextUrl.searchParams.get('viewer'));
    if (!viewer) return fail('Missing "viewer".', 400);
    return json(await groupView(campaign, viewer));
  } catch (err) {
    return failFrom(err);
  }
}
