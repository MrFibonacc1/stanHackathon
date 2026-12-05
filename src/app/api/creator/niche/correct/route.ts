// POST /api/creator/niche/correct { uploader, token, correction } -> NicheProfile.
// A per-post fix re-aggregates; a `main` override sets the main niche. Corrections are kept and steer future tagging.
import { connection } from 'next/server';
import { correctNiche } from '@/lib/creator';
import { fail, failFrom, json, readBodyCapped } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

export async function POST(request: Request) {
  await syncData();
  await connection();
  try {
    const text = await readBodyCapped(request, 8_000);
    if (text === null) return fail('That request is too large.', 413);
    let body: unknown;
    try { body = JSON.parse(text); } catch { return fail('Body must be valid JSON.', 400); }
    return json(correctNiche(body));
  } catch (err) {
    return failFrom(err);
  }
}
