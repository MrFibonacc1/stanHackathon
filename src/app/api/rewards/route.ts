// GET /api/rewards?uploader -> RewardsSummary (403 without a valid token; seed personas need none).
// The member's delete token comes in the x-weft-token header so it stays out of URLs and request logs;
// ?token= is still read for older clients.
import { connection, type NextRequest } from 'next/server';
import { rewardsSummary } from '@/lib/invites';
import { fail, failFrom, json, parseId } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

export async function GET(request: NextRequest) {
  await syncData();
  await connection();
  try {
    const q = request.nextUrl.searchParams;
    const uploader = parseId(q.get('uploader'));
    if (!uploader) return fail('Missing "uploader".', 400);
    const token = request.headers.get('x-weft-token')?.trim() || q.get('token')?.trim();
    return json(await rewardsSummary(uploader, token));
  } catch (err) {
    return failFrom(err);
  }
}
