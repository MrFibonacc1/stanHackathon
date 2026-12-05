// POST /api/tracking/refresh { viewer, token? } -> { refreshed, videos }
// Re-reads the viewer's YouTube videos (each at most every 10 minutes; 1 quota unit per 50 videos).
import { refreshTracked, trackedFor } from '@/lib/tracking';
import { syncData } from '@/lib/data/files';
import { fail, failFrom, json, readBodyCapped } from '@/lib/store/http';

export async function POST(request: Request) {
  await syncData();
  try {
    const text = await readBodyCapped(request, 2_000);
    if (text === null) return fail('Request is too large.', 413);
    let b: { viewer?: unknown; token?: unknown };
    try { b = JSON.parse(text || '{}'); } catch { return fail('Body must be valid JSON.'); }
    const videos = trackedFor(b.viewer, b.token); // checks the member and token
    const personId = typeof b.viewer === 'string' ? b.viewer.trim().toLowerCase() : '';
    const r = videos.length ? await refreshTracked({ personId }) : { refreshed: 0 };
    return json({ refreshed: r.refreshed, videos: trackedFor(personId, b.token) });
  } catch (err) {
    return failFrom(err);
  }
}
