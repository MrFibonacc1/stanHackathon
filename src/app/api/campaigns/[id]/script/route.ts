// POST /api/campaigns/[id]/script ({ viewer, partner }) -> CampaignScript
import type { CampaignScript } from '@/lib/api-client';
import { generateText } from '@/lib/ai';
import { matchCampaign } from '@/lib/campaigns/match';
import { generateScript } from '@/lib/campaigns/script';
import { getCampaign } from '@/lib/campaigns/store';
import { getPerson } from '@/lib/graph';
import { getStore } from '@/lib/store';
import { fail, failFrom, json, parseId, readBodyCapped } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  await syncData();
  try {
    const { id } = await ctx.params;
    const campaign = await getCampaign(id);
    if (!campaign) return fail('That campaign does not exist.', 404);

    const text = await readBodyCapped(request, 4_000);
    if (text === null) return fail('Request is too large.', 413);
    let body: { viewer?: unknown; partner?: unknown };
    try { body = JSON.parse(text || '{}') ?? {}; } catch { return fail('Body must be valid JSON.', 400); }
    const partnerRaw = typeof body.partner === 'string' ? parseId(body.partner) : undefined;
    if (!partnerRaw) return fail('Missing "partner".', 400);

    const store = getStore();
    const viewerId = await store.resolveViewer(typeof body.viewer === 'string' ? parseId(body.viewer) : undefined);
    if (!viewerId) return fail('No webs have been uploaded yet.', 404);
    const index = await store.getIndex();
    const viewer = getPerson(index, viewerId);
    const partner = getPerson(index, partnerRaw);
    if (!viewer || !partner) return fail('That person is not in the web.', 404);
    if (partner.id === viewer.id) return fail('Pick someone other than yourself.', 400);

    // Name the mutual friend only when this pair really is a match for this campaign.
    const match = matchCampaign(index, viewerId, campaign, 500).matches.find((m) => m.partner.id === partner.id);
    const script: CampaignScript = await generateScript(
      { campaign, viewer, partner, mutual: match?.mutual ?? null },
      generateText,
    );
    return json(script);
  } catch (err) {
    return failFrom(err);
  }
}
