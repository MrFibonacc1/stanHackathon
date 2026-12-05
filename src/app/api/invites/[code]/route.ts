// GET /api/invites/[code] -> PublicInvite (names and terms only)
import { connection } from 'next/server';
import { publicInvite } from '@/lib/invites';
import { fail, failFrom, json } from '@/lib/store/http';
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
