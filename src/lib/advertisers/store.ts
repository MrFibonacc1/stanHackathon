// Brand (advertiser) accounts, business profiles, cached viral features and the budget ledger.
// One JSON file: <WEFT_DATA_DIR or ./data>/advertisers.json, written atomically. Server only.
// NO MONEY MOVES here: the ledger records budget commitments and allocations, nothing is charged or paid.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Advertiser, BusinessProfile, CampaignCategoryId, ViralFeature } from '../api-client';
import { StoreError } from '../store';
import type { LedgerEntry } from './ledger';
import { SEED_ADVERTISER, SEED_LEDGER, SEED_PROFILE, isSeedAdvertiserId } from './seed';
import { mirrorWrite } from '../data/files';

export class AdvertiserError extends StoreError {
  constructor(message: string, status = 400) { super(message, status); this.name = 'AdvertiserError'; }
}

export const ADVERTISER_LIMITS = {
  name: 60, website: 300,
  maxAccounts: 1000,
  maxCampaignsPerAdvertiser: 200,
  maxBodyBytes: 16_000,
} as const;

export interface StoredAdvertiser {
  id: string;
  name: string;
  website?: string;
  createdAt: string;
  /** sha256 of the token, hex. The token itself is shown once, at sign-up, and never stored. */
  tokenHash: string;
}
export interface StoredFeatures { category: CampaignCategoryId; features: ViralFeature[]; source: 'ai' | 'templates'; generatedAt: string }
export interface AdvertisersFile {
  version: 1;
  accounts: StoredAdvertiser[];
  profiles: Record<string, BusinessProfile>;
  features: Record<string, StoredFeatures>;
  ledger: LedgerEntry[];
}

function file(): string {
  const dataDir = process.env.WEFT_DATA_DIR ? path.resolve(process.env.WEFT_DATA_DIR) : path.join(process.cwd(), 'data');
  return path.join(dataDir, 'advertisers.json');
}
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export function load(): AdvertisersFile {
  try {
    const p = JSON.parse(fs.readFileSync(file(), 'utf8')) as Partial<AdvertisersFile>;
    return {
      version: 1,
      accounts: Array.isArray(p.accounts) ? p.accounts.filter((a) => isObj(a) && typeof a.id === 'string' && typeof a.tokenHash === 'string') : [],
      profiles: isObj(p.profiles) ? (p.profiles as Record<string, BusinessProfile>) : {},
      features: isObj(p.features) ? (p.features as Record<string, StoredFeatures>) : {},
      ledger: Array.isArray(p.ledger) ? p.ledger.filter(isObj) as unknown as LedgerEntry[] : [],
    };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') console.warn(`[weft advertisers] unreadable ${file()}: ${(err as Error).message}`);
    return { version: 1, accounts: [], profiles: {}, features: {}, ledger: [] };
  }
}
export function save(data: AdvertisersFile) {
  const target = file();
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 1));
  fs.renameSync(tmp, target);
  mirrorWrite(target);
}

/** Serialises read-modify-write cycles within this process (writes themselves are atomic renames). */
const LOCK_KEY = Symbol.for('weft.advertisers.lock');
export function locked<T>(fn: () => T | Promise<T>): Promise<T> {
  const g = globalThis as unknown as Record<symbol, Promise<unknown> | undefined>;
  const run = (g[LOCK_KEY] ?? Promise.resolve()).then(fn, fn);
  g[LOCK_KEY] = run.catch(() => undefined);
  return run;
}

// ---------- tokens ----------

const hashToken = (token: string) => createHash('sha256').update(token, 'utf8').digest();
/** Constant-time comparison of a presented token with the stored hash. */
export function tokenMatches(token: string | null | undefined, tokenHash: string): boolean {
  if (typeof token !== 'string' || !token || token.length > 200 || !/^[0-9a-f]{64}$/.test(tokenHash)) return false;
  const a = hashToken(token), b = Buffer.from(tokenHash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

// ---------- accounts ----------

function clean(v: unknown): string {
  return typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : '';
}
/** http(s) URL, normalised; throws on anything else. Undefined when absent. */
export function cleanUrl(v: unknown, label: string, max = ADVERTISER_LIMITS.website): string | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  const s = clean(v);
  if (!s) return undefined;
  if (s.length > max) throw new AdvertiserError(`${label} is too long.`);
  let url: URL;
  try { url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`); } catch { throw new AdvertiserError(`${label} must be a web address (https://...).`); }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new AdvertiserError(`${label} must start with http:// or https://.`);
  if (url.username || url.password) throw new AdvertiserError(`${label} must not contain a login.`);
  if (!url.hostname.includes('.')) throw new AdvertiserError(`${label} must be a public web address.`);
  return url.toString();
}

function toPublic(a: StoredAdvertiser, data: AdvertisersFile): Advertiser {
  return { id: a.id, name: a.name, ...(a.website ? { website: a.website } : {}), createdAt: a.createdAt, hasProfile: !!data.profiles[a.id] };
}
/** The seed brand always has a learned profile (built in, or the stored edit of it). */
function seedPublic(): Advertiser {
  return { ...SEED_ADVERTISER, hasProfile: true };
}

/** POST /api/advertisers. The email, if sent, is ignored: nothing personal is stored. */
export async function createAdvertiser(body: unknown): Promise<{ advertiser: Advertiser; advertiserId: string; token: string; name: string }> {
  if (!isObj(body)) throw new AdvertiserError('Send the brand as a JSON object.');
  const name = clean(body.name);
  if (name.length < 2) throw new AdvertiserError(name ? 'Brand name is too short (at least 2 characters).' : 'Brand name is required.');
  if (name.length > ADVERTISER_LIMITS.name) throw new AdvertiserError(`Brand name is too long (at most ${ADVERTISER_LIMITS.name} characters).`);
  const website = cleanUrl(body.website, 'Website');
  return locked(() => {
    const data = load();
    if (data.accounts.length >= ADVERTISER_LIMITS.maxAccounts) throw new AdvertiserError('Brand sign-ups are full for now. Try again later.', 429);
    let id = '';
    do id = `adv:${randomBytes(8).toString('hex')}`; while (data.accounts.some((a) => a.id === id) || isSeedAdvertiserId(id));
    const token = randomBytes(24).toString('base64url');
    const stored: StoredAdvertiser = {
      id, name, ...(website ? { website } : {}), createdAt: new Date().toISOString(), tokenHash: hashToken(token).toString('hex'),
    };
    data.accounts.push(stored);
    save(data);
    return { advertiser: toPublic(stored, data), advertiserId: id, token, name };
  });
}

/** Every brand account, the demo seed first. No tokens. */
export function listAdvertisers(): Advertiser[] {
  const data = load();
  return [seedPublic(), ...data.accounts.map((a) => toPublic(a, data))];
}

export function getAdvertiser(id: string): Advertiser | null {
  const data = load();
  if (isSeedAdvertiserId(id)) return seedPublic();
  const a = data.accounts.find((x) => x.id === id);
  return a ? toPublic(a, data) : null;
}

/** Normalises an id from a route segment: lowercase, trimmed, decoded. */
export function parseAdvertiserId(raw: string): string {
  let s = raw;
  try { s = decodeURIComponent(raw); } catch { /* keep raw */ }
  return s.trim().toLowerCase().slice(0, 80);
}

/**
 * The brand account behind a request. The demo seed brand is fictional and allowed without a token
 * (like the seed personas in invites); every other account must present its token.
 */
export function requireAdvertiser(id: string, token: string | null | undefined): Advertiser {
  const data = load();
  if (isSeedAdvertiserId(id)) return seedPublic();
  const a = data.accounts.find((x) => x.id === id);
  if (!a) throw new AdvertiserError('That brand account does not exist.', 404);
  if (!tokenMatches(token, a.tokenHash)) throw new AdvertiserError('That token does not match this brand account.', 403);
  return toPublic(a, data);
}

/** The token from the body (`token`), the `x-weft-token` header, a bearer header, or `?token=`. */
export function tokenFrom(request: Request, body?: unknown): string | undefined {
  if (isObj(body) && typeof body.token === 'string' && body.token) return body.token;
  const h = request.headers.get('x-weft-token');
  if (h) return h;
  const auth = request.headers.get('authorization');
  if (auth && /^bearer\s+/i.test(auth)) return auth.replace(/^bearer\s+/i, '');
  const q = new URL(request.url).searchParams.get('token');
  return q || undefined;
}

// ---------- profiles, features, ledger ----------

export function getProfile(id: string, data: AdvertisersFile = load()): BusinessProfile | null {
  return data.profiles[id] ?? (isSeedAdvertiserId(id) ? SEED_PROFILE : null);
}
export function ledgerFor(id: string, data: AdvertisersFile = load()): LedgerEntry[] {
  return [...(isSeedAdvertiserId(id) ? SEED_LEDGER : []), ...data.ledger.filter((e) => e.advertiserId === id)];
}

/** Removes a non-seed brand account and everything stored for it (used to clean up test accounts). */
export async function deleteAdvertiserData(id: string): Promise<boolean> {
  if (isSeedAdvertiserId(id)) return false;
  return locked(() => {
    const data = load();
    const before = data.accounts.length;
    data.accounts = data.accounts.filter((a) => a.id !== id);
    delete data.profiles[id];
    delete data.features[id];
    data.ledger = data.ledger.filter((e) => e.advertiserId !== id);
    save(data);
    return data.accounts.length < before;
  });
}

/** PATCH /api/advertisers/[id]: rename or change the website (the demo brand is read-only). */
export async function updateAdvertiser(id: string, body: unknown): Promise<Advertiser> {
  if (isSeedAdvertiserId(id)) throw new AdvertiserError('The demo brand cannot be changed.', 403);
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new AdvertiserError('Send a JSON object.');
  const b = body as Record<string, unknown>;
  for (const k of Object.keys(b)) if (!['name', 'website', 'token'].includes(k)) throw new AdvertiserError(`"${k}" cannot be changed here.`);
  let name: string | undefined;
  if (b.name !== undefined) {
    name = clean(b.name);
    if (name.length < 2) throw new AdvertiserError('Brand name is too short (at least 2 characters).');
    if (name.length > ADVERTISER_LIMITS.name) throw new AdvertiserError(`Brand name is too long (at most ${ADVERTISER_LIMITS.name} characters).`);
  }
  const website = b.website === null || b.website === '' ? null : b.website !== undefined ? cleanUrl(b.website, 'Website') : undefined;
  return locked(() => {
    const data = load();
    const a = data.accounts.find((x) => x.id === id);
    if (!a) throw new AdvertiserError('That brand account does not exist.', 404);
    if (name) a.name = name;
    if (website === null) delete a.website;
    else if (website) a.website = website;
    save(data);
    return toPublic(a, data);
  });
}
