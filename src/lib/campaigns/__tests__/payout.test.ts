import { describe, expect, it } from 'vitest';
import { countedViews, creatorEarnings, rateFor } from '../payout';
import { validateNewCampaign } from '../store';

const c = {
  ratePer1k: 4,
  platformRates: [
    { platform: 'tiktok' as const, ratePer1k: 2, minUsd: 10, maxUsd: 100 },
    { platform: 'youtube' as const, ratePer1k: 4, maxUsd: 300 },
  ],
};

describe('per-platform payouts', () => {
  it('pays each video at its own platform rate, with the min floor and max cap per creator per platform', () => {
    // tiktok 1,000 views -> $2, raised to the $10 minimum; youtube 50,000 -> $200
    expect(creatorEarnings(c, { videos: [{ platform: 'tiktok', views: 1000 }, { platform: 'youtube', views: 50_000 }] })).toBe(210);
    // tiktok 80,000 -> $160 capped at $100; youtube 100,000 -> $400 capped at $300
    expect(creatorEarnings(c, { videos: [{ platform: 'tiktok', views: 80_000 }, { platform: 'youtube', views: 100_000 }] })).toBe(400);
    // no views yet: the minimum is not paid
    expect(creatorEarnings(c, { videos: [{ platform: 'tiktok', views: 0 }] })).toBe(0);
    // a platform the campaign does not pay for earns nothing and its views do not count
    expect(creatorEarnings(c, { videos: [{ platform: 'instagram', views: 99_000 }] })).toBe(0);
    expect(countedViews(c, { videos: [{ platform: 'instagram', views: 99_000 }, { platform: 'youtube', views: 10 }] })).toBe(10);
  });
  it('recorded results use the headline (highest) rate; no per-platform rates means the single rate', () => {
    expect(creatorEarnings(c, { recordedViews: 10_000, videos: [] })).toBe(40);
    expect(creatorEarnings({ ratePer1k: 3 }, { videos: [{ platform: 'instagram', views: 10_000 }] })).toBe(30);
    expect(rateFor({ ratePer1k: undefined }, 'youtube')).toBeNull();
  });
  it('validates platform rates on create', () => {
    const base = {
      title: 'Rates test', brand: 'X Co', brief: 'A test brief for platform rates', category: 'gaming', reward: '$5 per 1K',
      introBonus: 'bonus line here', budget: 500, ratePer1k: 4, payoutModel: 'per_1k_views',
    };
    const opts = { advertiserId: 'adv:0123456789abcdef' };
    expect(validateNewCampaign({ ...base, platformRates: c.platformRates }, opts).platformRates).toHaveLength(2);
    expect(() => validateNewCampaign({ ...base, platformRates: [{ platform: 'myspace', ratePer1k: 2 }] }, opts)).toThrow(/platforms/);
    expect(() => validateNewCampaign({ ...base, platformRates: [{ platform: 'x', ratePer1k: 0 }] }, opts)).toThrow(/above \$0/);
    expect(() => validateNewCampaign({ ...base, platformRates: [{ platform: 'x', ratePer1k: 2000 }] }, opts)).toThrow(/0 to 1000/);
    expect(() => validateNewCampaign({ ...base, platformRates: [{ platform: 'x', ratePer1k: 2, minUsd: 50, maxUsd: 10 }] }, opts)).toThrow(/minimum is more/);
    expect(() => validateNewCampaign({ ...base, platformRates: [{ platform: 'x', ratePer1k: 2, maxUsd: 900 }] }, opts)).toThrow(/maximum/);
    expect(() => validateNewCampaign({ ...base, platformRates: [{ platform: 'x', ratePer1k: 2 }, { platform: 'x', ratePer1k: 3 }] }, opts)).toThrow(/two rates/);
  });
});
