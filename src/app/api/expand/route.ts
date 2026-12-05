// GET /api/expand?viewer&node&web&offset&limit -> GraphData
import { connection, type NextRequest } from 'next/server';
import { getStore } from '@/lib/store';
import { fail, failFrom, json, parseId, parseInt10, parseWeb } from '@/lib/store/http';
import type { GraphData } from '@/lib/types';
import { syncData } from '@/lib/data/files';

export async function GET(request: NextRequest) {
  await syncData();
  await connection();
  try {
    const q = request.nextUrl.searchParams;
    const web = parseWeb(q.get('web'));
    if (!web) return fail('Unknown web.', 400);
    const node = parseId(q.get('node'));
    if (!node) return fail('Missing "node".', 400);
    const store = getStore();
    const viewerId = await store.resolveViewer(parseId(q.get('viewer')));
    if (!viewerId) return fail('No webs have been uploaded yet.', 404);
    const data: GraphData = await store.expand(
      viewerId, node, web, parseInt10(q.get('offset'), 0, 0, 1_000_000), parseInt10(q.get('limit'), 200, 1, 500),
    );
    return json(data);
  } catch (err) {
    return failFrom(err);
  }
}
