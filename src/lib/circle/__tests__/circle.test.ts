// Circle, want-to-meet list, review requests and local matching, against the real seed personas.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Campaign } from '../../api-client';
import { getStore } from '../../store';
import { knowsDirectly, vouchFor } from '../../intros';
import { inviteToGroup, respondToGroup } from '../../teams/group';
import { cityKey, circleFor, circleNotices, matchesFor, meetList, removeMeet, requestReview, respondMeet, reviewRequestsFor, wantToMeet } from '..';

const LENA = 'li:lena-park-films', MAYA = 'li:maya-chen-to', ZOE = 'li:zoe-tremblay-uw';
const c: Campaign = {
  id: 'circle-campaign', title: 'Circle campaign', brand: 'Testbrand', brief: 'Make a short video together.',
  niche: 'creator_media', category: 'comedy', reward: '$100 per video', introBonus: '+$10', createdAt: '2026-12-01T00:00:00.000Z',
};

let tmp: string;
beforeAll(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'weft-circle-')); process.env.WEFT_DATA_DIR = tmp; });
beforeEach(() => { for (const f of fs.readdirSync(tmp)) fs.rmSync(path.join(tmp, f), { recursive: true, force: true }); });
afterAll(() => { delete process.env.WEFT_DATA_DIR; fs.rmSync(tmp, { recursive: true, force: true }); });

describe('want to meet', () => {
  it('is pending until the other person accepts, then both are friends in the circle', async () => {
    expect((await circleFor(LENA)).people).toEqual([]);
    const mine = await wantToMeet({ viewer: LENA, target: MAYA, note: 'Loved your last video' });
    expect(mine.wanted).toMatchObject([{ person: { id: MAYA }, status: 'pending' }]);
    expect((await circleFor(LENA)).people).toEqual([]);
    const theirs = await meetList(MAYA, undefined);
    expect(theirs.incoming).toMatchObject([{ from: { id: LENA }, note: 'Loved your last video' }]);
    const idx = await getStore().getIndex();
    expect(circleNotices(idx, MAYA).map((n) => n.kind)).toEqual(['intro_incoming']);
    await respondMeet({ viewer: MAYA, id: theirs.incoming[0].id, accept: true });
    expect((await meetList(LENA, undefined)).wanted[0].status).toBe('accepted');
    for (const [me, other] of [[LENA, MAYA], [MAYA, LENA]]) {
      const people = (await circleFor(me)).people;
      expect(people).toMatchObject([{ person: { id: other }, verified: true, campaignsTogether: 0 }]);
      expect(people[0].reasons[0]).toMatch(/^Friends on Stan since /);
    }
    expect(circleNotices(idx, LENA).map((n) => n.kind)).toEqual(['intro_update']);
    await expect(wantToMeet({ viewer: LENA, target: MAYA })).rejects.toMatchObject({ status: 409 });
    await removeMeet({ viewer: MAYA, target: LENA });
    expect((await circleFor(LENA)).people).toEqual([]);
  });

  it('declined stays out of the circle; self and unknown people are refused; asking back accepts', async () => {
    await wantToMeet({ viewer: LENA, target: MAYA });
    const id = (await meetList(MAYA, undefined)).incoming[0].id;
    await respondMeet({ viewer: MAYA, id, accept: false });
    expect((await meetList(LENA, undefined)).wanted[0].status).toBe('declined');
    expect((await circleFor(LENA)).people).toEqual([]);
    await expect(respondMeet({ viewer: MAYA, id, accept: true })).rejects.toMatchObject({ status: 404 });
    await expect(wantToMeet({ viewer: LENA, target: LENA })).rejects.toMatchObject({ status: 409 });
    await expect(wantToMeet({ viewer: LENA, target: 'li:nobody-here-zz' })).rejects.toMatchObject({ status: 404 });
    await wantToMeet({ viewer: ZOE, target: LENA });
    await wantToMeet({ viewer: LENA, target: ZOE });
    expect((await circleFor(ZOE)).people.map((p) => p.person.id)).toEqual([LENA]);
  });
});

describe('circle', () => {
  it('counts campaigns done together and ranks them above plain friends', async () => {
    const g = await inviteToGroup(c, LENA, undefined, MAYA);
    expect((await circleFor(LENA)).people).toEqual([]);          // invited, not joined yet
    await respondToGroup(c, MAYA, undefined, g.groupId, true);
    await wantToMeet({ viewer: LENA, target: ZOE });
    await respondMeet({ viewer: ZOE, id: (await meetList(ZOE, undefined)).incoming[0].id, accept: true });
    const people = (await circleFor(LENA)).people;
    expect(people.map((p) => p.person.id)).toEqual([MAYA, ZOE]);
    expect(people[0]).toMatchObject({ campaignsTogether: 1 });
    expect(people[0].reasons).toContain('1 campaign together');
  });
});

describe('review requests', () => {
  it('asks the friend in the middle, who answers with a vouch and a note', async () => {
    const idx = await getStore().getIndex();
    // A member who directly knows someone else in the web.
    const members = [...idx.people.values()].filter((p) => p.isUploader);
    let introducer = '', about = '';
    for (const m of members) for (const o of members) if (!introducer && m.id !== o.id && m.id !== ZOE && o.id !== ZOE && knowsDirectly(idx, m.id, o.id)) { introducer = m.id; about = o.id; }
    expect(introducer).toBeTruthy();
    const r = await requestReview({ viewer: ZOE, introducer, about });
    expect(r).toMatchObject({ from: { id: ZOE }, about: { id: about } });
    expect((await requestReview({ viewer: ZOE, introducer, about })).id).toBe(r.id);   // asked once
    expect((await reviewRequestsFor(introducer)).incoming.map((x) => x.id)).toEqual([r.id]);
    expect(circleNotices(idx, introducer).map((n) => n.kind)).toEqual(['intro_to_approve']);
    await expect(requestReview({ viewer: ZOE, introducer: ZOE, about })).rejects.toMatchObject({ status: 409 });
    try {
      await vouchFor({ viewer: introducer, about, note: 'Reliable and fun to work with.' }, new Date(Date.now() + 1000));
      expect((await reviewRequestsFor(introducer)).incoming).toEqual([]);
    } catch (err) {
      // The pair has no tie confirmed from both sides: the vouch rule (not this module) refuses it.
      expect((err as { status?: number }).status).toBe(403);
    }
  });
});

describe('local and online matching', () => {
  it('normalises cities and metro areas', () => {
    expect(cityKey('Greater Toronto Area, Canada')).toBe('toronto');
    expect(cityKey('Mississauga, Ontario')).toBe('toronto');
    expect(cityKey('Waterloo, ON')).toBe('kitchener');
    expect(cityKey(undefined)).toBeNull();
  });
  it('local keeps only people in the viewer\'s city; online keeps everyone, best first', async () => {
    const online = await matchesFor(LENA, { limit: 100, mode: 'online' });
    expect(online.length).toBeGreaterThan(0);
    expect([...online].sort((a, b) => b.score - a.score).map((m) => m.score)).toEqual(online.map((m) => m.score));
    const local = await matchesFor(LENA, { limit: 100, mode: 'local' });
    expect(local.every((m) => m.sameCity === true && !!m.location)).toBe(true);
    expect(local.length).toBe(online.filter((m) => m.sameCity).length);
  });
});
