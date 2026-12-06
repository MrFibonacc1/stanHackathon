// POST /api/campaigns/[id]/ideas/pick { viewer, token?, mode, ideaId } -> CampaignIdeas (with picked)
import { getCampaign } from '@/lib/campaigns/store';
import { pickIdea } from '@/lib/campaigns/ideas';
import { checkMember } from '@/lib/store';
import { syncData } from '@/lib/data/files';
import { fail, failFrom, json, readBodyCapped } from '@/lib/store/http';

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  await syncData();
  try {
    const { id } = await ctx.params;
    const campaign = await getCampaign(id);
    if (!campaign) return fail('That campaign does not exist.', 404);
    const text = await readBodyCapped(request, 2_000);
    if (text === null) return fail('Request is too large.', 413);
    let b: { viewer?: unknown; token?: unknown; mode?: unknown; ideaId?: unknown };
    try { b = JSON.parse(text || '{}'); } catch { return fail('Body must be valid JSON.'); }
    if (typeof b.viewer !== 'string' || typeof b.ideaId !== 'string') return fail('Send viewer and ideaId.');
    const m = checkMember(b.viewer.trim().toLowerCase(), typeof b.token === 'string' ? b.token : null);
    if (!m) return fail('Only members can pick an idea.', 403);
    if (!m.isSeed && !m.tokenOk) return fail('That token does not match this member.', 403);
    const mode = b.mode === 'team' ? 'team' : 'solo';
    return json(pickIdea(campaign.id, m.id, mode, b.ideaId.slice(0, 40)));
  } catch (err) {
    return failFrom(err);
  }
}
