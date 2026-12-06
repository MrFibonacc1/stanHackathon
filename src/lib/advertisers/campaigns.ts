// Brand campaigns for a set amount of money (docs/plan/advertisers-and-teams.md section 4) and the brand
// dashboard. A campaign is stored through the existing campaigns store, so it shows on the creator board;
// its budget is recorded in the ledger as a commitment. NO MONEY MOVES: nothing is charged or paid out.
import { randomBytes } from 'node:crypto';
import {
  CAMPAIGN_CATEGORIES, type Advertiser, type AdvertiserCampaignSummary, type AdvertiserDashboard, type Campaign, type CampaignCategoryId,
  type CampaignTeam, type NewCampaign, type ViralFeature,
} from '../api-client';
import { CampaignError, createCampaign, listStoredCampaigns } from '../campaigns/store';
import { allocatedUsd as teamAllocatedUsd, joinedCount, teamsForCampaign } from '../teams';
import { creditFor } from './credit';
import { getViralFeatures, templateFeatures, topVideosFor } from './features';
import { summarize, type LedgerEntry } from './ledger';
import { ADVERTISER_LIMITS, AdvertiserError, getProfile, ledgerFor, load, locked, save } from './store';

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const usd = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

/** Minimum total budget for a brand campaign. */
export const MIN_BUDGET_USD = 50;
const BODY_KEYS = new Set(['title', 'brief', 'category', 'platforms', 'budget', 'payoutModel', 'ratePer1k', 'fixedPerCreator', 'teamSize', 'deadline', 'minCreditScore', 'referenceNotes', 'referenceUrl', 'coverUrl', 'coverSource', 'platformRates', 'brand', 'website', 'token']);

/** Builds the campaign-store body for a brand campaign: reward and intro text are written from the numbers. */
export function campaignBody(advertiser: Advertiser, body: unknown): NewCampaign {
  if (!isObj(body)) throw new AdvertiserError('Send the campaign as a JSON object.');
  for (const k of Object.keys(body)) {
    if (!BODY_KEYS.has(k)) throw new AdvertiserError(`"${k}" is not a campaign field (spent, status and the brand are set by Stan Campaigns).`);
  }
  if (body.budget === undefined || body.budget === null || body.budget === '') throw new AdvertiserError('Set the total budget in USD.');
  if (!Array.isArray(body.platforms) || body.platforms.length === 0) throw new AdvertiserError('Pick at least one platform.');
  if (body.payoutModel === undefined || body.payoutModel === null || body.payoutModel === '') {
    throw new AdvertiserError('Pick a payout model: per 1,000 views or a fixed amount per creator.');
  }
  // Each campaign can be for a different brand or product of the account (default: the account name).
  let brand = advertiser.name;
  if (body.brand !== undefined && body.brand !== null && body.brand !== '') {
    if (typeof body.brand !== 'string') throw new AdvertiserError('"brand" must be text.');
    const b = body.brand.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
    if (b.length < 2 || b.length > 80) throw new AdvertiserError('The brand or product name must be 2 to 80 characters.');
    brand = b;
  }
  if (body.website !== undefined && body.website !== null && body.website !== '' && typeof body.website !== 'string') throw new AdvertiserError('"website" must be a link.');
  const rate = Number(body.ratePer1k), fixed = Number(body.fixedPerCreator), budget = Number(body.budget);
  if (Number.isFinite(budget) && budget > 0 && budget < MIN_BUDGET_USD) throw new AdvertiserError(`The budget must be at least ${usd(MIN_BUDGET_USD)}.`);
  const reward = body.payoutModel === 'per_1k_views' && Number.isFinite(rate) && rate > 0
    ? `$${rate.toFixed(2)} per 1,000 views`
    : body.payoutModel === 'fixed_per_creator' && Number.isFinite(fixed) && fixed > 0 ? `${usd(Math.round(fixed * 100) / 100)} per creator` : 'Set by the brand';
  const { website: _website, ...rest } = body as Record<string, unknown>;
  void _website; // accepted for the brand's records; not stored on the campaign yet
  return {
    ...rest,
    brand,
    reward,
    introBonus: 'Teams are matched by Stan Campaigns; first-timers get a first-campaign bonus (placeholder terms)',
    status: 'active',
  } as unknown as NewCampaign;
}

/** The brand's campaigns as stored; campaignSummaries adds the live team joins (creatorsJoined, allocated). */
export async function campaignsOf(advertiserId: string): Promise<Campaign[]> {
  return (await listStoredCampaigns()).filter((c) => c.advertiserId === advertiserId);
}

/** Top 3 viral features for a campaign's category: the learned set when there is a profile, templates otherwise. */
export async function topFeaturesFor(advertiserId: string, category: CampaignCategoryId): Promise<ViralFeature[]> {
  try {
    if (getProfile(advertiserId)) return (await getViralFeatures(advertiserId, { category })).slice(0, 3);
  } catch { /* fall through to templates */ }
  return templateFeatures(category, await topVideosFor(category)).slice(0, 3);
}

/** POST /api/advertisers/[id]/campaigns. The caller has checked the account and token. */
export async function createAdvertiserCampaign(advertiser: Advertiser, body: unknown, now = new Date()): Promise<{ campaign: Campaign; viralFeatures: ViralFeature[] }> {
  const input = campaignBody(advertiser, body);
  if (!CAMPAIGN_CATEGORIES.some((c) => c.id === input.category)) throw new AdvertiserError('Pick a category from the list.');
  const campaign = await locked(async () => {
    const existing = await campaignsOf(advertiser.id);
    if (existing.length >= ADVERTISER_LIMITS.maxCampaignsPerAdvertiser) {
      throw new AdvertiserError(`A brand can run at most ${ADVERTISER_LIMITS.maxCampaignsPerAdvertiser} campaigns for now.`, 429);
    }
    let c: Campaign;
    try {
      c = await createCampaign(input, { advertiserId: advertiser.id, now });
    } catch (err) {
      if (err instanceof CampaignError) throw new AdvertiserError(err.message, err.status);
      throw err;
    }
    const data = load();
    const entry: LedgerEntry = {
      id: `l_${randomBytes(6).toString('hex')}`, advertiserId: advertiser.id, campaignId: c.id, kind: 'commit',
      amountUsd: c.budget ?? 0, at: now.toISOString(), note: 'Budget committed when the campaign was created (recorded only; no payment taken)',
    };
    data.ledger.push(entry);
    save(data);
    return c;
  });
  const viralFeatures = await topFeaturesFor(advertiser.id, campaign.category!);
  return { campaign, viralFeatures };
}

// ---------- dashboard ----------

export interface TeamsReader {
  teams(campaign: Campaign): Promise<CampaignTeam[]>;
  allocated(campaign: Campaign): Promise<number>;
  joined(campaign: Campaign): number;
}
/** Team data from src/lib/teams (another module): any failure reads as no teams, never a broken dashboard. */
export const teamsReader: TeamsReader = {
  async teams(c) {
    try {
      return (await teamsForCampaign(c.id, { campaign: c })).map((t) => { const out: CampaignTeam & { teamId?: string } = { ...t }; delete out.teamId; return out; });
    } catch (err) {
      console.warn(`[weft advertisers] teams unavailable: ${(err as Error).message}`);
      return [];
    }
  },
  async allocated(c) { try { return await teamAllocatedUsd(c.id, c); } catch { return 0; } },
  joined(c) { try { return joinedCount(c.id); } catch { return 0; } },
};

export async function campaignSummaries(advertiserId: string, reader: TeamsReader = teamsReader): Promise<AdvertiserCampaignSummary[]> {
  const ledger = ledgerFor(advertiserId);
  const out: AdvertiserCampaignSummary[] = [];
  for (const campaign of await campaignsOf(advertiserId)) {
    const hasCommit = ledger.some((e) => e.campaignId === campaign.id && e.kind === 'commit');
    // A campaign with no ledger line (e.g. written before the ledger existed) counts its stated budget.
    const entries = hasCommit || !campaign.budget ? ledger : [...ledger, {
      id: 'implicit', advertiserId, campaignId: campaign.id, kind: 'commit' as const, amountUsd: campaign.budget, at: campaign.createdAt,
    }];
    const [teams, teamAllocated] = await Promise.all([reader.teams(campaign), reader.allocated(campaign)]);
    const budget = summarize(entries, campaign.id, teamAllocated);
    out.push({ campaign, ...budget, creatorsJoined: (campaign.creatorsJoined ?? 0) + reader.joined(campaign), teams });
  }
  return out;
}

/** GET /api/advertisers/[id]. */
export async function dashboard(advertiser: Advertiser, reader: TeamsReader = teamsReader): Promise<AdvertiserDashboard> {
  return {
    advertiser,
    profile: getProfile(advertiser.id),
    campaigns: await campaignSummaries(advertiser.id, reader),
    credit: creditFor(advertiser.id),
  };
}
