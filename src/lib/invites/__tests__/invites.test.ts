// Invites and referral rewards against the real seed and a temp data dir.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('next/server', async (orig) => ({ ...(await orig<typeof import('next/server')>()), connection: async () => {} }));
import { POST as uploadRoute } from '@/app/api/upload/route';
import type { UploadResult } from '../../api-client';
import { getStore } from '../../store';
import type { Person } from '../../types';
import { GET as termsRoute } from '@/app/api/invites/terms/route';
import { GET as rewardsRoute } from '@/app/api/rewards/route';
import { NextRequest } from 'next/server';
import { INVITE_LIMITS, createInvite, inviteStatusFor, markInviteSent, publicInvite, rewardTerms, rewardsSummary } from '../index';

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
/** An upload with `rows` LinkedIn connections (a general-link join needs at least 10 to earn anything). */
function richPayload(uploader: { name: string; linkedin?: string; instagram?: string }, inviteCode?: string, rows = 12) {
  const p = payload(uploader, inviteCode);
  p.linkedin.connections = Array.from({ length: rows }, (_, i) => ({ slug: `rich-conn-${i}-zz`, firstName: 'Conn', lastName: `N${i}`, connectedOn: '2026-01-10' }));
  return p;
}
let testerToken = '';
async function upload(body: unknown, token?: string): Promise<{ status: number; result: UploadResult }> {
  const res = await uploadRoute(new Request('http://x/api/upload', { method: 'POST', body: JSON.stringify(body), ...(token ? { headers: { 'x-weft-token': token } } : {}) }));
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
    expect(rewardTerms()).toEqual({ inviterUsd: 5, requesterDiscountPct: 10, joinerDiscountPct: 20, generalMonthlyCap: 10, currency: 'USD', final: false });
    vi.stubEnv('REFERRAL_INVITER_USD', '7.5');
    vi.stubEnv('REFERRAL_REQUESTER_DISCOUNT_PCT', 'nonsense');
    vi.stubEnv('REFERRAL_JOINER_DISCOUNT_PCT', '15');
    vi.stubEnv('REFERRAL_GENERAL_MONTHLY_CAP', '3.7');
    vi.stubEnv('REFERRAL_TERMS_FINAL', 'true');
    expect(rewardTerms()).toEqual({ inviterUsd: 7.5, requesterDiscountPct: 10, joinerDiscountPct: 15, generalMonthlyCap: 3, currency: 'USD', final: true });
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
    await rejects({ target: t }, 400);                                     // inviter is required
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
    testerToken = result.deleteToken;
    const t = stranger().id;
    await rejects({ inviter: result.uploaderId, target: t }, 403);
    await rejects({ inviter: result.uploaderId, target: t, inviterToken: 'wrong-token-value-here' }, 403);
    const ok = await createInvite({ inviter: result.uploaderId, target: t, inviterToken: result.deleteToken });
    expect(ok.created).toBe(true);
    await expect(rewardsSummary(result.uploaderId)).rejects.toMatchObject({ status: 403 });
    await expect(rewardsSummary(result.uploaderId, 'nope')).rejects.toMatchObject({ status: 403 });
    expect((await rewardsSummary(result.uploaderId, result.deleteToken)).pendingUsd).toBe(5);
    // Over HTTP the token travels in a header, so it never sits in a URL or request log.
    const url = `http://x/api/rewards?uploader=${encodeURIComponent(result.uploaderId)}`;
    expect((await rewardsRoute(new NextRequest(url))).status).toBe(403);
    expect((await rewardsRoute(new NextRequest(url, { headers: { 'x-weft-token': result.deleteToken } }))).status).toBe(200);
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
    expect(result.invite).toEqual({ inviterName: 'Priya Nair', requesterName: 'Maya Chen', welcomeDiscountPct: 20 });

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
    expect(result.invite).toEqual({ inviterName: 'Priya Nair', welcomeDiscountPct: 20 });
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
      code: invite.code, status: 'sent', expiresAt: invite.expiresAt, kind: 'person',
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

describe('general invite link', () => {
  async function member(slug: string) {
    const { result } = await upload(payload({ name: `Member ${slug}`, linkedin: slug }));
    return { inviter: result.uploaderId, inviterToken: result.deleteToken };
  }

  it('creates one reusable link per member, then returns it again', async () => {
    const first = await createInvite({ inviter: PRIYA });
    expect(first.created).toBe(true);
    expect(first.invite).toMatchObject({ kind: 'general', status: 'sent', joinedCount: 0, inviter: { id: PRIYA } });
    expect(first.invite.target).toBeUndefined();
    expect(Date.parse(first.invite.expiresAt) - Date.parse(first.invite.createdAt)).toBe(90 * 24 * 3600 * 1000);
    expect(JSON.stringify(first.invite)).not.toContain('joins');
    const again = await createInvite({ inviter: PRIYA });
    expect(again).toMatchObject({ created: false, invite: { id: first.invite.id, code: first.invite.code } });
    await rejects({ inviter: PRIYA, requestedBy: MAYA }, 400);
    await rejects({ inviter: 'li:not-a-member-zz' }, 403);
    const pub = await publicInvite(first.invite.code);
    expect(pub).toEqual({ code: first.invite.code, status: 'sent', expiresAt: first.invite.expiresAt, kind: 'general', inviterName: 'Priya Nair', reward: rewardTerms() });
  });

  it('a join credits the inviter and gives the joiner a welcome discount; the link stays reusable', async () => {
    const me = await member('general-host-zz');
    const { invite } = await createInvite(me);
    const { status, result } = await upload(richPayload({ name: 'New Joiner', linkedin: 'general-joiner-a-zz' }, invite.code));
    expect(status).toBe(201);
    expect(result.invite).toEqual({ inviterName: 'Member general-host-zz', welcomeDiscountPct: 20 });
    const host = await rewardsSummary(me.inviter, me.inviterToken);
    expect(host).toMatchObject({ earnedUsd: 5, pendingUsd: 0 });
    expect(host.entries).toEqual([expect.objectContaining({ kind: 'referral', status: 'earned', amountUsd: 5, inviteId: invite.id })]);
    expect(host.invitesSent[0]).toMatchObject({ id: invite.id, status: 'sent', joinedCount: 1 });
    const joiner = await rewardsSummary(result.uploaderId, result.deleteToken);
    expect(joiner.discountPct).toBe(20);
    expect(joiner.entries).toEqual([expect.objectContaining({ kind: 'welcome_discount', status: 'earned', discountPct: 20 })]);
    // Reusable: a second person joins with the same code.
    const second = await upload(richPayload({ name: 'Second Joiner', linkedin: 'general-joiner-b-zz' }, invite.code));
    expect(second.result.invite).toBeDefined();
    expect((await rewardsSummary(me.inviter, me.inviterToken)).earnedUsd).toBe(10);
    expect((await publicInvite(invite.code))!.status).toBe('sent');
    // A re-upload by a joiner, or delete + re-upload, earns nothing again.
    expect((await upload(richPayload({ name: 'New Joiner', linkedin: 'general-joiner-a-zz' }, invite.code))).result.invite).toBeUndefined();
    await getStore().deleteUpload(result.uploaderId, result.deleteToken);
    expect((await upload(richPayload({ name: 'New Joiner', linkedin: 'general-joiner-a-zz' }, invite.code))).result.invite).toBeUndefined();
    expect((await rewardsSummary(me.inviter, me.inviterToken)).earnedUsd).toBe(10);
  });

  it('needs at least 10 connections or followers to earn anything', async () => {
    const me = await member('thin-host-zz');
    const { invite } = await createInvite(me);
    const thin = await upload(richPayload({ name: 'Thin Joiner', linkedin: 'thin-joiner-zz' }, invite.code, 9));
    expect(thin.status).toBe(201);
    expect(thin.result.invite).toBeUndefined();
    expect(await rewardsSummary(me.inviter, me.inviterToken)).toMatchObject({ earnedUsd: 0, invitesSent: [expect.objectContaining({ joinedCount: 0 })] });
    expect((await rewardsSummary(thin.result.uploaderId, thin.result.deleteToken)).entries).toEqual([]);
    const ok = await upload(richPayload({ name: 'Ok Joiner', linkedin: 'ok-joiner-zz' }, invite.code, 10));
    expect(ok.result.invite).toBeDefined();
  });

  it('caps general-link rewards per calendar month; joins over the cap still count', async () => {
    vi.stubEnv('REFERRAL_GENERAL_MONTHLY_CAP', '2');
    try {
      const me = await member('capped-host-zz');
      const { invite } = await createInvite(me);
      for (const n of ['a', 'b', 'c']) {
        const { result } = await upload(richPayload({ name: `Cap ${n}`, linkedin: `cap-joiner-${n}-zz` }, invite.code));
        expect(result.invite).toMatchObject({ welcomeDiscountPct: 20 });
      }
      const s = await rewardsSummary(me.inviter, me.inviterToken);
      expect(s.earnedUsd).toBe(10);
      expect(s.invitesSent[0].joinedCount).toBe(3);
      // A new month resets the cap.
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(Date.now() + 32 * 24 * 3600 * 1000);
      await upload(richPayload({ name: 'Cap d', linkedin: 'cap-joiner-d-zz' }, invite.code));
      expect((await rewardsSummary(me.inviter, me.inviterToken)).earnedUsd).toBe(15);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('seed personas and existing members earn nothing', async () => {
    const { invite } = await createInvite({ inviter: PRIYA });
    const before = await rewardsSummary(PRIYA);
    // A seed persona cannot upload at all, so it can never join.
    const seed = await upload(richPayload({ name: 'Omar', linkedin: 'omar-haddad' }, invite.code));
    expect(seed.status).toBeGreaterThanOrEqual(400);
    // An existing member re-uploading with the code earns nothing.
    // without their token it is refused (no taking over someone else's profile)
    expect((await upload(richPayload({ name: 'Token Tester', linkedin: 'token-tester-zz' }, invite.code))).status).toBe(409);
    const existing = await upload(richPayload({ name: 'Token Tester', linkedin: 'token-tester-zz' }, invite.code), testerToken);
    expect(existing.status).toBe(201);
    expect(existing.result.invite).toBeUndefined();
    // The inviter (a real member) using their own link earns nothing.
    const me = await member('self-host-zz');
    const own = await createInvite(me);
    expect((await upload(richPayload({ name: 'Member self-host-zz', linkedin: 'self-host-zz' }, own.invite.code), me.inviterToken)).result.invite).toBeUndefined();
    const after = await rewardsSummary(PRIYA);
    expect(after.earnedUsd).toBe(before.earnedUsd);
    expect(after.invitesSent.find((i) => i.id === invite.id)!.joinedCount).toBe(before.invitesSent.find((i) => i.id === invite.id)!.joinedCount);
  });

  it('a used general code wins over open person invites, which expire', async () => {
    const target = stranger();
    const omar = await createInvite({ inviter: 'li:omar-haddad', target: target.id, requestedBy: MAYA });
    const general = await createInvite({ inviter: PRIYA });
    const priyaBefore = await rewardsSummary(PRIYA);
    const { result } = await upload(richPayload({ name: target.name, linkedin: slugOf(target) }, general.invite.code));
    expect(result.invite).toEqual({ inviterName: 'Priya Nair', welcomeDiscountPct: 20 });
    expect((await publicInvite(omar.invite.code))!.status).toBe('expired');
    expect((await rewardsSummary(PRIYA)).earnedUsd).toBe(priyaBefore.earnedUsd + 5);
    expect((await rewardsSummary('li:omar-haddad')).entries.some((e) => e.inviteId === omar.invite.id)).toBe(false);
  });

  it('a used person code wins over the general link', async () => {
    const target = stranger();
    const omar = await createInvite({ inviter: 'li:omar-haddad', target: target.id });
    const general = await createInvite({ inviter: PRIYA });
    const joinedBefore = (await rewardsSummary(PRIYA)).invitesSent.find((i) => i.id === general.invite.id)!.joinedCount;
    const { result } = await upload(richPayload({ name: target.name, linkedin: slugOf(target) }, omar.invite.code));
    expect(result.invite).toMatchObject({ inviterName: 'Omar Haddad', welcomeDiscountPct: 20 });
    expect((await publicInvite(omar.invite.code))!.status).toBe('joined');
    const priya = await rewardsSummary(PRIYA);
    expect(priya.invitesSent.find((i) => i.id === general.invite.id)!.joinedCount).toBe(joinedBefore);
  });

  it('person invites give the joiner a welcome discount too, not stacked', async () => {
    const target = stranger();
    const { invite } = await createInvite({ inviter: PRIYA, target: target.id, requestedBy: MAYA });
    const { result } = await upload(payload({ name: target.name, linkedin: slugOf(target) }, invite.code));
    expect(result.invite?.welcomeDiscountPct).toBe(20);
    const s = await rewardsSummary(result.uploaderId, result.deleteToken);
    expect(s.discountPct).toBe(20);
    expect(s.entries).toEqual([expect.objectContaining({ kind: 'welcome_discount', inviteId: invite.id, status: 'earned' })]);
  });

  it('GET /api/invites/terms exposes the new fields', async () => {
    const res = await termsRoute();
    expect(await res.json()).toMatchObject({ joinerDiscountPct: 20, generalMonthlyCap: 10 });
  });
});

describe('sending an invite and its status', () => {
  it('shows none, then sent with how it was sent, and where to reach the person', async () => {
    const target = stranger();
    const before = await inviteStatusFor(MAYA, null, target.id);
    expect(before.status).toBe('none');
    expect(before.invite).toBeUndefined();
    expect(before.contact.linkedinUrl).toMatch(/^https:\/\/(www\.)?linkedin\.com\//);
    const { invite } = await createInvite({ inviter: MAYA, target: target.id, note: 'Join us' });
    const sent = await markInviteSent(invite.code, { inviter: MAYA, via: 'linkedin' });
    expect(sent.sends).toEqual([{ via: 'linkedin', at: expect.any(String) }]);
    expect(sent.lastSentAt).toBeTruthy();
    const after = await inviteStatusFor(MAYA, null, target.id);
    expect(after).toMatchObject({ status: 'sent', invite: { code: invite.code, sends: [{ via: 'linkedin' }] }, othersInvited: 0 });
  });
  it('counts other members who invited the same person', async () => {
    const target = stranger();
    await createInvite({ inviter: PRIYA, target: target.id });
    expect((await inviteStatusFor(MAYA, null, target.id)).othersInvited).toBe(1);
  });
  it('rejects a bad channel, someone else marking it sent, and unknown codes', async () => {
    const target = stranger();
    const { invite } = await createInvite({ inviter: MAYA, target: target.id });
    await expect(markInviteSent(invite.code, { inviter: MAYA, via: 'pigeon' })).rejects.toMatchObject({ status: 400 });
    await expect(markInviteSent(invite.code, { inviter: PRIYA, via: 'text' })).rejects.toMatchObject({ status: 403 });
    await expect(markInviteSent('AAAAAAAAAAAAAAAA', { inviter: MAYA, via: 'text' })).rejects.toMatchObject({ status: 404 });
  });
  it('says member for someone already on Stan Campaigns, and 404 for an unknown person', async () => {
    expect((await inviteStatusFor(MAYA, null, PRIYA)).status).toBe('member');
    await expect(inviteStatusFor(MAYA, null, 'li:nobody-at-all-zz')).rejects.toMatchObject({ status: 404 });
  });
  it('says joined once they join with your invite', async () => {
    const target = stranger();
    const { invite } = await createInvite({ inviter: MAYA, target: target.id });
    const r = await upload(payload({ name: target.name, linkedin: `https://www.linkedin.com/in/${slugOf(target)}` }, invite.code));
    expect(r.status).toBe(201);
    expect((await inviteStatusFor(MAYA, null, target.id)).status).toBe('joined');
  });
});
