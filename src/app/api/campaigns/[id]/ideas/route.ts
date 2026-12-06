// GET /api/campaigns/[id]/ideas?viewer&mode=solo|team[&refresh=1] -> CampaignIdeas (4-5 ideas; cached per viewer + mode)
import { connection, type NextRequest } from 'next/server';
import { getCampaign } from '@/lib/campaigns/store';
import { campaignIdeas } from '@/lib/campaigns/ideas';
import { teamView } from '@/lib/teams';
import { getStore } from '@/lib/store';
import { resolveId } from '@/lib/graph/traverse';
import { syncData } from '@/lib/data/files';
import { fail, failFrom, json, parseId } from '@/lib/store/http';

export const maxDuration = 60;

export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  await syncData();
  try {
    const { id } = await ctx.params;
    const campaign = await getCampaign(id);
    if (!campaign) return fail('That campaign does not exist.', 404);
    const q = request.nextUrl.searchParams;
    const mode = q.get('mode') === 'team' ? 'team' : 'solo';
    const store = getStore();
    const index = await store.getIndex();
    const asked = parseId(q.get('viewer'));
    if (asked && !resolveId(index, asked)) return fail('That person is not in the web.', 404);
    const viewer = await store.resolveViewer(asked);
    if (!viewer) return fail('No webs have been uploaded yet.', 404);
    const team = mode === 'team' ? await teamView(campaign, viewer, { index, mode }).catch(() => null) : null;
    // The viewer first, then teammates, each with their part on camera.
    const members = team ? [...team.members.filter((m) => m.id === viewer), ...team.members.filter((m) => m.id !== viewer)] : [];
    const cast = members.map((m) => ({ name: m.name, ...(m.videoRole ? { role: m.videoRole } : {}) }));
    return json(await campaignIdeas(campaign, viewer, mode, cast, { refresh: q.get('refresh') === '1' }));
  } catch (err) {
    return failFrom(err);
  }
}
