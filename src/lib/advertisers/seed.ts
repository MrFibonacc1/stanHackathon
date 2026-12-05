// The demo brand: Lanternfish Games, a fictional indie studio, so the brand side works without signing up.
// Its two campaigns are seed campaigns in campaign-seed/ (01-tidewake, 27-tidewake-capsize-club) tagged with
// its id. No real company, person or URL: the profile has no web sources because nothing was researched.
import type { Advertiser, BusinessProfile } from '../api-client';
import type { LedgerEntry } from './ledger';

export const SEED_ADVERTISER_ID = 'adv:lanternfish';
export const SEED_CAMPAIGN_IDS = ['seed-tidewake-first-ten-minutes', 'seed-tidewake-capsize-club'] as const;

export const isSeedAdvertiserId = (id: string) => id === SEED_ADVERTISER_ID;

export const SEED_ADVERTISER: Omit<Advertiser, 'hasProfile'> & { isSeed: true } = {
  id: SEED_ADVERTISER_ID,
  name: 'Lanternfish Games',
  createdAt: '2026-11-20T15:00:00.000Z',
  isSeed: true,
};

export const SEED_PROFILE: BusinessProfile = {
  advertiserId: SEED_ADVERTISER_ID,
  name: 'Lanternfish Games',
  category: 'gaming',
  subNiche: 'cozy puzzle games',
  audience: 'Players who like short, calm puzzle games, and friends who play together on one screen.',
  valueProp: 'Tidewake is a hand-drawn sailing puzzle game where you read the wind to cross each sea; it clicks in minutes and is fun to watch someone else figure out.',
  keywords: ['tidewake', 'sailing', 'puzzle game', 'hand-drawn', 'wind mechanic', 'couch co-op', 'indie game'],
  alternatives: ['Other cozy indie puzzle games'],
  researchNotes: [
    'Demo profile for a fictional studio: written from the brand description only, no web research.',
    'The game is easiest to sell through reactions: the moment the wind mechanic makes sense.',
  ],
  sources: [],
  source: 'keywords',
  researched: false,
  updatedAt: '2026-11-20T15:05:00.000Z',
};

/** Demo budget history for the two seed campaigns (matches their seed budget and spent figures). */
export const SEED_LEDGER: LedgerEntry[] = [
  { id: 'seed-l1', advertiserId: SEED_ADVERTISER_ID, campaignId: SEED_CAMPAIGN_IDS[0], kind: 'commit', amountUsd: 15000, at: '2026-11-28T15:00:00.000Z', note: 'Demo budget (seed data)' },
  { id: 'seed-l2', advertiserId: SEED_ADVERTISER_ID, campaignId: SEED_CAMPAIGN_IDS[0], kind: 'allocate', amountUsd: 6100, at: '2026-12-02T15:00:00.000Z', note: 'Demo allocation to joined creators (seed data)' },
  { id: 'seed-l3', advertiserId: SEED_ADVERTISER_ID, campaignId: SEED_CAMPAIGN_IDS[1], kind: 'commit', amountUsd: 6000, at: '2026-12-03T15:00:00.000Z', note: 'Demo budget (seed data)' },
  { id: 'seed-l4', advertiserId: SEED_ADVERTISER_ID, campaignId: SEED_CAMPAIGN_IDS[1], kind: 'allocate', amountUsd: 900, at: '2026-12-04T15:00:00.000Z', note: 'Demo allocation to joined creators (seed data)' },
];
