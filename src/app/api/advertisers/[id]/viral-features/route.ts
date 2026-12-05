// GET /api/advertisers/[id]/viral-features?token&regenerate=1 -> ViralFeature[]; 409 until the business learner has run
import { connection, type NextRequest } from 'next/server';
import { getViralFeatures } from '@/lib/advertisers/features';
import { advertiserFor } from '@/lib/advertisers/http';
import { failFrom, json } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

export const maxDuration = 60;

export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  await syncData();
  await connection();
  try {
    const advertiser = await advertiserFor(request, ctx);
    const regenerate = ['1', 'true'].includes(request.nextUrl.searchParams.get('regenerate') ?? '');
    return json(await getViralFeatures(advertiser.id, { regenerate }));
  } catch (err) {
    return failFrom(err);
  }
}
