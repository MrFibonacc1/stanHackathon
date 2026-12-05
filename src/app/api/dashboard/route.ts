// GET /api/dashboard?viewer (member token in x-weft-token) -> CreatorDashboard
import { connection } from 'next/server';
import { creatorDashboard } from '@/lib/dashboard';
import { syncData } from '@/lib/data/files';
import { failFrom, json } from '@/lib/store/http';

export async function GET(request: Request) {
  await connection();
  await syncData();
  try {
    const url = new URL(request.url);
    return json(await creatorDashboard(url.searchParams.get('viewer'), request.headers.get('x-weft-token')));
  } catch (err) {
    return failFrom(err);
  }
}
