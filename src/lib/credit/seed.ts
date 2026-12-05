// DEMO HISTORY for the seed personas (fictional people): believable past campaigns, outcomes and ratings so
// the demo shows varied credit scores. Generated in code, deterministic, never written to the data file and
// never mixed with real records: every record has `seed: true` and an id starting with "seed_".
// The past campaigns below are fictional and finished; they are not on the campaign board.
import { SEED_ADVERTISER_ID } from '../advertisers/seed';
import type { NetworkCounts, OutcomeRecord, RatingRecord } from './score';
import { TYPICAL_VIEWS } from './typical';

const MAYA = 'li:maya-chen-to';
const PRIYA = 'li:priya-nair-design';
const OMAR = 'li:omar-haddad';
const SOFIA = 'li:sofia-rossi-mktg';
const LENA = 'li:lena-park-films';

interface PastCampaign {
  id: string;
  category: string;
  advertiserId?: string;
  at: string;                    // when the outcomes were recorded
  /** creator, views as a multiple of the niche typical, on time, completed */
  crew: [string, number, boolean, boolean][];
}
const PAST: PastCampaign[] = [
  { id: 'demo-past-harbor-light-trailer', category: 'gaming', advertiserId: SEED_ADVERTISER_ID, at: '2026-06-20T18:00:00.000Z',
    crew: [[LENA, 1.6, true, true], [MAYA, 1.2, true, true]] },
  { id: 'demo-past-kiln-coffee-pour', category: 'food', at: '2026-07-25T18:00:00.000Z',
    crew: [[LENA, 2.1, true, true]] },
  { id: 'demo-past-quillpad-notes', category: 'tech', at: '2026-08-18T18:00:00.000Z',
    crew: [[MAYA, 1.4, true, true], [PRIYA, 0.9, true, true]] },
  { id: 'demo-past-lanternfish-launch', category: 'gaming', advertiserId: SEED_ADVERTISER_ID, at: '2026-09-22T18:00:00.000Z',
    crew: [[LENA, 2.4, true, true], [MAYA, 1.1, false, true], [SOFIA, 0.8, true, true]] },
  { id: 'demo-past-brightloop-stretch', category: 'fitness', at: '2026-10-15T18:00:00.000Z',
    crew: [[LENA, 1.8, true, true], [MAYA, 1.3, true, true]] },
  { id: 'demo-past-papertrail-budget', category: 'finance', at: '2026-11-08T18:00:00.000Z',
    crew: [[LENA, 1.5, true, true], [SOFIA, 1.0, false, true]] },
  { id: 'demo-past-glowmoth-skincare', category: 'beauty', at: '2026-11-24T18:00:00.000Z',
    crew: [[LENA, 2.0, true, true]] },
];

/** [campaign, from, to, stars, note] */
const RATINGS: [string, string, string, 1 | 2 | 3 | 4 | 5, string][] = [
  ['demo-past-harbor-light-trailer', MAYA, LENA, 5, 'Sharp edits, shared every draft early.'],
  ['demo-past-harbor-light-trailer', LENA, MAYA, 4, 'Great hooks, a bit slow on feedback.'],
  ['demo-past-harbor-light-trailer', SEED_ADVERTISER_ID, LENA, 5, 'Beat the brief and the deadline.'],
  ['demo-past-harbor-light-trailer', SEED_ADVERTISER_ID, MAYA, 4, ''],
  ['demo-past-harbor-light-trailer', LENA, SEED_ADVERTISER_ID, 5, 'Clear brief, quick answers.'],
  ['demo-past-quillpad-notes', MAYA, PRIYA, 4, 'Lovely visuals.'],
  ['demo-past-quillpad-notes', PRIYA, MAYA, 5, 'Kept us on schedule.'],
  ['demo-past-lanternfish-launch', MAYA, LENA, 5, ''],
  ['demo-past-lanternfish-launch', SOFIA, LENA, 5, 'Carried the launch video.'],
  ['demo-past-lanternfish-launch', LENA, SOFIA, 4, 'Good copy, steady.'],
  ['demo-past-lanternfish-launch', LENA, MAYA, 4, ''],
  ['demo-past-lanternfish-launch', SEED_ADVERTISER_ID, LENA, 5, ''],
  ['demo-past-lanternfish-launch', SEED_ADVERTISER_ID, MAYA, 3, 'Delivered a day late.'],
  ['demo-past-lanternfish-launch', SEED_ADVERTISER_ID, SOFIA, 4, ''],
  ['demo-past-lanternfish-launch', MAYA, SEED_ADVERTISER_ID, 4, 'Fair terms.'],
  ['demo-past-lanternfish-launch', SOFIA, SEED_ADVERTISER_ID, 4, ''],
  ['demo-past-brightloop-stretch', MAYA, LENA, 5, ''],
  ['demo-past-brightloop-stretch', LENA, MAYA, 5, 'Much faster this time.'],
  ['demo-past-papertrail-budget', SOFIA, LENA, 4, ''],
  ['demo-past-papertrail-budget', LENA, SOFIA, 3, 'Needed a nudge on the deadline.'],
];

/** Invites that joined and intros made, for the network factor. */
export const SEED_NETWORK: Record<string, NetworkCounts> = {
  [MAYA]: { joined: 2, intros: 1 },
  [LENA]: { joined: 1, intros: 0 },
  [OMAR]: { joined: 1, intros: 0 },
};

const HOUR_MS = 60 * 60 * 1000;
const plusHours = (iso: string, h: number) => new Date(Date.parse(iso) + h * HOUR_MS).toISOString();

export function seedOutcomes(): OutcomeRecord[] {
  return PAST.flatMap((c) => c.crew.map(([creator, multiple, onTime, completed]) => {
    const typicalViews = TYPICAL_VIEWS[c.category];
    const views = Math.round(typicalViews * multiple);
    return {
      id: `seed_out_${c.id}_${creator.replace(/[^a-z0-9]+/g, '-')}`,
      campaignId: c.id, creator, completed, onTime,
      views, likes: Math.round(views * 0.06), comments: Math.round(views * 0.004),
      recordedAt: c.at,
      ...(c.advertiserId ? { advertiserId: c.advertiserId } : {}),
      typicalViews, category: c.category, seed: true as const,
    };
  }));
}

export function seedRatings(): RatingRecord[] {
  const at = new Map(PAST.map((c) => [c.id, c.at]));
  return RATINGS.map(([campaignId, from, to, stars, note], i) => ({
    id: `seed_rate_${i + 1}`,
    campaignId, from, to, stars,
    ...(note ? { note } : {}),
    createdAt: plusHours(at.get(campaignId)!, 24 + i),
    seed: true as const,
  }));
}

/** Seed participants per past campaign (creators and the brand), for the same rules as real ones. */
export function seedParticipants(campaignId: string): string[] {
  const c = PAST.find((p) => p.id === campaignId);
  if (!c) return [];
  return [...c.crew.map(([id]) => id), ...(c.advertiserId ? [c.advertiserId] : [])];
}
