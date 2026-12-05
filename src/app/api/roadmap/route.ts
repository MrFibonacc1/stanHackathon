// POST /api/roadmap (body: RoadmapRequest) -> Roadmap
// A plan to reach someone: real ladder from the web, week-numbered steps, content ideas tied to viral videos.
// Wording comes from Claude when a key is configured (validated against the facts), otherwise from the template.
import { connection } from 'next/server';
import { aiEnabled, generateText } from '@/lib/ai';
import { RoadmapError, buildRoadmap, parseRoadmapInput, toNicheVideos, type NicheVideos } from '@/lib/roadmap';
import { getStore } from '@/lib/store';
import { fail, failFrom, json, parseId, readBodyCapped } from '@/lib/store/http';
import { getNiches } from '@/lib/viral/feed';
import { getViralStore } from '@/lib/viral/store';
import { syncData } from '@/lib/data/files';

const MAX_BODY = 8 * 1024;

export async function POST(request: Request) {
  await syncData();
  await connection();
  try {
    const text = await readBodyCapped(request, MAX_BODY);
    if (text === null) return fail('That request is too large.', 413);
    let body: unknown;
    try { body = JSON.parse(text); } catch { return fail('Body must be valid JSON.', 400); }
    if (typeof body !== 'object' || body === null || Array.isArray(body)) return fail('Body must be a JSON object.', 400);
    const b = body as Record<string, unknown>;

    let input;
    try { input = parseRoadmapInput(b); } catch (err) {
      if (err instanceof RoadmapError) return fail(err.message, err.status);
      throw err;
    }
    const store = getStore();
    const viewerId = await store.resolveViewer(typeof b.viewer === 'string' ? parseId(b.viewer) : undefined);
    if (!viewerId) return fail('No webs have been uploaded yet.', 404);

    let niches: NicheVideos[] = [];
    try { niches = toNicheVideos(await getNiches(getViralStore())); } catch { /* no viral data: ideas without videos */ }

    try {
      const roadmap = await buildRoadmap(await store.getIndex(), viewerId, input, niches, { enabled: aiEnabled(), generate: generateText });
      return json(roadmap);
    } catch (err) {
      if (err instanceof RoadmapError) return fail(err.message, err.status);
      throw err;
    }
  } catch (err) {
    return failFrom(err);
  }
}
