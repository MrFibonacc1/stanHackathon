// Invites and referral rewards against the real seed and a temp data dir.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { POST as uploadRoute } from '@/app/api/upload/route';
import type { UploadResult } from '../../api-client';
import { getStore } from '../../store';
import type { Person } from '../../types';
import { INVITE_LIMITS, createInvite, publicInvite, rewardTerms, rewardsSummary } from '../index';

const MAYA = 'li:maya-chen-to';
const PRIYA = 'li:priya-nair-design';
let tmp: string;
let strangers: Person[] = [];
let next = 0;
/** A fresh non-member with a LinkedIn key, so each test works on its own person. */
const stranger = () => strangers[next++];
const slugOf = (p: Person) => p.keys.find((k) => k.startsWith('li:'))!.slice(3);

function payload(uploader: { name: string; linkedin?: string; instagram?: string }, inviteCode?: string) {
  return {
    version: 1, ...(inviteCode ? { inviteCode } : {}), uploader,
    consent: { acceptedAt: '2026-12-05T10:00:00.000Z', shareContactsInWeb: true },
    linkedin: {
      connections: [{ slug: 'maya-chen-to', firstName: 'Maya', lastName: 'Chen', connectedOn: '2026-01-10' }],
      positions: [], education: [], skills: [],
    },
    stats: { rowsSeen: 1, rowsDropped: 0 },
  };
}
async function upload(body: unknown): Promise<{ status: number; result: UploadResult }> {
  const res = await uploadRoute(new Request('http://x/api/upload', { method: 'POST', body: JSON.stringify(body) }));
  return { status: res.status, result: (await res.json()) as UploadResult };
}
async function rejects(body: unknown, status: number) {
  await expect(createInvite(body)).rejects.toMatchObject({ status });
}

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'weft-invites-'));
  process.env.WEFT_DATA_DIR = tmp;
  const idx = await getStore().getIndex();
  strangers = [...idx.people.values()].filter((p) => !p.isUploader && p.keys.some((k) => k.startsWith('li:')) && /\s/.test(p.name));
  expect(strangers.length).toBeGreaterThan(40);
});
afterEach(() => { vi.useRealTimers(); });
afterAll(() => {
  delete process.env.WEFT_DATA_DIR;
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('terms', () => {
  it('defaults to placeholders and reads env', () => {
    expect(rewardTerms()).toEqual({ inviterUsd: 5, requesterDiscountPct: 10, currency: 'USD', final: false });
    vi.stubEnv('REFERRAL_INVITER_USD', '7.5');
    vi.stubEnv('REFERRAL_REQUESTER_DISCOUNT_PCT', 'nonsense');
    vi.stubEnv('REFERRAL_TERMS_FINAL', 'true');
    expect(rewardTerms()).toEqual({ inviterUsd: 7.5, requesterDiscountPct: 10, currency: 'USD', final: true });
    vi.unstubAllEnvs();
  });
});

describe('creating invites', () => {
  it('lets a seed persona invite a non-member, with an unguessable code, and dedupes', async () => {
    const target = stranger();
    const { invite, created } = await createInvite({ inviter: PRIYA, target: target.id, requestedBy: MAYA, note: '  Hi there  ' });
    expect(created).toBe(true);
    expect(invite.code).toMatch(/^[A-Za-z0-9_-]{16}$/);
    expect(invite).toMatchObject({ status: 'sent', inviter: { id: PRIYA }, target: { id: target.id }, requestedBy: { id: MAYA }, note: 'Hi there' });
    expect(Date.parse(invite.expiresAt) - Date.parse(invite.createdAt)).toBe(30 * 24 * 3600 * 1000);
    const again = await createInvite({ inviter: PRIYA, target: target.id });
    expect(again).toMatchObject({ created: false, invite: { code: invite.code, id: invite.id } });
    const other = await createInvite({ inviter: PRIYA, target: stranger().id });
    expect(other.invite.code).not.toBe(invite.code);
  });

  it('validates inviter, target, requester and note', async () => {
    const t = stranger().id;
    await rejects(null, 400);
    await rejects({ inviter: PRIYA }, 400);
    await rejects({ inviter: 'li:not-a-member-zz', target: t }, 403);
    await rejects({ inviter: PRIYA, target: 'li:nobody-anywhere-zz' }, 404);
    await rejects({ inviter: PRIYA, target: 'li:omar-haddad' }, 409);      // a seed persona is never a target
    await rejects({ inviter: PRIYA, target: PRIYA }, 400);                  // not yourself
    await rejects({ inviter: PRIYA, target: t, requestedBy: stranger().id }, 400); // requester must be a member
    await rejects({ inviter: PRIYA, target: t, note: 'x'.repeat(281) }, 400);
  });

  it('requires a real member to prove it with their delete token', async () => {
    const { status, result } = await upload(payload({ name: 'Token Tester', linkedin: 'token-tester-zz' }));
    expect(status).toBe(201);
    const t = stranger().id;
    await rejects({ inviter: result.uploaderId, target: t }, 403);
    await rejects({ inviter: result.uploaderId, target: t, inviterToken: 'wrong-token-value-here' }, 403);
    const ok = await createInvite({ inviter: result.uploaderId, target: t, inviterToken: result.deleteToken });
    expect(ok.created).toBe(true);
    await expect(rewardsSummary(result.uploaderId)).rejects.toMatchObject({ status: 403 });
    await expect(rewardsSummary(result.uploaderId, 'nope')).rejects.toMatchObject({ status: 403 });
    expect((await rewardsSummary(result.uploaderId, result.deleteToken)).pendingUsd).toBe(5);
  });

  it('rate-limits new invites per inviter per day, but still returns existing ones', async () => {
    const { result } = await upload(payload({ name: 'Busy Inviter', linkedin: 'busy-inviter-zz' }));
    const me = { inviter: result.uploaderId, inviterToken: result.deleteToken };
    const first = stranger().id;
    await createInvite({ ...me, target: first });
    for (let i = 1; i < INVITE_LIMITS.perDay; i++) await createInvite({ ...me, target: stranger().id });
    await rejects({ ...me, target: stranger().id }, 429);
    expect((await createInvite({ ...me, target: first })).created).toBe(false);
  });
});

describe('joining', () => {
  it('credits both entries on a matching identity and expires the other open invites for that person', async () => {
    const target = stranger();
    const priya = await createInvite({ inviter: PRIYA, target: target.id, requestedBy: MAYA });
    const omar = await createInvite({ inviter: 'li:omar-haddad', target: target.id });
    const priyaBefore = await rewardsSummary(PRIYA);
    const mayaBefore = await rewardsSummary(MAYA);

    const { status, result } = await upload(payload({ name: target.name, linkedin: slugOf(target) }, priya.invite.code));
    expect(status).toBe(201);
    expect(result.invite).toEqual({ inviterName: 'Priya Nair', requesterName: 'Maya Chen' });

    expect((await publicInvite(priya.invite.code))!.status).toBe('joined');
    expect((await publicInvite(omar.invite.code))!.status).toBe('expired');
    const priyaAfter = await rewardsSummary(PRIYA);
    expect(priyaAfter.earnedUsd).toBe(priyaBefore.earnedUsd + 5);
    expect(priyaAfter.pendingUsd).toBe(priyaBefore.pendingUsd - 5);
    expect(priyaAfter.invitesSent.find((i) => i.id === priya.invite.id)).toMatchObject({ status: 'joined' });
    const maya = await rewardsSummary(MAYA);
    expect(maya.discountPct).toBe(10);
    expect(mayaBefore.discountPct).toBe(0);
    expect(maya.entries.find((e) => e.inviteId === priya.invite.id)).toMatchObject({ kind: 'intro_discount', status: 'earned' });
    const omarSummary = await rewardsSummary('li:omar-haddad');
    expect(omarSummary.entries.some((e) => e.inviteId === omar.invite.id)).toBe(false); // expired pending entry dropped

    // A re-upload (or delete + upload again) earns nothing a second time.
    const again = await upload(payload({ name: target.name, linkedin: slugOf(target) }, priya.invite.code));
    expect(again.result.invite).toBeUndefined();
  });

  it('credits nothing on a mismatched identity, but the upload succeeds', async () => {
    const target = stranger();
    const { invite } = await createInvite({ inviter: PRIYA, target: target.id });
    const { status, result } = await upload(payload({ name: 'Someone Else', linkedin: 'someone-else-zz' }, invite.code));
    expect(status).toBe(201);
    expect(result.uploaderId).toBe('li:someone-else-zz');
    expect(result.invite).toBeUndefined();
    expect((await publicInvite(invite.code))!.status).toBe('sent');
    // A malformed code is dropped, never an error.
    expect((await upload(payload({ name: 'Bad Code', linkedin: 'bad-code-zz' }, 'x!'))).status).toBe(201);
  });

  it('matches by Instagram handle too', async () => {
    const idx = await getStore().getIndex();
    const target = [...idx.people.values()].find((p) => !p.isUploader && p.keys.length === 1 && p.keys[0].startsWith('ig:'))!;
    const { invite } = await createInvite({ inviter: PRIYA, target: target.id });
    const { result } = await upload(payload({ name: 'Ig Person', instagram: target.keys[0].slice(3) }, invite.code));
    expect(result.invite).toEqual({ inviterName: 'Priya Nair' });
  });

  it('expires invites after 30 days: the code then credits nothing', async () => {
    const target = stranger();
    const { invite } = await createInvite({ inviter: PRIYA, target: target.id, requestedBy: MAYA });
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 31 * 24 * 3600 * 1000);
    expect((await publicInvite(invite.code))!.status).toBe('expired');
    const { status, result } = await upload(payload({ name: target.name, linkedin: slugOf(target) }, invite.code));
    expect(status).toBe(201);
    expect(result.invite).toBeUndefined();
    expect((await rewardsSummary(PRIYA)).entries.some((e) => e.inviteId === invite.id)).toBe(false);
  });
});

describe('public view and summary', () => {
  it('shows only names and terms, with the target first name only', async () => {
    const target = stranger();
    const { invite } = await createInvite({ inviter: PRIYA, target: target.id, requestedBy: MAYA, note: 'Meet Maya' });
    const pub = await publicInvite(invite.code);
    expect(pub).toEqual({
      code: invite.code, status: 'sent', expiresAt: invite.expiresAt,
      inviterName: 'Priya Nair', targetFirstName: target.name.split(' ')[0], requesterName: 'Maya Chen', note: 'Meet Maya',
      reward: rewardTerms(),
    });
    const text = JSON.stringify(pub);
    expect(text).not.toContain('li:');
    expect(text).not.toContain('ig:');
    expect(text).not.toContain(target.name.split(' ').slice(1).join(' '));
    expect(await publicInvite('doesnotexist123')).toBeNull();
    expect(await publicInvite('../etc')).toBeNull();
  });

  it('totals earned and pending rewards for a member', async () => {
    const { result } = await upload(payload({ name: 'Sum Tester', linkedin: 'sum-tester-zz' }));
    const me = { inviter: result.uploaderId, inviterToken: result.deleteToken };
    const a = stranger(), b = stranger();
    await createInvite({ ...me, target: a.id, requestedBy: MAYA });
    await createInvite({ ...me, target: b.id });
    expect(await rewardsSummary(result.uploaderId, result.deleteToken)).toMatchObject({ earnedUsd: 0, pendingUsd: 10, discountPct: 0 });
    await upload(payload({ name: a.name, linkedin: slugOf(a) }));     // no code: the only open invite for a wins
    const s = await rewardsSummary(result.uploaderId, result.deleteToken);
    expect(s).toMatchObject({ earnedUsd: 5, pendingUsd: 5, discountPct: 0, terms: rewardTerms() });
    expect(s.entries).toHaveLength(2);
    expect(s.invitesSent.map((i) => i.status).sort()).toEqual(['joined', 'sent']);
  });
});
