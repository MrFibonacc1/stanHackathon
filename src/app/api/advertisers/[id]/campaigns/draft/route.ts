// POST /api/advertisers/[id]/campaigns/draft { text } (brand token) -> CampaignDraft: fills the new-campaign form
// from a pasted answer about the product. Claude when configured, keywords otherwise. Saves nothing.
import type { NextRequest } from 'next/server';
import { advertiserFor } from '@/lib/advertisers/http';
import { draftCampaign } from '@/lib/advertisers/draft';
import { fail, failFrom, json, readBodyCapped } from '@/lib/store/http';

export const maxDuration = 60;

export async function POST(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const text = await readBodyCapped(request, 64_000);
    if (text === null) return fail('That is too long.', 413);
    let body: unknown;
    try { body = JSON.parse(text || '{}'); } catch { return fail('Body must be valid JSON.'); }
    await advertiserFor(request, ctx, body);
    return json(await draftCampaign(body));
  } catch (err) {
    return failFrom(err);
  }
}
