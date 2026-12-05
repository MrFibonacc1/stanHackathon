// GET /api/advertisers/[id]/analytics (token in x-weft-token) -> BrandAnalytics
import { connection, type NextRequest } from 'next/server';
import { brandAnalytics } from '@/lib/advertisers/analytics';
import { advertiserFor } from '@/lib/advertisers/http';
import { failFrom, json } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  await syncData();
  await connection();
  try {
    const advertiser = await advertiserFor(request, ctx);
    return json(await brandAnalytics(advertiser.id));
  } catch (err) {
    return failFrom(err);
  }
}
