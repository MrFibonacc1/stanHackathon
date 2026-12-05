// GET /api/advertisers/[id]?token -> AdvertiserDashboard (token also accepted as x-weft-token or bearer header)
import { connection, type NextRequest } from 'next/server';
import { dashboard } from '@/lib/advertisers/campaigns';
import { advertiserFor } from '@/lib/advertisers/http';
import { failFrom, json } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  await syncData();
  await connection();
  try {
    const advertiser = await advertiserFor(request, ctx);
    return json(await dashboard(advertiser));
  } catch (err) {
    return failFrom(err);
  }
}
