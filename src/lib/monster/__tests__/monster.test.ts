// Saved monsters: validation, level locks, and one monster per member.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { MonsterLook } from '../../api-client';
import { monsterLevel, monsterOf, saveMonster, validLook } from '..';

const LENA = 'li:lena-park-films', MAYA = 'li:maya-chen-to';
const look: MonsterLook = { color: '#4DA3FF', horns: 'antenna', eyes: 'star', pattern: 'stripes', wear: { hat: 'cap', face: 'glasses' } };

let tmp: string;
beforeAll(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'weft-monster-')); process.env.WEFT_DATA_DIR = tmp; });
afterAll(() => { delete process.env.WEFT_DATA_DIR; fs.rmSync(tmp, { recursive: true, force: true }); });

describe('saved monsters', () => {
  it('levels follow the credit score', () => {
    expect([300, 599, 600, 660, 720, 780, 850].map(monsterLevel)).toEqual([1, 1, 2, 3, 4, 5, 5]);
  });

  it('rejects unknown parts and accessories in the wrong slot', () => {
    expect(validLook(look)).toEqual(look);
    expect(() => validLook({ ...look, horns: 'dragon' })).toThrow();
    expect(() => validLook({ ...look, color: 'url(javascript:1)' })).toThrow();
    expect(() => validLook({ ...look, wear: { hat: 'glasses' } })).toThrow();
    expect(() => validLook({ ...look, wear: { tail: 'cap' } })).toThrow();
    expect(validLook({ ...look, wear: { hat: null } }).wear).toEqual({});
  });

  it('saves per member, is readable by anyone, and locks accessories above their level', async () => {
    expect(await monsterOf(LENA)).toEqual({ look: null });
    expect(await saveMonster(LENA, undefined, look, { score: 600 })).toEqual({ look });
    expect(await monsterOf(LENA)).toEqual({ look });
    expect(await monsterOf(MAYA)).toEqual({ look: null });
    await expect(saveMonster(LENA, undefined, { ...look, wear: { hat: 'crown' } }, { score: 700 })).rejects.toMatchObject({ status: 403 });
    expect((await saveMonster(LENA, undefined, { ...look, wear: { hat: 'crown' } }, { score: 800 })).look.wear).toEqual({ hat: 'crown' });
    await expect(saveMonster('li:nobody-here', undefined, look)).rejects.toMatchObject({ status: 404 });
    await expect(monsterOf('li:nobody-here')).rejects.toMatchObject({ status: 404 });
  });
});
