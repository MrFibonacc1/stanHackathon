// Campaign groups: invite, accept, decline, remove, limits, and Find match, against the real seed personas.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { reliabilityColor, reliabilityLevel, type Campaign } from '../../api-client';
import { teamView } from '..';
import { groupSuggestions, groupView, inviteToGroup, removeFromGroup, respondToGroup } from '../group';
import { readTeams, teamsFile } from '../store';

const LENA = 'li:lena-park-films', MAYA = 'li:maya-chen-to', ZOE = 'li:zoe-tremblay-uw', DANIEL = 'li:daniel-okafor', PRIYA = 'li:priya-nair-design', OMAR = 'li:omar-haddad';
const c: Campaign = {
  id: 'group-campaign', title: 'Group campaign', brand: 'Testbrand', brief: 'Make a short video about the product together.',
  niche: 'creator_media', category: 'comedy', reward: '$100 per video', introBonus: '+$10', createdAt: '2026-12-01T00:00:00.000Z',
};

let tmp: string;
beforeAll(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'weft-group-')); process.env.WEFT_DATA_DIR = tmp; });
beforeEach(() => { fs.rmSync(teamsFile(), { force: true }); });
afterAll(() => { delete process.env.WEFT_DATA_DIR; fs.rmSync(tmp, { recursive: true, force: true }); });

describe('campaign groups', () => {
  it('has no group until someone is invited; inviting makes the viewer the leader', async () => {
    expect(await groupView(c, LENA)).toMatchObject({ groupId: null, leaderId: null, members: [], maxSize: 4 });
    const g = await inviteToGroup(c, LENA, undefined, MAYA);
    expect(g.leaderId).toBe(LENA);
    expect(g.members.map((m) => [m.person.id, m.status])).toEqual([[LENA, 'leader'], [MAYA, 'invited']]);
    expect(g.members[1].invitedAt).toBeTruthy();
    // The invited person is not added until they accept.
    expect(readTeams()[0].joined.map((j) => j.person)).toEqual([LENA]);
    const forMaya = await groupView(c, MAYA);
    expect(forMaya.groupId).toBeNull();
    expect(forMaya.invitesForMe).toMatchObject([{ groupId: g.groupId, from: { id: LENA } }]);
  });

  it('accepting joins the group, drops other invites, and makes it the campaign team', async () => {
    const a = await inviteToGroup(c, LENA, undefined, MAYA);
    const b = await inviteToGroup(c, ZOE, undefined, MAYA);
    expect((await groupView(c, MAYA)).invitesForMe).toHaveLength(2);
    const g = await respondToGroup(c, MAYA, undefined, a.groupId, true);
    expect(g.members.map((m) => [m.person.id, m.status])).toEqual([[LENA, 'leader'], [MAYA, 'joined']]);
    expect(g.invitesForMe).toEqual([]);
    expect((await groupView(c, ZOE)).members.map((m) => m.person.id)).toEqual([ZOE]);
    await expect(respondToGroup(c, MAYA, undefined, b.groupId, true)).rejects.toMatchObject({ status: 404 });
    const team = await teamView(c, MAYA);
    expect(team.mode).toBe('team');
    expect(team.members.map((m) => m.id).sort()).toEqual([LENA, MAYA].sort());
    expect(team.members.every((m) => m.joined)).toBe(true);
  });

  it('declining removes the invite and frees the spot', async () => {
    const g = await inviteToGroup(c, LENA, undefined, MAYA);
    const after = await respondToGroup(c, MAYA, undefined, g.groupId, false);
    expect(after.invitesForMe).toEqual([]);
    expect((await groupView(c, LENA)).members.map((m) => m.person.id)).toEqual([LENA]);
    expect(readTeams()[0].declined?.map((d) => d.person)).toEqual([MAYA]);
  });

  it('holds at most 4 spots counting pending invites, and refuses repeats and self-invites', async () => {
    await inviteToGroup(c, LENA, undefined, MAYA);
    await expect(inviteToGroup(c, LENA, undefined, MAYA)).rejects.toMatchObject({ status: 409 });
    await expect(inviteToGroup(c, LENA, undefined, LENA)).rejects.toMatchObject({ status: 409 });
    await inviteToGroup(c, LENA, undefined, ZOE);
    await inviteToGroup(c, LENA, undefined, DANIEL);
    await expect(inviteToGroup(c, LENA, undefined, PRIYA)).rejects.toMatchObject({ status: 409 });
    expect((await groupView(c, LENA)).members).toHaveLength(4);
  });

  it('only the leader invites; someone already in a group cannot be invited', async () => {
    const g = await inviteToGroup(c, LENA, undefined, MAYA);
    await respondToGroup(c, MAYA, undefined, g.groupId, true);
    await expect(inviteToGroup(c, MAYA, undefined, ZOE)).rejects.toMatchObject({ status: 403 });
    await expect(inviteToGroup(c, OMAR, undefined, MAYA)).rejects.toMatchObject({ status: 409 });
  });

  it('the leader cancels an invite or removes a member; a member can leave; a leaving leader hands over', async () => {
    const g = await inviteToGroup(c, LENA, undefined, MAYA);
    await inviteToGroup(c, LENA, undefined, ZOE);
    await respondToGroup(c, MAYA, undefined, g.groupId, true);
    await expect(removeFromGroup(c, MAYA, undefined, ZOE)).rejects.toMatchObject({ status: 403 });
    expect((await removeFromGroup(c, LENA, undefined, ZOE)).members.map((m) => m.person.id)).toEqual([LENA, MAYA]);
    const left = await removeFromGroup(c, LENA, undefined, LENA);
    expect(left.groupId).toBeNull();
    expect(await groupView(c, MAYA)).toMatchObject({ leaderId: MAYA, members: [{ person: { id: MAYA }, status: 'leader' }] });
    expect((await removeFromGroup(c, MAYA, undefined, MAYA)).groupId).toBeNull();
    expect(readTeams()).toEqual([]);
  });

  it('scores the group: Early alone, five weighted parts once people join, and what an invite would add', async () => {
    const g = await inviteToGroup(c, LENA, undefined, MAYA);
    expect(g.compatibility).toMatchObject({ label: 'Early' });
    expect(g.compatibility!.parts.map((p) => p.key)).toEqual(['personality', 'roles', 'niche', 'reach', 'credit']);
    expect(g.members[1].compatibilityIfAdded).toBeGreaterThanOrEqual(0);
    const joined = await respondToGroup(c, MAYA, undefined, g.groupId, true);
    const k = joined.compatibility!;
    expect(['Great fit', 'Good fit', 'Mixed']).toContain(k.label);
    expect(k.score).toBe(g.members[1].compatibilityIfAdded);
    expect(k.parts.every((p) => p.score >= 0 && p.score <= 100 && p.note.length > 0)).toBe(true);
    expect(k.summary).toMatch(/for this campaign/);
    expect(joined.members.every((m) => m.compatibilityIfAdded === undefined)).toBe(true);
  });

  it('Find match suggests reachable members, best first, never people already in or invited', async () => {
    const first = (await groupSuggestions(c, LENA)).suggestions;
    expect(first.length).toBeGreaterThan(0);
    expect(first.every((s) => s.person.id !== LENA && s.person.isUploader && typeof s.reason === 'string' && s.reach)).toBe(true);
    expect([...first].sort((a, b) => b.score - a.score).map((s) => s.person.id)).toEqual(first.map((s) => s.person.id));
    await inviteToGroup(c, LENA, undefined, first[0].person.id);
    expect((await groupSuggestions(c, LENA)).suggestions.some((s) => s.person.id === first[0].person.id)).toBe(false);
  });

  it('gives every member a reliability level from 0 to 1000', async () => {
    const g = await inviteToGroup(c, LENA, undefined, MAYA);
    for (const m of g.members) {
      expect(m.level).toBe(reliabilityLevel(m.creditScore));
      expect(m.level).toBeGreaterThanOrEqual(0);
      expect(m.level).toBeLessThanOrEqual(1000);
    }
    expect([reliabilityLevel(300), reliabilityLevel(850), reliabilityLevel(100)]).toEqual([0, 1000, 0]);
    expect([reliabilityColor(0), reliabilityColor(1000)]).toEqual(['hsl(0 80% 50%)', 'hsl(130 80% 50%)']);
  });
});
