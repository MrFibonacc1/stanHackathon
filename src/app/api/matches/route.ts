// GET /api/matches?viewer&kind&reachable&limit&mode=local|online&members=1 -> PersonMatch[]
import { connection, type NextRequest } from 'next/server';
import type { PersonMatch } from '@/lib/api-client';
import { DEFAULT_MATCH_LIMIT, MAX_MATCH_LIMIT, isSharedKind } from '@/lib/graph';
import { getStore } from '@/lib/store';
import { fail, failFrom, json, parseId, parseInt10 } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';
import { matchesFor } from '@/lib/circle';

export async function GET(request: NextRequest) {
  await syncData();
  await connection();
  try {
    const q = request.nextUrl.searchParams;
    const rawKind = q.get('kind');
    if (rawKind !== null && rawKind !== '' && !isSharedKind(rawKind)) return fail('Unknown "kind".', 400);
    const rawReachable = q.get('reachable');
    const reachableOnly = rawReachable === '1' || rawReachable === 'true';
    const store = getStore();
    const viewerId = await store.resolveViewer(parseId(q.get('viewer')));
    if (!viewerId) return fail('No webs have been uploaded yet.', 404);
    const mode = q.get('mode');
    if (mode !== null && mode !== '' && mode !== 'local' && mode !== 'online') return fail('"mode" must be "local" or "online".', 400);
    const list: PersonMatch[] = await matchesFor(viewerId, {
      kind: isSharedKind(rawKind) ? rawKind : undefined,
      reachableOnly,
      limit: parseInt10(q.get('limit'), DEFAULT_MATCH_LIMIT, 1, MAX_MATCH_LIMIT),
      ...(mode === 'local' || mode === 'online' ? { mode } : {}),
      ...(q.get('members') === '1' || q.get('members') === 'true' ? { membersOnly: true } : {}),
    });
    return json(list);
  } catch (err) {
    return failFrom(err);
  }
}
