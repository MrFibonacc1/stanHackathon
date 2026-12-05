// Intro requests and vouches against the real seed and a temp data dir.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getStore } from '../../store';
import { rankIntroducers } from '../../graph/introducers';
import { getCreditScore } from '../../credit';
import type { GraphIndex } from '../../graph/types';
import { introInbox, knowsDirectly, requestIntro, respondIntro, vouchFor, vouchesFor } from '../index';

const MAYA = 'li:maya-chen-to';
let tmp: string;
let idx: GraphIndex;
/** A non-member Maya can only reach through a member introducer, plus that introducer. */
let target: { id: string; introducer: string };
/** A seed member Maya is not directly linked to but reaches through another member. */
let memberTarget: { id: string; introducer: string } | null = null;

function pickTargets() {
  const people = [...idx.people.values()];
  for (const p of people) {
    if (p.id === MAYA) continue;
    const ranked = rankIntroducers(idx, MAYA, p.id, 25);
    const m = ranked.find((r) => idx.people.get(r.introducer.id)?.isUploader);
    if (!m) continue;
    const direct = knowsDirectly(idx, MAYA, p.id);
    if (direct) continue;
    if (!p.isUploader && !target) target = { id: p.id, introducer: m.introducer.id };
    if (p.isUploader && !memberTarget) memberTarget = { id: p.id, introducer: m.introducer.id };
    if (target && memberTarget) break;
  }
}

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'weft-intros-'));
  process.env.WEFT_DATA_DIR = tmp;
  idx = await getStore().getIndex();
  pickTargets();
});
afterAll(() => {
  delete process.env.WEFT_DATA_DIR;
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('intro requests', () => {
  it('finds a member introducer, then the introducer approves with a vouch and an invite goes out', async () => {
    expect(target).toBeTruthy();
    const r = await requestIntro({ viewer: MAYA, target: target.id, note: 'Would love to meet' });
    expect(r.status).toBe('awaiting_introducer');
    expect(r.introducer?.id).toBe(target.introducer);
    expect(r.path[0].id).toBe(MAYA);
    expect(r.path[r.path.length - 1].id).toBe(target.id);
    expect(r.why.length).toBeGreaterThan(0);
    expect(r.incentive.final).toBe(false);

    // same open request is returned again, not duplicated
    expect((await requestIntro({ viewer: MAYA, target: target.id })).id).toBe(r.id);

    // the requester cannot approve their own request
    await expect(respondIntro(r.id, { viewer: MAYA, action: 'approve' })).rejects.toThrow();

    const inbox = await introInbox(target.introducer, null);
    expect(inbox.toApprove.map((x) => x.id)).toContain(r.id);
    expect(inbox.earned.pendingUsd).toBeGreaterThan(0);

    const approved = await respondIntro(r.id, { viewer: target.introducer, action: 'approve', vouch: true, note: 'Maya is great to work with' });
    expect(approved.status).toBe('awaiting_target');
    expect(approved.vouched).toBe(true);
    expect(approved.approvedAt).toBeTruthy();
    expect(approved.inviteCode).toMatch(/\S+/); // target was not a member: invited by the introducer

    const v = await vouchesFor(MAYA);
    expect(v.about.some((x) => x.from.id === target.introducer && x.introId === r.id)).toBe(true);
    const score = getCreditScore(MAYA);
    expect(score.factors.find((f) => f.key === 'vouches')!.effect).toBeGreaterThan(0);
  });

  it('a member target accepts after the introducer approves, and the intro counts for the introducer', async () => {
    if (!memberTarget) return; // the seed has no such pair
    const before = getCreditScore(memberTarget.introducer).factors.find((f) => f.key === 'network')!.effect;
    const r = await requestIntro({ viewer: MAYA, target: memberTarget.id, introducer: memberTarget.introducer });
    await expect(respondIntro(r.id, { viewer: memberTarget.id, action: 'accept' })).rejects.toThrow(/approve first/);
    await respondIntro(r.id, { viewer: memberTarget.introducer, action: 'approve' });
    const done = await respondIntro(r.id, { viewer: memberTarget.id, action: 'accept' });
    expect(done.status).toBe('accepted');
    expect(done.acceptedAt).toBeTruthy();
    const after = getCreditScore(memberTarget.introducer).factors.find((f) => f.key === 'network')!.effect;
    expect(after).toBeGreaterThan(before);
    const inbox = await introInbox(memberTarget.introducer, null);
    expect(inbox.earned.earnedUsd).toBeGreaterThan(0);
    // asking again after being introduced is refused
    await expect(requestIntro({ viewer: MAYA, target: memberTarget.id })).rejects.toMatchObject({ status: 409 });
  });

  it('rejects unknown people, self intros and strangers acting on a request', async () => {
    await expect(requestIntro({ viewer: MAYA, target: 'li:nobody-at-all-zz' })).rejects.toThrow(/not in the web/);
    await expect(requestIntro({ viewer: MAYA, target: MAYA })).rejects.toThrow(/yourself/);
    await expect(requestIntro({ viewer: 'li:nobody-at-all-zz', target: MAYA })).rejects.toThrow(/member/);
    const r = await requestIntro({ viewer: MAYA, target: target.id });
    const stranger = [...idx.people.values()].find((p) => p.isUploader && ![MAYA, target.introducer].includes(p.id))!;
    await expect(respondIntro(r.id, { viewer: stranger.id, action: 'approve' })).rejects.toThrow(/not yours/);
    // a fresh request to someone else, declined by the introducer
    const other = [...idx.people.values()].find((p) => p.id !== target.id && p.id !== MAYA && !p.isUploader && !knowsDirectly(idx, MAYA, p.id)
      && rankIntroducers(idx, MAYA, p.id, 25).some((x) => idx.people.get(x.introducer.id)?.isUploader));
    if (other) {
      const r2 = await requestIntro({ viewer: MAYA, target: other.id });
      const declined = await respondIntro(r2.id, { viewer: r2.introducer!.id, action: 'decline' });
      expect(declined).toMatchObject({ status: 'declined', declinedBy: r2.introducer!.id });
      expect(declined.declinedAt).toBeTruthy();
    }
  });
});

describe('vouches', () => {
  it('only direct connections can vouch, and not for themselves', async () => {
    const direct = [...idx.people.values()].find((p) => p.isUploader && p.id !== MAYA && knowsDirectly(idx, p.id, MAYA));
    if (direct) {
      const v = await vouchFor({ viewer: direct.id, about: MAYA, note: 'Reliable' });
      expect(v.from.id).toBe(direct.id);
    }
    await expect(vouchFor({ viewer: MAYA, about: MAYA })).rejects.toThrow(/yourself/);
    const far = [...idx.people.values()].find((p) => p.isUploader && p.id !== MAYA && !knowsDirectly(idx, p.id, MAYA));
    if (far) await expect(vouchFor({ viewer: far.id, about: MAYA })).rejects.toThrow(/directly connected/);
  });
});
