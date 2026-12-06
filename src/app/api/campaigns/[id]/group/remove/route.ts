// POST /api/campaigns/[id]/group/remove ({ viewer, token?, personId }) -> CampaignGroup
// Members prove it with their delete token; seed personas may act without one (demo). No money moves.
import { groupCampaign } from '@/lib/teams/group-campaign';
import { fail, failFrom, json, parseId, readBodyCapped } from '@/lib/store/http';
import { removeFromGroup } from '@/lib/teams/group';
import { flushData, syncData } from '@/lib/data/files';

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  await syncData();
  try {
    const { id } = await ctx.params;
    const found = await groupCampaign(id);
    if (!found) return fail('That campaign does not exist.', 404);
    const { campaign } = found;
    const text = await readBodyCapped(request, 4_000);
    if (text === null) return fail('Request is too large.', 413);
    let body: Record<string, unknown>;
    try { body = JSON.parse(text || '{}') ?? {}; } catch { return fail('Body must be valid JSON.', 400); }
    if (typeof body !== 'object' || Array.isArray(body)) return fail('Send a JSON object.', 400);
    const viewer = typeof body.viewer === 'string' ? parseId(body.viewer) : undefined;
    if (!viewer) return fail('Missing "viewer".', 400);
    const token = typeof body.token === 'string' ? body.token.slice(0, 200) : undefined;
    const personId = typeof body.personId === 'string' ? parseId(body.personId) : undefined;
    if (!personId) return fail('Missing "personId".', 400);
    const out = await removeFromGroup(campaign, viewer, token, personId);
    await flushData();
    return json(out);
  } catch (err) {
    return failFrom(err);
  }
}
