// GET /api/graph?viewer&web&maxHops&focus&fields&hub&search&budget&lens&lensLimit -> GraphData
import { connection, type NextRequest } from 'next/server';
import { getStore } from '@/lib/store';
import { fail, failFrom, json, parseFields, parseId, parseInt10, parseText, parseWeb } from '@/lib/store/http';
import { DEFAULT_LENS_LIMIT, MAX_LENS_LIMIT, getGraphFor, isLensId } from '@/lib/graph';
import type { FilterState, GraphData } from '@/lib/types';
import { syncData } from '@/lib/data/files';

export async function GET(request: NextRequest) {
  await syncData();
  await connection();
  try {
    const q = request.nextUrl.searchParams;
    const web = parseWeb(q.get('web'));
    if (!web) return fail('Unknown web.', 400);
    const lensRaw = q.get('lens');
    if (lensRaw && !isLensId(lensRaw)) return fail('Unknown lens.', 400);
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
    if (lensRaw && isLensId(lensRaw)) {
      filters.lens = lensRaw;
      filters.lensLimit = parseInt10(q.get('lensLimit'), DEFAULT_LENS_LIMIT, 1, MAX_LENS_LIMIT);
    }
    // Engine called on the index directly: the store instance outlives hot reloads and would keep stale engine code.
    const data: GraphData = getGraphFor(await store.getIndex(), viewerId, filters);
    return json(data);
  } catch (err) {
    return failFrom(err);
  }
}
