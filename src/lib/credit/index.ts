// Weft credit score: records and the public API. Server only. Spec: docs/plan/advertisers-and-teams.md section 6.
// Real records live in <WEFT_DATA_DIR or ./data>/credit.json; the seed personas' demo history comes from
// ./seed.ts in code (marked `seed: true`) and is never written there. Scoring itself is in ./score.ts.
// The score never hides a campaign from anyone; it only nudges rankings (creditBoost) and is shown to people.
import { isGrowthId } from '../growth/store';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { RATING_TAGS, type CampaignOutcome, type CreditScore, type MyFeedback, type Rating, type RatingTag } from '../api-client';
import { requireAdvertiser } from '../advertisers/store';
import { isSeedAdvertiserId } from '../advertisers/seed';
import { getCampaign } from '../campaigns/store';
import { StoreError, checkMember } from '../store';
import { readTeams } from '../teams/store';
import { CREDIT, creditBoost, creditScore, isAdvertiserId, type NetworkCounts, type OutcomeRecord, type RatingRecord } from './score';
import { SEED_NETWORK, seedOutcomes, seedRatings } from './seed';
import { typicalViewsFor } from './typical';
import { mirrorWrite } from '../data/files';
import { introCounts } from '../intros';

export { CREDIT, bandFor, creditBoost } from './score';
export type { OutcomeRecord, RatingRecord } from './score';

export const CREDIT_LIMITS = { note: 280, maxBodyBytes: 4_000, maxRecords: 50_000, maxStat: 10_000_000_000 } as const;

export class CreditError extends StoreError {
  constructor(message: string, status = 400) { super(message, status); this.name = 'CreditError'; }
}

// ---------- storage ----------

interface CreditFile { version: 1; outcomes: OutcomeRecord[]; ratings: RatingRecord[] }

function dataDir(): string {
  return process.env.WEFT_DATA_DIR ? path.resolve(process.env.WEFT_DATA_DIR) : path.join(process.cwd(), 'data');
}
export function creditFile(): string { return path.join(dataDir(), 'credit.json'); }

/** Real records only (never the seed demo history). */
export function loadCredit(): CreditFile {
  try {
    const parsed = JSON.parse(fs.readFileSync(creditFile(), 'utf8')) as Partial<CreditFile>;
    const real = <T extends { seed?: true }>(list: unknown): T[] =>
      Array.isArray(list) ? (list as T[]).filter((x) => x && typeof x === 'object' && !x.seed) : [];
    return { version: 1, outcomes: real<OutcomeRecord>(parsed.outcomes), ratings: real<RatingRecord>(parsed.ratings) };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') console.warn(`[weft credit] unreadable ${creditFile()}: ${(err as Error).message}`);
    return { version: 1, outcomes: [], ratings: [] };
  }
}
function saveCredit(data: CreditFile) {
  const target = creditFile();
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, target);
  mirrorWrite(target);
}
/**
 * Cross-process guard: an exclusive lock file next to credit.json, so two server processes (or a test run
 * beside the dev server) never interleave a read-modify-write and drop each other's records. A lock older
 * than LOCK_STALE_MS is treated as left behind by a crashed process.
 */
const LOCK_STALE_MS = 5_000;
function withFileLock<T>(fn: () => T): T {
  const lock = `${creditFile()}.lock`;
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  const deadline = Date.now() + 3_000;
  for (;;) {
    try { fs.closeSync(fs.openSync(lock, 'wx')); break; } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
      try { if (Date.now() - fs.statSync(lock).mtimeMs > LOCK_STALE_MS) { fs.rmSync(lock, { force: true }); continue; } } catch { continue; }
      if (Date.now() > deadline) throw new CreditError('The credit records are busy. Try again in a moment.', 503);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
    }
  }
  try { return fn(); } finally { fs.rmSync(lock, { force: true }); }
}
/** Serialises read-modify-write cycles: in this process (promise chain) and across processes (lock file). */
const LOCK_KEY = Symbol.for('weft.credit.lock');
function locked<T>(fn: () => T): Promise<T> {
  const g = globalThis as unknown as Record<symbol, Promise<unknown> | undefined>;
  const guarded = () => withFileLock(fn);
  const run = (g[LOCK_KEY] ?? Promise.resolve()).then(guarded, guarded);
  g[LOCK_KEY] = run.catch(() => undefined);
  return run;
}

/** Seed demo history plus real records. */
export function allRecords(): { outcomes: OutcomeRecord[]; ratings: RatingRecord[] } {
  const real = loadCredit();
  return { outcomes: [...seedOutcomes(), ...real.outcomes], ratings: [...seedRatings(), ...real.ratings] };
}

// ---------- network (read-only view of invites.json) ----------

interface InviteLite {
  kind?: string; status?: string; inviter?: { id?: string }; requestedBy?: unknown; joinedAt?: string;
  joins?: { counted?: boolean; at?: string }[];
}
function networkCounts(): Map<string, NetworkCounts & { first?: string }> {
  const out = new Map<string, NetworkCounts & { first?: string }>();
  for (const [id, n] of Object.entries(SEED_NETWORK)) out.set(id, { ...n });
  let invites: InviteLite[] = [];
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(dataDir(), 'invites.json'), 'utf8')) as { invites?: unknown };
    if (Array.isArray(raw.invites)) invites = raw.invites as InviteLite[];
  } catch { /* no invites yet */ }
  for (const inv of invites) {
    const by = inv?.inviter?.id;
    if (typeof by !== 'string') continue;
    const cur = out.get(by) ?? { joined: 0, intros: 0 };
    const dates: string[] = [];
    if (inv.kind === 'general') {
      const counted = (inv.joins ?? []).filter((j) => j?.counted);
      cur.joined += counted.length;
      dates.push(...counted.map((j) => j.at ?? '').filter(Boolean));
    } else if (inv.status === 'joined') {
      cur.joined += 1;
      if (inv.requestedBy) cur.intros += 1;
      if (inv.joinedAt) dates.push(inv.joinedAt);
    }
    for (const d of dates) if (!cur.first || d < cur.first) cur.first = d;
    out.set(by, cur);
  }
  // Intros made through intro requests the target accepted.
  for (const [id, c] of introCounts()) {
    if (!c.intros.length) continue;
    const cur = out.get(id) ?? { joined: 0, intros: 0 };
    cur.intros += c.intros.length;
    for (const d of c.intros) if (!cur.first || d < cur.first) cur.first = d;
    out.set(id, cur);
  }
  return out;
}

// ---------- scores ----------

/** Canonical subject id: advertiser ids as given (lowercase); people follow aliases to their member id. */
export function canonicalSubject(raw: string): string {
  const s = raw.trim().toLowerCase();
  if (isAdvertiserId(s)) return s;
  return checkMember(s)?.id ?? s;
}
const VALID_SUBJECT = /^(li|ig|adv):\S{1,300}$/;

type Accepted = NonNullable<Parameters<typeof creditScore>[0]['accepted']>;
interface Snapshot {
  outcomes: OutcomeRecord[]; ratings: RatingRecord[]; network: Map<string, NetworkCounts & { first?: string }>;
  /** Team joins per person: accepted campaigns (reliability), the same joins teams' hasCampaignHistory counts. */
  joins: Map<string, Accepted>;
  /** Vouches received per person (dates). */
  vouches: Map<string, string[]>;
}
function teamJoins(): Map<string, Accepted> {
  const out = new Map<string, Accepted>();
  let teams: ReturnType<typeof readTeams> = [];
  try { teams = readTeams(); } catch { return out; }
  for (const t of teams) {
    if (isGrowthId(t.campaignId)) continue; // a growth group is not a brand campaign
    for (const j of t.joined) {
      const list = out.get(j.person) ?? out.set(j.person, []).get(j.person)!;
      if (!list.some((a) => a.campaignId === t.campaignId)) list.push({ campaignId: t.campaignId, at: j.at });
    }
  }
  return out;
}
function snapshot(): Snapshot { return { ...allRecords(), network: networkCounts(), joins: teamJoins(), vouches: vouchDates() }; }
function vouchDates(): Map<string, string[]> {
  const out = new Map<string, string[]>();
  try { for (const [id, c] of introCounts()) if (c.vouches.length) out.set(id, c.vouches); } catch { /* none */ }
  return out;
}

function scoreFrom(snap: Snapshot, subject: string, now: number): CreditScore {
  const kind = isAdvertiserId(subject) ? 'advertiser' : 'creator';
  const net = snap.network.get(subject);
  const dates = [
    ...snap.outcomes.filter((o) => o.creator === subject || o.advertiserId === subject).map((o) => o.recordedAt),
    ...snap.ratings.filter((r) => r.to === subject || r.from === subject).map((r) => r.createdAt),
    ...(net?.first ? [net.first] : []),
  ].filter((d) => Number.isFinite(Date.parse(d)));
  const since = dates.length ? dates.reduce((a, b) => (a < b ? a : b)) : undefined;
  return creditScore({
    subject, kind, outcomes: snap.outcomes, ratings: snap.ratings,
    ...(kind === 'creator' && net ? { network: { joined: net.joined, intros: net.intros } } : {}),
    ...(kind === 'creator' && snap.joins.has(subject) ? { accepted: snap.joins.get(subject)! } : {}),
    ...(kind === 'creator' && snap.vouches.has(subject) ? { vouches: snap.vouches.get(subject)! } : {}),
    ...(since ? { since } : {}),
  }, now);
}

/** GET /api/credit. Anyone without history reads as a neutral 600, band 'New'. Throws CreditError for a malformed id. */
export function getCreditScore(subjectRaw: string, now: number = Date.now()): CreditScore {
  if (typeof subjectRaw !== 'string' || !VALID_SUBJECT.test(subjectRaw.trim().toLowerCase())) {
    throw new CreditError('Give a person id (li:... or ig:...) or a brand id (adv:...).');
  }
  return scoreFrom(snapshot(), canonicalSubject(subjectRaw), now);
}

/** Plain scores for many ids at once (one read of the records); ids are used as given (already canonical). */
export function creditScoresForSync(ids: string[], now: number = Date.now()): Map<string, number> {
  const out = new Map<string, number>();
  if (ids.length === 0) return out;
  const snap = snapshot();
  const involved = new Set<string>([
    ...snap.outcomes.flatMap((o) => [o.creator, o.advertiserId ?? '']),
    ...snap.ratings.map((r) => r.to),
    ...snap.network.keys(),
  ]);
  for (const id of ids) out.set(id, involved.has(id) ? scoreFrom(snap, id, now).score : CREDIT.neutral);
  return out;
}
/** Async form of creditScoresForSync, for callers that expect a promise (team matching). */
export async function creditScoresFor(ids: string[], now: number = Date.now()): Promise<Map<string, number>> {
  return creditScoresForSync(ids, now);
}
/** Ranking multiplier for a person id (1 when unknown). */
export function creditBoostFor(id: string, scores: Map<string, number>): number { return creditBoost(scores.get(id)); }

// ---------- request helpers ----------

function isObj(v: unknown): v is Record<string, unknown> { return typeof v === 'object' && v !== null && !Array.isArray(v); }
function idOf(v: unknown, label: string): string {
  if (typeof v !== 'string' || !v.trim()) throw new CreditError(`Missing "${label}".`);
  const s = v.trim().toLowerCase();
  if (!VALID_SUBJECT.test(s)) throw new CreditError(`"${label}" is not a valid id.`);
  return s;
}
function stat(v: unknown, label: string): number | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > CREDIT_LIMITS.maxStat) {
    throw new CreditError(`"${label}" must be a whole number of 0 or more.`);
  }
  return v;
}
function bool(v: unknown, label: string, required: boolean): boolean | undefined {
  if (v === undefined || v === null) {
    if (required) throw new CreditError(`Missing "${label}" (true or false).`);
    return undefined;
  }
  if (typeof v !== 'boolean') throw new CreditError(`"${label}" must be true or false.`);
  return v;
}

/** Who took part in a campaign: its brand plus every creator who joined a team for it. */
export function campaignParticipants(campaignId: string, advertiserId: string | undefined): Set<string> {
  const out = new Set<string>();
  if (advertiserId) out.add(advertiserId);
  for (const t of readTeams()) if (t.campaignId === campaignId) for (const j of t.joined) out.add(j.person);
  return out;
}

/**
 * The demo brand acts without a token, so it may only write records about the demo personas; a real creator's
 * score can only be changed by a brand that proves itself.
 */
function guardDemoBrand(actor: string, token: string | undefined, subject: string) {
  if (!isAdvertiserId(actor) || !isSeedAdvertiserId(actor)) return;
  if (checkMember(subject)?.isSeed) return;
  throw new CreditError('The demo brand can only record results and ratings for the demo creators.', 403);
}
/** Teammates: both joined the same team for this campaign. */
function sameTeam(campaignId: string, a: string, b: string): boolean {
  return readTeams().some((t) => t.campaignId === campaignId && t.joined.some((j) => j.person === a) && t.joined.some((j) => j.person === b));
}

/** A person or brand acting on a request: brands by their token, members by their delete token (seed ones need none). */
function authenticate(id: string, token: string | undefined): string {
  if (isAdvertiserId(id)) return requireAdvertiser(id, token).id;
  const m = checkMember(id, token);
  if (!m) throw new CreditError('Only Stan Campaigns members and brands can do this.', 403);
  if (!m.isSeed && !m.tokenOk) throw new CreditError('That token does not match.', 403);
  return m.id;
}
const tokenOf = (b: Record<string, unknown>) => (typeof b.token === 'string' && b.token.trim() ? b.token.trim() : undefined);

const publicOutcome = (o: OutcomeRecord): CampaignOutcome => {
  const { advertiserId: _a, typicalViews: _t, category: _c, seed: _s, ...rest } = o;
  void _a; void _t; void _c; void _s;
  return rest;
};
const publicRating = (r: RatingRecord): Rating => { const { seed: _s, ...rest } = r; void _s; return rest; };

// ---------- POST /api/campaigns/[id]/complete ----------

/**
 * The campaign's brand records how a creator did. Only that brand (token-checked; the demo seed brand needs
 * no token), only for a creator who joined a team for this campaign. Recording again for the same creator
 * updates the outcome.
 */
export async function recordOutcome(campaignIdRaw: string, body: unknown, now: number = Date.now()): Promise<CampaignOutcome> {
  if (!isObj(body)) throw new CreditError('Body must be a JSON object.');
  const campaign = await getCampaign(String(campaignIdRaw ?? ''));
  if (!campaign) throw new CreditError('That campaign does not exist.', 404);
  const advertiserId = idOf(body.advertiserId, 'advertiserId');
  if (!campaign.advertiserId || campaign.advertiserId !== advertiserId) {
    throw new CreditError("Only the campaign's brand can record outcomes.", 403);
  }
  authenticate(advertiserId, tokenOf(body));
  const creatorRaw = idOf(body.creator, 'creator');
  if (isAdvertiserId(creatorRaw)) throw new CreditError('Outcomes are recorded for creators.');
  const creator = checkMember(creatorRaw)?.id;
  if (!creator) throw new CreditError('That creator is not a Stan Campaigns member.', 404);
  guardDemoBrand(advertiserId, tokenOf(body), creator);
  if (!campaignParticipants(campaign.id, undefined).has(creator)) {
    throw new CreditError('That creator has not joined this campaign.', 403);
  }
  const completed = bool(body.completed, 'completed', true)!;
  const onTime = bool(body.onTime, 'onTime', false);
  const views = stat(body.views, 'views'), likes = stat(body.likes, 'likes'), comments = stat(body.comments, 'comments');
  const typical = await typicalViewsFor(campaign.category);

  return locked(() => {
    const data = loadCredit();
    const existing = data.outcomes.find((o) => o.campaignId === campaign.id && o.creator === creator);
    if (!existing && data.outcomes.length >= CREDIT_LIMITS.maxRecords) throw new CreditError('Too many records for now.', 429);
    const rec: OutcomeRecord = {
      id: existing?.id ?? `out_${randomBytes(9).toString('base64url')}`,
      campaignId: campaign.id, creator, completed,
      ...(onTime !== undefined ? { onTime } : {}),
      ...(views !== undefined ? { views } : {}),
      ...(likes !== undefined ? { likes } : {}),
      ...(comments !== undefined ? { comments } : {}),
      recordedAt: new Date(now).toISOString(),
      advertiserId, typicalViews: typical.views,
      ...(campaign.category ? { category: campaign.category } : {}),
    };
    data.outcomes = existing ? data.outcomes.map((o) => (o === existing ? rec : o)) : [...data.outcomes, rec];
    saveCredit(data);
    return publicOutcome(rec);
  });
}

// ---------- POST /api/campaigns/[id]/rate ----------

/**
 * One participant rates another after a campaign: 1-5 stars and an optional note (at most 280 characters).
 * Participants are the campaign's brand and creators who joined a team for it. Once per pair per campaign,
 * never yourself.
 */
export async function recordRating(campaignIdRaw: string, body: unknown, now: number = Date.now()): Promise<Rating> {
  if (!isObj(body)) throw new CreditError('Body must be a JSON object.');
  const campaign = await getCampaign(String(campaignIdRaw ?? ''));
  if (!campaign) throw new CreditError('That campaign does not exist.', 404);
  const from = authenticate(idOf(body.from, 'from'), tokenOf(body));
  const to = canonicalSubject(idOf(body.to, 'to'));
  if (from === to) throw new CreditError('You cannot rate yourself.');
  const stars = body.stars;
  if (typeof stars !== 'number' || !Number.isInteger(stars) || stars < 1 || stars > 5) throw new CreditError('Stars must be a whole number from 1 to 5.');
  if (body.note !== undefined && body.note !== null && typeof body.note !== 'string') throw new CreditError('"note" must be a string.');
  const note = typeof body.note === 'string' ? body.note.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : '';
  if (note.length > CREDIT_LIMITS.note) throw new CreditError(`The note is too long (at most ${CREDIT_LIMITS.note} characters).`);
  const people = campaignParticipants(campaign.id, campaign.advertiserId);
  if (!people.has(from)) throw new CreditError('Only people who worked on this campaign can rate.', 403);
  if (!people.has(to)) throw new CreditError('You can only rate someone who worked on this campaign with you.', 403);
  // Creators rate their own teammates; brands and creators rate each other.
  if (!isAdvertiserId(from) && !isAdvertiserId(to) && !sameTeam(campaign.id, from, to)) {
    throw new CreditError('You can only rate people who were on your team for this campaign.', 403);
  }
  guardDemoBrand(from, tokenOf(body), to);
  if (body.tags !== undefined && body.tags !== null && !Array.isArray(body.tags)) throw new CreditError('"tags" must be a list.');
  const tags = [...new Set((Array.isArray(body.tags) ? body.tags : []).filter((t): t is RatingTag => (RATING_TAGS as readonly unknown[]).includes(t)))];
  if (Array.isArray(body.tags) && tags.length !== new Set(body.tags).size) throw new CreditError(`Tags must be from: ${RATING_TAGS.join(', ')}.`);

  return locked(() => {
    const data = loadCredit();
    if (data.ratings.some((r) => r.campaignId === campaign.id && r.from === from && r.to === to)) {
      throw new CreditError('You already rated them for this campaign.', 409);
    }
    if (data.ratings.length >= CREDIT_LIMITS.maxRecords) throw new CreditError('Too many records for now.', 429);
    const rec: RatingRecord = {
      id: `rate_${randomBytes(9).toString('base64url')}`,
      campaignId: campaign.id, from, to, stars: stars as Rating['stars'],
      ...(note ? { note } : {}),
      ...(tags.length ? { tags } : {}),
      createdAt: new Date(now).toISOString(),
    };
    const effect = () => getCreditScore(from, now).factors.find((f) => f.key === 'feedback')?.effect ?? 0;
    const before = effect();
    data.ratings.push(rec);
    saveCredit(data);
    return { ...publicRating(rec), feedbackBonus: Math.max(0, effect() - before) };
  });
}

/**
 * GET /api/credit/feedback?viewer: the reviews a member received, without names. Notes (and the campaign they
 * were for) are held back until there are 2 or more reviews, so a lone note cannot be traced; order is random.
 */
export async function myFeedback(viewerRaw: unknown, token: unknown): Promise<MyFeedback> {
  if (typeof viewerRaw !== 'string' || !viewerRaw.trim()) throw new CreditError('Missing "viewer".');
  const me = authenticate(canonicalSubject(viewerRaw.trim().toLowerCase()), typeof token === 'string' && token.trim() ? token.trim() : undefined);
  const received = allRecords().ratings.filter((r) => r.to === me && r.from !== me);
  const withNotes = received.filter((r) => r.note);
  const show = received.length >= 2;
  const notes: MyFeedback['notes'] = [];
  if (show) {
    for (const r of withNotes) {
      const c = await getCampaign(r.campaignId).catch(() => null);
      notes.push({ stars: r.stars, note: r.note!, campaignTitle: c?.title ?? 'A campaign', at: r.createdAt.slice(0, 10) });
    }
    for (let i = notes.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [notes[i], notes[j]] = [notes[j], notes[i]]; }
  }
  const counts = new Map<RatingTag, number>();
  if (show) for (const r of received) for (const t of r.tags ?? []) counts.set(t, (counts.get(t) ?? 0) + 1);
  return {
    count: received.length,
    avgStars: received.length ? Math.round((received.reduce((s, r) => s + r.stars, 0) / received.length) * 10) / 10 : null,
    notes, hidden: show ? 0 : withNotes.length,
    tags: [...counts.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag)),
  };
}
