// GET    /api/circle/meet?viewer (x-weft-token)        -> MeetList
// POST   /api/circle/meet { viewer, token?, target, note? } -> MeetList (asks the person)
// DELETE /api/circle/meet { viewer, token?, target }   -> MeetList
import { connection } from 'next/server';
import { meetList, removeMeet, wantToMeet } from '@/lib/circle';
import { flushData, syncData } from '@/lib/data/files';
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
    return json(await meetList(new URL(request.url).searchParams.get('viewer'), request.headers.get('x-weft-token')));
  } catch (err) {
    return failFrom(err);
  }
}

export async function POST(request: Request) {
  await syncData();
  try {
    const b = await body(request);
    if (b instanceof Response) return b;
    const out = await wantToMeet(b);
    await flushData();
    return json(out, 201);
  } catch (err) {
    return failFrom(err);
  }
}

export async function DELETE(request: Request) {
  await syncData();
  try {
    const b = await body(request);
    if (b instanceof Response) return b;
    const out = await removeMeet(b);
    await flushData();
    return json(out);
  } catch (err) {
    return failFrom(err);
  }
}
