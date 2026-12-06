// Signed-in accounts (Supabase Auth user → role, onboarding answers, linked member / brand).
// Rows live in Supabase table `accounts` (server only, secret key). docs/plan/accounts-and-supabase.md
import type { User } from '@supabase/supabase-js';
import type { Account, AccountRoleChoice, ConnectedChannel, OnboardingData, StoredIdentity, AdvertiserSession } from '../api-client';
import { adminClient } from '../supabase/admin';
import { checkMember } from '../store';
import { createAdvertiser, getAdvertiser, requireAdvertiser } from '../advertisers/store';
import { syncData } from '../data/files';

export class AccountError extends Error {
  constructor(message: string, public status = 400) { super(message); this.name = 'StoreError'; }
}

interface AccountRow {
  user_id: string;
  email: string | null;
  name: string | null;
  role: AccountRoleChoice | null;
  onboarded: boolean;
  onboarding: OnboardingData;
  person_id: string | null;
  member_token: string | null;
  advertiser_id: string | null;
  advertiser_token: string | null;
  connections?: { youtube?: ConnectedChannel } | null;
}

/** Whole onboarding object; room for a 12,000-character pasted business brief plus the other answers. */
const MAX_ONBOARDING_BYTES = 48_000;

function nameOf(user: User): string | null {
  const m = user.user_metadata ?? {};
  const n = (typeof m.name === 'string' && m.name) || (typeof m.full_name === 'string' && m.full_name) || null;
  return n ? n.slice(0, 80) : null;
}

function nextFor(r: AccountRow): Account['next'] {
  if (!r.role) return '/onboarding';
  if (!r.onboarded) return r.role === 'creator' ? '/onboarding/creator' : '/onboarding/brand';
  return r.role === 'creator' ? '/home' : '/brand/dashboard';
}

function toAccount(r: AccountRow): Account {
  let member: StoredIdentity | null = null;
  if (r.person_id && r.member_token) {
    const m = checkMember(r.person_id, r.member_token);
    // A replaced or deleted upload no longer matches; the creator re-uploads and links again.
    if (m?.tokenOk) member = { uploaderId: m.id, deleteToken: r.member_token, name: m.name };
  }
  let advertiser: AdvertiserSession | null = null;
  if (r.advertiser_id && r.advertiser_token) {
    const a = getAdvertiser(r.advertiser_id);
    if (a) advertiser = { advertiserId: r.advertiser_id, token: r.advertiser_token, name: a.name };
  }
  return {
    userId: r.user_id, email: r.email, name: r.name, role: r.role, onboarded: r.onboarded,
    onboarding: r.onboarding ?? {}, member, advertiser, connections: r.connections ?? {}, next: nextFor(r),
  };
}

async function getRow(userId: string): Promise<AccountRow | null> {
  const { data, error } = await adminClient().from('accounts').select('*').eq('user_id', userId).maybeSingle();
  if (error) throw new Error(`accounts read failed: ${error.message}`);
  return (data as AccountRow | null) ?? null;
}

async function update(userId: string, patch: Partial<AccountRow>): Promise<AccountRow> {
  const { data, error } = await adminClient().from('accounts').update(patch).eq('user_id', userId).select('*').single();
  if (error) throw new Error(`accounts write failed: ${error.message}`);
  return data as AccountRow;
}

/** The account row for a signed-in user, created on first sight. */
export async function ensureAccount(user: User): Promise<AccountRow> {
  const found = await getRow(user.id);
  if (found) return found;
  const row = { user_id: user.id, email: user.email ?? null, name: nameOf(user) };
  const { error } = await adminClient().from('accounts').upsert(row, { onConflict: 'user_id', ignoreDuplicates: true });
  if (error) throw new Error(`accounts create failed: ${error.message}`);
  const created = await getRow(user.id);
  if (!created) throw new Error('accounts create failed');
  return created;
}

export async function getAccount(user: User): Promise<Account> {
  return toAccount(await ensureAccount(user));
}

export async function setRole(user: User, body: unknown): Promise<Account> {
  const role = (body as { role?: unknown } | null)?.role;
  if (role !== 'creator' && role !== 'advertiser') throw new AccountError('Choose "creator" or "advertiser".');
  const row = await ensureAccount(user);
  if (row.onboarded && row.role !== role) throw new AccountError('This account has finished onboarding as a ' + (row.role === 'creator' ? 'creator' : 'brand') + '. Sign up with another email for the other side.', 409);
  return toAccount(row.role === role ? row : await update(user.id, { role }));
}

function cleanStr(v: unknown, max: number): string | undefined {
  if (typeof v !== 'string') return undefined;
  const s = v.trim().slice(0, max);
  return s || undefined;
}

/** Merges onboarding answers (shallow, nested `handles` / `company` merged one level). */
export async function saveOnboarding(user: User, body: unknown): Promise<Account> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new AccountError('Send the onboarding answers as a JSON object.');
  const b = body as { data?: unknown; done?: unknown };
  const row = await ensureAccount(user);
  let onboarding: OnboardingData = { ...(row.onboarding ?? {}) };
  if (b.data !== undefined) {
    if (!b.data || typeof b.data !== 'object' || Array.isArray(b.data)) throw new AccountError('"data" must be an object.');
    const d = b.data as Record<string, unknown>;
    const merged: Record<string, unknown> = { ...onboarding, ...d };
    for (const k of ['handles', 'company'] as const) {
      const prev = onboarding[k], next = d[k];
      if (next && typeof next === 'object' && !Array.isArray(next)) merged[k] = { ...(prev && typeof prev === 'object' ? prev : {}), ...next };
    }
    for (const k of ['name', 'city', 'niche', 'step'] as const) if (k in d) merged[k] = cleanStr(d[k], 80);
    if ('businessBrief' in d) merged.businessBrief = cleanStr(d.businessBrief, 12_000);
    for (const k of ['about', 'requirements'] as const) if (k in d) merged[k] = cleanStr(d[k], 600);
    if ('goals' in d) merged.goals = Array.isArray(d.goals) ? d.goals.map((g) => cleanStr(g, 80)).filter(Boolean).slice(0, 10) : undefined;
    onboarding = JSON.parse(JSON.stringify(merged)) as OnboardingData; // drops undefined, functions
    if (Buffer.byteLength(JSON.stringify(onboarding)) > MAX_ONBOARDING_BYTES) throw new AccountError('The onboarding answers are too long.', 413);
  }
  const patch: Partial<AccountRow> = { onboarding };
  if (typeof onboarding.name === 'string' && onboarding.name) patch.name = onboarding.name;
  if (b.done === true) {
    if (!row.role) throw new AccountError('Choose creator or brand first.', 409);
    // Creators can finish without an upload and connect their data later (the home page prompts them).
    if (row.role === 'advertiser' && !(row.advertiser_id && getAdvertiser(row.advertiser_id))) {
      throw new AccountError('Create your brand first.', 409);
    }
    patch.onboarded = true;
  }
  return toAccount(await update(user.id, patch));
}

/** Links an uploaded member (the browser holds its delete token from the upload) to this account. */
export async function linkMember(user: User, body: unknown): Promise<Account> {
  const b = (body ?? {}) as { personId?: unknown; token?: unknown };
  const personId = typeof b.personId === 'string' ? b.personId.trim().toLowerCase() : '';
  const token = typeof b.token === 'string' ? b.token : '';
  if (!personId || !token) throw new AccountError('Send personId and token from your upload.');
  let m = checkMember(personId, token);
  if (!m || !m.tokenOk) {
    // The upload may have just been saved by another server instance: pull the latest data and check again.
    await syncData({ force: true });
    m = checkMember(personId, token);
  }
  if (!m) throw new AccountError('That upload was not found. Upload your data again.', 404);
  if (m.isSeed) throw new AccountError('Demo people cannot be linked to an account.', 403);
  if (!m.tokenOk) throw new AccountError('That token does not match this upload.', 403);
  const { data: other, error } = await adminClient().from('accounts').select('user_id').eq('person_id', m.id).neq('user_id', user.id).limit(1);
  if (error) throw new Error(`accounts read failed: ${error.message}`);
  if (other?.length) throw new AccountError('This upload is already linked to another account.', 409);
  const row = await ensureAccount(user);
  const patch: Partial<AccountRow> = { person_id: m.id, member_token: token };
  if (!row.role) patch.role = 'creator';
  return toAccount(await update(user.id, patch));
}

/** Creates the brand for this account, or returns the account when it already has one. */
export async function createBrand(user: User, body: unknown): Promise<Account> {
  const row = await ensureAccount(user);
  if (row.advertiser_id && row.advertiser_token) {
    try {
      requireAdvertiser(row.advertiser_id, row.advertiser_token);
      return toAccount(row);
    } catch { /* gone: create a new one */ }
  }
  const created = await createAdvertiser(body);
  const patch: Partial<AccountRow> = { advertiser_id: created.advertiserId, advertiser_token: created.token };
  if (!row.role) patch.role = 'advertiser';
  return toAccount(await update(user.id, patch));
}

/**
 * Starts onboarding over (testing and "change my mind"): clears the role, answers and onboarded flag, and
 * unlinks the upload and brand. Nothing is deleted: the upload and brand stay in the data, just not linked.
 */
export async function resetAccount(user: User): Promise<Account> {
  await ensureAccount(user);
  return toAccount(await update(user.id, {
    role: null, onboarded: false, onboarding: {},
    person_id: null, member_token: null, advertiser_id: null, advertiser_token: null,
  }));
}
