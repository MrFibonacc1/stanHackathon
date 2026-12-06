// Campaign storage: read-only seed campaigns in campaign-seed/*.json plus campaigns people post,
// kept in <WEFT_DATA_DIR or ./data>/campaigns.json. Server only.
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  CAMPAIGN_CATEGORIES, type Campaign, type CampaignCategoryId, type CampaignPlatform, type CampaignStatus, type NewCampaign, type PayoutModel, type PlatformRate,
} from '../api-client';
import { isFieldId } from '../taxonomy';
import { promisedUsd } from '../teams/split';
import { readTeams, type TeamRecord } from '../teams/store';
import type { FieldId } from '../types';
import { mirrorWrite } from '../data/files';
import { checkMember } from '../store';
import { generateCover, imageProviderConfigured, isOurCoverUrl } from '../covers';
import { after } from 'next/server';

export class CampaignError extends Error {
  constructor(message: string, public status = 400) { super(message); this.name = 'CampaignError'; }
}

export const CAMPAIGN_LIMITS = {
  title: 100, brand: 60, brief: 1500, reward: 80, introBonus: 120, referenceUrl: 400, referenceNotes: 1200,
  maxPosted: 200, maxBodyBytes: 16_000,
  maxBudget: 1_000_000, maxRatePer1k: 100, maxFixedPerCreator: 100_000,
  minTeamSize: 1, maxTeamSize: 5, minCreditScore: 300, maxCreditScore: 850,
  /** Furthest a deadline may be set ahead of today. */
  maxDeadlineDays: 366,
} as const;

export const PAYOUT_MODELS: readonly PayoutModel[] = ['per_1k_views', 'fixed_per_creator'];
export const CAMPAIGN_STATUSES: readonly CampaignStatus[] = ['active', 'paused', 'completed'];
/** Brand account ids: "adv:" plus lowercase letters, digits, '-' or '_'. */
export const ADVERTISER_ID = /^adv:[a-z0-9][a-z0-9_-]{1,63}$/;

export interface ValidateOptions {
  /**
   * Set only by the server for a brand account's campaign (the public POST /api/campaigns never sets it,
   * so a member post cannot claim to be a brand's). Stored records are revived with `stored: true`.
   */
  advertiserId?: string;
  /** Reviving a stored record: a deadline that has since passed is kept, and a stored advertiserId is trusted. */
  stored?: boolean;
  /** Clock for the deadline check (tests). */
  now?: Date;
}

export const CAMPAIGN_PLATFORMS: readonly CampaignPlatform[] = ['tiktok', 'instagram', 'youtube', 'x'];

export function categoryById(id: unknown) {
  return typeof id === 'string' ? CAMPAIGN_CATEGORIES.find((c) => c.id === id) : undefined;
}


function dirs() {
  const dataDir = process.env.WEFT_DATA_DIR ? path.resolve(process.env.WEFT_DATA_DIR) : path.join(process.cwd(), 'data');
  const seedDir = process.env.WEFT_CAMPAIGN_SEED_DIR
    ? path.resolve(process.env.WEFT_CAMPAIGN_SEED_DIR)
    : path.join(process.cwd(), 'campaign-seed');
  return { seedDir, file: path.join(dataDir, 'campaigns.json') };
}

/** Collapses whitespace and strips control characters; keeps line breaks when `multiline`. */
function clean(value: unknown, multiline = false): string {
  if (typeof value !== 'string') return '';
  const noControl = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  return multiline
    ? noControl.replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
    : noControl.replace(/\s+/g, ' ').trim();
}

function required(value: unknown, label: string, min: number, max: number, multiline = false): string {
  const s = clean(value, multiline);
  if (s.length < min) throw new CampaignError(s ? `${label} is too short (at least ${min} characters).` : `${label} is required.`);
  if (s.length > max) throw new CampaignError(`${label} is too long (at most ${max} characters).`);
  return s;
}

function optional(value: unknown, label: string, max: number, multiline = false): string | undefined {
  if (value === undefined || value === null) return undefined;
  const s = clean(value, multiline);
  if (!s) return undefined;
  if (s.length > max) throw new CampaignError(`${label} is too long (at most ${max} characters).`);
  return s;
}

/** A positive USD amount up to `max`, rounded to cents; numeric strings are accepted. Undefined when absent. */
function money(value: unknown, label: string, max: number): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value.trim()) : NaN;
  if (!Number.isFinite(n) || n <= 0) throw new CampaignError(`${label} must be a positive amount in USD.`);
  if (n > max) throw new CampaignError(`${label} is too high (at most $${max.toLocaleString('en-US')}).`);
  return Math.round(n * 100) / 100;
}

/** Per-platform rates: at most one per platform; 0 < rate <= 1000; 0 <= min <= max <= budget. */
function platformRatesOf(value: unknown, budget: number | undefined): PlatformRate[] | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value) || value.length > CAMPAIGN_PLATFORMS.length) throw new CampaignError('Platform rates must be a list (one per platform).');
  const out: PlatformRate[] = [];
  const num = (v: unknown, label: string, lo: number, hi: number): number | undefined => {
    if (v === undefined || v === null || v === '') return undefined;
    const n = typeof v === 'number' ? v : NaN;
    if (!Number.isFinite(n) || n < lo || n > hi) throw new CampaignError(`${label} must be a number from ${lo} to ${hi}.`);
    return Math.round(n * 100) / 100;
  };
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new CampaignError('Each platform rate must be an object.');
    const r = item as Record<string, unknown>;
    const platform = typeof r.platform === 'string' ? r.platform.trim().toLowerCase() : '';
    if (!(CAMPAIGN_PLATFORMS as readonly string[]).includes(platform)) throw new CampaignError(`Pick platforms from the list (${CAMPAIGN_PLATFORMS.join(', ')}).`);
    if (out.some((x) => x.platform === platform)) throw new CampaignError(`${platform} has two rates; keep one.`);
    const label = platform === 'x' ? 'X' : platform.charAt(0).toUpperCase() + platform.slice(1);
    const rate = num(r.ratePer1k, `${label} rate per 1,000 views`, 0, 1000);
    if (rate === undefined || rate <= 0) throw new CampaignError(`Set a ${label} rate per 1,000 views above $0.`);
    const cap = budget ?? CAMPAIGN_LIMITS.maxBudget;
    const minUsd = num(r.minUsd, `${label} minimum payout`, 0, cap);
    const maxUsd = num(r.maxUsd, `${label} maximum payout`, 0, cap);
    if (minUsd !== undefined && maxUsd !== undefined && minUsd > maxUsd) throw new CampaignError(`${label}: the minimum is more than the maximum.`);
    if (maxUsd === 0) throw new CampaignError(`${label}: the maximum must be above $0.`);
    out.push({ platform: platform as CampaignPlatform, ratePer1k: rate, ...(minUsd !== undefined ? { minUsd } : {}), ...(maxUsd !== undefined ? { maxUsd } : {}) });
  }
  return out.length ? out : undefined;
}

function platformsOf(value: unknown): CampaignPlatform[] | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value)) throw new CampaignError('Platforms must be a list.');
  const out: CampaignPlatform[] = [];
  for (const p of value) {
    const id = typeof p === 'string' ? p.trim().toLowerCase() : '';
    if (!(CAMPAIGN_PLATFORMS as readonly string[]).includes(id)) {
      throw new CampaignError(`Pick platforms from the list (${CAMPAIGN_PLATFORMS.join(', ')}).`);
    }
    if (!out.includes(id as CampaignPlatform)) out.push(id as CampaignPlatform);
  }
  return out.length ? out : undefined;
}

/**
 * Checks and tidies a campaign someone wants to post. Throws CampaignError with a message fit for the form.
 * `niche` may be left out when `category` is given: it then becomes the category's field. `spent` and
 * `creatorsJoined` are set by the server and refused here; `featured` is seed-only and dropped.
 */
export function validateNewCampaign(input: unknown, opts: ValidateOptions = {}): NewCampaign {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new CampaignError('Send the campaign as a JSON object.');
  const raw = input as Record<string, unknown>;
  const title = required(raw.title, 'Title', 4, CAMPAIGN_LIMITS.title);
  const brand = required(raw.brand, 'Brand', 2, CAMPAIGN_LIMITS.brand);
  const brief = required(raw.brief, 'Brief', 20, CAMPAIGN_LIMITS.brief, true);
  let category: CampaignCategoryId | undefined;
  if (raw.category !== undefined && raw.category !== null && raw.category !== '') {
    const def = categoryById(raw.category);
    if (!def) throw new CampaignError('Pick a category from the list.');
    category = def.id;
  }
  let niche: FieldId;
  if (raw.niche === undefined || raw.niche === null || raw.niche === '') {
    if (!category) throw new CampaignError('Pick a niche or a category from the list.');
    niche = categoryById(category)!.field;
  } else if (typeof raw.niche === 'string' && isFieldId(raw.niche)) {
    niche = raw.niche;
  } else {
    throw new CampaignError('Pick a niche from the list.');
  }
  if (raw.spent !== undefined || raw.creatorsJoined !== undefined) {
    throw new CampaignError('Spent and creators joined are set by Stan Campaigns, not in the post.');
  }
  const reward = required(raw.reward, 'Reward', 2, CAMPAIGN_LIMITS.reward);
  const introBonus = required(raw.introBonus, 'Intro bonus', 2, CAMPAIGN_LIMITS.introBonus);
  const budget = money(raw.budget, 'Budget', CAMPAIGN_LIMITS.maxBudget);
  const ratePer1k = money(raw.ratePer1k, 'Rate per 1,000 views', CAMPAIGN_LIMITS.maxRatePer1k);
  const platforms = platformsOf(raw.platforms);
  const referenceNotes = optional(raw.referenceNotes, 'Reference notes', CAMPAIGN_LIMITS.referenceNotes, true);
  let referenceUrl = optional(raw.referenceUrl, 'Reference link', CAMPAIGN_LIMITS.referenceUrl);
  if (referenceUrl) {
    let url: URL;
    try { url = new URL(referenceUrl); } catch { throw new CampaignError('Reference link must be a full web address (https://...).'); }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new CampaignError('Reference link must start with http:// or https://.');
    referenceUrl = url.toString();
  }
  const createdByRaw = optional(raw.createdBy, 'Posted by', 300);
  let createdBy = createdByRaw && /^(li|ig):\S+$/i.test(createdByRaw) ? createdByRaw.toLowerCase() : undefined;
  // "Posted by" a member must be proven with that member's token on a new post (seed personas: demo).
  if (createdBy && !opts.stored) {
    const m = checkMember(createdBy, typeof raw.token === 'string' ? raw.token : null);
    if (!m || (!m.isSeed && !m.tokenOk)) throw new CampaignError('To post as a member, send that member\'s token.', 403);
    createdBy = m.id;
  }
  const brandFields = validateBrandFields(raw, { budget, ratePer1k }, opts);
  const platformRates = platformRatesOf(raw.platformRates, budget);
  // Cover: only an image we stored (uploaded or generated through /api/covers).
  let cover: Pick<Campaign, 'coverUrl' | 'coverSource'> = {};
  if (present(raw.coverUrl)) {
    if (typeof raw.coverUrl !== 'string' || (!opts.stored && !isOurCoverUrl(raw.coverUrl))) throw new CampaignError('Upload the cover image here (or generate one) instead of linking to another site.');
    cover = { coverUrl: raw.coverUrl, coverSource: raw.coverSource === 'ai' ? 'ai' : 'upload' };
  }
  return {
    title, brand, brief, niche, reward, introBonus,
    ...(category ? { category } : {}),
    ...(budget !== undefined ? { budget } : {}),
    ...(ratePer1k !== undefined ? { ratePer1k } : {}),
    ...(platforms ? { platforms } : {}),
    ...(referenceUrl ? { referenceUrl } : {}),
    ...(referenceNotes ? { referenceNotes } : {}),
    ...(createdBy ? { createdBy } : {}),
    ...brandFields,
    ...cover,
    ...(platformRates ? { platformRates } : {}),
  };
}

const present = (v: unknown) => v !== undefined && v !== null && v !== '';

/**
 * The fields a brand account's campaign adds (docs/plan/advertisers-and-teams.md section 4). All optional,
 * so member-posted and seed campaigns keep working unchanged; each one is checked when present.
 */
type BrandFields = Partial<Pick<Campaign, 'advertiserId' | 'payoutModel' | 'fixedPerCreator' | 'teamSize' | 'deadline' | 'status' | 'minCreditScore'>>;
function validateBrandFields(
  raw: Record<string, unknown>, money_: { budget?: number; ratePer1k?: number }, opts: ValidateOptions,
): BrandFields {
  const out: BrandFields = {};

  // advertiserId: from the server (opts) on create, or from the stored record on revive. Never from a public post.
  if (opts.advertiserId !== undefined) {
    if (!ADVERTISER_ID.test(opts.advertiserId)) throw new CampaignError('That brand account id is not valid.');
    out.advertiserId = opts.advertiserId;
  } else if (present(raw.advertiserId)) {
    if (!opts.stored) throw new CampaignError('Brand campaigns are posted from a brand account.');
    if (typeof raw.advertiserId !== 'string' || !ADVERTISER_ID.test(raw.advertiserId)) throw new CampaignError('That brand account id is not valid.');
    out.advertiserId = raw.advertiserId;
  }

  if (present(raw.payoutModel)) {
    if (!(PAYOUT_MODELS as readonly unknown[]).includes(raw.payoutModel)) throw new CampaignError('Pick a payout model: per 1,000 views or a fixed amount per creator.');
    out.payoutModel = raw.payoutModel as PayoutModel;
  }
  const fixedPerCreator = money(raw.fixedPerCreator, 'Fixed amount per creator', CAMPAIGN_LIMITS.maxFixedPerCreator);
  if (out.payoutModel === 'per_1k_views') {
    if (money_.ratePer1k === undefined) throw new CampaignError('Set the rate per 1,000 views for this payout model.');
    if (fixedPerCreator !== undefined) throw new CampaignError('A fixed amount per creator does not apply to a per-views payout.');
  }
  if (out.payoutModel === 'fixed_per_creator') {
    if (fixedPerCreator === undefined) throw new CampaignError('Set the fixed amount each creator gets.');
    if (money_.ratePer1k !== undefined) throw new CampaignError('A rate per 1,000 views does not apply to a fixed payout.');
    if (money_.budget !== undefined && fixedPerCreator > money_.budget) throw new CampaignError('The fixed amount per creator is more than the whole budget.');
  }
  if (fixedPerCreator !== undefined) {
    if (out.payoutModel !== 'fixed_per_creator') throw new CampaignError('A fixed amount per creator needs the fixed payout model.');
    out.fixedPerCreator = fixedPerCreator;
  }

  if (present(raw.teamSize)) {
    const t = raw.teamSize;
    if (t === 'auto') out.teamSize = 'auto';
    else {
      const n = typeof t === 'number' ? t : typeof t === 'string' && /^\d+$/.test(t.trim()) ? Number(t.trim()) : NaN;
      if (!Number.isInteger(n) || n < CAMPAIGN_LIMITS.minTeamSize || n > CAMPAIGN_LIMITS.maxTeamSize) {
        throw new CampaignError(`Team size must be ${CAMPAIGN_LIMITS.minTeamSize} to ${CAMPAIGN_LIMITS.maxTeamSize} creators, or "auto".`);
      }
      out.teamSize = n;
    }
  }

  // A fixed payout must fit at least one whole team in the budget (one creator for "auto"), and needs a budget.
  if (out.payoutModel === 'fixed_per_creator' && fixedPerCreator !== undefined && !opts.stored) {
    if (money_.budget === undefined) throw new CampaignError('Set a total budget for a fixed payout.');
    const minTeam = out.teamSize === 'auto' || out.teamSize === undefined ? 1 : out.teamSize;
    if (fixedPerCreator * minTeam > money_.budget) {
      throw new CampaignError(`One team of ${minTeam} at $${fixedPerCreator} each costs more than the $${money_.budget} budget. Raise the budget or lower the team size or amount.`);
    }
  }

  if (present(raw.deadline)) {
    const d = raw.deadline;
    const ms = typeof d === 'string' && d.length <= 40 && /^\d{4}-\d{2}-\d{2}/.test(d.trim()) ? Date.parse(d.trim()) : NaN;
    if (!Number.isFinite(ms)) throw new CampaignError('Deadline must be a date (YYYY-MM-DD).');
    if (!opts.stored) {
      const now = (opts.now ?? new Date()).getTime();
      if (ms <= now) throw new CampaignError('The deadline must be in the future.');
      if (ms > now + CAMPAIGN_LIMITS.maxDeadlineDays * 86_400_000) throw new CampaignError('The deadline is too far away (at most a year).');
    }
    out.deadline = new Date(ms).toISOString();
  }

  if (present(raw.status) && !opts.stored && opts.advertiserId === undefined) {
    throw new CampaignError('A new campaign starts active; the brand changes its status later.');
  }
  if (present(raw.status)) {
    if (!(CAMPAIGN_STATUSES as readonly unknown[]).includes(raw.status)) throw new CampaignError('Status must be active, paused or completed.');
    out.status = raw.status as CampaignStatus;
  }

  if (present(raw.minCreditScore)) {
    const v = raw.minCreditScore;
    const n = typeof v === 'number' ? v : typeof v === 'string' && /^\d+$/.test(v.trim()) ? Number(v.trim()) : NaN;
    if (!Number.isInteger(n) || n < CAMPAIGN_LIMITS.minCreditScore || n > CAMPAIGN_LIMITS.maxCreditScore) {
      throw new CampaignError(`Minimum credit score must be a whole number from ${CAMPAIGN_LIMITS.minCreditScore} to ${CAMPAIGN_LIMITS.maxCreditScore}.`);
    }
    out.minCreditScore = n;
  }
  return out;
}

function readJson(file: string): unknown {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function slug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'campaign';
}

/** A stored record is only trusted after it passes the same validation as a new one. */
function revive(raw: unknown, isSeed: boolean, fallbackId: string): Campaign | null {
  if (!raw || typeof raw !== 'object') return null;
  const { spent: spentRaw, creatorsJoined: joinedRaw, featured, ...r } = raw as Record<string, unknown>;
  try {
    const body = validateNewCampaign(r, { stored: true });
    const id = typeof r.id === 'string' && /^[a-z0-9][a-z0-9-]{0,80}$/.test(r.id) ? r.id : fallbackId;
    const createdAt = typeof r.createdAt === 'string' && !Number.isNaN(Date.parse(r.createdAt)) ? r.createdAt : '2026-12-01T00:00:00.000Z';
    // Server-set counters: kept only when sane, never above the budget.
    const spent = typeof spentRaw === 'number' && Number.isFinite(spentRaw) && spentRaw >= 0
      ? Math.round(Math.min(spentRaw, body.budget ?? Infinity) * 100) / 100 : undefined;
    const creatorsJoined = typeof joinedRaw === 'number' && Number.isInteger(joinedRaw) && joinedRaw >= 0 ? joinedRaw : undefined;
    return {
      ...body, id, createdAt,
      ...(spent !== undefined ? { spent } : {}),
      ...(creatorsJoined !== undefined ? { creatorsJoined } : {}),
      ...(isSeed && featured === true ? { featured: true } : {}),
      ...(isSeed ? { isSeed: true } : {}),
    };
  } catch {
    return null;
  }
}

function readSeeds(): Campaign[] {
  const { seedDir } = dirs();
  let files: string[] = [];
  try { files = fs.readdirSync(seedDir).filter((f) => f.endsWith('.json')).sort(); } catch { return []; }
  const out: Campaign[] = [];
  for (const f of files) {
    const c = revive(readJson(path.join(seedDir, f)), true, `seed-${slug(f.replace(/\.json$/, ''))}`);
    if (c) out.push(c);
    else console.warn(`[weft campaigns] skipping invalid seed campaign ${f}`);
  }
  return out;
}

function readPosted(): Campaign[] {
  const raw = readJson(dirs().file);
  if (!Array.isArray(raw)) return [];
  const out: Campaign[] = [];
  raw.forEach((item, i) => {
    const c = revive(item, false, `posted-${i}`);
    if (c) out.push(c);
  });
  return out;
}

function writeAtomic(file: string, contents: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, contents);
  fs.renameSync(tmp, file);
  mirrorWrite(file);
}

/**
 * Adds live team joins (data/teams.json) to the stored counters, so the creator board shows the same numbers as
 * the brand dashboard: `creatorsJoined` counts every creator who joined a team, and `spent` (promised, not paid)
 * adds what the teams formed for it promised (promisedUsd: each team's full payout), never above the budget.
 * Per-1,000-views teams promise nothing up front.
 */
function withLiveTeams(campaigns: Campaign[]): Campaign[] {
  let teams: TeamRecord[] = [];
  try { teams = readTeams(); } catch { return campaigns; }
  if (!teams.length) return campaigns;
  const joined = new Map<string, number>();
  for (const t of teams) joined.set(t.campaignId, (joined.get(t.campaignId) ?? 0) + t.joined.length);
  return campaigns.map((c) => {
    const n = joined.get(c.id) ?? 0;
    if (!n) return c;
    const promised = promisedUsd(c, teams);
    const spent = Math.round(Math.min((c.spent ?? 0) + promised, c.budget ?? Infinity) * 100) / 100;
    return { ...c, creatorsJoined: (c.creatorsJoined ?? 0) + n, ...(promised > 0 || c.spent !== undefined ? { spent } : {}) };
  });
}

/** Newest posted campaigns first, then the seed campaigns in file order. Ids are unique. Counters include live team joins. */
export async function listCampaigns(): Promise<Campaign[]> {
  return withLiveTeams(await listStoredCampaigns());
}

/** As stored, without live team joins (the brand dashboard adds those itself, per campaign). */
export async function listStoredCampaigns(): Promise<Campaign[]> {
  const seen = new Set<string>();
  const out: Campaign[] = [];
  const posted = readPosted().sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
  for (const c of [...readSeeds(), ...posted]) {
    if (seen.has(c.id)) continue;
    seen.add(c.id);
    out.push(c);
  }
  return [...out.filter((c) => !c.isSeed), ...out.filter((c) => c.isSeed)];
}

export async function getCampaign(id: string): Promise<Campaign | null> {
  const wanted = id.trim().toLowerCase();
  return (await listCampaigns()).find((c) => c.id === wanted) ?? null;
}

/**
 * Validates and saves a new campaign. Seed campaigns are never written to. `opts.advertiserId` is set only
 * by the brand-account route (src/app/api/advertisers/[id]/campaigns), never from the request body.
 */
export async function createCampaign(input: unknown, opts: Pick<ValidateOptions, 'advertiserId' | 'now'> = {}): Promise<Campaign> {
  const body = validateNewCampaign(input, opts);
  const posted = readPosted();
  if (posted.length >= CAMPAIGN_LIMITS.maxPosted) throw new CampaignError('The campaign board is full for now. Try again later.', 429);
  const campaign: Campaign = {
    ...body,
    id: `${slug(`${body.brand}-${body.title}`)}-${randomBytes(3).toString('hex')}`,
    createdAt: new Date().toISOString(),
    spent: 0,
    creatorsJoined: 0,
  };
  writeAtomic(dirs().file, JSON.stringify([...posted, campaign], null, 2));
  if (!campaign.coverUrl) scheduleAutoCover(campaign);
  return campaign;
}

/** Sets or clears a posted campaign's cover (callers check who may). Seed campaigns are read-only. */
export async function setCampaignCover(id: string, cover: { coverUrl: string | null; coverSource?: 'upload' | 'ai' }): Promise<Campaign> {
  if (cover.coverUrl !== null && (typeof cover.coverUrl !== 'string' || !isOurCoverUrl(cover.coverUrl))) {
    throw new CampaignError('Upload the cover image here (or generate one) instead of linking to another site.');
  }
  const file = dirs().file;
  const raw = readJson(file);
  const list = Array.isArray(raw) ? raw as Record<string, unknown>[] : [];
  const item = list.find((c) => c && c.id === id);
  if (!item) throw new CampaignError('That campaign does not exist or cannot be changed.', 404);
  if (cover.coverUrl === null) { delete item.coverUrl; delete item.coverSource; }
  else { item.coverUrl = cover.coverUrl; item.coverSource = cover.coverSource === 'ai' ? 'ai' : 'upload'; }
  writeAtomic(file, JSON.stringify(list, null, 2));
  const updated = await getCampaign(id);
  if (!updated) throw new CampaignError('That campaign does not exist.', 404);
  return updated;
}

/**
 * No cover uploaded: make one with AI after the response is sent (the campaign shows the gradient art until it
 * lands, usually within 30 seconds). Skipped without an image key; never blocks or fails the create.
 */
export function scheduleAutoCover(campaign: Pick<Campaign, 'id' | 'title' | 'brief' | 'category' | 'brand'>): void {
  if (!imageProviderConfigured()) return;
  const run = async () => {
    try {
      const { url } = await generateCover({ title: campaign.title, brief: campaign.brief, category: campaign.category, brand: campaign.brand, style: 'illustration' });
      const current = await getCampaign(campaign.id);
      if (current && !current.coverUrl) await setCampaignCover(campaign.id, { coverUrl: url, coverSource: 'ai' });
    } catch (err) {
      console.error(`[weft covers] automatic cover for ${campaign.id} failed: ${(err as Error).message}`);
    }
  };
  try { after(run); } catch { /* outside a request (scripts, tests): skip */ }
}
