// GET /api/rewards?uploader&token -> RewardsSummary (403 without a valid token; seed personas need none)
import { connection, type NextRequest } from 'next/server';
import { rewardsSummary } from '@/lib/invites';
import { fail, failFrom, json, parseId } from '@/lib/store/http';

export async function GET(request: NextRequest) {
  await connection();
  try {
    const q = request.nextUrl.searchParams;
    const uploader = parseId(q.get('uploader'));
    if (!uploader) return fail('Missing "uploader".', 400);
    return json(await rewardsSummary(uploader, q.get('token')?.trim()));
  } catch (err) {
    return failFrom(err);
  }
}
