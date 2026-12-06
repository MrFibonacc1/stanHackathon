// GET /api/growth/discover?viewer&category&platform&near&open&school&company&meet&q -> GrowthSummary[] (everyone's growth campaigns, public part only)
import { connection, type NextRequest } from 'next/server';
import { syncData } from '@/lib/data/files';
import { discoverGrowthCampaigns } from '@/lib/growth';
import { failFrom, json } from '@/lib/store/http';

export async function GET(request: NextRequest) {
  await syncData();
  await connection();
  try {
    const q = request.nextUrl.searchParams;
    const on = (k: string) => q.get(k) === '1' || q.get(k) === 'true';
    return json(await discoverGrowthCampaigns(q.get('viewer'), {
      category: q.get('category'), meet: q.get('meet'), platform: q.get('platform'), q: q.get('q')?.slice(0, 100),
      near: on('near'), open: on('open'), school: on('school'), company: on('company'),
    }));
  } catch (err) {
    return failFrom(err);
  }
}
