// GET /api/campaigns/collabs?viewer&category&limit -> CategoryCollab[]
// People exactly one friend away who fit the category's field. Static segment, so it wins over /api/campaigns/[id].
import { connection, type NextRequest } from 'next/server';
import type { CategoryCollab } from '@/lib/api-client';
import { categoryCollabs } from '@/lib/campaigns/match';
import { categoryById } from '@/lib/campaigns/store';
import { getStore } from '@/lib/store';
import { fail, failFrom, json, parseId, parseInt10 } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

export async function GET(request: NextRequest) {
  await syncData();
  await connection();
  try {
    const params = request.nextUrl.searchParams;
    const category = categoryById(params.get('category')?.trim().toLowerCase());
    if (!category) return fail('Unknown category.', 400);
    const limit = parseInt10(params.get('limit'), 6, 1, 20);
    const store = getStore();
    const viewerId = await store.resolveViewer(parseId(params.get('viewer')));
    if (!viewerId) return json<CategoryCollab[]>([]);
    const index = await store.getIndex();
    return json(categoryCollabs(index, viewerId, category.id, limit));
  } catch (err) {
    return failFrom(err);
  }
}
