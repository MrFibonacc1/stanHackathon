// GET /api/viral?platform&niche&country&window&shorts&viral&sort&limit&offset -> ViralFeed
import { connection, type NextRequest } from 'next/server';
import type { ViralFeed } from '@/lib/api-client';
import { failFrom, json } from '@/lib/store/http';
import { getFeed, parseFeedQuery } from '@/lib/viral/feed';
import { getViralStore } from '@/lib/viral/store';
import { syncData } from '@/lib/data/files';

export async function GET(request: NextRequest) {
  await syncData();
  await connection();
  try {
    const feed: ViralFeed = await getFeed(getViralStore(), parseFeedQuery(request.nextUrl.searchParams));
    return json(feed);
  } catch (err) {
    return failFrom(err);
  }
}
