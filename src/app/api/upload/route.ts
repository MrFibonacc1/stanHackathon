// POST /api/upload (body: ParsedUpload; x-weft-token: current delete token when replacing your own upload) -> UploadResult
import type { UploadResult } from '@/lib/api-client';
import { completeInviteOnJoin, isExistingMember } from '@/lib/invites';
import { MAX_BODY_BYTES, getStore, sanitizeUpload } from '@/lib/store';
import { fail, failFrom, json, readBodyCapped } from '@/lib/store/http';
import { flushData, syncData } from '@/lib/data/files';

export async function POST(request: Request) {
  await syncData();
  try {
    const text = await readBodyCapped(request, MAX_BODY_BYTES);
    if (text === null) return fail('That upload is too large (limit 8 MB).', 413);
    let body: unknown;
    try { body = JSON.parse(text); } catch { return fail('Body must be valid JSON.', 400); }
    const { inviteCode, ...clean } = sanitizeUpload(body);
    let wasMember = true;
    try { wasMember = isExistingMember(clean.uploader); } catch { /* never block an upload on invites */ }
    const result: UploadResult = await getStore().saveUpload(clean, request.headers.get('x-weft-token'));
    // Never fails the upload: a bad or mismatched code simply credits nothing.
    const invite = await completeInviteOnJoin(clean, inviteCode, result.uploaderId, wasMember);
    // Make the upload visible to every server instance before the browser links it to the account.
    await flushData();
    return json<UploadResult>(invite ? { ...result, invite } : result, 201);
  } catch (err) {
    return failFrom(err);
  }
}
