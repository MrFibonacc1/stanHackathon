// POST /api/invites (body: NewInvite) -> Invite. 201 when created, 200 when the open invite already existed.
// Without `target` it returns the member's reusable general link (one per member).
import { INVITE_LIMITS, createInvite } from '@/lib/invites';
import { fail, failFrom, json, readBodyCapped } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

export async function POST(request: Request) {
  await syncData();
  try {
    const text = await readBodyCapped(request, INVITE_LIMITS.maxBodyBytes);
    if (text === null) return fail('That request is too large.', 413);
    let body: unknown;
    try { body = JSON.parse(text); } catch { return fail('Body must be valid JSON.', 400); }
    const { invite, created } = await createInvite(body);
    return json(invite, created ? 201 : 200);
  } catch (err) {
    return failFrom(err);
  }
}
