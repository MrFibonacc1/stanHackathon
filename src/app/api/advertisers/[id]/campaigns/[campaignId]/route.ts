// PATCH /api/advertisers/[id]/campaigns/[campaignId] { coverUrl: string | null, coverSource? } -> Campaign (brand token)
import type { NextRequest } from 'next/server';
import { advertiserFor, jsonBody } from '@/lib/advertisers/http';
import { getCampaign, setCampaignCover } from '@/lib/campaigns/store';
import { syncData } from '@/lib/data/files';
import { fail, failFrom, json } from '@/lib/store/http';

export async function PATCH(request: NextRequest, ctx: { params: Promise<{ id: string; campaignId: string }> }) {
  await syncData();
  try {
    const parsed = await jsonBody(request);
    if ('error' in parsed) return parsed.error;
    const advertiser = await advertiserFor(request, ctx, parsed.body);
    const { campaignId } = await ctx.params;
    const c = await getCampaign(campaignId);
    if (!c || c.advertiserId !== advertiser.id) return fail('That campaign does not belong to this brand.', 404);
    if (c.isSeed) return fail('Demo campaigns cannot be changed.', 403);
    const b = parsed.body as { coverUrl?: unknown; coverSource?: unknown };
    if (b.coverUrl !== null && typeof b.coverUrl !== 'string') return fail('Send "coverUrl" (a URL from /api/covers) or null to remove it.');
    return json(await setCampaignCover(c.id, { coverUrl: b.coverUrl as string | null, coverSource: b.coverSource === 'ai' ? 'ai' : 'upload' }));
  } catch (err) {
    return failFrom(err);
  }
}
