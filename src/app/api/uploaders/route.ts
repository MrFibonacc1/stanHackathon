// GET /api/uploaders -> UploaderSummary[]
import { connection } from 'next/server';
import type { UploaderSummary } from '@/lib/api-client';
import { getStore } from '@/lib/store';
import { failFrom, json } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

export async function GET() {
  await syncData();
  await connection(); // always computed per request, never prerendered
  try {
    const uploaders: UploaderSummary[] = await getStore().listUploaders();
    return json(uploaders);
  } catch (err) {
    return failFrom(err);
  }
}
