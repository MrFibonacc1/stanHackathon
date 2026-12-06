// GET  /api/vouches/requests?viewer -> { incoming: ReviewRequest[] } (what the viewer was asked to review)
// POST /api/vouches/requests { viewer, token?, introducer, about } -> ReviewRequest
import { connection } from 'next/server';
import { requestReview, reviewRequestsFor } from '@/lib/circle';
import { flushData, syncData } from '@/lib/data/files';
import { fail, failFrom, json, readBodyCapped } from '@/lib/store/http';

export async function GET(request: Request) {
  await connection();
  await syncData();
  try {
    return json(await reviewRequestsFor(new URL(request.url).searchParams.get('viewer')));
  } catch (err) {
    return failFrom(err);
  }
}

export async function POST(request: Request) {
  await syncData();
  try {
    const text = await readBodyCapped(request, 4_000);
    if (text === null) return fail('Request is too large.', 413);
    let b: unknown;
    try { b = JSON.parse(text || '{}'); } catch { return fail('Body must be valid JSON.'); }
    const out = await requestReview(b);
    await flushData();
    return json(out, 201);
  } catch (err) {
    return failFrom(err);
  }
}
