// GET /api/viral/videos/:id -> ViralVideoDetail (id is "<platform>:<platform_id>", case-sensitive)
import { connection, type NextRequest } from 'next/server';
import type { ViralVideoDetail } from '@/lib/api-client';
import { fail, failFrom, json } from '@/lib/store/http';
import { getVideoDetail } from '@/lib/viral/feed';
import { getViralStore } from '@/lib/viral/store';
import { syncData } from '@/lib/data/files';

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  await syncData();
  await connection();
  try {
    const { id: raw } = await params;
    let id: string;
    try { id = decodeURIComponent(raw).trim(); } catch { return fail('Bad video id.', 400); }
    if (!id || id.length > 300) return fail('Bad video id.', 400);
    const detail: ViralVideoDetail | null = await getVideoDetail(getViralStore(), id);
    if (!detail) return fail('That video is not tracked.', 404);
    return json(detail);
  } catch (err) {
    return failFrom(err);
  }
}
