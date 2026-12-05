// POST /api/campaigns/[id]/complete { advertiserId, token?, creator, completed, onTime?, views?, likes?, comments? }
// -> CampaignOutcome. Only the campaign's brand may record (token-checked; the demo seed brand needs none).
import { CREDIT_LIMITS, recordOutcome } from '@/lib/credit';
import { fail, failFrom, json, readBodyCapped } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  await syncData();
  try {
    const { id } = await ctx.params;
    const text = await readBodyCapped(request, CREDIT_LIMITS.maxBodyBytes);
    if (text === null) return fail('That request is too large.', 413);
    let body: unknown;
    try { body = JSON.parse(text); } catch { return fail('Body must be valid JSON.', 400); }
    return json(await recordOutcome(id, body), 201);
  } catch (err) {
    return failFrom(err);
  }
}
