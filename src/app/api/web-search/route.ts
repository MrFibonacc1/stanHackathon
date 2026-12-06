// POST /api/web-search ({ viewer, q, token?, limit? }) -> WebSearchResult
// A question in plain words becomes people in the viewer's web who fit (members or not) and a web of them.
// Members only (seed personas may ask without a token): each question can use the AI key.
import { syncData } from '@/lib/data/files';
import { checkMember } from '@/lib/store';
import { fail, failFrom, json, parseId, readBodyCapped } from '@/lib/store/http';
import { webSearch } from '@/lib/websearch';

export async function POST(request: Request) {
  await syncData();
  try {
    const text = await readBodyCapped(request, 4_000);
    if (text === null) return fail('Request is too large.', 413);
    let body: Record<string, unknown>;
    try { body = JSON.parse(text || '{}') ?? {}; } catch { return fail('Body must be valid JSON.', 400); }
    if (typeof body !== 'object' || Array.isArray(body)) return fail('Send a JSON object.', 400);
    const viewer = typeof body.viewer === 'string' ? parseId(body.viewer) : undefined;
    if (!viewer) return fail('Missing "viewer".', 400);
    const token = typeof body.token === 'string' ? body.token.slice(0, 200) : request.headers.get('x-weft-token');
    const member = checkMember(viewer, token ?? null);
    if (!member || (!member.isSeed && !member.tokenOk)) return fail('Only members can search their web. Check your token.', 403);
    return json(await webSearch(member.id, body.q, body.limit));
  } catch (err) {
    return failFrom(err);
  }
}
