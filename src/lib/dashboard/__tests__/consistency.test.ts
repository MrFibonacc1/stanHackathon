// The creator's home and the brand's pages must show the same views and money for a campaign.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { creatorDashboard } from '../index';
import { brandAnalytics } from '../../advertisers/analytics';

let tmp: string;
const realData = path.join(process.cwd(), 'data');
beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'weft-consistency-'));
  // the demo brand's teams live in the data folder; copy it so the test sees the same records as the app
  if (fs.existsSync(path.join(realData, 'teams.json'))) fs.copyFileSync(path.join(realData, 'teams.json'), path.join(tmp, 'teams.json'));
  process.env.WEFT_DATA_DIR = tmp;
});
afterAll(() => { delete process.env.WEFT_DATA_DIR; fs.rmSync(tmp, { recursive: true, force: true }); });

describe('brand and creator numbers match', () => {
  it('views and estimated money for every creator on the demo brand campaigns', async () => {
    const brand = await brandAnalytics('adv:lanternfish');
    for (const c of brand.campaigns) {
      let creatorsMoney = 0;
      for (const cr of c.creators) {
        const home = await creatorDashboard(cr.person.id, null);
        const mine = home.campaigns.find((x) => x.campaignId === c.campaign.id);
        expect(mine?.views ?? 0).toBe(cr.views);
        creatorsMoney += mine?.payoutUsd ?? 0;
      }
      if (c.campaign.payoutModel === 'per_1k_views' && c.views > 0) expect(Math.abs(creatorsMoney - c.estimatedSpendUsd)).toBeLessThan(0.05);
    }
  });
});
