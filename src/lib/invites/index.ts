// Invites and referral rewards (docs/plan/invites-and-rewards.md). Server only.
// A ledger of pending/earned rewards kept in <WEFT_DATA_DIR or ./data>/invites.json.
// NO MONEY MOVES here: amounts are placeholders from env, payouts are a later, separate decision.
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  Invite, InviteStatus, PersonLite, PublicInvite, RewardEntry, RewardTerms, RewardsSummary,
} from '../api-client';
import { getPerson, type GraphIndex } from '../graph';
import { igKey, igUsername, liKey, liSlugFromUrl } from '../normalize';
import { StoreError, checkMember, getStore } from '../store';
import { INVITE_CODE } from '../store/validate';
import type { IdentityKey, ParsedUpload, Person, PersonId } from '../types';

export const INVITE_LIMITS = {
  note: 280,
  /** New invites one inviter may create in any 24 hours. */
  perDay: 20,
  expiryDays: 30,
  maxBodyBytes: 8_000,
} as const;
const DAY_MS = 24 * 60 * 60 * 1000;

export class InviteError extends StoreError {
  constructor(message: string, status = 400) { super(message, status); this.name = 'InviteError'; }
}

// ---------- terms (placeholders from env) ----------

function envNumber(name: string, fallback: number, max: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 && n <= max ? Math.round(n * 100) / 100 : fallback;
}
/** Reward amounts are config, not decisions: `final` stays false until REFERRAL_TERMS_FINAL=true. */
export function rewardTerms(): RewardTerms {
  return {
    inviterUsd: envNumber('REFERRAL_INVITER_USD', 5, 1000),
    requesterDiscountPct: envNumber('REFERRAL_REQUESTER_DISCOUNT_PCT', 10, 100),
    currency: 'USD',
    final: process.env.REFERRAL_TERMS_FINAL?.trim().toLowerCase() === 'true',
  };
}

// ---------- storage ----------

interface StoredInvite extends Omit<Invite, 'status'> {
  status: InviteStatus;           // as stored; 'sent' may read as 'expired' once past expiresAt
  /** The target's identity keys when invited; a joining uploader must match one of them. */
  targetKeys: IdentityKey[];
  joinedBy?: PersonId;
  expiredAt?: string;             // set when superseded by another invite for the same person
}
interface InvitesFile { version: 1; invites: StoredInvite[]; rewards: RewardEntry[] }

function file(): string {
  const dataDir = process.env.WEFT_DATA_DIR ? path.resolve(process.env.WEFT_DATA_DIR) : path.join(process.cwd(), 'data');
  return path.join(dataDir, 'invites.json');
}
function load(): InvitesFile {
  try {
    const parsed = JSON.parse(fs.readFileSync(file(), 'utf8')) as Partial<InvitesFile>;
    return { version: 1, invites: Array.isArray(parsed.invites) ? parsed.invites : [], rewards: Array.isArray(parsed.rewards) ? parsed.rewards : [] };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') console.warn(`[weft invites] unreadable ${file()}: ${(err as Error).message}`);
    return { version: 1, invites: [], rewards: [] };
  }
}
function save(data: InvitesFile) {
  const target = file();
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, target);
}

/** Serialises read-modify-write cycles within this process (writes themselves are atomic renames). */
const LOCK_KEY = Symbol.for('weft.invites.lock');
function locked<T>(fn: () => T | Promise<T>): Promise<T> {
  const g = globalThis as unknown as Record<symbol, Promise<unknown> | undefined>;
  const run = (g[LOCK_KEY] ?? Promise.resolve()).then(fn, fn);
  g[LOCK_KEY] = run.catch(() => undefined);
  return run;
}

// ---------- helpers ----------

const newCode = () => randomBytes(12).toString('base64url'); // 16 URL-safe chars, 96 bits
const newId = (prefix: string) => `${prefix}_${randomBytes(9).toString('base64url')}`;

function statusAt(inv: StoredInvite, now: number): InviteStatus {
  return inv.status === 'sent' && Date.parse(inv.expiresAt) <= now ? 'expired' : inv.status;
}
const isOpen = (inv: StoredInvite, now: number) => statusAt(inv, now) === 'sent';

function lite(p: Person): PersonLite {
  return { id: p.id, name: p.name, isUploader: p.isUploader, ...(p.company ? { company: p.company } : {}), ...(p.position ? { position: p.position } : {}) };
}
function toInvite(inv: StoredInvite, now: number): Invite {
  const out: Invite & Partial<Pick<StoredInvite, 'targetKeys' | 'joinedBy' | 'expiredAt'>> = { ...inv, status: statusAt(inv, now) };
  delete out.targetKeys; delete out.joinedBy; delete out.expiredAt;
  return out;
}
/** Same person, following aliases (an Instagram-only member who later adds LinkedIn changes canonical id). */
function samePerson(idx: GraphIndex, a: PersonId, b: PersonId): boolean {
  if (a === b) return true;
  const pa = getPerson(idx, a)?.id, pb = getPerson(idx, b)?.id;
  return !!pa && pa === pb;
}
function clean(v: unknown): string {
  return typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : '';
}
function idField(v: unknown, label: string, required: boolean): string | undefined {
  if (v === undefined || v === null || v === '') {
    if (required) throw new InviteError(`Missing "${label}".`);
    return undefined;
  }
  if (typeof v !== 'string') throw new InviteError(`"${label}" must be a string.`);
  const s = v.trim().toLowerCase();
  if (!s || s.length > 300) throw new InviteError(`"${label}" is not a valid id.`);
  return s;
}
/** Identity keys an uploader claims: their LinkedIn slug and Instagram handle. */
export function identityKeysOf(u: ParsedUpload['uploader']): IdentityKey[] {
  const out: IdentityKey[] = [];
  const slug = u.linkedin ? liSlugFromUrl(u.linkedin) : null;
  const handle = u.instagram ? igUsername(u.instagram) : null;
  if (slug) out.push(liKey(slug));
  if (handle) out.push(igKey(handle));
  return out;
}

// ---------- create ----------

/** POST /api/invites. Returns the invite and whether it was newly created (false: the existing open one). */
export async function createInvite(body: unknown): Promise<{ invite: Invite; created: boolean }> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new InviteError('Body must be a JSON object.');
  const b = body as Record<string, unknown>;
  const inviterRaw = idField(b.inviter, 'inviter', true)!;
  const targetRaw = idField(b.target, 'target', true)!;
  const requesterRaw = idField(b.requestedBy, 'requestedBy', false);
  const token = typeof b.inviterToken === 'string' ? b.inviterToken.trim() : '';
  if (b.note !== undefined && b.note !== null && typeof b.note !== 'string') throw new InviteError('"note" must be a string.');
  const note = clean(b.note);
  if (note.length > INVITE_LIMITS.note) throw new InviteError(`The note is too long (at most ${INVITE_LIMITS.note} characters).`);

  // Inviter: a member proving it with their delete token. Seed personas have no token; for the demo
  // they may invite without one (they are fictional and their data is read-only).
  const inviter = checkMember(inviterRaw, token);
  if (!inviter) throw new InviteError('Only Weft members can send invites.', 403);
  if (!inviter.isSeed && !inviter.tokenOk) throw new InviteError('That token does not match the inviter.', 403);

  const idx = await getStore().getIndex();
  const target = getPerson(idx, targetRaw);
  if (!target) throw new InviteError('That person is not in the web.', 404);
  if (target.id === inviter.id) throw new InviteError('You cannot invite yourself.', 400);
  if (target.isUploader) throw new InviteError(`${target.name} is already on Weft.`, 409);

  let requester: Person | null = null;
  if (requesterRaw) {
    const r = checkMember(requesterRaw);
    if (!r) throw new InviteError('The person asking for the intro must be a Weft member.', 400);
    if (r.id !== inviter.id) requester = getPerson(idx, r.id);
  }
  const inviterPerson = getPerson(idx, inviter.id)!;

  return locked(() => {
    const data = load();
    const now = Date.now();
    const existing = data.invites.find((i) => isOpen(i, now) && samePerson(idx, i.inviter.id, inviter.id) && samePerson(idx, i.target.id, target.id));
    if (existing) return { invite: toInvite(existing, now), created: false };

    const recent = data.invites.filter((i) => samePerson(idx, i.inviter.id, inviter.id) && now - Date.parse(i.createdAt) < DAY_MS).length;
    if (recent >= INVITE_LIMITS.perDay) {
      throw new InviteError(`You have sent ${INVITE_LIMITS.perDay} invites today. Try again tomorrow.`, 429);
    }

    const terms = rewardTerms();
    const createdAt = new Date(now).toISOString();
    const codes = new Set(data.invites.map((i) => i.code));
    let code = newCode();
    while (codes.has(code)) code = newCode();
    const inv: StoredInvite = {
      id: newId('inv'), code, createdAt,
      expiresAt: new Date(now + INVITE_LIMITS.expiryDays * DAY_MS).toISOString(),
      status: 'sent',
      inviter: lite(inviterPerson), target: lite(target), targetKeys: [...target.keys],
      ...(requester ? { requestedBy: lite(requester) } : {}),
      ...(note ? { note } : {}),
      reward: terms,
    };
    data.invites.push(inv);
    data.rewards.push({ id: newId('rwd'), personId: inviterPerson.id, inviteId: inv.id, kind: 'referral', amountUsd: terms.inviterUsd, status: 'pending', createdAt });
    if (requester) {
      data.rewards.push({ id: newId('rwd'), personId: requester.id, inviteId: inv.id, kind: 'intro_discount', discountPct: terms.requesterDiscountPct, status: 'pending', createdAt });
    }
    save(data);
    return { invite: toInvite(inv, now), created: true };
  });
}

// ---------- read ----------

/** GET /api/invites/[code]: names and terms only; null when the code is unknown. */
export async function publicInvite(code: string): Promise<PublicInvite | null> {
  if (typeof code !== 'string' || !INVITE_CODE.test(code)) return null;
  const inv = load().invites.find((i) => i.code === code);
  if (!inv) return null;
  const firstName = inv.target.name.trim().split(/\s+/)[0] || inv.target.name;
  return {
    code: inv.code, status: statusAt(inv, Date.now()), expiresAt: inv.expiresAt,
    inviterName: inv.inviter.name, targetFirstName: firstName,
    ...(inv.requestedBy ? { requesterName: inv.requestedBy.name } : {}),
    ...(inv.note ? { note: inv.note } : {}),
    reward: inv.reward,
  };
}

/**
 * GET /api/rewards. Real members must present their delete token (403 otherwise). Seed personas have
 * no token, so for the demo their (fictional) summary is readable without one.
 */
export async function rewardsSummary(uploader: PersonId, token?: string | null): Promise<RewardsSummary> {
  const m = checkMember(uploader, token);
  if (!m || (!m.isSeed && !m.tokenOk)) throw new InviteError('Unknown member or wrong token.', 403);
  const idx = await getStore().getIndex();
  const data = load();
  const now = Date.now();
  const byId = new Map(data.invites.map((i) => [i.id, i]));
  // Pending entries of invites that expired can never be earned, so they are left out.
  const entries = data.rewards
    .filter((e) => samePerson(idx, e.personId, m.id))
    .filter((e) => e.status === 'earned' || (byId.has(e.inviteId) && isOpen(byId.get(e.inviteId)!, now)))
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
  const sum = (status: RewardEntry['status']) =>
    Math.round(entries.filter((e) => e.status === status).reduce((t, e) => t + (e.amountUsd ?? 0), 0) * 100) / 100;
  const invitesSent = data.invites
    .filter((i) => samePerson(idx, i.inviter.id, m.id))
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0))
    .map((i) => toInvite(i, now));
  return {
    terms: rewardTerms(),
    earnedUsd: sum('earned'),
    pendingUsd: sum('pending'),
    discountPct: Math.max(0, ...entries.filter((e) => e.status === 'earned').map((e) => e.discountPct ?? 0)),
    entries,
    invitesSent,
  };
}

// ---------- join (called after a successful upload) ----------

/** True when any of this uploader's identities already belongs to a member (a re-upload earns nothing). */
export function isExistingMember(u: ParsedUpload['uploader']): boolean {
  return identityKeysOf(u).some((k) => checkMember(k) !== null);
}

/**
 * Completes an invite for a new member. The invite whose code was used wins when it is open and the
 * uploader's LinkedIn slug or Instagram handle matches its target; with no usable code the oldest open
 * invite for this person wins. Every other open invite for the person expires (one reward per member).
 * A bad, expired or mismatched code credits nothing. Never throws: the upload has already succeeded.
 */
export async function completeInviteOnJoin(
  uploader: ParsedUpload['uploader'], inviteCode: string | undefined, uploaderId: PersonId, wasMember: boolean,
): Promise<{ inviterName: string; requesterName?: string } | undefined> {
  if (wasMember) return undefined;
  const keys = new Set(identityKeysOf(uploader));
  if (keys.size === 0) return undefined;
  try {
    return await locked(() => {
      const data = load();
      const now = Date.now();
      const matches = (i: StoredInvite) => i.targetKeys.some((k) => keys.has(k));
      if (data.invites.some((i) => i.status === 'joined' && matches(i))) return undefined; // already rewarded once
      const open = data.invites.filter((i) => isOpen(i, now) && matches(i));
      if (open.length === 0) return undefined;
      const byCode = inviteCode ? data.invites.find((i) => i.code === inviteCode) : undefined;
      // A code that exists but is not this person's, or is no longer open, credits nothing.
      if (byCode && !open.includes(byCode)) return undefined;
      const winner = byCode ?? [...open].sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))[0];
      const at = new Date(now).toISOString();
      winner.status = 'joined';
      winner.joinedAt = at;
      winner.joinedBy = uploaderId;
      for (const e of data.rewards) if (e.inviteId === winner.id && e.status === 'pending') { e.status = 'earned'; e.earnedAt = at; }
      for (const i of open) if (i !== winner) { i.status = 'expired'; i.expiredAt = at; }
      save(data);
      return { inviterName: winner.inviter.name, ...(winner.requestedBy ? { requesterName: winner.requestedBy.name } : {}) };
    });
  } catch (err) {
    console.error('[weft invites] could not complete invite after upload', err);
    return undefined;
  }
}
