// Demo tracked videos for the demo brand's campaigns (fictional, labelled `demo: true`), so the brand pages and
// the creators' home show views and charts in the demo. Never refreshed against YouTube, never saved to the
// data file. Turn off with WEFT_DEMO_DATA=off once real creators add real videos.
import type { TrackedVideo } from '../api-client';
import type { PersonId } from '../types';

export interface DemoTracked extends TrackedVideo { personId: PersonId }

/** Views growing like a real short: fast first days, then slowing (one snapshot per day at 15:00 UTC). */
function curve(startIso: string, days: number, final: number, likeRate: number, commentRate: number) {
  const start = Date.parse(startIso);
  return Array.from({ length: days }, (_, i) => {
    const share = 1 - Math.exp(-(i + 1) / (days / 2.2));
    const total = 1 - Math.exp(-days / (days / 2.2));
    const views = Math.round((final * share) / total);
    return { at: new Date(start + i * 86_400_000).toISOString(), views, likes: Math.round(views * likeRate), comments: Math.round(views * commentRate) };
  });
}

function demo(id: string, personId: PersonId, campaignId: string, title: string, channelTitle: string, publishedAt: string, days: number, final: number, likeRate: number, commentRate: number): DemoTracked {
  const snapshots = curve(publishedAt, days, final, likeRate, commentRate);
  const last = snapshots[snapshots.length - 1];
  return {
    id: `trk_demo_${id}`, personId, platform: 'youtube', videoId: `demo-${id}`, url: `https://example.com/demo/${id}`,
    campaignId, title: `Demo: ${title}`, channelTitle, publishedAt,
    views: last.views, likes: last.likes, comments: last.comments,
    verified: true, status: 'tracking', addedAt: publishedAt, lastCheckedAt: last.at, snapshots, demo: true,
  };
}

export const DEMO_TRACKED: DemoTracked[] = [
  demo('tidewake-1', 'li:lena-park-films', 'seed-tidewake-first-ten-minutes', 'The first ten minutes of Tidewake, no cuts', 'Lena Park Films', '2026-11-29T15:00:00.000Z', 7, 184_000, 0.071, 0.0062),
  demo('tidewake-2', 'li:lena-park-films', 'seed-tidewake-first-ten-minutes', 'I let my mom play Tidewake blind', 'Lena Park Films', '2026-12-02T15:00:00.000Z', 4, 96_500, 0.083, 0.0091),
  demo('capsize-1', 'li:maya-chen-to', 'seed-tidewake-capsize-club', 'Two engineers vs one boat (Capsize Club)', 'Maya Builds', '2026-12-03T15:00:00.000Z', 3, 41_200, 0.066, 0.0054),
];

export function demoTrackedEnabled(): boolean {
  return process.env.WEFT_DEMO_DATA?.trim().toLowerCase() !== 'off';
}
