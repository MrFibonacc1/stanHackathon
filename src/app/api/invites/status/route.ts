// GET /api/invites/status?inviter=&target= (token in x-weft-token) -> InviteTargetStatus:
// is the person already a member, not invited yet, waiting on your invite, joined or expired; and where to reach them.
import { connection } from 'next/server';
import { inviteStatusFor } from '@/lib/invites';
import { syncData } from '@/lib/data/files';
import { fail, failFrom, json } from '@/lib/store/http';

export async function GET(request: Request) {
  await connection();
  await syncData();
  try {
    const q = new URL(request.url).searchParams;
    const inviter = q.get('inviter')?.trim().toLowerCase();
    const target = q.get('target')?.trim().toLowerCase();
    if (!inviter || !target || inviter.length > 300 || target.length > 300) return fail('Give "inviter" and "target".');
    return json(await inviteStatusFor(inviter, request.headers.get('x-weft-token')?.trim(), target));
  } catch (err) {
    return failFrom(err);
  }
}
