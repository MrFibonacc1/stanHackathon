// Campaign storage: read-only seed campaigns in campaign-seed/*.json plus campaigns people post,
// kept in <WEFT_DATA_DIR or ./data>/campaigns.json. Server only.
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CAMPAIGN_CATEGORIES, type Campaign, type CampaignCategoryId, type CampaignPlatform, type NewCampaign } from '../api-client';
import { isFieldId } from '../taxonomy';
import type { FieldId } from '../types';

export class CampaignError extends Error {
  constructor(message: string, public status = 400) { super(message); this.name = 'CampaignError'; }
}

export const CAMPAIGN_LIMITS = {
  title: 100, brand: 60, brief: 1500, reward: 80, introBonus: 120, referenceUrl: 400, referenceNotes: 1200,
  maxPosted: 200, maxBodyBytes: 16_000,
  maxBudget: 1_000_000, maxRatePer1k: 100,
} as const;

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
export function validateNewCampaign(input: unknown): NewCampaign {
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
    throw new CampaignError('Spent and creators joined are set by Weft, not in the post.');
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
  const createdBy = createdByRaw && /^(li|ig):\S+$/i.test(createdByRaw) ? createdByRaw.toLowerCase() : undefined;
  return {
    title, brand, brief, niche, reward, introBonus,
    ...(category ? { category } : {}),
    ...(budget !== undefined ? { budget } : {}),
    ...(ratePer1k !== undefined ? { ratePer1k } : {}),
    ...(platforms ? { platforms } : {}),
    ...(referenceUrl ? { referenceUrl } : {}),
    ...(referenceNotes ? { referenceNotes } : {}),
    ...(createdBy ? { createdBy } : {}),
  };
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
    const body = validateNewCampaign(r);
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
}

/** Newest posted campaigns first, then the seed campaigns in file order. Ids are unique. */
export async function listCampaigns(): Promise<Campaign[]> {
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

/** Validates and saves a new campaign. Seed campaigns are never written to. */
export async function createCampaign(input: unknown): Promise<Campaign> {
  const body = validateNewCampaign(input);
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
  return campaign;
}
