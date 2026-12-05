// GET /api/viral/status -> ViralStatus (no secrets: only whether each platform is configured)
import { connection } from 'next/server';
import type { ViralStatus } from '@/lib/api-client';
import { failFrom, json } from '@/lib/store/http';
import { getStatus } from '@/lib/viral/feed';
import { getViralStore } from '@/lib/viral/store';

export async function GET() {
  await connection();
  try {
    const status: ViralStatus = await getStatus(getViralStore());
    return json(status);
  } catch (err) {
    return failFrom(err);
  }
}
