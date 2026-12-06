import { describe, expect, it } from 'vitest';
import { campaignBody } from '../campaigns';
import type { Advertiser } from '../../api-client';

const adv = { id: 'adv:0123456789abcdef', name: 'Acme Holdings' } as Advertiser;
const base = { title: 'Launch', brief: 'Show the product in use.', category: 'gaming', platforms: ['tiktok'], budget: 500, payoutModel: 'per_1k_views', ratePer1k: 2 };

describe('per-campaign brand name', () => {
  it('uses the campaign brand when given, else the account name', () => {
    expect(campaignBody(adv, { ...base, brand: '  Meccha   Chameleon ' }).brand).toBe('Meccha Chameleon');
    expect(campaignBody(adv, base).brand).toBe('Acme Holdings');
    expect(campaignBody(adv, { ...base, brand: '' }).brand).toBe('Acme Holdings');
  });
  it('checks the length and keeps website off the campaign', () => {
    expect(() => campaignBody(adv, { ...base, brand: 'x' })).toThrow(/2 to 80/);
    expect(campaignBody(adv, { ...base, website: 'https://example.com' })).not.toHaveProperty('website');
  });
});
