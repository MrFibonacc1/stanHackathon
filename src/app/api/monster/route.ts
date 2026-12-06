// GET  /api/monster?person                          -> { look: MonsterLook | null }  (public)
// POST /api/monster ({ viewer, token?, look })       -> { look }  (members; accessories checked against their level)
import { connection } from 'next/server';
import { flushData, syncData } from '@/lib/data/files';
import { monsterOf, saveMonster } from '@/lib/monster';
import { fail, failFrom, json, readBodyCapped } from '@/lib/store/http';

export async function GET(request: Request) {
  await connection();
  await syncData();
  try {
    return json(await monsterOf(new URL(request.url).searchParams.get('person')));
  } catch (err) {
    return failFrom(err);
  }
}

export async function POST(request: Request) {
  await syncData();
  try {
    const text = await readBodyCapped(request, 4_000);
    if (text === null) return fail('Request is too large.', 413);
    let body: Record<string, unknown>;
    try { body = JSON.parse(text || '{}') ?? {}; } catch { return fail('Body must be valid JSON.', 400); }
    if (typeof body !== 'object' || Array.isArray(body)) return fail('Send a JSON object.', 400);
    const token = typeof body.token === 'string' ? body.token.slice(0, 200) : request.headers.get('x-weft-token') ?? undefined;
    const out = await saveMonster(body.viewer, token, body.look);
    await flushData();
    return json(out);
  } catch (err) {
    return failFrom(err);
  }
}
