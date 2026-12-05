// POST /api/campaigns/[id]/rate { from, token?, to, stars (1-5), note? (max 280) } -> Rating.
// Only participants (the campaign's brand, creators who joined a team for it) may rate each other,
// once per pair per campaign, never themselves.
import { CREDIT_LIMITS, recordRating } from '@/lib/credit';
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
    return json(await recordRating(id, body), 201);
  } catch (err) {
    return failFrom(err);
  }
}
