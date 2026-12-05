import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { brandAnalytics, viewsSeries } from '../analytics';
import { updateAdvertiser } from '../store';

let tmp: string;
beforeAll(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'weft-brand-an-')); process.env.WEFT_DATA_DIR = tmp; });
afterAll(() => { delete process.env.WEFT_DATA_DIR; fs.rmSync(tmp, { recursive: true, force: true }); });

describe('brand analytics', () => {
  it('sums views per day across videos, carrying each video forward', () => {
    const s = viewsSeries([
      { id: 'a', snapshots: [{ at: '2026-12-01T10:00:00Z', views: 100, likes: null, comments: null }, { at: '2026-12-03T10:00:00Z', views: 300, likes: null, comments: null }] },
      { id: 'b', snapshots: [{ at: '2026-12-02T10:00:00Z', views: 50, likes: null, comments: null }] },
    ]);
    expect(s).toEqual([{ date: '2026-12-01', views: 100 }, { date: '2026-12-02', views: 150 }, { date: '2026-12-03', views: 350 }]);
  });
  it('reports the demo brand campaigns with their totals', async () => {
    const a = await brandAnalytics('adv:lanternfish');
    expect(a.totals.campaigns).toBeGreaterThan(0);
    expect(a.campaigns.length).toBe(a.totals.campaigns);
    expect(a.final).toBe(false);
    for (const c of a.campaigns) expect(c.estimatedSpendUsd).toBeLessThanOrEqual(c.budgetUsd ?? Infinity);
  });
  it('the demo brand cannot be renamed', async () => {
    await expect(updateAdvertiser('adv:lanternfish', { name: 'Hacked' })).rejects.toMatchObject({ status: 403 });
  });
});
