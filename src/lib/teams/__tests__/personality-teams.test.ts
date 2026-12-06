// The new demo gaming creators play clearly different parts on camera: team matching should pair parts that play
// off each other (hype + skeptic, storyteller + reactor...), never two people who want the same part.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getStore } from '../../store';
import { selectTeam } from '../select';
import { compatibility, getProfile, roleBonus } from '../../personality';
import { assignRoles, rolesFor } from '../../personality/roles';
import { joinTeam, teamView } from '../index';
import type { Campaign } from '../../api-client';

const NEW = ['li:noah-brooks-takes', 'li:ava-martin-makes', 'li:jay-patel-live', 'li:iris-wong-stories'];
let tmp: string;
beforeAll(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'weft-pteams-')); process.env.WEFT_DATA_DIR = tmp; });
afterAll(() => { delete process.env.WEFT_DATA_DIR; fs.rmSync(tmp, { recursive: true, force: true }); });

describe('personality-aware team matching', () => {
  it('the four new personas each have a different best part on camera', () => {
    const parts = NEW.map((id) => rolesFor(getProfile(id)!.bigFive)[0]);
    expect(new Set(parts).size).toBe(4);
  });
  it('a hype person fits a skeptic better than another hype person', () => {
    const jay = getProfile('li:jay-patel-live')!.bigFive;
    const noah = getProfile('li:noah-brooks-takes')!.bigFive;
    const jayLike = { ...jay, openness: jay.openness - 5 };
    expect(compatibility([jay, noah])).toBeGreaterThan(compatibility([jay, jayLike]));
    expect(roleBonus([jay, noah])).toBeGreaterThan(roleBonus([jay, jayLike]));
  });
  it('each new persona is paired with someone who plays a different, complementary part', async () => {
    const idx = await getStore().getIndex();
    for (const id of NEW) {
      const sel = await selectTeam(idx, id, 'gaming', { slots: 1 });
      expect(sel.picked.length).toBe(1);
      const mate = sel.picked[0].partner.person.id;
      const a = getProfile(id)!, b = getProfile(mate);
      expect(b, `${id} was paired with ${mate}, who has no personality profile`).toBeTruthy();
      const { roles } = assignRoles([a.bigFive, b!.bigFive]);
      expect(roles[0]).not.toBe(roles[1]);
      expect(rolesFor(a.bigFive)[0]).not.toBe(rolesFor(b!.bigFive)[0]);
      expect(roleBonus([a.bigFive, b!.bigFive])).toBeGreaterThan(0);
    }
  });
});

describe('solo or team', () => {
  const campaign = { id: 'seed-mode-test', title: 'Mode test', brand: 'X', brief: 'Play a game with a friend.', niche: 'creator_media', category: 'gaming', reward: '$2 per 1,000 views', introBonus: 'x', createdAt: '2026-12-01T00:00:00Z', payoutModel: 'per_1k_views', ratePer1k: 2, teamSize: 1 } as Campaign;
  it('team mode on a solo campaign makes a team of 2; solo mode makes a team of 1', async () => {
    const t = await teamView(campaign, 'li:noah-brooks-takes', { mode: 'team' });
    expect(t.size).toBe(2);
    expect(t.mode).toBe('team');
    const s = await teamView({ ...campaign, teamSize: 3 }, 'li:noah-brooks-takes', { mode: 'solo' });
    expect(s.size).toBe(1);
    expect(s.mode).toBe('solo');
  });
  it('someone picked for a team (not joined) can still go solo, which frees their spot', async () => {
    const c = { ...campaign, id: 'seed-mode-invited', teamSize: 2 } as Campaign;
    const formed = await joinTeam(c, 'li:noah-brooks-takes', null, { mode: 'team' });
    const picked = formed.members.find((m) => m.id !== 'li:noah-brooks-takes')!.id;
    expect((await teamView(c, picked)).members.some((m) => m.id === 'li:noah-brooks-takes')).toBe(true); // invited view
    const preview = await teamView(c, picked, { mode: 'solo' });
    expect(preview).toMatchObject({ size: 1, mode: 'solo' });
    const solo = await joinTeam(c, picked, null, { mode: 'solo' });
    expect(solo).toMatchObject({ size: 1, mode: 'solo' });
    const noah = await teamView(c, 'li:noah-brooks-takes');
    expect(noah.members.some((m) => m.id === picked)).toBe(false);
  });

  it('joining saves the mode', async () => {
    const j = await joinTeam({ ...campaign, id: 'seed-mode-join' }, 'li:ava-martin-makes', null, { mode: 'solo' });
    expect(j.mode).toBe('solo');
    expect((await teamView({ ...campaign, id: 'seed-mode-join' }, 'li:ava-martin-makes')).mode).toBe('solo');
  });
});
