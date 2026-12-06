// POST /api/campaigns/[id]/group/request ({ viewer, token?, action: 'ask'|'cancel'|'accept'|'decline', requestId? | personId?, note? }) -> CampaignGroup
// Growth campaigns only: ask to join the owner's group; the leader accepts or declines. No money moves.
import { fail, failFrom, json, parseId, readBodyCapped } from '@/lib/store/http';
import { groupRequest } from '@/lib/teams/group';
import { groupCampaign, isGrowthId } from '@/lib/teams/group-campaign';
import { flushData, syncData } from '@/lib/data/files';

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  await syncData();
  try {
    const { id } = await ctx.params;
    if (!isGrowthId(id)) return fail('Only growth campaigns take join requests.', 409);
    const found = await groupCampaign(id);
    if (!found) return fail('That campaign does not exist.', 404);
    const text = await readBodyCapped(request, 4_000);
    if (text === null) return fail('Request is too large.', 413);
    let body: Record<string, unknown>;
    try { body = JSON.parse(text || '{}') ?? {}; } catch { return fail('Body must be valid JSON.', 400); }
    if (typeof body !== 'object' || Array.isArray(body)) return fail('Send a JSON object.', 400);
    const viewer = typeof body.viewer === 'string' ? parseId(body.viewer) : undefined;
    if (!viewer) return fail('Missing "viewer".', 400);
    const token = typeof body.token === 'string' ? body.token.slice(0, 200) : undefined;
    const person = typeof body.requestId === 'string' ? body.requestId.slice(0, 400) : typeof body.personId === 'string' ? parseId(body.personId) : undefined;
    const out = await groupRequest(found.campaign, viewer, token, body.action, person, { note: body.note });
    await flushData();
    return json(out);
  } catch (err) {
    return failFrom(err);
  }
}
