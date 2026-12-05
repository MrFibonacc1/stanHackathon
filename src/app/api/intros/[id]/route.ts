// POST /api/intros/[id] { viewer, token?, action: approve|decline|accept|withdraw, vouch?, note? } -> IntroRequest
import { respondIntro } from '@/lib/intros';
import { syncData } from '@/lib/data/files';
import { fail, failFrom, json, readBodyCapped } from '@/lib/store/http';

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  await syncData();
  try {
    const { id } = await ctx.params;
    if (!/^intro_[a-f0-9]{12}$/.test(id)) return fail('That intro request does not exist.', 404);
    const text = await readBodyCapped(request, 4_000);
    if (text === null) return fail('Request is too large.', 413);
    let body: unknown;
    try { body = JSON.parse(text || '{}'); } catch { return fail('Body must be valid JSON.'); }
    return json(await respondIntro(id, body));
  } catch (err) {
    return failFrom(err);
  }
}
