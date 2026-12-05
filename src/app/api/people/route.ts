// GET /api/people?viewer&search&fields&hub&limit&offset -> PeopleResult
import { connection, type NextRequest } from 'next/server';
import type { PeopleQuery, PeopleResult } from '@/lib/api-client';
import { getStore } from '@/lib/store';
import { failFrom, json, parseFields, parseId, parseInt10, parseText } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

export async function GET(request: NextRequest) {
  await syncData();
  await connection();
  try {
    const q = request.nextUrl.searchParams;
    const store = getStore();
    const viewerId = await store.resolveViewer(parseId(q.get('viewer')));
    if (!viewerId) return json<PeopleResult>({ people: [], total: 0 });
    const query: PeopleQuery = {
      limit: parseInt10(q.get('limit'), 20, 1, 200),
      offset: parseInt10(q.get('offset'), 0, 0, 1_000_000),
    };
    const search = parseText(q.get('search'));
    const fields = parseFields(q.get('fields'));
    const hubId = parseId(q.get('hub'));
    if (search) query.search = search;
    if (fields) query.fields = fields;
    if (hubId) query.hubId = hubId;
    const result: PeopleResult = await store.listPeople(viewerId, query);
    return json(result);
  } catch (err) {
    return failFrom(err);
  }
}
