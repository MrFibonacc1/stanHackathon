// POST /api/creator/analyze { uploader, token, platforms?, posts?, bio? } -> NicheProfile.
// Reads connected accounts through Nango and/or the pasted posts, tags them and saves the profile.
import { connection } from 'next/server';
import { CREATOR_LIMITS, analyzeNiche } from '@/lib/creator';
import { fail, failFrom, json, readBodyCapped } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

export async function POST(request: Request) {
  await syncData();
  await connection();
  try {
    const text = await readBodyCapped(request, CREATOR_LIMITS.maxBodyBytes);
    if (text === null) return fail('That request is too large.', 413);
    let body: unknown;
    try { body = JSON.parse(text); } catch { return fail('Body must be valid JSON.', 400); }
    return json(await analyzeNiche(body));
  } catch (err) {
    return failFrom(err);
  }
}
