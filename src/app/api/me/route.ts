// DELETE /api/me?uploader&token -> { ok: boolean }
import type { NextRequest } from 'next/server';
import { getStore } from '@/lib/store';
import { fail, failFrom, json, parseId } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

export async function DELETE(request: NextRequest) {
  await syncData();
  try {
    const q = request.nextUrl.searchParams;
    const uploader = parseId(q.get('uploader'));
    const token = q.get('token')?.trim();
    if (!uploader || !token) return fail('Missing "uploader" or "token".', 400);
    const ok = await getStore().deleteUpload(uploader, token);
    if (!ok) return fail('Could not delete: unknown uploader, wrong token, or a demo persona.', 403);
    return json({ ok: true });
  } catch (err) {
    return failFrom(err);
  }
}
