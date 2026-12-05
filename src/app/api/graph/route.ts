// GET /api/graph?viewer&web&maxHops&focus&fields&hub&search&budget -> GraphData
import { connection, type NextRequest } from 'next/server';
import { getStore } from '@/lib/store';
import { fail, failFrom, json, parseFields, parseId, parseInt10, parseText, parseWeb } from '@/lib/store/http';
import type { FilterState, GraphData } from '@/lib/types';

export async function GET(request: NextRequest) {
  await connection();
  try {
    const q = request.nextUrl.searchParams;
    const web = parseWeb(q.get('web'));
    if (!web) return fail('Unknown web.', 400);
    const store = getStore();
    // Missing or unknown viewer falls back to the first seed uploader.
    const viewerId = await store.resolveViewer(parseId(q.get('viewer')));
    if (!viewerId) return fail('No webs have been uploaded yet.', 404);
    const filters: FilterState = {
      web,
      maxHops: parseInt10(q.get('maxHops'), 2, 1, 3) as 1 | 2 | 3,
      nodeBudget: parseInt10(q.get('budget'), 1500, 50, 5000),
    };
    const fields = parseFields(q.get('fields'));
    const hubId = parseId(q.get('hub'));
    const search = parseText(q.get('search'));
    const focusId = parseId(q.get('focus'));
    if (fields) filters.fields = fields;
    if (hubId) filters.hubId = hubId;
    if (search) filters.search = search;
    if (focusId) filters.focusId = focusId;
    const data: GraphData = await store.getGraphFor(viewerId, filters);
    return json(data);
  } catch (err) {
    return failFrom(err);
  }
}
