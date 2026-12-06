// POST /api/campaigns/[id]/team/join ({ viewer, token?, teamId?, mode?: 'solo' | 'team' }) -> CampaignTeam
// Members prove it with their delete token; seed personas may join without one (demo). No money moves.
import { getCampaign } from '@/lib/campaigns/store';
import { fail, failFrom, json, parseId, readBodyCapped } from '@/lib/store/http';
import { joinTeam } from '@/lib/teams';
import { syncData } from '@/lib/data/files';

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  await syncData();
  try {
    const { id } = await ctx.params;
    const campaign = await getCampaign(id);
    if (!campaign) return fail('That campaign does not exist.', 404);
    const text = await readBodyCapped(request, 4_000);
    if (text === null) return fail('Request is too large.', 413);
    let body: { viewer?: unknown; token?: unknown; teamId?: unknown; mode?: unknown };
    try { body = JSON.parse(text || '{}') ?? {}; } catch { return fail('Body must be valid JSON.', 400); }
    if (typeof body !== 'object' || Array.isArray(body)) return fail('Send a JSON object.', 400);
    const viewer = typeof body.viewer === 'string' ? parseId(body.viewer) : undefined;
    if (!viewer) return fail('Missing "viewer".', 400);
    const teamId = typeof body.teamId === 'string' && /^team-[a-f0-9]{1,40}$/.test(body.teamId) ? body.teamId : undefined;
    if (body.teamId !== undefined && body.teamId !== null && !teamId) return fail('That team id is not valid.', 400);
    const token = typeof body.token === 'string' ? body.token.slice(0, 200) : undefined;
    if (body.mode !== undefined && body.mode !== null && body.mode !== 'solo' && body.mode !== 'team') return fail('"mode" must be "solo" or "team".', 400);
    const mode = body.mode === 'solo' || body.mode === 'team' ? body.mode : undefined;
    return json(await joinTeam(campaign, viewer, token, { ...(teamId ? { teamId } : {}), ...(mode ? { mode } : {}) }));
  } catch (err) {
    return failFrom(err);
  }
}
