// GET /api/campaigns/[id]/team?viewer[&mode=solo|team] -> CampaignTeam (the viewer's team: joined, picked for, or suggested)
import { connection, type NextRequest } from 'next/server';
import { getCampaign } from '@/lib/campaigns/store';
import { getStore } from '@/lib/store';
import { fail, failFrom, json, parseId } from '@/lib/store/http';
import { teamView } from '@/lib/teams';
import { resolveId } from '@/lib/graph/traverse';
import { syncData } from '@/lib/data/files';

export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  await syncData();
  await connection();
  try {
    const { id } = await ctx.params;
    const campaign = await getCampaign(id);
    if (!campaign) return fail('That campaign does not exist.', 404);
    const store = getStore();
    const asked = parseId(request.nextUrl.searchParams.get('viewer'));
    // A named viewer must exist (no silent fallback to the demo viewer); no viewer means the demo default.
    if (asked && !resolveId(await store.getIndex(), asked)) return fail('That person is not in the web.', 404);
    const viewerId = await store.resolveViewer(asked);
    if (!viewerId) return fail('No webs have been uploaded yet.', 404);
    const m = request.nextUrl.searchParams.get('mode');
    const mode = m === 'solo' || m === 'team' ? m : undefined;
    return json(await teamView(campaign, viewerId, { index: await store.getIndex(), ...(mode ? { mode } : {}) }));
  } catch (err) {
    return failFrom(err);
  }
}
