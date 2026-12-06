// GET /api/growth/discover?viewer&category -> GrowthSummary[] (everyone's growth campaigns, public part only)
import { connection, type NextRequest } from 'next/server';
import { syncData } from '@/lib/data/files';
import { discoverGrowthCampaigns } from '@/lib/growth';
import { failFrom, json } from '@/lib/store/http';

export async function GET(request: NextRequest) {
  await syncData();
  await connection();
  try {
    const q = request.nextUrl.searchParams;
    return json(await discoverGrowthCampaigns(q.get('viewer'), q.get('category')));
  } catch (err) {
    return failFrom(err);
  }
}
