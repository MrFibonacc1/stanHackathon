// GET /api/intros?viewer (token in x-weft-token) -> IntroInbox
// POST /api/intros { viewer, token?, target, introducer?, note? } -> IntroRequest
// Members prove it with their delete token; seed personas may act without one (demo). No money moves.
import { connection } from 'next/server';
import { introInbox, requestIntro } from '@/lib/intros';
import { syncData } from '@/lib/data/files';
import { fail, failFrom, json, readBodyCapped } from '@/lib/store/http';

export async function GET(request: Request) {
  await connection();
  await syncData();
  try {
    const url = new URL(request.url);
    return json(await introInbox(url.searchParams.get('viewer'), request.headers.get('x-weft-token')));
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
    return json(await requestIntro(body), 201);
  } catch (err) {
    return failFrom(err);
  }
}
