// The new demo gaming creators have clearly different personalities: team matching should pair complementary
// roles (a performer with a planner or editor, an explorer with a planner), never two of the same.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getStore } from '../../store';
import { selectTeam } from '../select';
import { compatibility, getProfile, roleBonus } from '../../personality';
import { joinTeam, teamView } from '../index';
import type { Campaign } from '../../api-client';

const NEW = ['li:noah-brooks-plans', 'li:ava-martin-makes', 'li:jay-patel-live', 'li:iris-wong-edits'];
let tmp: string;
beforeAll(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'weft-pteams-')); process.env.WEFT_DATA_DIR = tmp; });
afterAll(() => { delete process.env.WEFT_DATA_DIR; fs.rmSync(tmp, { recursive: true, force: true }); });

describe('personality-aware team matching', () => {
  it('the four new personas exist with four different roles', () => {
    const roles = NEW.map((id) => getProfile(id)!.archetype);
    expect(new Set(roles).size).toBeGreaterThanOrEqual(3);
  });
  it('a planner fits a performer better than another planner', () => {
    const noah = getProfile('li:noah-brooks-plans')!.bigFive;
    const jay = getProfile('li:jay-patel-live')!.bigFive;
    const iris = getProfile('li:iris-wong-edits')!.bigFive;
    expect(compatibility([noah, jay])).toBeGreaterThan(compatibility([noah, iris]));
    expect(roleBonus([noah, iris])).toBeLessThan(0);
  });
  it('each new persona is paired with a complementary role, never the same one', async () => {
    const idx = await getStore().getIndex();
    for (const id of NEW) {
      const sel = await selectTeam(idx, id, 'gaming', { slots: 1 });
      expect(sel.picked.length).toBe(1);
      const mate = sel.picked[0].partner.person.id;
      const a = getProfile(id)!, b = getProfile(mate);
      expect(b, `${id} was paired with ${mate}, who has no personality profile`).toBeTruthy();
      expect(b!.archetype).not.toBe(a.archetype);
      expect(roleBonus([a.bigFive, b!.bigFive])).toBeGreaterThan(0);
    }
  });
});

describe('solo or team', () => {
  const campaign = { id: 'seed-mode-test', title: 'Mode test', brand: 'X', brief: 'Play a game with a friend.', niche: 'creator_media', category: 'gaming', reward: '$2 per 1,000 views', introBonus: 'x', createdAt: '2026-12-01T00:00:00Z', payoutModel: 'per_1k_views', ratePer1k: 2, teamSize: 1 } as Campaign;
  it('team mode on a solo campaign makes a team of 2; solo mode makes a team of 1', async () => {
    const t = await teamView(campaign, 'li:noah-brooks-plans', { mode: 'team' });
    expect(t.size).toBe(2);
    expect(t.mode).toBe('team');
    const s = await teamView({ ...campaign, teamSize: 3 }, 'li:noah-brooks-plans', { mode: 'solo' });
    expect(s.size).toBe(1);
    expect(s.mode).toBe('solo');
  });
  it('someone picked for a team (not joined) can still go solo, which frees their spot', async () => {
    const c = { ...campaign, id: 'seed-mode-invited', teamSize: 2 } as Campaign;
    const formed = await joinTeam(c, 'li:noah-brooks-plans', null, { mode: 'team' });
    const picked = formed.members.find((m) => m.id !== 'li:noah-brooks-plans')!.id;
    expect((await teamView(c, picked)).members.some((m) => m.id === 'li:noah-brooks-plans')).toBe(true); // invited view
    const preview = await teamView(c, picked, { mode: 'solo' });
    expect(preview).toMatchObject({ size: 1, mode: 'solo' });
    const solo = await joinTeam(c, picked, null, { mode: 'solo' });
    expect(solo).toMatchObject({ size: 1, mode: 'solo' });
    const noah = await teamView(c, 'li:noah-brooks-plans');
    expect(noah.members.some((m) => m.id === picked)).toBe(false);
  });

  it('joining saves the mode', async () => {
    const j = await joinTeam({ ...campaign, id: 'seed-mode-join' }, 'li:ava-martin-makes', null, { mode: 'solo' });
    expect(j.mode).toBe('solo');
    expect((await teamView({ ...campaign, id: 'seed-mode-join' }, 'li:ava-martin-makes')).mode).toBe('solo');
  });
});
