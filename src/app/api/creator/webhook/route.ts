// POST /api/creator/webhook: Nango auth webhook. Signature-checked (X-Nango-Hmac-Sha256 with NANGO_WEBHOOK_SECRET);
// records which member connected which platform. 401 on a bad signature, 503 without Nango.
import { connection } from 'next/server';
import { handleWebhook } from '@/lib/creator';
import { fail, failFrom, json, readBodyCapped } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

export async function POST(request: Request) {
  await syncData();
  await connection();
  try {
    const text = await readBodyCapped(request, 64_000);
    if (text === null) return fail('That request is too large.', 413);
    const headers: Record<string, string> = {};
    request.headers.forEach((value, key) => { headers[key] = value; });
    return json(handleWebhook(text, headers));
  } catch (err) {
    return failFrom(err);
  }
}
