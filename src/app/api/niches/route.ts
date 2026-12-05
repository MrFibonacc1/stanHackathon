// GET /api/niches?viewer -> NicheCloseness[]
import { connection, type NextRequest } from 'next/server';
import type { NicheCloseness } from '@/lib/api-client';
import { getStore } from '@/lib/store';
import { failFrom, json, parseId } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

export async function GET(request: NextRequest) {
  await syncData();
  await connection();
  try {
    const store = getStore();
    const viewerId = await store.resolveViewer(parseId(request.nextUrl.searchParams.get('viewer')));
    if (!viewerId) return json<NicheCloseness[]>([]);
    const niches: NicheCloseness[] = await store.niches(viewerId);
    return json(niches);
  } catch (err) {
    return failFrom(err);
  }
}
