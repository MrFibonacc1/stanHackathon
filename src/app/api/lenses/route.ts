// GET /api/lenses?viewer -> LensInfo[] (counts are for the full web, so the UI can grey out empty lenses)
import { connection, type NextRequest } from 'next/server';
import { listLenses } from '@/lib/graph';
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
    // Reads the index directly: the store instance survives hot reloads, so a newly added method may be missing on it.
    return json(listLenses(await store.getIndex(), viewerId));
  } catch (err) {
    return failFrom(err);
  }
}
