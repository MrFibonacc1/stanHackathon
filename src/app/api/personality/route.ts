// GET /api/personality?person[&with] -> { profile } or { fit } (public: trait scores and archetype)
// POST /api/personality { viewer, token?, answers | bigFive | mbti } -> PersonalityProfile
import { connection } from 'next/server';
import { fitBetween, getProfile, saveProfile } from '@/lib/personality';
import { syncData } from '@/lib/data/files';
import { getStore } from '@/lib/store';
import { resolveId } from '@/lib/graph/traverse';
import { fail, failFrom, json, parseId, readBodyCapped } from '@/lib/store/http';

export async function GET(request: Request) {
  await connection();
  await syncData();
  try {
    const url = new URL(request.url);
    const idx = await getStore().getIndex();
    const person = resolveId(idx, parseId(url.searchParams.get('person')) ?? '');
    if (!person) return fail('That person is not in the web.', 404);
    const withRaw = url.searchParams.get('with');
    if (withRaw) {
      const other = resolveId(idx, parseId(withRaw) ?? '');
      if (!other) return fail('That person is not in the web.', 404);
      return json({ fit: fitBetween(getProfile(person) ?? undefined, getProfile(other) ?? undefined) });
    }
    return json({ profile: getProfile(person) });
  } catch (err) {
    return failFrom(err);
  }
}

export async function POST(request: Request) {
  await syncData();
  try {
    const text = await readBodyCapped(request, 4_000);
    if (text === null) return fail('Request is too large.', 413);
    let body: unknown;
    try { body = JSON.parse(text || '{}'); } catch { return fail('Body must be valid JSON.'); }
    return json(await saveProfile(body), 201);
  } catch (err) {
    return failFrom(err);
  }
}
