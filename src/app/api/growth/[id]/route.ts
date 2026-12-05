// GET /api/growth/[id] -> GrowthCampaign
import { connection } from 'next/server';
import { getGrowthCampaign } from '@/lib/growth';
import { fail, failFrom, json } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  await syncData();
  await connection();
  try {
    const { id } = await ctx.params;
    const campaign = getGrowthCampaign(id);
    return campaign ? json(campaign) : fail('That growth campaign does not exist.', 404);
  } catch (err) {
    return failFrom(err);
  }
}
