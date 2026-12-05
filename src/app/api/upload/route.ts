// POST /api/upload (body: ParsedUpload) -> UploadResult
import type { UploadResult } from '@/lib/api-client';
import { MAX_BODY_BYTES, getStore, sanitizeUpload } from '@/lib/store';
import { fail, failFrom, json, readBodyCapped } from '@/lib/store/http';

export async function POST(request: Request) {
  try {
    const text = await readBodyCapped(request, MAX_BODY_BYTES);
    if (text === null) return fail('That upload is too large (limit 8 MB).', 413);
    let body: unknown;
    try { body = JSON.parse(text); } catch { return fail('Body must be valid JSON.', 400); }
    const clean = sanitizeUpload(body);
    const result: UploadResult = await getStore().saveUpload(clean);
    return json(result, 201);
  } catch (err) {
    return failFrom(err);
  }
}
