// Campaign trend videos across YouTube and TikTok: one "best" list, a per-platform filter, and TikTok results
// merged into the campaign's phrases.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Campaign } from '../../api-client';
import { getViralStore } from '../../viral/store';
import { upsertObservations, type Observation } from '../../viral/ingest';
import { attachTikTok, campaignVideos, getCampaignTrends } from '../index';

const campaign = { id: 'mix-test', title: 'Hide and seek', brief: 'A hide and seek game.', brand: 'Hidey', category: 'gaming', createdAt: '2026-12-01T00:00:00Z' } as Campaign;
const saved = { ...process.env };
let tmp: string;
const day = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * day).toISOString();

const obs = (platform: 'youtube' | 'tiktok', id: string, views: number, days: number, creator = id): Observation => ({
  platform, platformId: id, url: platform === 'youtube' ? `https://www.youtube.com/shorts/${id}` : `https://www.tiktok.com/@c${creator}/video/${id}`,
  source: platform === 'youtube' ? 'yt_search' : 'tt_search', title: `${platform} ${id}`, publishedAt: ago(days), views,
  creator: { platformId: `c${creator}` },
});

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'weft-mix-'));
  process.env.WEFT_DATA_DIR = tmp;
  delete process.env.APIFY_TOKEN;
  await upsertObservations(getViralStore(), [
    obs('youtube', 'yt1aaaaaaaa', 2_000_000, 20),   // 100K/day
    obs('youtube', 'yt2aaaaaaaa', 500_000, 50),     // 10K/day
    obs('youtube', 'yt3aaaaaaaa', 50_000, 1),       // under 100K views: never shown
    obs('tiktok', '1001', 3_000_000, 10),           // 300K/day: best overall
    obs('tiktok', '1002', 400_000, 10),             // 40K/day
    obs('tiktok', '1003', 300_000, 10, 'same'), obs('tiktok', '1004', 300_000, 10, 'same'),
    obs('tiktok', '1005', 300_000, 10, 'same'), obs('tiktok', '1006', 300_000, 10, 'same'), // 4th from one creator is dropped
  ]);
  fs.writeFileSync(path.join(tmp, 'campaign-trends.json'), JSON.stringify({ version: 1, campaigns: { [campaign.id]: {
    campaignId: campaign.id, queries: ['hide and seek funny'], source: 'keywords', status: 'done',
    perQuery: [{ query: 'hide and seek funny', videoIds: ['youtube:yt1aaaaaaaa', 'youtube:yt2aaaaaaaa', 'youtube:yt3aaaaaaaa', 'tiktok:9999'] }],
    videoIds: ['youtube:yt1aaaaaaaa', 'youtube:yt2aaaaaaaa', 'youtube:yt3aaaaaaaa', 'tiktok:9999'],
    matches: { 'youtube:yt1aaaaaaaa': { grade: 3, kind: 'gameplay', product: true, by: 'keywords', query: 'q', watched: true }, 'youtube:yt2aaaaaaaa': { grade: 2, kind: 'gameplay', product: false, by: 'keywords', query: 'q', watched: true } },
  } } }));
});
afterAll(() => { process.env = { ...saved }; fs.rmSync(tmp, { recursive: true, force: true }); });

describe('campaign trend videos across platforms', () => {
  it('merges TikTok results into the phrases and replaces older TikTok ids', async () => {
    await attachTikTok(campaign.id, { perQuery: [
      { query: 'Hide and seek funny', videoIds: ['tiktok:1001', 'tiktok:1002', 'tiktok:1003'] },
      { query: 'prop hunt', videoIds: ['tiktok:1004', 'tiktok:1005', 'tiktok:1006'] },
    ], status: 'ok', costUsd: 0.3 });
    const t = await getCampaignTrends(campaign);
    expect(t.perQuery[0].videoIds).toEqual(['youtube:yt1aaaaaaaa', 'youtube:yt2aaaaaaaa', 'youtube:yt3aaaaaaaa', 'tiktok:1001', 'tiktok:1002', 'tiktok:1003']);
    expect(t.perQuery[1].query).toBe('prop hunt');
    expect(t.tiktok).toMatchObject({ status: 'ok', found: 6, costUsd: 0.3 });
  });
  it('ranks the best videos across platforms by views per day (100K+ views, at most 3 per creator)', async () => {
    const ids = (await campaignVideos(campaign.id)).map((v) => v.id);
    expect(ids.slice(0, 3)).toEqual(['tiktok:1001', 'youtube:yt1aaaaaaaa', 'tiktok:1002']);
    expect(ids).not.toContain('youtube:yt3aaaaaaaa');
    expect(ids.filter((id) => ['tiktok:1003', 'tiktok:1004', 'tiktok:1005', 'tiktok:1006'].includes(id))).toHaveLength(3);
  });
  it('filters by platform and counts each platform', async () => {
    const t = await getCampaignTrends(campaign);
    expect(t.platformCounts).toEqual({ youtube: 2, tiktok: 5 });
    expect(new Set(t.videos.map((v) => v.platform))).toEqual(new Set(['youtube', 'tiktok']));
    const tt = await getCampaignTrends(campaign, { platform: 'tiktok' });
    expect(tt.platform).toBe('tiktok');
    expect(tt.videos.every((v) => v.platform === 'tiktok')).toBe(true);
    expect((await campaignVideos(campaign.id, 20, 'youtube')).map((v) => v.id)).toEqual(['youtube:yt1aaaaaaaa', 'youtube:yt2aaaaaaaa']);
  });
});
