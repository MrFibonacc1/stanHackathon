// POST /api/campaigns/[id]/group/respond ({ viewer, token?, groupId, accept }) -> CampaignGroup
// Members prove it with their delete token; seed personas may act without one (demo). No money moves.
import { groupCampaign } from '@/lib/teams/group-campaign';
import { fail, failFrom, json, parseId, readBodyCapped } from '@/lib/store/http';
import { respondToGroup } from '@/lib/teams/group';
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
    const groupId = typeof body.groupId === 'string' && /^team-[a-f0-9]{1,40}$/.test(body.groupId) ? body.groupId : undefined;
    if (!groupId) return fail('That group id is not valid.', 400);
    if (typeof body.accept !== 'boolean') return fail('"accept" must be true or false.', 400);
    const out = await respondToGroup(campaign, viewer, token, groupId, body.accept);
    await flushData();
    return json(out);
  } catch (err) {
    return failFrom(err);
  }
}
