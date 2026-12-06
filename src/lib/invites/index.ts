// Invites and referral rewards (docs/plan/invites-and-rewards.md). Server only.
// A ledger of pending/earned rewards kept in <WEFT_DATA_DIR or ./data>/invites.json.
// NO MONEY MOVES here: amounts are placeholders from env, payouts are a later, separate decision.
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { INVITE_CHANNELS } from '../api-client';
import type {
  Invite, InviteChannel, InviteStatus, InviteTargetStatus, PersonLite, PublicInvite, RewardEntry, RewardTerms, RewardsSummary,
} from '../api-client';
import { getPerson, type GraphIndex } from '../graph';
import { igKey, igUsername, liKey, liSlugFromUrl } from '../normalize';
import { StoreError, checkMember, getStore } from '../store';
import { INVITE_CODE } from '../store/validate';
import type { IdentityKey, ParsedUpload, Person, PersonId } from '../types';
import { mirrorWrite } from '../data/files';

export const INVITE_LIMITS = {
  note: 280,
  /** New invites one inviter may create in any 24 hours. */
  perDay: 20,
  expiryDays: 30,
  maxBodyBytes: 8_000,
  /** A general-link join earns rewards only with at least this many LinkedIn connections + Instagram followers/following. */
  minGeneralRows: 10,
} as const;
const DAY_MS = 24 * 60 * 60 * 1000;

export class InviteError extends StoreError {
  constructor(message: string, status = 400) { super(message, status); this.name = 'InviteError'; }
}

// ---------- terms (placeholders from env) ----------

function envNumber(name: string, fallback: number, max: number, integer = false): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0 || n > max) return fallback;
  return integer ? Math.floor(n) : Math.round(n * 100) / 100;
}
/** Days a general link stays usable (REFERRAL_GENERAL_EXPIRY_DAYS, default 90). */
export function generalExpiryDays(): number {
  return Math.max(1, envNumber('REFERRAL_GENERAL_EXPIRY_DAYS', 90, 3650, true));
}
/** Reward amounts are config, not decisions: `final` stays false until REFERRAL_TERMS_FINAL=true. */
export function rewardTerms(): RewardTerms {
  return {
    inviterUsd: envNumber('REFERRAL_INVITER_USD', 5, 1000),
    requesterDiscountPct: envNumber('REFERRAL_REQUESTER_DISCOUNT_PCT', 10, 100),
    joinerDiscountPct: envNumber('REFERRAL_JOINER_DISCOUNT_PCT', 20, 100),
    generalMonthlyCap: envNumber('REFERRAL_GENERAL_MONTHLY_CAP', 10, 10_000, true),
    currency: 'USD',
    final: process.env.REFERRAL_TERMS_FINAL?.trim().toLowerCase() === 'true',
  };
}

// ---------- storage ----------

/** One new member joining through a general link. */
interface GeneralJoin {
  by: PersonId;
  keys: IdentityKey[];            // the joiner's identity keys, so they can never earn a second time
  at: string;
  counted: boolean;               // had real data (counts in joinedCount)
  rewarded: boolean;              // the inviter earned a referral (false when thin data or over the monthly cap)
}
interface StoredInvite extends Omit<Invite, 'status'> {
  status: InviteStatus;           // as stored; 'sent' may read as 'expired' once past expiresAt
  /** The target's identity keys when invited; a joining uploader must match one of them. Empty for a general link. */
  targetKeys: IdentityKey[];
  joinedBy?: PersonId;
  expiredAt?: string;             // set when superseded by another invite for the same person
  joins?: GeneralJoin[];          // general links only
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
  mirrorWrite(target);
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
const isGeneral = (inv: StoredInvite) => inv.kind === 'general';
const byCreated = (a: { createdAt: string }, b: { createdAt: string }) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0);

function lite(p: Person): PersonLite {
  return { id: p.id, name: p.name, isUploader: p.isUploader, ...(p.company ? { company: p.company } : {}), ...(p.position ? { position: p.position } : {}) };
}
function toInvite(inv: StoredInvite, now: number): Invite {
  const out: Invite & Partial<Pick<StoredInvite, 'targetKeys' | 'joinedBy' | 'expiredAt'>> = { ...inv, status: statusAt(inv, now) };
  delete out.targetKeys; delete out.joinedBy; delete out.expiredAt; delete (out as { joins?: unknown }).joins;
  if (!out.kind) out.kind = 'person';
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

/**
 * POST /api/invites. Returns the invite and whether it was newly created (false: the existing open one).
 * Without `target` it is the member's general link: one open link per member, re-requesting returns it.
 */
export async function createInvite(body: unknown): Promise<{ invite: Invite; created: boolean }> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new InviteError('Body must be a JSON object.');
  const b = body as Record<string, unknown>;
  const inviterRaw = idField(b.inviter, 'inviter', true)!;
  const targetRaw = idField(b.target, 'target', false);
  const requesterRaw = idField(b.requestedBy, 'requestedBy', false);
  const token = typeof b.inviterToken === 'string' ? b.inviterToken.trim() : '';
  if (b.note !== undefined && b.note !== null && typeof b.note !== 'string') throw new InviteError('"note" must be a string.');
  const note = clean(b.note);
  if (note.length > INVITE_LIMITS.note) throw new InviteError(`The note is too long (at most ${INVITE_LIMITS.note} characters).`);
  if (!targetRaw && requesterRaw) throw new InviteError('A general invite link has no "requestedBy"; name a "target" for a personal invite.');

  // Inviter: a member proving it with their delete token. Seed personas have no token; for the demo
  // they may invite without one (they are fictional and their data is read-only).
  const inviter = checkMember(inviterRaw, token);
  if (!inviter) throw new InviteError('Only Stan Campaigns members can send invites.', 403);
  if (!inviter.isSeed && !inviter.tokenOk) throw new InviteError('That token does not match the inviter.', 403);

  const idx = await getStore().getIndex();
  const inviterPerson = getPerson(idx, inviter.id)!;
  if (!targetRaw) return createGeneral(idx, inviterPerson, note);

  const target = getPerson(idx, targetRaw);
  if (!target) throw new InviteError('That person is not in the web.', 404);
  if (target.id === inviter.id) throw new InviteError('You cannot invite yourself.', 400);
  if (target.isUploader) throw new InviteError(`${target.name} is already on Stan Campaigns.`, 409);

  let requester: Person | null = null;
  if (requesterRaw) {
    const r = checkMember(requesterRaw);
    if (!r) throw new InviteError('The person asking for the intro must be a Stan Campaigns member.', 400);
    if (r.id !== inviter.id) requester = getPerson(idx, r.id);
  }

  return locked(() => {
    const data = load();
    const now = Date.now();
    const existing = data.invites.find((i) => !isGeneral(i) && isOpen(i, now) && samePerson(idx, i.inviter.id, inviter.id) && !!i.target && samePerson(idx, i.target.id, target.id));
    if (existing) return { invite: toInvite(existing, now), created: false };

    const recent = data.invites.filter((i) => !isGeneral(i) && samePerson(idx, i.inviter.id, inviter.id) && now - Date.parse(i.createdAt) < DAY_MS).length;
    if (recent >= INVITE_LIMITS.perDay) {
      throw new InviteError(`You have sent ${INVITE_LIMITS.perDay} invites today. Try again tomorrow.`, 429);
    }

    const terms = rewardTerms();
    const createdAt = new Date(now).toISOString();
    const inv: StoredInvite = {
      id: newId('inv'), code: uniqueCode(data), createdAt,
      expiresAt: new Date(now + INVITE_LIMITS.expiryDays * DAY_MS).toISOString(),
      kind: 'person', status: 'sent',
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

function uniqueCode(data: InvitesFile): string {
  const codes = new Set(data.invites.map((i) => i.code));
  let code = newCode();
  while (codes.has(code)) code = newCode();
  return code;
}

/** The member's reusable general link: no target, no requester, no pending entries (rewards are written on join). */
function createGeneral(idx: GraphIndex, inviterPerson: Person, note: string): Promise<{ invite: Invite; created: boolean }> {
  return locked(() => {
    const data = load();
    const now = Date.now();
    const existing = data.invites.find((i) => isGeneral(i) && isOpen(i, now) && samePerson(idx, i.inviter.id, inviterPerson.id));
    if (existing) return { invite: toInvite(existing, now), created: false };
    const inv: StoredInvite = {
      id: newId('inv'), code: uniqueCode(data), createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + generalExpiryDays() * DAY_MS).toISOString(),
      kind: 'general', status: 'sent', joinedCount: 0,
      inviter: lite(inviterPerson), targetKeys: [], joins: [],
      ...(note ? { note } : {}),
      reward: rewardTerms(),
    };
    data.invites.push(inv);
    save(data);
    return { invite: toInvite(inv, now), created: true };
  });
}

// ---------- sending ----------

const MAX_SENDS = 20;

/** POST /api/invites/[code]: the inviter pressed a send button (LinkedIn, text, email, share, copy). */
export async function markInviteSent(code: string, body: unknown): Promise<Invite> {
  if (typeof code !== 'string' || !INVITE_CODE.test(code)) throw new InviteError('That invite link is not valid.', 404);
  const b = (body && typeof body === 'object' && !Array.isArray(body) ? body : {}) as Record<string, unknown>;
  const via = b.via as InviteChannel;
  if (!INVITE_CHANNELS.includes(via)) throw new InviteError(`"via" must be one of: ${INVITE_CHANNELS.join(', ')}.`);
  const inviterRaw = idField(b.inviter, 'inviter', true)!;
  const token = typeof b.inviterToken === 'string' ? b.inviterToken.trim() : '';
  const m = checkMember(inviterRaw, token);
  if (!m || (!m.isSeed && !m.tokenOk)) throw new InviteError('Only the person who made this invite can mark it sent.', 403);
  const idx = await getStore().getIndex();
  return locked(() => {
    const data = load();
    const inv = data.invites.find((i) => i.code === code);
    if (!inv) throw new InviteError('That invite link is not valid.', 404);
    if (!samePerson(idx, inv.inviter.id, m.id)) throw new InviteError('Only the person who made this invite can mark it sent.', 403);
    const now = new Date().toISOString();
    inv.sends = [...(inv.sends ?? []), { via, at: now }].slice(-MAX_SENDS);
    inv.lastSentAt = now;
    save(data);
    return toInvite(inv, Date.now());
  });
}

/** GET /api/invites/status: the viewer's invite state for one person, and where to reach them. */
export async function inviteStatusFor(inviter: PersonId, token: string | null | undefined, targetId: PersonId): Promise<InviteTargetStatus> {
  const m = checkMember(inviter, token);
  if (!m || (!m.isSeed && !m.tokenOk)) throw new InviteError('Unknown member or wrong token.', 403);
  const idx = await getStore().getIndex();
  const target = getPerson(idx, targetId);
  if (!target) throw new InviteError('That person is not in the web.', 404);
  const keys = target.keys ?? [];
  const contact: InviteTargetStatus['contact'] = {};
  const li = keys.find((k) => k.startsWith('li:'));
  if (target.profileUrl && /^https:\/\/([a-z]+\.)?linkedin\.com\//i.test(target.profileUrl)) contact.linkedinUrl = target.profileUrl;
  else if (li) contact.linkedinUrl = `https://www.linkedin.com/in/${encodeURIComponent(li.slice(3))}`;
  const ig = keys.find((k) => k.startsWith('ig:'));
  if (ig) contact.instagramUrl = `https://www.instagram.com/${encodeURIComponent(ig.slice(3))}/`;
  const now = Date.now();
  const forTarget = load().invites.filter((i) => !isGeneral(i) && !!i.target && samePerson(idx, i.target.id, target.id));
  const mine = forTarget.filter((i) => samePerson(idx, i.inviter.id, m.id)).sort(byCreated);
  const newest = mine[mine.length - 1];
  const othersInvited = new Set(forTarget.filter((i) => !samePerson(idx, i.inviter.id, m.id) && isOpen(i, now)).map((i) => i.inviter.id)).size;
  const joined = mine.find((i) => i.status === 'joined');
  const status: InviteTargetStatus['status'] = joined ? 'joined' : target.isUploader ? 'member' : !newest ? 'none' : statusAt(newest, now) === 'sent' ? 'sent' : 'expired';
  const shown = joined ?? newest;
  return { target: lite(target), status, ...(shown ? { invite: toInvite(shown, now) } : {}), othersInvited, contact };
}

// ---------- read ----------

/** GET /api/invites/[code]: names and terms only; null when the code is unknown. */
export async function publicInvite(code: string): Promise<PublicInvite | null> {
  if (typeof code !== 'string' || !INVITE_CODE.test(code)) return null;
  const inv = load().invites.find((i) => i.code === code);
  if (!inv) return null;
  const firstName = inv.target ? inv.target.name.trim().split(/\s+/)[0] || inv.target.name : undefined;
  return {
    code: inv.code, status: statusAt(inv, Date.now()), expiresAt: inv.expiresAt,
    kind: inv.kind ?? 'person',
    inviterName: inv.inviter.name,
    ...(firstName ? { targetFirstName: firstName } : {}),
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

/** LinkedIn connections plus Instagram followers and following in an upload. */
export function uploadRows(upload: Pick<ParsedUpload, 'linkedin' | 'instagram'>): number {
  return (upload.linkedin?.connections.length ?? 0) + (upload.instagram?.followers.length ?? 0) + (upload.instagram?.following.length ?? 0);
}

export interface JoinCredit { inviterName: string; requesterName?: string; welcomeDiscountPct?: number }

/**
 * Completes an invite for a new member. Never throws: the upload has already succeeded.
 * - A general code (open, not the inviter's own) wins: the general link gets the credit and every open
 *   person invite for this member expires. The inviter earns a referral only when the upload has real data
 *   (INVITE_LIMITS.minGeneralRows) and they are under `generalMonthlyCap` general rewards this calendar month;
 *   over the cap the join still counts in `joinedCount`. Thin uploads earn nothing at all.
 * - Otherwise the person invite whose code was used wins when it is open and the uploader's LinkedIn slug
 *   or Instagram handle matches its target; with no usable code the oldest open person invite wins, and the
 *   other open invites for the person expire. A bad, expired or mismatched code credits nothing.
 * - Every credited join also gives the new member an earned `welcome_discount` (`joinerDiscountPct`).
 * One reward per new member, across both kinds: anyone who joined before earns nothing again.
 */
export async function completeInviteOnJoin(
  upload: Pick<ParsedUpload, 'uploader' | 'linkedin' | 'instagram'>, inviteCode: string | undefined, uploaderId: PersonId, wasMember: boolean,
): Promise<JoinCredit | undefined> {
  if (wasMember) return undefined;
  const keys = new Set(identityKeysOf(upload.uploader));
  if (keys.size === 0) return undefined;
  try {
    const idx = await getStore().getIndex();
    return await locked(() => {
      const data = load();
      const now = Date.now();
      const at = new Date(now).toISOString();
      const terms = rewardTerms();
      const matches = (i: StoredInvite) => i.targetKeys.some((k) => keys.has(k));
      const joinedBefore = data.invites.some((i) =>
        (i.status === 'joined' && matches(i)) || (i.joins ?? []).some((j) => j.keys.some((k) => keys.has(k))));
      if (joinedBefore) return undefined; // already joined once through an invite
      const open = data.invites.filter((i) => !isGeneral(i) && isOpen(i, now) && matches(i));
      const byCode = inviteCode ? data.invites.find((i) => i.code === inviteCode) : undefined;
      const welcome = (inviteId: string) =>
        data.rewards.push({ id: newId('rwd'), personId: uploaderId, inviteId, kind: 'welcome_discount', discountPct: terms.joinerDiscountPct, status: 'earned', createdAt: at, earnedAt: at });

      if (byCode && isGeneral(byCode)) {
        if (!isOpen(byCode, now)) return undefined;
        const inviterId = byCode.inviter.id;
        if (keys.has(inviterId as IdentityKey) || samePerson(idx, inviterId, uploaderId)) return undefined; // not your own link
        const counted = uploadRows(upload) >= INVITE_LIMITS.minGeneralRows;
        const monthStart = new Date(Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), 1)).toISOString();
        const generalIds = new Set(data.invites.filter(isGeneral).map((i) => i.id));
        const thisMonth = data.rewards.filter((e) => e.kind === 'referral' && generalIds.has(e.inviteId) && samePerson(idx, e.personId, inviterId) && (e.earnedAt ?? e.createdAt) >= monthStart).length;
        const rewarded = counted && thisMonth < terms.generalMonthlyCap;
        (byCode.joins ??= []).push({ by: uploaderId, keys: [...keys], at, counted, rewarded });
        if (!counted) { save(data); return undefined; } // thin upload: recorded so it can never earn later, pays nothing
        byCode.joinedCount = (byCode.joinedCount ?? 0) + 1;
        if (rewarded) {
          data.rewards.push({ id: newId('rwd'), personId: inviterId, inviteId: byCode.id, kind: 'referral', amountUsd: byCode.reward.inviterUsd, status: 'earned', createdAt: at, earnedAt: at });
        }
        welcome(byCode.id);
        for (const i of open) { i.status = 'expired'; i.expiredAt = at; }
        save(data);
        return { inviterName: byCode.inviter.name, welcomeDiscountPct: terms.joinerDiscountPct };
      }

      if (open.length === 0) return undefined;
      // A code that exists but is not this person's, or is no longer open, credits nothing.
      if (byCode && !open.includes(byCode)) return undefined;
      const winner = byCode ?? [...open].sort(byCreated)[0];
      winner.status = 'joined';
      winner.joinedAt = at;
      winner.joinedBy = uploaderId;
      for (const e of data.rewards) if (e.inviteId === winner.id && e.status === 'pending') { e.status = 'earned'; e.earnedAt = at; }
      for (const i of open) if (i !== winner) { i.status = 'expired'; i.expiredAt = at; }
      welcome(winner.id);
      save(data);
      return {
        inviterName: winner.inviter.name,
        ...(winner.requestedBy ? { requesterName: winner.requestedBy.name } : {}),
        welcomeDiscountPct: terms.joinerDiscountPct,
      };
    });
  } catch (err) {
    console.error('[weft invites] could not complete invite after upload', err);
    return undefined;
  }
}
