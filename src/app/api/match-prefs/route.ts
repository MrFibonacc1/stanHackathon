// GET  /api/match-prefs?viewer                    -> { prefs, options }
// POST /api/match-prefs ({ viewer, token?, prefs }) -> { prefs, options }
// Who a member would rather be matched with. Read by every matcher (growth partners, team auto-pick, group
// "Find match", People to meet).
import { connection } from 'next/server';
import { flushData, syncData } from '@/lib/data/files';
import { matchPrefsFor, saveMatchPrefs } from '@/lib/prefs/api';
import { fail, failFrom, json, readBodyCapped } from '@/lib/store/http';

export async function GET(request: Request) {
  await connection();
  await syncData();
  try {
    return json(await matchPrefsFor(new URL(request.url).searchParams.get('viewer')));
  } catch (err) {
    return failFrom(err);
  }
}

export async function POST(request: Request) {
  await syncData();
  try {
    const text = await readBodyCapped(request, 8_000);
    if (text === null) return fail('Request is too large.', 413);
    let body: Record<string, unknown>;
    try { body = JSON.parse(text || '{}') ?? {}; } catch { return fail('Body must be valid JSON.', 400); }
    if (typeof body !== 'object' || Array.isArray(body)) return fail('Send a JSON object.', 400);
    const token = typeof body.token === 'string' ? body.token.slice(0, 200) : request.headers.get('x-weft-token') ?? undefined;
    const out = await saveMatchPrefs(body.viewer, token, body.prefs);
    await flushData();
    return json(out);
  } catch (err) {
    return failFrom(err);
  }
}
