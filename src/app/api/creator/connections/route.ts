// GET /api/creator/connections?uploader&token -> CreatorConnections (403 without a valid token; seed personas need none).
// Without NANGO_SECRET_KEY: available false, every platform explains why, and pasting posts still works.
import { connection, type NextRequest } from 'next/server';
import { getConnections } from '@/lib/creator';
import { failFrom, json } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

export async function GET(request: NextRequest) {
  await syncData();
  await connection();
  try {
    const q = request.nextUrl.searchParams;
    return json(await getConnections(q.get('uploader'), q.get('token')));
  } catch (err) {
    return failFrom(err);
  }
}
