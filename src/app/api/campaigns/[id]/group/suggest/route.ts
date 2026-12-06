// GET /api/campaigns/[id]/group/suggest?viewer[&limit] -> { suggestions } ("Find match")
import { connection, type NextRequest } from 'next/server';
import { getCampaign } from '@/lib/campaigns/store';
import { fail, failFrom, json, parseId } from '@/lib/store/http';
import { groupSuggestions } from '@/lib/teams/group';
import { syncData } from '@/lib/data/files';

export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  await syncData();
  await connection();
  try {
    const { id } = await ctx.params;
    const campaign = await getCampaign(id);
    if (!campaign) return fail('That campaign does not exist.', 404);
    const viewer = parseId(request.nextUrl.searchParams.get('viewer'));
    if (!viewer) return fail('Missing "viewer".', 400);
    const limit = Number(request.nextUrl.searchParams.get('limit')) || 6;
    return json(await groupSuggestions(campaign, viewer, limit));
  } catch (err) {
    return failFrom(err);
  }
}
