// GET /api/advertisers -> Advertiser[]   |   POST /api/advertisers { name, website?, email? (not stored) } -> AdvertiserSession & { advertiser }
import { connection } from 'next/server';
import { jsonBody } from '@/lib/advertisers/http';
import { createAdvertiser, listAdvertisers } from '@/lib/advertisers/store';
import { failFrom, json } from '@/lib/store/http';

export async function GET() {
  await connection();
  try {
    return json(listAdvertisers());
  } catch (err) {
    return failFrom(err);
  }
}

export async function POST(request: Request) {
  try {
    const parsed = await jsonBody(request);
    if ('error' in parsed) return parsed.error;
    return json(await createAdvertiser(parsed.body), 201);
  } catch (err) {
    return failFrom(err);
  }
}
