// GET /api/vouches?person -> { about, given } (public)
// POST /api/vouches { viewer, token?, about, note? } -> Vouch (only for direct connections)
// DELETE /api/vouches { viewer, token?, about } -> { removed }
import { connection } from 'next/server';
import { removeVouch, vouchesFor, vouchFor } from '@/lib/intros';
import { syncData } from '@/lib/data/files';
import { fail, failFrom, json, readBodyCapped } from '@/lib/store/http';

async function body(request: Request): Promise<unknown | Response> {
  const text = await readBodyCapped(request, 4_000);
  if (text === null) return fail('Request is too large.', 413);
  try { return JSON.parse(text || '{}'); } catch { return fail('Body must be valid JSON.'); }
}

export async function GET(request: Request) {
  await connection();
  await syncData();
  try {
    return json(await vouchesFor(new URL(request.url).searchParams.get('person')));
  } catch (err) {
    return failFrom(err);
  }
}

export async function POST(request: Request) {
  await syncData();
  try {
    const b = await body(request);
    if (b instanceof Response) return b;
    return json(await vouchFor(b), 201);
  } catch (err) {
    return failFrom(err);
  }
}

export async function DELETE(request: Request) {
  await syncData();
  try {
    const b = await body(request);
    if (b instanceof Response) return b;
    return json(await removeVouch(b));
  } catch (err) {
    return failFrom(err);
  }
}
