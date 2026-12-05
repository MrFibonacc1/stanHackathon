// GET /api/ai -> AiStatus (whether AI drafts and the AI coach are available on this server)
import { connection } from 'next/server';
import { aiEnabled } from '@/lib/ai';
import type { AiStatus } from '@/lib/api-client';
import { json } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

export async function GET() {
  await syncData();
  await connection();
  const status: AiStatus = { enabled: aiEnabled() };
  return json(status);
}
