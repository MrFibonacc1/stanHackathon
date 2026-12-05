// POST /api/growth/[id]/ideas { viewer, partner, token? } -> GrowthMatch (that partner, with new ideas)
import { connection } from 'next/server';
import { GROWTH_LIMITS, regenerateGrowthIdeas } from '@/lib/growth';
import { fail, failFrom, json, readBodyCapped } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  await syncData();
  await connection();
  try {
    const { id } = await ctx.params;
    const text = await readBodyCapped(request, GROWTH_LIMITS.maxBodyBytes);
    if (text === null) return fail('That request is too large.', 413);
    let body: unknown;
    try { body = JSON.parse(text); } catch { return fail('Body must be valid JSON.', 400); }
    return json(await regenerateGrowthIdeas(id, body));
  } catch (err) {
    return failFrom(err);
  }
}
