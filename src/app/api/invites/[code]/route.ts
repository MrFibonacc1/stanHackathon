// GET /api/invites/[code] -> PublicInvite (names and terms only)
// POST { inviter, inviterToken, via } -> Invite: the inviter sent the link (linkedin, text, email, share, copy)
import { connection } from 'next/server';
import { INVITE_LIMITS, markInviteSent, publicInvite } from '@/lib/invites';
import { fail, failFrom, json, readBodyCapped } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

export async function GET(_request: Request, ctx: { params: Promise<{ code: string }> }) {
  await syncData();
  await connection();
  try {
    const { code } = await ctx.params;
    const invite = await publicInvite(code);
    if (!invite) return fail('That invite link is not valid.', 404);
    return json(invite);
  } catch (err) {
    return failFrom(err);
  }
}

export async function POST(request: Request, ctx: { params: Promise<{ code: string }> }) {
  await syncData();
  try {
    const { code } = await ctx.params;
    const text = await readBodyCapped(request, INVITE_LIMITS.maxBodyBytes);
    if (text === null) return fail('That request is too large.', 413);
    let body: unknown;
    try { body = JSON.parse(text || '{}'); } catch { return fail('Body must be valid JSON.', 400); }
    return json(await markInviteSent(code, body));
  } catch (err) {
    return failFrom(err);
  }
}
