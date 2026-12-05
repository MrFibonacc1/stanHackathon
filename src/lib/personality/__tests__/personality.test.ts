import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  archetypeOf, compatibility, fitBetween, getProfile, parseBigFive, parseMbti, personalityBoost, QUESTIONS, saveProfile, scoreTest,
} from '../index';

const all = (v: number) => Object.fromEntries(QUESTIONS.map((q) => [String(q.id), v]));

describe('scoring the 20-question test', () => {
  it('has 4 questions per trait, half reverse-keyed where the key says so', () => {
    const per = new Map<string, number>();
    for (const q of QUESTIONS) per.set(q.trait, (per.get(q.trait) ?? 0) + 1);
    expect([...per.values()]).toEqual([4, 4, 4, 4, 4]);
    expect(QUESTIONS.filter((q) => q.reverse).map((q) => q.id)).toEqual([6, 7, 8, 9, 10, 15, 16, 17, 18, 19, 20]);
  });
  it('maps answers to 0-100 with reverse items flipped', () => {
    // all "Neither" → every trait in the middle
    expect(scoreTest(all(3))).toEqual({ openness: 50, conscientiousness: 50, extraversion: 50, agreeableness: 50, neuroticism: 50 });
    // a strong extravert: agree with E+ items, disagree with E- items
    const a = { ...all(3), 1: 5, 11: 5, 6: 1, 16: 1 };
    expect(scoreTest(a).extraversion).toBe(100);
  });
  it('rejects missing or out-of-range answers', () => {
    expect(() => scoreTest({ 1: 5 })).toThrow(/Answer every question/);
    expect(() => scoreTest({ ...all(3), 4: 6 })).toThrow();
  });
});

describe('imports', () => {
  it('reads Big Five percentages (0-100 or 0-1) and emotional stability', () => {
    expect(parseBigFive({ openness: 80, conscientiousness: 60, extraversion: 40, agreeableness: 70, emotionalStability: 75 }).neuroticism).toBe(25);
    expect(parseBigFive({ openness: 0.8, conscientiousness: 0.6, extraversion: 0.4, agreeableness: 0.7, neuroticism: 0.3 }).openness).toBe(80);
    expect(() => parseBigFive({ openness: 120 })).toThrow();
  });
  it('maps an MBTI / 16Personalities type to approximate traits', () => {
    const r = parseMbti('enfp-t');
    expect(r.type).toBe('ENFP-T');
    expect(r.bigFive.extraversion).toBeGreaterThan(50);
    expect(r.bigFive.openness).toBeGreaterThan(50);
    expect(r.bigFive.conscientiousness).toBeLessThan(50);
    expect(r.bigFive.neuroticism).toBeGreaterThan(50);
    expect(() => parseMbti('XYZW')).toThrow();
  });
});

describe('archetypes and compatibility', () => {
  const planner = { openness: 50, conscientiousness: 90, extraversion: 30, agreeableness: 70, neuroticism: 30 };
  const spark = { openness: 70, conscientiousness: 75, extraversion: 90, agreeableness: 75, neuroticism: 35 };
  const prickly = { openness: 40, conscientiousness: 20, extraversion: 60, agreeableness: 10, neuroticism: 85 };
  it('names the strongest side', () => {
    expect(archetypeOf(planner).archetype).toBe('The Planner');
    expect(archetypeOf(spark).archetype).toBe('The Spark');
  });
  it('rewards agreeable, organised pairs with someone bringing energy over a mismatched pair', () => {
    expect(compatibility([planner, spark])).toBeGreaterThan(compatibility([planner, prickly]));
    expect(compatibility([planner, spark])).toBeGreaterThan(0.6);
  });
  it('the ranking nudge stays gentle and neutral without profiles', () => {
    expect(personalityBoost(undefined)).toBe(1);
    expect(personalityBoost(1)).toBeCloseTo(1.15);
    expect(personalityBoost(0)).toBeCloseTo(0.85);
  });
});

describe('profiles', () => {
  let tmp: string;
  beforeAll(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'weft-personality-')); process.env.WEFT_DATA_DIR = tmp; });
  afterAll(() => { delete process.env.WEFT_DATA_DIR; fs.rmSync(tmp, { recursive: true, force: true }); });

  it('seed personas have demo profiles, and a saved test replaces them', async () => {
    expect(getProfile('li:lena-park-films')?.source).toBe('demo');
    const p = await saveProfile({ viewer: 'li:lena-park-films', mbti: 'ESFJ-A' });
    expect(p).toMatchObject({ source: 'import_mbti', mbti: 'ESFJ-A', approximate: true });
    expect(getProfile('li:lena-park-films')?.source).toBe('import_mbti');
    const fit = fitBetween(getProfile('li:lena-park-films')!, getProfile('li:maya-chen-to')!);
    expect(fit!.score).toBeGreaterThan(0);
    expect(fit!.reason.length).toBeGreaterThan(10);
  });
  it('non-members cannot save a profile', async () => {
    await expect(saveProfile({ viewer: 'li:nobody-zz', answers: all(3) })).rejects.toThrow(/Upload your data/);
  });
});
