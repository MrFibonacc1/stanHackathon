// GET /api/campaigns/[id]/playbook -> CampaignPlaybook (videos, hooks, templates and common patterns for the tabbed page)
import { connection } from 'next/server';
import { getCampaign } from '@/lib/campaigns/store';
import { campaignPlaybook } from '@/lib/campaign-trends/playbook';
import { syncData } from '@/lib/data/files';
import { fail, failFrom, json } from '@/lib/store/http';

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  await syncData();
  try {
    const { id } = await ctx.params;
    const campaign = await getCampaign(id);
    if (!campaign) return fail('That campaign does not exist.', 404);
    return json(await campaignPlaybook(campaign));
  } catch (err) {
    return failFrom(err);
  }
}
