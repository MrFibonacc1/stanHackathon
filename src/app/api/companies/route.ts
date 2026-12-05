// GET /api/companies?viewer&search&limit -> CompanySummary[]
import { connection, type NextRequest } from 'next/server';
import type { CompanySummary } from '@/lib/api-client';
import { getStore } from '@/lib/store';
import { fail, failFrom, json, parseId, parseInt10, parseText } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

export async function GET(request: NextRequest) {
  await syncData();
  await connection();
  try {
    const q = request.nextUrl.searchParams;
    const store = getStore();
    const viewerId = await store.resolveViewer(parseId(q.get('viewer')));
    if (!viewerId) return fail('No webs have been uploaded yet.', 404);
    const list: CompanySummary[] = await store.companies(viewerId, parseText(q.get('search')), parseInt10(q.get('limit'), 12, 1, 50));
    return json(list);
  } catch (err) {
    return failFrom(err);
  }
}
