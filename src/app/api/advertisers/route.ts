// GET /api/advertisers -> Advertiser[]   |   POST /api/advertisers { name, website?, email? (not stored) } -> AdvertiserSession & { advertiser }
import { connection } from 'next/server';
import { jsonBody } from '@/lib/advertisers/http';
import { createAdvertiser, listAdvertisers } from '@/lib/advertisers/store';
import { failFrom, json } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

export async function GET() {
  await syncData();
  await connection();
  try {
    return json(listAdvertisers());
  } catch (err) {
    return failFrom(err);
  }
}

export async function POST(request: Request) {
  await syncData();
  try {
    const parsed = await jsonBody(request);
    if ('error' in parsed) return parsed.error;
    return json(await createAdvertiser(parsed.body), 201);
  } catch (err) {
    return failFrom(err);
  }
}
