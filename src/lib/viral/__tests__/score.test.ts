import { describe, expect, it } from 'vitest';
import type { ViralVideo } from '../../api-client';
import { VIRAL_CONFIG } from '../config';
import { checkIntervalHours, nextCheckAt } from '../schedule';
import {
  cohortKey, computeMetrics, computeVelocity, isViral, percentileRank, scoreCohort, topByScore, viralScore,
} from '../score';

const NOW = new Date('2026-12-05T12:00:00.000Z');
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();
const vid = (over: Partial<ViralVideo> = {}): ViralVideo => ({
  id: 'youtube:a', platform: 'youtube', url: 'https://x.test/a', source: 'yt_search', firstSeenAt: hoursAgo(10), ...over,
});

describe('velocity', () => {
  it('uses Δviews/Δhours between the last two snapshots', () => {
    const v = vid({ publishedAt: hoursAgo(10) });
    const snaps = [
      { videoId: v.id, capturedAt: hoursAgo(6), views: 100 },
      { videoId: v.id, capturedAt: hoursAgo(4), views: 1000 },
      { videoId: v.id, capturedAt: hoursAgo(1), views: 4000 },
    ];
    expect(computeVelocity(v, snaps, NOW)).toBe(1000);
  });
  it('first sighting: views / hours since published', () => {
    const v = vid({ publishedAt: hoursAgo(5) });
    expect(computeVelocity(v, [{ videoId: v.id, capturedAt: NOW.toISOString(), views: 500 }], NOW)).toBe(100);
  });
  it('first sighting without a publish time is unknown', () => {
    const v = vid({ latestViews: 10 });
    expect(computeVelocity(v, [], NOW)).toBeUndefined();
  });
  it('instagram uses likes', () => {
    const v = vid({ platform: 'instagram', publishedAt: hoursAgo(2) });
    const snaps = [{ videoId: v.id, capturedAt: hoursAgo(2), likes: 0 }, { videoId: v.id, capturedAt: NOW.toISOString(), likes: 300 }];
    expect(computeVelocity(v, snaps, NOW)).toBe(150);
  });
});

describe('metrics', () => {
  it('outlier = views / median, else / followers; engagement = (l+c+s)/views', () => {
    const v = vid({ latestViews: 10_000, latestLikes: 500, latestComments: 100, latestShares: 400, publishedAt: hoursAgo(10) });
    expect(computeMetrics(v, { medianViews: 1000, followers: 50 }, [], NOW).outlierRatio).toBe(10);
    expect(computeMetrics(v, { followers: 5000 }, [], NOW).outlierRatio).toBe(2);
    expect(computeMetrics(v, null, [], NOW).outlierRatio).toBeUndefined();
    expect(computeMetrics(v, null, [], NOW).engagementRate).toBeCloseTo(0.1);
  });
  it('instagram scores without views', () => {
    const v = vid({ platform: 'instagram', latestLikes: 900, latestComments: 100, publishedAt: hoursAgo(10) });
    const withFollowers = computeMetrics(v, { followers: 10_000, medianViews: 100 }, [], NOW);
    expect(withFollowers.engagementRate).toBeCloseTo(0.1);
    expect(withFollowers.outlierRatio).toBe(9);           // likes / median likes
    expect(withFollowers.velocityPerHour).toBe(90);       // likes / hour
    const noFollowers = computeMetrics(v, null, [], NOW);
    expect(noFollowers.engagementRate).toBe(noFollowers.velocityPerHour); // falls back to likes velocity
  });
});

describe('percentiles and score', () => {
  it('percentileRank is mid-rank 0..1', () => {
    expect(percentileRank([1, 2, 3, 4, 5], 5)).toBe(1);
    expect(percentileRank([1, 2, 3, 4, 5], 1)).toBe(0);
    expect(percentileRank([1, 2, 3, 4, 5], 3)).toBe(0.5);
    expect(percentileRank([7], 7)).toBe(0.5);
    expect(percentileRank([2, 2, 2], 2)).toBe(0.5);
  });
  it('viralScore = 50·v + 30·o + 20·e', () => {
    expect(viralScore({ velocity: 1, outlier: 1, engagement: 1 })).toBe(100);
    expect(viralScore({ velocity: 0.5, outlier: 0, engagement: 1 })).toBe(45);
    expect(VIRAL_CONFIG.weights).toEqual({ velocity: 50, outlier: 30, engagement: 20 });
  });
  it('scoreCohort ranks within the cohort and gives missing metrics 0', () => {
    const s = scoreCohort([
      { id: 'a', metrics: { velocityPerHour: 10, outlierRatio: 1, engagementRate: 0.1 } },
      { id: 'b', metrics: { velocityPerHour: 5, outlierRatio: 3, engagementRate: 0.05 } },
      { id: 'c', metrics: {} },
    ]);
    expect(s.get('a')!.viralScore).toBe(50 + 0 + 20);
    expect(s.get('b')!.viralScore).toBe(0 + 30 + 0);
    expect(s.get('c')!.viralScore).toBe(0);
    expect(s.get('a')!.cohortSize).toBe(3);
  });
  it('cohorts never mix platforms (or sample with real data)', () => {
    expect(cohortKey({ platform: 'youtube', nicheId: 1 })).not.toBe(cohortKey({ platform: 'tiktok', nicheId: 1 }));
    expect(cohortKey({ platform: 'youtube', nicheId: 1 })).not.toBe(cohortKey({ platform: 'youtube', nicheId: 2 }));
    expect(cohortKey({ platform: 'youtube', nicheId: 1, sample: true })).not.toBe(cohortKey({ platform: 'youtube', nicheId: 1 }));
  });
});

describe('isViral', () => {
  it('outlier >= 10 is viral', () => {
    expect(isViral(10, undefined, 1)).toBe(true);
    expect(isViral(9.99, undefined, 100)).toBe(false);
  });
  it('top 5% velocity in a large enough cohort', () => {
    expect(isViral(1, 0, 100)).toBe(true);
    expect(isViral(1, 4, 100)).toBe(true);
    expect(isViral(1, 5, 100)).toBe(false);
    expect(isViral(1, 0, 10)).toBe(true);
    expect(isViral(1, 1, 10)).toBe(false);
    expect(isViral(1, 0, 9)).toBe(false);         // cohort too small to judge
  });
  it('a known view count under the platform floor is never viral', () => {
    expect(isViral(50, 0, 100, { platform: 'youtube', views: 99_999 })).toBe(false);
    expect(isViral(50, undefined, 1, { platform: 'youtube', views: 100_000 })).toBe(true);
    expect(isViral(1, 0, 100, { platform: 'tiktok', views: 5_000 })).toBe(false);
    expect(isViral(50, undefined, 1, { platform: 'instagram', views: 10 })).toBe(true); // no floor: no view counts there
    expect(isViral(50, undefined, 1, { platform: 'youtube' })).toBe(true);             // views unknown
  });
});

describe('schedule', () => {
  it('follows the age table at the edges', () => {
    expect(checkIntervalHours(0)).toBe(1);
    expect(checkIntervalHours(5.99)).toBe(1);
    expect(checkIntervalHours(6)).toBe(3);
    expect(checkIntervalHours(47.99)).toBe(3);
    expect(checkIntervalHours(48)).toBe(12);
    expect(checkIntervalHours(167.99)).toBe(12);
    expect(checkIntervalHours(168)).toBeUndefined();
  });
  it('keeps top-1% videos alive daily up to 30 days', () => {
    expect(checkIntervalHours(168, { top: true })).toBe(24);
    expect(checkIntervalHours(24 * 30 - 1, { top: true })).toBe(24);
    expect(checkIntervalHours(24 * 30, { top: true })).toBeUndefined();
    expect(checkIntervalHours(3, { top: true })).toBe(1);
  });
  it('nextCheckAt adds the interval to now, falling back to firstSeenAt for age', () => {
    expect(nextCheckAt({ publishedAt: hoursAgo(2), firstSeenAt: hoursAgo(1) }, NOW)).toBe(new Date(NOW.getTime() + 3_600_000).toISOString());
    expect(nextCheckAt({ firstSeenAt: hoursAgo(10) }, NOW)).toBe(new Date(NOW.getTime() + 3 * 3_600_000).toISOString());
    expect(nextCheckAt({ publishedAt: hoursAgo(200), firstSeenAt: hoursAgo(200) }, NOW)).toBeUndefined();
  });
  it('topByScore takes the top fraction (at least one)', () => {
    const vs = Array.from({ length: 150 }, (_, i) => ({ id: `v${i}`, viralScore: i }));
    expect([...topByScore(vs, 0.01)].sort()).toEqual(['v148', 'v149']);
    expect([...topByScore(vs.slice(0, 5), 0.01)]).toEqual(['v4']);
  });
});
