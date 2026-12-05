// GET /api/tracking?viewer (token in x-weft-token) -> { videos, platforms }
// POST /api/tracking { viewer, token?, url, campaignId? } -> TrackedVideo (reads the views now: 1 YouTube quota unit)
// DELETE /api/tracking { viewer, token?, id } -> { removed }
import { connection } from 'next/server';
import { PLATFORM_STATUS, trackedFor, trackVideo, untrackVideo } from '@/lib/tracking';
import { syncData } from '@/lib/data/files';
import { fail, failFrom, json, readBodyCapped } from '@/lib/store/http';

async function body(request: Request): Promise<unknown | Response> {
  const text = await readBodyCapped(request, 4_000);
  if (text === null) return fail('Request is too large.', 413);
  try { return JSON.parse(text || '{}'); } catch { return fail('Body must be valid JSON.'); }
}

export async function GET(request: Request) {
  await connection();
  await syncData();
  try {
    const url = new URL(request.url);
    const videos = trackedFor(url.searchParams.get('viewer'), request.headers.get('x-weft-token'));
    const platforms = Object.entries(PLATFORM_STATUS).map(([platform, s]) => ({ platform, ...s }));
    return json({ videos, platforms });
  } catch (err) {
    return failFrom(err);
  }
}

export async function POST(request: Request) {
  await syncData();
  try {
    const b = await body(request);
    if (b instanceof Response) return b;
    return json(await trackVideo(b), 201);
  } catch (err) {
    return failFrom(err);
  }
}

export async function DELETE(request: Request) {
  await syncData();
  try {
    const b = await body(request);
    if (b instanceof Response) return b;
    return json(await untrackVideo(b));
  } catch (err) {
    return failFrom(err);
  }
}
