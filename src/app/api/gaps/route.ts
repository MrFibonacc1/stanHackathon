// GET /api/gaps?viewer -> GapAnalysis
import { connection, type NextRequest } from 'next/server';
import type { GapAnalysis } from '@/lib/api-client';
import { getStore } from '@/lib/store';
import { fail, failFrom, json, parseId } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

export async function GET(request: NextRequest) {
  await syncData();
  await connection();
  try {
    const store = getStore();
    const viewerId = await store.resolveViewer(parseId(request.nextUrl.searchParams.get('viewer')));
    if (!viewerId) return fail('No webs have been uploaded yet.', 404);
    const gaps: GapAnalysis = await store.gaps(viewerId);
    return json(gaps);
  } catch (err) {
    return failFrom(err);
  }
}
