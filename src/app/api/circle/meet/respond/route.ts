// POST /api/circle/meet/respond { viewer, token?, id, accept } -> MeetList (accept = friends on Stan)
import { respondMeet } from '@/lib/circle';
import { flushData, syncData } from '@/lib/data/files';
import { fail, failFrom, json, readBodyCapped } from '@/lib/store/http';

export async function POST(request: Request) {
  await syncData();
  try {
    const text = await readBodyCapped(request, 4_000);
    if (text === null) return fail('Request is too large.', 413);
    let b: unknown;
    try { b = JSON.parse(text || '{}'); } catch { return fail('Body must be valid JSON.'); }
    const out = await respondMeet(b);
    await flushData();
    return json(out);
  } catch (err) {
    return failFrom(err);
  }
}
