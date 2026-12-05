// POST /api/growth (GrowthCampaignRequest) -> GrowthCampaign   |   GET /api/growth?viewer -> GrowthCampaign[]
import { connection, type NextRequest } from 'next/server';
import { GROWTH_LIMITS, createGrowthCampaign, listGrowthCampaigns } from '@/lib/growth';
import { fail, failFrom, json, parseId, readBodyCapped } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

export async function GET(request: NextRequest) {
  await syncData();
  await connection();
  try {
    return json(await listGrowthCampaigns(parseId(request.nextUrl.searchParams.get('viewer'))));
  } catch (err) {
    return failFrom(err);
  }
}

export async function POST(request: Request) {
  await syncData();
  await connection();
  try {
    const text = await readBodyCapped(request, GROWTH_LIMITS.maxBodyBytes);
    if (text === null) return fail('That request is too large.', 413);
    let body: unknown;
    try { body = JSON.parse(text); } catch { return fail('Body must be valid JSON.', 400); }
    return json(await createGrowthCampaign(body), 201);
  } catch (err) {
    return failFrom(err);
  }
}
