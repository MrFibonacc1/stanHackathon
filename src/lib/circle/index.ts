// Your circle, the "want to meet" list, review requests, and local / online matching (the People to meet page).
//  - Circle: only verified ties. You joined the same campaign team, or you are accepted friends on Stan.
//  - Want to meet: you add someone; they become a friend only once they accept.
//  - Review requests: ask the friend in the middle what they think of someone; they answer with a vouch + note.
// Records: <WEFT_DATA_DIR or ./data>/circle.json, mirrored like every data file. Nothing here is invented.
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import type { CircleEntry, MatchQuery, MeetList, PersonLite, PersonMatch, ReviewRequest, Vouch } from '../api-client';
import type { Person, PersonId } from '../types';
import type { GraphIndex } from '../graph/types';
import { dataDir, mirrorWrite } from '../data/files';
import { checkMember, getStore, StoreError } from '../store';
import { rankIntroducers } from '../graph/introducers';
import { resolveId } from '../graph/traverse';
import { MAX_MATCH_LIMIT } from '../graph/match';
import { knowsDirectly, loadIntros } from '../intros';
import { allRecords } from '../credit';
import { allProfiles, fitBetween, personalityBoost } from '../personality';
import { readTeams } from '../teams/store';

export const CIRCLE_LIMITS = { note: 280, perDay: 30, maxRecords: 20_000 } as const;
export class CircleError extends StoreError {
  constructor(message: string, status = 400) { super(message, status); }
}

// ---------------------------------------------------------------- storage

type MeetStatus = 'pending' | 'accepted' | 'declined';
interface StoredMeet { id: string; from: PersonId; to: PersonId; status: MeetStatus; at: string; respondedAt?: string; note?: string }
interface StoredReviewRequest { id: string; from: PersonId; introducer: PersonId; about: PersonId; at: string }
interface CircleFile { version: 1; meets: StoredMeet[]; reviewRequests: StoredReviewRequest[] }

function file(): string { return path.join(dataDir(), 'circle.json'); }
export function loadCircle(): CircleFile {
  try {
    const p = JSON.parse(fs.readFileSync(file(), 'utf8')) as Partial<CircleFile>;
    return { version: 1, meets: Array.isArray(p.meets) ? p.meets : [], reviewRequests: Array.isArray(p.reviewRequests) ? p.reviewRequests : [] };
  } catch {
    return { version: 1, meets: [], reviewRequests: [] };
  }
}
function save(data: CircleFile) {
  const target = file();
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, target);
  mirrorWrite(target);
}
const LOCK_KEY = Symbol.for('weft.circle.lock');
function locked<T>(fn: () => T | Promise<T>): Promise<T> {
  const g = globalThis as unknown as Record<symbol, Promise<unknown> | undefined>;
  const run = (g[LOCK_KEY] ?? Promise.resolve()).then(fn, fn);
  g[LOCK_KEY] = run.catch(() => undefined);
  return run;
}

// ---------------------------------------------------------------- helpers

const liteOf = (idx: GraphIndex, id: PersonId): PersonLite => {
  const p = idx.people.get(id) as Person | undefined;
  return p ? { id: p.id, name: p.name, company: p.company, position: p.position, isUploader: p.isUploader } : { id, name: id, isUploader: false } as PersonLite;
};
const first = (idx: GraphIndex, id: PersonId) => liteOf(idx, id).name.split(/\s+/)[0];

function member(idRaw: unknown, token: unknown): PersonId {
  if (typeof idRaw !== 'string' || !idRaw.trim()) throw new CircleError('Missing "viewer".');
  const m = checkMember(idRaw.trim().toLowerCase(), typeof token === 'string' ? token : null);
  if (!m) throw new CircleError('You must be a Stan Campaigns member (upload your data first).', 403);
  if (!m.isSeed && !m.tokenOk) throw new CircleError('That token does not match this member.', 403);
  return m.id;
}
function obj(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new CircleError('Send a JSON object.');
  return body as Record<string, unknown>;
}
function target(idx: GraphIndex, raw: unknown, label: string): PersonId {
  const id = resolveId(idx, typeof raw === 'string' ? raw.trim().toLowerCase() : '');
  if (!id) throw new CircleError(`That person ("${label}") is not in the web.`, 404);
  return id;
}
function note(v: unknown): string | undefined {
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'string') throw new CircleError('"note" must be a string.');
  const s = v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (s.length > CIRCLE_LIMITS.note) throw new CircleError(`The note is too long (at most ${CIRCLE_LIMITS.note} characters).`);
  return s || undefined;
}
function via(idx: GraphIndex, a: PersonId, b: PersonId): PersonLite | undefined {
  if (knowsDirectly(idx, a, b)) return undefined;
  try { const top = rankIntroducers(idx, a, b, 1)[0]; return top ? liteOf(idx, top.introducer.id) : undefined; } catch { return undefined; }
}

/** Accepted friends on Stan, both directions: other person -> since. */
export function stanFriends(id: PersonId, data = loadCircle()): Map<PersonId, string> {
  const out = new Map<PersonId, string>();
  for (const m of data.meets) if (m.status === 'accepted' && (m.from === id || m.to === id)) out.set(m.from === id ? m.to : m.from, m.respondedAt ?? m.at);
  return out;
}

// ---------------------------------------------------------------- circle

const monthDay = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** GET /api/circle?viewer: people the viewer has a verified relationship with, strongest first. */
export async function circleFor(viewerRaw: unknown): Promise<{ people: CircleEntry[] }> {
  const idx = await getStore().getIndex();
  const vid = target(idx, viewerRaw, 'viewer');
  const together = new Map<PersonId, { count: number; since: string }>();
  for (const t of readTeams()) {
    const mine = t.joined.find((j) => j.person === vid);
    if (!mine) continue;
    for (const j of t.joined) {
      if (j.person === vid) continue;
      const cur = together.get(j.person) ?? { count: 0, since: j.at };
      const at = j.at > mine.at ? j.at : mine.at;
      together.set(j.person, { count: cur.count + 1, since: at < cur.since || !cur.count ? at : cur.since });
    }
  }
  const friends = stanFriends(vid);
  const { ratings } = allRecords();
  const { vouches, requests } = loadIntros();
  // Intros that went all the way: the other person accepted.
  const introduced = new Map<PersonId, { at: string; by?: string }>();
  for (const r of requests) if (r.status === 'accepted' && (r.requester.id === vid || r.target.id === vid)) {
    introduced.set(r.requester.id === vid ? r.target.id : r.requester.id, { at: r.acceptedAt ?? r.updatedAt, ...(r.introducer ? { by: r.introducer.name } : {}) });
  }
  const people: CircleEntry[] = [];
  for (const id of new Set([...together.keys(), ...friends.keys(), ...introduced.keys()])) {
    if (!idx.people.has(id)) continue;
    const n = together.get(id)?.count ?? 0;
    const friendSince = friends.get(id);
    const reasons: string[] = [];
    if (n) reasons.push(`${n} ${n === 1 ? 'campaign' : 'campaigns'} together`);
    if (friendSince) reasons.push(`Friends on Stan since ${monthDay(friendSince)}`);
    const intro = introduced.get(id);
    if (intro) reasons.push(intro.by ? `Introduced by ${intro.by.split(/\s+/)[0]}` : 'Met through an intro on Stan');
    if (knowsDirectly(idx, vid, id)) reasons.push('Connected outside Stan too');
    const stars = ratings.filter((r) => r.to === id).map((r) => r.stars);
    const since = [together.get(id)?.since, friendSince, intro?.at].filter((x): x is string => !!x).sort()[0];
    people.push({
      person: liteOf(idx, id), verified: true, reasons, campaignsTogether: n,
      ...(since ? { since } : {}),
      ...(stars.length ? { avgRating: Math.round((stars.reduce((a, b) => a + b, 0) / stars.length) * 10) / 10 } : {}),
      vouches: vouches.filter((v: Vouch) => v.about.id === id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    });
  }
  people.sort((a, b) => b.campaignsTogether - a.campaignsTogether || Number(b.reasons.length) - Number(a.reasons.length) || (a.since ?? '').localeCompare(b.since ?? '') || a.person.name.localeCompare(b.person.name));
  return { people };
}

// ---------------------------------------------------------------- want to meet

function meetView(idx: GraphIndex, vid: PersonId, data: CircleFile): MeetList {
  const wanted = data.meets.filter((m) => m.from === vid).sort((a, b) => b.at.localeCompare(a.at)).map((m) => {
    const v = via(idx, vid, m.to);
    return { person: liteOf(idx, m.to), status: m.status, at: m.at, ...(v ? { via: v } : {}) };
  });
  const incoming = data.meets.filter((m) => m.to === vid && m.status === 'pending').sort((a, b) => b.at.localeCompare(a.at)).map((m) => {
    const v = via(idx, vid, m.from);
    return { id: m.id, from: liteOf(idx, m.from), at: m.at, ...(m.note ? { note: m.note } : {}), ...(v ? { via: v } : {}) };
  });
  return { wanted, incoming };
}

/** GET /api/circle/meet?viewer */
export async function meetList(viewerRaw: unknown, token: unknown): Promise<MeetList> {
  const idx = await getStore().getIndex();
  return meetView(idx, member(viewerRaw, token), loadCircle());
}

/** POST /api/circle/meet { viewer, token?, target, note? }: adds someone to the list and asks them. */
export async function wantToMeet(body: unknown, now = new Date()): Promise<MeetList> {
  const b = obj(body);
  const me = member(b.viewer, b.token);
  const idx = await getStore().getIndex();
  const to = target(idx, b.target, 'target');
  const text = note(b.note);
  if (to === me) throw new CircleError('You cannot add yourself.', 409);
  return locked(() => {
    const data = loadCircle();
    const at = now.toISOString();
    if (data.meets.some((m) => m.status === 'accepted' && ((m.from === me && m.to === to) || (m.from === to && m.to === me)))) throw new CircleError('You are already friends on Stan.', 409);
    // They already asked you: wanting to meet them back is a yes.
    const reverse = data.meets.find((m) => m.from === to && m.to === me && m.status === 'pending');
    if (reverse) { reverse.status = 'accepted'; reverse.respondedAt = at; save(data); return meetView(idx, me, data); }
    const mine = data.meets.find((m) => m.from === me && m.to === to);
    if (mine?.status === 'pending') throw new CircleError('You already asked to meet them. Waiting for their answer.', 409);
    if (data.meets.filter((m) => m.from === me && now.getTime() - Date.parse(m.at) < 86_400_000).length >= CIRCLE_LIMITS.perDay) throw new CircleError('That is a lot of requests for one day. Try again tomorrow.', 429);
    if (data.meets.length >= CIRCLE_LIMITS.maxRecords) throw new CircleError('Too many requests for now. Try again later.', 429);
    if (mine) { mine.status = 'pending'; mine.at = at; delete mine.respondedAt; if (text) mine.note = text; }
    else data.meets.push({ id: `meet_${randomBytes(6).toString('hex')}`, from: me, to, status: 'pending', at, ...(text ? { note: text } : {}) });
    save(data);
    return meetView(idx, me, data);
  });
}

/** POST /api/circle/meet/respond { viewer, token?, id, accept } */
export async function respondMeet(body: unknown, now = new Date()): Promise<MeetList> {
  const b = obj(body);
  const me = member(b.viewer, b.token);
  if (typeof b.accept !== 'boolean') throw new CircleError('"accept" must be true or false.');
  const idx = await getStore().getIndex();
  return locked(() => {
    const data = loadCircle();
    const m = data.meets.find((x) => x.id === b.id && x.to === me);
    if (!m || m.status !== 'pending') throw new CircleError('That request is no longer open.', 404);
    m.status = b.accept ? 'accepted' : 'declined';
    m.respondedAt = now.toISOString();
    save(data);
    return meetView(idx, me, data);
  });
}

/** DELETE /api/circle/meet { viewer, token?, target }: takes someone off the list, or ends the friendship. */
export async function removeMeet(body: unknown): Promise<MeetList> {
  const b = obj(body);
  const me = member(b.viewer, b.token);
  const idx = await getStore().getIndex();
  const to = target(idx, b.target, 'target');
  return locked(() => {
    const data = loadCircle();
    const before = data.meets.length;
    data.meets = data.meets.filter((m) => !((m.from === me && m.to === to) || (m.from === to && m.to === me && m.status === 'accepted')));
    if (data.meets.length !== before) save(data);
    return meetView(idx, me, data);
  });
}

// ---------------------------------------------------------------- review requests

/** Answered once the introducer has a written vouch about that person (a vouch keeps its first date when its note is edited). */
const reviewed = (r: Pick<StoredReviewRequest, 'introducer' | 'about'>, vouches: Vouch[]) => vouches.some((v) => v.from.id === r.introducer && v.about.id === r.about && !!v.note);
const reviewView = (idx: GraphIndex, r: StoredReviewRequest): ReviewRequest => ({ id: r.id, from: liteOf(idx, r.from), about: liteOf(idx, r.about), at: r.at });

/** POST /api/vouches/requests { viewer, token?, introducer, about }: asks the friend in the middle for a review. */
export async function requestReview(body: unknown, now = new Date()): Promise<ReviewRequest> {
  const b = obj(body);
  const me = member(b.viewer, b.token);
  const idx = await getStore().getIndex();
  const introducer = target(idx, b.introducer, 'introducer');
  const about = target(idx, b.about, 'about');
  if (introducer === me || about === me || introducer === about) throw new CircleError('Ask a mutual friend about someone else.', 409);
  if (!idx.people.get(introducer)?.isUploader) throw new CircleError(`${first(idx, introducer)} is not on Stan yet, so they cannot review anyone.`, 409);
  if (!knowsDirectly(idx, introducer, about)) throw new CircleError(`${first(idx, introducer)} is not directly connected with ${first(idx, about)}.`, 409);
  return locked(() => {
    const data = loadCircle();
    const { vouches } = loadIntros();
    if (reviewed({ introducer, about }, vouches)) throw new CircleError(`${first(idx, introducer)} has already reviewed ${first(idx, about)}.`, 409);
    const open = data.reviewRequests.find((r) => r.from === me && r.introducer === introducer && r.about === about && !reviewed(r, vouches));
    if (open) return reviewView(idx, open);
    if (data.reviewRequests.filter((r) => r.from === me && now.getTime() - Date.parse(r.at) < 86_400_000).length >= CIRCLE_LIMITS.perDay) throw new CircleError('That is a lot of requests for one day. Try again tomorrow.', 429);
    const r: StoredReviewRequest = { id: `review_${randomBytes(6).toString('hex')}`, from: me, introducer, about, at: now.toISOString() };
    data.reviewRequests = [...data.reviewRequests.slice(-(CIRCLE_LIMITS.maxRecords - 1)), r];
    save(data);
    return reviewView(idx, r);
  });
}

/** GET /api/vouches/requests?viewer: what the viewer has been asked to review and has not answered yet. */
export async function reviewRequestsFor(viewerRaw: unknown): Promise<{ incoming: ReviewRequest[] }> {
  const idx = await getStore().getIndex();
  const vid = target(idx, viewerRaw, 'viewer');
  const { vouches } = loadIntros();
  const incoming = loadCircle().reviewRequests.filter((r) => r.introducer === vid && !reviewed(r, vouches) && idx.people.has(r.from) && idx.people.has(r.about))
    .sort((a, b) => b.at.localeCompare(a.at)).map((r) => reviewView(idx, r));
  return { incoming };
}

/** Dashboard notifications from this module for one member. */
export function circleNotices(idx: GraphIndex, id: PersonId): Array<{ id: string; kind: 'intro_incoming' | 'intro_update' | 'intro_to_approve'; at: string; actionable: boolean; href: string; text: string }> {
  const data = loadCircle();
  const { vouches } = loadIntros();
  const out: ReturnType<typeof circleNotices> = [];
  for (const m of data.meets) {
    if (m.to === id && m.status === 'pending') out.push({ id: `${m.id}:meet`, kind: 'intro_incoming', at: m.at, actionable: true, href: '/matches', text: `${liteOf(idx, m.from).name} wants to meet you${m.note ? `: "${m.note}"` : '.'}` });
    if (m.from === id && m.status === 'accepted' && m.respondedAt) out.push({ id: `${m.id}:accepted`, kind: 'intro_update', at: m.respondedAt, actionable: false, href: '/matches', text: `${liteOf(idx, m.to).name} accepted. You are now friends on Stan.` });
  }
  for (const r of data.reviewRequests) if (r.introducer === id && !reviewed(r, vouches)) {
    out.push({ id: `${r.id}:review`, kind: 'intro_to_approve', at: r.at, actionable: true, href: '/matches', text: `${liteOf(idx, r.from).name} wants to know what you think of ${liteOf(idx, r.about).name}.` });
  }
  return out;
}

/** After a member deletes their data: drop everything that names them. */
export async function forgetCirclePerson(id: PersonId): Promise<void> {
  await locked(() => {
    const data = loadCircle();
    const n = data.meets.length + data.reviewRequests.length;
    data.meets = data.meets.filter((m) => m.from !== id && m.to !== id);
    data.reviewRequests = data.reviewRequests.filter((r) => r.from !== id && r.introducer !== id && r.about !== id);
    if (data.meets.length + data.reviewRequests.length !== n) save(data);
  });
}

// ---------------------------------------------------------------- local vs online matching

/** Towns that count as one metro area. */
const METROS: string[][] = [
  ['toronto', 'mississauga', 'brampton', 'markham', 'vaughan', 'scarborough', 'north york', 'etobicoke', 'richmond hill', 'oakville', 'pickering', 'ajax'],
  ['vancouver', 'burnaby', 'surrey', 'richmond', 'north vancouver'],
  ['new york', 'brooklyn', 'queens', 'manhattan', 'bronx', 'jersey city'],
  ['san francisco', 'oakland', 'san jose', 'palo alto', 'berkeley', 'mountain view'],
  ['los angeles', 'santa monica', 'pasadena', 'long beach', 'burbank'],
  ['kitchener', 'waterloo', 'cambridge'],
];
/** "Greater Toronto Area, Canada" -> "toronto"; null when there is no usable city. */
export function cityKey(location: string | undefined): string | null {
  const c = (location ?? '').toLowerCase().split(',')[0].replace(/\b(greater|metropolitan|metro|area|region|city of|bay)\b/g, ' ').replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!c) return null;
  return METROS.find((m) => m.includes(c))?.[0] ?? c;
}

/**
 * People to meet, local or online. Local = same city or metro area as the viewer, ranked by fit alone.
 * Online = anyone, ranked by fit and reach (the graph matcher's own order). Personality fit nudges both.
 */
export async function matchesFor(viewerId: PersonId, q: MatchQuery & { limit: number }): Promise<PersonMatch[]> {
  const store = getStore();
  const idx = await store.getIndex();
  const base = await store.matches(viewerId, { kind: q.kind, reachableOnly: q.reachableOnly, limit: MAX_MATCH_LIMIT });
  const mine = cityKey((idx.people.get(viewerId) as Person | undefined)?.location);
  const profiles = (() => { try { return allProfiles(); } catch { return new Map(); } })();
  const out = base.map((m, i) => {
    const location = (idx.people.get(m.person.id) as Person | undefined)?.location;
    const sameCity = !!mine && cityKey(location) === mine;
    const fit = fitBetween(profiles.get(viewerId), profiles.get(m.person.id));
    return { m: { ...m, ...(location ? { location } : {}), sameCity, score: Math.min(1, Math.round(m.score * personalityBoost(fit?.score) * 1000) / 1000) }, i };
  });
  const kept = q.mode === 'local' ? out.filter((x) => x.m.sameCity) : out;
  kept.sort((a, b) => b.m.score - a.m.score || a.i - b.i);
  return kept.slice(0, q.limit).map((x) => x.m);
}
