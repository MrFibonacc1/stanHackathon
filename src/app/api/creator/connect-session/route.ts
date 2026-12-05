// POST /api/creator/connect-session { uploader, token, platform } -> { connectSessionToken } for the Nango frontend SDK.
// 503 when Nango is not configured.
import { connection } from 'next/server';
import { createConnectSession } from '@/lib/creator';
import { fail, failFrom, json, readBodyCapped } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

export async function POST(request: Request) {
  await syncData();
  await connection();
  try {
    const text = await readBodyCapped(request, 4_000);
    if (text === null) return fail('That request is too large.', 413);
    let body: unknown;
    try { body = JSON.parse(text); } catch { return fail('Body must be valid JSON.', 400); }
    return json(await createConnectSession(body));
  } catch (err) {
    return failFrom(err);
  }
}
