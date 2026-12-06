// Creator personality (docs/plan/personality.md).
//
// Model: the Big Five (openness, conscientiousness, extraversion, agreeableness, neuroticism), the most
// studied and replicated personality model. Three ways in, all ending in the same 0-100 trait scores:
//  1. our built-in 20-question test: the Mini-IPIP (Donnellan et al., 2006), a validated short form of the
//     public-domain IPIP item pool (ipip.ori.org), 4 items per trait, 5-point scale;
//  2. import Big Five percentages from another test (e.g. bigfive-test.com, Truity);
//  3. import a 16Personalities / MBTI type (e.g. "ENFP-T"), mapped to approximate Big Five scores using the
//     correlations McCrae & Costa (1989) found (E/I ~ extraversion, N/S ~ openness, F/T ~ agreeableness,
//     J/P ~ conscientiousness; 16Personalities' -A/-T suffix ~ neuroticism). Marked as approximate.
//
// Matching (compatibility): team-composition research (Peeters et al. 2006; Bell 2007) finds that teams do
// better with high agreeableness (especially no low-agreeableness member) and high, similar
// conscientiousness; openness helps creative work; emotional stability helps; extraversion matters less and
// works best when someone brings the energy. Weights below follow that, and the effect on rankings is a
// gentle nudge, never a filter.
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import type { BigFive, PersonalityFit, PersonalityProfile, PersonalityQuestion, PersonalitySource } from '../api-client';
import type { PersonId } from '../types';
import { dataDir, mirrorWrite } from '../data/files';
import { checkMember, StoreError } from '../store';
import { SEED_PERSONALITIES } from './seed';
import { archetypeOf } from './archetype';

export { archetypeOf };

export class PersonalityError extends StoreError {
  constructor(message: string, status = 400) { super(message, status); }
}

export type Trait = keyof BigFive;
export const TRAITS: Trait[] = ['openness', 'conscientiousness', 'extraversion', 'agreeableness', 'neuroticism'];

// ---------------------------------------------------------------- the test (Mini-IPIP, public-domain IPIP items)

/** "I ..." statements, rated 1 (very inaccurate) to 5 (very accurate). `reverse` items are scored 6 - answer. */
export const QUESTIONS: PersonalityQuestion[] = [
  { id: 1, text: 'Am the life of the party.', trait: 'extraversion', reverse: false },
  { id: 2, text: "Sympathize with others' feelings.", trait: 'agreeableness', reverse: false },
  { id: 3, text: 'Get chores done right away.', trait: 'conscientiousness', reverse: false },
  { id: 4, text: 'Have frequent mood swings.', trait: 'neuroticism', reverse: false },
  { id: 5, text: 'Have a vivid imagination.', trait: 'openness', reverse: false },
  { id: 6, text: "Don't talk a lot.", trait: 'extraversion', reverse: true },
  { id: 7, text: "Am not interested in other people's problems.", trait: 'agreeableness', reverse: true },
  { id: 8, text: 'Often forget to put things back in their proper place.', trait: 'conscientiousness', reverse: true },
  { id: 9, text: 'Am relaxed most of the time.', trait: 'neuroticism', reverse: true },
  { id: 10, text: 'Am not interested in abstract ideas.', trait: 'openness', reverse: true },
  { id: 11, text: 'Talk to a lot of different people at parties.', trait: 'extraversion', reverse: false },
  { id: 12, text: "Feel others' emotions.", trait: 'agreeableness', reverse: false },
  { id: 13, text: 'Like order.', trait: 'conscientiousness', reverse: false },
  { id: 14, text: 'Get upset easily.', trait: 'neuroticism', reverse: false },
  { id: 15, text: 'Have difficulty understanding abstract ideas.', trait: 'openness', reverse: true },
  { id: 16, text: 'Keep in the background.', trait: 'extraversion', reverse: true },
  { id: 17, text: 'Am not really interested in others.', trait: 'agreeableness', reverse: true },
  { id: 18, text: 'Make a mess of things.', trait: 'conscientiousness', reverse: true },
  { id: 19, text: 'Seldom feel blue.', trait: 'neuroticism', reverse: true },
  { id: 20, text: 'Do not have a good imagination.', trait: 'openness', reverse: true },
];
export const SCALE = ['Very inaccurate', 'Moderately inaccurate', 'Neither', 'Moderately accurate', 'Very accurate'] as const;

const clamp = (n: number, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, n));
const round = (n: number) => Math.round(n);

/** Answers (question id → 1..5) to 0-100 trait scores. Every question must be answered. */
export function scoreTest(answers: unknown): BigFive {
  if (!answers || typeof answers !== 'object') throw new PersonalityError('Send "answers" as { "1": 4, "2": 5, ... }.');
  // An array is read as answers to questions 1..20 in order.
  const a: Record<string, unknown> = Array.isArray(answers)
    ? Object.fromEntries(answers.map((v, i) => [String(i + 1), v]))
    : answers as Record<string, unknown>;
  const sums: Record<Trait, number> = { openness: 0, conscientiousness: 0, extraversion: 0, agreeableness: 0, neuroticism: 0 };
  for (const q of QUESTIONS) {
    const raw = a[String(q.id)];
    if (raw === undefined || raw === null || raw === '') throw new PersonalityError(`Answer every question (question ${q.id} is missing).`);
    const v = Number(raw);
    if (!Number.isInteger(v) || v < 1 || v > 5) throw new PersonalityError(`Answers must be whole numbers from 1 to 5 (question ${q.id}).`);
    sums[q.trait] += q.reverse ? 6 - v : v;
  }
  // 4 items per trait: sum 4..20 → 0..100
  const out = {} as BigFive;
  for (const t of TRAITS) out[t] = round(((sums[t] - 4) / 16) * 100);
  return out;
}

/** Big Five percentages from another test. Accepts 0-100 (or 0-1, scaled up). Neuroticism may come as "emotional stability". */
export function parseBigFive(raw: unknown): BigFive {
  if (!raw || typeof raw !== 'object') throw new PersonalityError('Send "bigFive" as { openness, conscientiousness, extraversion, agreeableness, neuroticism } from 0 to 100.');
  const r = raw as Record<string, unknown>;
  const val = (k: string): number | undefined => {
    if (r[k] === undefined || r[k] === null || r[k] === '') return undefined;
    const n = Number(r[k]);
    if (!Number.isFinite(n) || n < 0 || n > 100) throw new PersonalityError(`"${k}" must be a number from 0 to 100.`);
    return n;
  };
  const vals: Partial<Record<Trait, number>> = {};
  for (const t of TRAITS) vals[t] = val(t);
  const stability = val('emotionalStability') ?? val('stability');
  if (vals.neuroticism === undefined && stability !== undefined) vals.neuroticism = 100 - stability;
  for (const t of TRAITS) if (vals[t] === undefined) throw new PersonalityError(`Missing "${t}".`);
  const allUnit = TRAITS.every((t) => vals[t]! <= 1);
  const out = {} as BigFive;
  for (const t of TRAITS) out[t] = round(clamp(allUnit ? vals[t]! * 100 : vals[t]!));
  return out;
}

/** "ENFP", "enfp-t", "INTJ-A" → approximate Big Five (see header). */
export function parseMbti(raw: unknown): { type: string; bigFive: BigFive } {
  const s = typeof raw === 'string' ? raw.trim().toUpperCase().replace(/\s+/g, '') : '';
  const m = /^([EI])([NS])([TF])([JP])(?:-?([AT]))?$/.exec(s);
  if (!m) throw new PersonalityError('Enter a 4-letter type like ENFP or ENFP-T.');
  const [, ei, ns, tf, jp, at] = m;
  // Strong links (|r| ~ .7) move further from the middle than moderate ones (|r| ~ .45).
  const bigFive: BigFive = {
    extraversion: ei === 'E' ? 72 : 28,
    openness: ns === 'N' ? 72 : 32,
    agreeableness: tf === 'F' ? 65 : 38,
    conscientiousness: jp === 'J' ? 66 : 36,
    neuroticism: at === 'T' ? 64 : at === 'A' ? 32 : 50,
  };
  return { type: `${ei}${ns}${tf}${jp}${at ? `-${at}` : ''}`, bigFive };
}

// ---------------------------------------------------------------- compatibility

const W = { agreeableness: 0.28, conscientiousness: 0.27, openness: 0.17, stability: 0.13, energy: 0.15 } as const;

/** 0..1 for a pair (or a team, given every member). Research-weighted; see header. */
export function compatibility(members: BigFive[]): number {
  if (members.length < 2) return 0.5;
  const v = (t: Trait) => members.map((m) => m[t] / 100);
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const spread = (xs: number[]) => Math.max(...xs) - Math.min(...xs);
  const A = v('agreeableness'), C = v('conscientiousness'), O = v('openness'), N = v('neuroticism'), E = v('extraversion');
  const agree = 0.6 * Math.min(...A) + 0.4 * mean(A);                      // the least agreeable member matters most
  const consc = mean(C) * (1 - 0.6 * spread(C));                            // high and similar
  const open = mean(O);
  const stable = 1 - mean(N);
  const energy = Math.max(...E) * (1 - 0.3 * Math.min(...E) * Math.max(...E)); // someone brings the energy; two very loud is a bit less
  const base = W.agreeableness * agree + W.conscientiousness * consc + W.openness * open + W.stability * stable + W.energy * energy;
  return Math.round(clamp(base + roleBonus(members), 0, 1) * 1000) / 1000;
}

/**
 * Complementary creator roles: a team works best when people bring different strengths, e.g. an on-camera
 * performer with a planner or a calm editor, or an idea person with a planner. Two people with the same main
 * strength overlap (two planners, two performers), so they get a small penalty. Bonus per pair, averaged.
 */
const GOOD_PAIRS = new Set(['The Spark|The Planner', 'The Spark|The Anchor', 'The Explorer|The Planner', 'The Explorer|The Anchor', 'The Connector|The Planner', 'The Connector|The Spark']);
export function roleBonus(members: BigFive[]): number {
  if (members.length < 2) return 0;
  const roles = members.map((m) => archetypeOf(m).archetype);
  let sum = 0, pairs = 0;
  for (let i = 0; i < roles.length; i++) for (let j = i + 1; j < roles.length; j++) {
    pairs++;
    const [a, b] = [roles[i], roles[j]].sort();
    sum += a === b ? -0.06 : GOOD_PAIRS.has(`${a}|${b}`) || GOOD_PAIRS.has(`${b}|${a}`) ? 0.12 : 0.03;
  }
  return sum / pairs;
}

/** Ranking multiplier: 0.7 .. 1.3, 1 when either side has no profile. Still never a filter. */
export function personalityBoost(fit: number | null | undefined): number {
  if (typeof fit !== 'number' || !Number.isFinite(fit)) return 1;
  return 1 + 0.6 * (clamp(fit, 0, 1) - 0.5);
}

/** One plain sentence on why two people would work well (or what to watch). */
export function fitReason(a: PersonalityProfile, b: PersonalityProfile, fit: number): string {
  const name = (p: PersonalityProfile) => p.name?.split(' ')[0] ?? 'They';
  const sa = archetypeOf(a.bigFive), sb = archetypeOf(b.bigFive);
  if (sa.archetype !== sb.archetype) {
    return `${sa.archetype} meets ${sb.archetype}: ${name(a)} brings ${sa.strengths[0]}, ${name(b)} brings ${sb.strengths[0]}.`;
  }
  if (fit >= 0.6) return `Both are ${sa.archetype.replace('The ', '')}s with a similar working style, so collabs should feel easy.`;
  return `Similar styles (${sa.archetype}); agree on who plans and who leads before the shoot.`;
}

export function fitBetween(a: PersonalityProfile | undefined, b: PersonalityProfile | undefined): PersonalityFit | null {
  if (!a || !b) return null;
  const score = compatibility([a.bigFive, b.bigFive]);
  return { score, reason: fitReason(a, b, score) };
}

// ---------------------------------------------------------------- storage

interface PersonalityFile { version: 1; profiles: Record<PersonId, PersonalityProfile> }
function file(): string { return path.join(dataDir(), 'personality.json'); }

function loadFile(): PersonalityFile {
  try {
    const p = JSON.parse(fs.readFileSync(file(), 'utf8')) as Partial<PersonalityFile>;
    return { version: 1, profiles: p.profiles && typeof p.profiles === 'object' ? p.profiles : {} };
  } catch {
    return { version: 1, profiles: {} };
  }
}
function save(data: PersonalityFile) {
  const target = file();
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, target);
  mirrorWrite(target);
}
const LOCK_KEY = Symbol.for('weft.personality.lock');
function locked<T>(fn: () => T | Promise<T>): Promise<T> {
  const g = globalThis as unknown as Record<symbol, Promise<unknown> | undefined>;
  const prev = g[LOCK_KEY] ?? Promise.resolve();
  const run = prev.then(fn, fn);
  g[LOCK_KEY] = run.catch(() => undefined);
  return run;
}

/** Every known profile: seed personas' demo profiles, then real ones (real wins). */
export function allProfiles(): Map<PersonId, PersonalityProfile> {
  const out = new Map<PersonId, PersonalityProfile>(Object.entries(SEED_PERSONALITIES));
  for (const [id, p] of Object.entries(loadFile().profiles)) out.set(id, p);
  return out;
}
export function getProfile(id: PersonId): PersonalityProfile | null {
  return allProfiles().get(id) ?? null;
}

/** POST /api/personality { viewer, token?, answers | bigFive | mbti } */
export async function saveProfile(body: unknown, now = new Date()): Promise<PersonalityProfile> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new PersonalityError('Send a JSON object.');
  const b = body as Record<string, unknown>;
  if (typeof b.viewer !== 'string' || !b.viewer.trim()) throw new PersonalityError('Missing "viewer".');
  const m = checkMember(b.viewer.trim().toLowerCase(), typeof b.token === 'string' ? b.token : null);
  if (!m) throw new PersonalityError('Upload your data first, then take the test.', 403);
  if (!m.isSeed && !m.tokenOk) throw new PersonalityError('That token does not match this member.', 403);

  let source: PersonalitySource, bigFive: BigFive, mbti: string | undefined;
  if (b.answers !== undefined) { source = 'test'; bigFive = scoreTest(b.answers); }
  else if (b.bigFive !== undefined) { source = 'import_bigfive'; bigFive = parseBigFive(b.bigFive); }
  else if (b.mbti !== undefined) { const r = parseMbti(b.mbti); source = 'import_mbti'; bigFive = r.bigFive; mbti = r.type; }
  else throw new PersonalityError('Send "answers" (our test), "bigFive" (scores from another test) or "mbti" (a type like ENFP-T).');

  const a = archetypeOf(bigFive);
  const profile: PersonalityProfile = {
    personId: m.id, name: m.name, source, bigFive, ...(mbti ? { mbti } : {}),
    archetype: a.archetype, secondary: a.secondary, summary: a.summary, strengths: a.strengths,
    approximate: source === 'import_mbti', updatedAt: now.toISOString(),
  };
  return locked(() => {
    const data = loadFile();
    data.profiles[m.id] = profile;
    save(data);
    return profile;
  });
}
