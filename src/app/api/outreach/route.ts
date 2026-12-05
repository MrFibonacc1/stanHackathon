// GET /api/outreach?viewer&limit -> OutreachTarget[]
import { connection, type NextRequest } from 'next/server';
import type { OutreachTarget } from '@/lib/api-client';
import { getStore } from '@/lib/store';
import { fail, failFrom, json, parseId, parseInt10 } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

export async function GET(request: NextRequest) {
  await syncData();
  await connection();
  try {
    const q = request.nextUrl.searchParams;
    const store = getStore();
    const viewerId = await store.resolveViewer(parseId(q.get('viewer')));
    if (!viewerId) return fail('No webs have been uploaded yet.', 404);
    const list: OutreachTarget[] = await store.outreach(viewerId, parseInt10(q.get('limit'), 12, 1, 50));
    return json(list);
  } catch (err) {
    return failFrom(err);
  }
}
