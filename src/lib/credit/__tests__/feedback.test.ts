// Reviews are anonymous: the feedback view never says who wrote what, and holds lone notes back.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RATING_TAGS } from '../../api-client';
import { allRecords, creditFile, myFeedback } from '..';

const LENA = 'li:lena-park-films', MAYA = 'li:maya-chen-to';
let tmp: string;
beforeAll(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'weft-feedback-')); process.env.WEFT_DATA_DIR = tmp; });
afterAll(() => { delete process.env.WEFT_DATA_DIR; fs.rmSync(tmp, { recursive: true, force: true }); });

const write = (ratings: unknown[]) => fs.writeFileSync(creditFile(), JSON.stringify({ version: 1, outcomes: [], ratings }));
const r = (i: number, to: string, extra: Record<string, unknown> = {}) => ({ id: `rate_t${i}`, campaignId: 'no-such-campaign', from: `li:secret-rater-${i}`, to, stars: 4, createdAt: `2026-12-0${i}T15:04:05.000Z`, ...extra });

describe('myFeedback', () => {
  it('holds a lone note back, then shows notes with no names once there are two reviews', async () => {
    const base = allRecords().ratings.filter((x) => x.to === MAYA).length;
    write([r(1, MAYA, { note: 'Great on camera', tags: ['on_time'] })]);
    const one = await myFeedback(MAYA, undefined);
    if (base === 0) expect(one).toMatchObject({ count: 1, notes: [], hidden: 1, tags: [] });
    write([r(1, MAYA, { note: 'Great on camera', tags: ['on_time', 'good_ideas'] }), r(2, MAYA, { stars: 2, note: 'Hard to reach', tags: ['on_time'] }), r(3, LENA, { note: 'About someone else' })]);
    const two = await myFeedback(MAYA, undefined);
    expect(two.count).toBe(base + 2);
    expect(two.hidden).toBe(0);
    const mine = two.notes.filter((n) => ['Great on camera', 'Hard to reach'].includes(n.note));
    expect(mine).toHaveLength(2);
    expect(two.notes.some((n) => n.note === 'About someone else')).toBe(false);
    for (const n of two.notes) {
      expect(Object.keys(n).sort()).toEqual(['at', 'campaignTitle', 'note', 'stars']);
      expect(n.at).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    expect(JSON.stringify(two)).not.toMatch(/secret-rater|rate_t/);
    expect(two.tags.find((t) => t.tag === 'on_time')?.count).toBe(2);
    expect(two.tags.every((t) => (RATING_TAGS as readonly string[]).includes(t.tag))).toBe(true);
  });

  it('is only for the member themselves', async () => {
    await expect(myFeedback('li:nobody-here-zz', undefined)).rejects.toMatchObject({ status: 403 });
    await expect(myFeedback('', undefined)).rejects.toMatchObject({ status: 400 });
  });
});
