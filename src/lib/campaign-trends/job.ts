// "campaign:refresh": the daily cycle that keeps every active campaign's viral examples fresh.
// Re-runs the search → grade → watch pipeline for the campaigns whose results are oldest (at most
// CAMPAIGN_REFRESH_PER_DAY a run, default 8, about 3 searches each), then analyses their top videos.
// Run with the viral jobs: `npx tsx scripts/viral.ts campaign:refresh` or POST /api/viral/jobs/campaign:refresh.
import { registerJob } from '../viral/jobs';
import { listCampaigns } from '../campaigns/store';
import { getProfile } from '../advertisers/store';
import { analyzeTopVideos, runCampaignTrends, storedTrends, TREND_LIMITS } from './index';

registerJob('campaign:refresh', 'youtube', async (ctx) => {
  if (!ctx.env.youtubeApiKey) return { items: 0, status: 'skipped', reason: 'YOUTUBE_API_KEY is not set.' };
  const max = Math.max(1, Math.min(30, Number(process.env.CAMPAIGN_REFRESH_PER_DAY) || 8));
  const now = ctx.now.getTime();
  const due = (await listCampaigns())
    .filter((c) => !c.isSeed && (c.status ?? 'active') === 'active' && !(c.deadline && Date.parse(c.deadline) <= now))
    .map((c) => ({ c, ranAt: Date.parse(storedTrends(c.id)?.ranAt ?? '') || 0 }))
    .filter((x) => now - x.ranAt >= TREND_LIMITS.refreshHours * 3_600_000)
    .sort((a, b) => a.ranAt - b.ranAt)
    .slice(0, max);
  let done = 0;
  for (const { c } of due) {
    const profile = c.advertiserId ? getProfile(c.advertiserId) : null;
    const t = await runCampaignTrends(c, { now: ctx.now, extra: profile ? { keywords: profile.keywords, subNiche: profile.subNiche } : undefined });
    ctx.log(`${c.id}: ${t.status}, ${t.funnel?.confirmed ?? t.funnel?.onTopic ?? 0} videos${t.reason ? ` (${t.reason})` : ''}`);
    if (t.status === 'done') { await analyzeTopVideos(c.id); done++; }
    if (t.reason?.includes('searches are used up')) break;
  }
  return { items: done };
});
