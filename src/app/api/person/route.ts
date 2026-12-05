// GET /api/person?viewer&target&web -> PersonDetail
import { connection, type NextRequest } from 'next/server';
import type { PersonDetail } from '@/lib/api-client';
import { getStore } from '@/lib/store';
import { fail, failFrom, json, parseId, parseWeb } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

export async function GET(request: NextRequest) {
  await syncData();
  await connection();
  try {
    const q = request.nextUrl.searchParams;
    const web = parseWeb(q.get('web'));
    if (!web) return fail('Unknown web.', 400);
    const target = parseId(q.get('target'));
    if (!target) return fail('Missing "target".', 400);
    const store = getStore();
    const viewerId = await store.resolveViewer(parseId(q.get('viewer')));
    if (!viewerId) return fail('No webs have been uploaded yet.', 404);
    const detail: PersonDetail | null = await store.getPersonDetail(viewerId, target, web);
    if (!detail) return fail('That person is not in the web.', 404);
    return json(detail);
  } catch (err) {
    return failFrom(err);
  }
}
