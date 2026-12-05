// Scheduled re-check of tracked creator videos ("track:refresh"), run with the viral jobs
// (npx tsx scripts/viral.ts track:refresh, or POST /api/viral/jobs/track:refresh). Due videos only; 1 unit per 50.
import { registerJob } from '../viral/jobs';
import { refreshTracked } from './index';

registerJob('track:refresh', 'youtube', async (ctx) => {
  if (!ctx.env.youtubeApiKey) return { items: 0, status: 'skipped', reason: 'YOUTUBE_API_KEY is not set.' };
  const r = await refreshTracked({ dueOnly: true, fetch: ctx.fetch, now: ctx.now });
  return { items: r.refreshed, quotaUnits: r.quotaUnits };
});
