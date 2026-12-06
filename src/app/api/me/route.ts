// GET /api/me?uploader (token in x-weft-token) -> { canSwitchViewer: boolean }: only the site owner may "view the web as" others.
// DELETE /api/me?uploader (token in x-weft-token; ?token= still accepted) -> { ok: boolean }
import type { NextRequest } from 'next/server';
import { checkMember, getStore } from '@/lib/store';
import { fail, failFrom, json, parseId } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';
import { forgetPerson } from '@/lib/intros';
import { forgetCirclePerson } from '@/lib/circle';

/** Accounts allowed to switch who the web is shown for. Override with VIEW_AS_OWNERS (comma separated ids). */
function viewAsOwners(): Set<string> {
  const raw = process.env.VIEW_AS_OWNERS?.trim() || 'li:huzaifa--rehan';
  return new Set(raw.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
}

export async function GET(request: NextRequest) {
  await syncData();
  try {
    const uploader = parseId(request.nextUrl.searchParams.get('uploader'));
    const token = request.headers.get('x-weft-token')?.trim() || null;
    if (!uploader || !token || !viewAsOwners().has(uploader.toLowerCase())) return json({ canSwitchViewer: false });
    const m = checkMember(uploader, token);
    return json({ canSwitchViewer: !!m && !m.isSeed && m.tokenOk });
  } catch (err) {
    return failFrom(err);
  }
}

export async function DELETE(request: NextRequest) {
  await syncData();
  try {
    const q = request.nextUrl.searchParams;
    const uploader = parseId(q.get('uploader'));
    const token = (request.headers.get('x-weft-token') ?? q.get('token'))?.trim();
    if (!uploader || !token) return fail('Missing "uploader" or "token".', 400);
    const ok = await getStore().deleteUpload(uploader, token);
    if (!ok) return fail('Could not delete: unknown uploader, wrong token, or a demo persona.', 403);
    await forgetPerson(uploader).catch(() => undefined);
    await forgetCirclePerson(uploader).catch(() => undefined);
    return json({ ok: true });
  } catch (err) {
    return failFrom(err);
  }
}
