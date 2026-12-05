// POST /api/covers/generate { title, brief?, category?, brand?, style?, advertiserId | viewer, token? } -> { url, source: 'ai', prompt }
import { generateCover } from '@/lib/covers';
import { coverActor } from '@/lib/covers/auth';
import { syncData } from '@/lib/data/files';
import { fail, failFrom, json, readBodyCapped } from '@/lib/store/http';

export const maxDuration = 60;

export async function POST(request: Request) {
  await syncData();
  try {
    const text = await readBodyCapped(request, 8_000);
    if (text === null) return fail('Request is too large.', 413);
    let body: Record<string, unknown>;
    try { body = JSON.parse(text || '{}'); } catch { return fail('Body must be valid JSON.'); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return fail('Send a JSON object.');
    coverActor(body, request.headers.get('x-weft-token') ?? (typeof body.token === 'string' ? body.token : null));
    const { url, prompt } = await generateCover(body);
    return json({ url, source: 'ai', prompt }, 201);
  } catch (err) {
    return failFrom(err);
  }
}
