// Intro requests and vouches (docs/plan/intros-and-vouches.md).
//
// A member asks to meet someone. The best mutual connection (the introducer, a member) approves first and
// may vouch for the requester; then the target accepts or declines. When the target is not a member yet,
// approving sends them an invite from the introducer (the existing invite + referral flow).
// Incentives are placeholder ledger amounts (final: false); no money moves.
// Records: <WEFT_DATA_DIR or ./data>/intros.json, mirrored to Supabase like every data file.
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import type {
  IntroAction, IntroInbox, IntroIncentive, IntroRequest, IntroStatus, PersonLite, Vouch,
} from '../api-client';
import type { Person, PersonId } from '../types';
import type { GraphIndex } from '../graph/types';
import { dataDir, mirrorWrite } from '../data/files';
import { checkMember, getStore, StoreError } from '../store';
import { getPerson } from '../graph/people';
import { rankIntroducers } from '../graph/introducers';
import { resolveId, socialSteps } from '../graph/traverse';
import { createInvite } from '../invites';

export const INTRO_LIMITS = { note: 280, perDay: 20, maxRecords: 20_000 } as const;

export class IntroError extends StoreError {
  constructor(message: string, status = 400) { super(message, status); }
}

function num(v: string | undefined, d: number): number {
  const n = Number(v);
  return v !== undefined && v.trim() !== '' && Number.isFinite(n) && n >= 0 ? n : d;
}
export function introIncentive(): IntroIncentive {
  return {
    introducerUsd: num(process.env.INTRO_INTRODUCER_USD, 10),
    targetUsd: num(process.env.INTRO_TARGET_USD, 5),
    currency: 'USD',
    final: process.env.INTRO_TERMS_FINAL === 'true',
  };
}

// ---------------------------------------------------------------- storage

interface StoredIntro extends Omit<IntroRequest, 'myRole'> {
  /** When the target accepted (incentives earned) or anything closed. */
  closedAt?: string;
}
interface IntrosFile { version: 1; requests: StoredIntro[]; vouches: Vouch[] }

function file(): string { return path.join(dataDir(), 'intros.json'); }

export function loadIntros(): IntrosFile {
  try {
    const p = JSON.parse(fs.readFileSync(file(), 'utf8')) as Partial<IntrosFile>;
    return { version: 1, requests: Array.isArray(p.requests) ? p.requests : [], vouches: Array.isArray(p.vouches) ? p.vouches : [] };
  } catch {
    return { version: 1, requests: [], vouches: [] };
  }
}
function save(data: IntrosFile) {
  const target = file();
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, target);
  mirrorWrite(target);
}
const LOCK_KEY = Symbol.for('weft.intros.lock');
function locked<T>(fn: () => T | Promise<T>): Promise<T> {
  const g = globalThis as unknown as Record<symbol, Promise<unknown> | undefined>;
  const prev = g[LOCK_KEY] ?? Promise.resolve();
  const run = prev.then(fn, fn);
  g[LOCK_KEY] = run.catch(() => undefined);
  return run;
}

// ---------------------------------------------------------------- helpers

const lite = (p: Person): PersonLite => ({ id: p.id, name: p.name, company: p.company, position: p.position, isUploader: p.isUploader });

function clean(v: unknown, label = 'note'): string | undefined {
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'string') throw new IntroError(`"${label}" must be a string.`);
  const s = v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (s.length > INTRO_LIMITS.note) throw new IntroError(`The ${label} is too long (at most ${INTRO_LIMITS.note} characters).`);
  return s || undefined;
}

/** A member proving it with their delete token (seed personas may act without one in the demo). */
function member(idRaw: unknown, token: unknown, what = 'You'): { id: PersonId; isSeed: boolean } {
  if (typeof idRaw !== 'string' || !idRaw.trim()) throw new IntroError('Missing "viewer".');
  const m = checkMember(idRaw.trim().toLowerCase(), typeof token === 'string' ? token : null);
  if (!m) throw new IntroError(`${what} must be a Stan Campaigns member (upload your data first).`, 403);
  if (!m.isSeed && !m.tokenOk) throw new IntroError('That token does not match this member.', 403);
  return { id: m.id, isSeed: m.isSeed };
}

/**
 * A tie the other person's own data confirms (their upload lists you, or a seed persona's does), so nobody can
 * vouch for someone by adding them to their own upload. LinkedIn connection or mutual Instagram follow.
 */
export function confirmedTie(index: GraphIndex, from: PersonId, about: PersonId): boolean {
  if (!knowsDirectly(index, from, about)) return false;
  const [a, b] = from < about ? [from, about] : [about, from];
  const li = index.edges.get(`li|${a}|${b}`);
  if (li?.attestedBy.includes(about)) return true;
  const there = index.edges.get(`ig|${from}>${about}`), back = index.edges.get(`ig|${about}>${from}`);
  return !!there && !!back && (there.attestedBy.includes(about) || back.attestedBy.includes(about));
}

/** A real two-sided tie: LinkedIn connection or mutual Instagram follow. */
export function knowsDirectly(index: GraphIndex, a: PersonId, b: PersonId): boolean {
  return socialSteps(index, 'social', a).some((s) => s.to === b && (s.via === 'li' || s.via === 'ig_mutual'));
}

const OPEN: IntroStatus[] = ['awaiting_introducer', 'awaiting_target'];
const DAY_MS = 86_400_000;

function roleOf(r: StoredIntro, id: PersonId): IntroRequest['myRole'] {
  if (r.requester.id === id) return 'requester';
  if (r.introducer?.id === id) return 'introducer';
  if (r.target.id === id) return 'target';
  return undefined;
}
function view(r: StoredIntro, viewer?: PersonId): IntroRequest {
  const { closedAt: _closed, ...rest } = r;
  void _closed;
  const myRole = viewer ? roleOf(r, viewer) : undefined;
  return { ...rest, ...(myRole ? { myRole } : {}) };
}

// ---------------------------------------------------------------- requests

/** POST /api/intros */
export async function requestIntro(body: unknown, now = new Date()): Promise<IntroRequest> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new IntroError('Send the request as a JSON object.');
  const b = body as Record<string, unknown>;
  const me = member(b.viewer, b.token);
  const note = clean(b.note);
  const idx = await getStore().getIndex();
  const requester = getPerson(idx, me.id);
  const targetId = resolveId(idx, typeof b.target === 'string' ? b.target.trim().toLowerCase() : '');
  const target = targetId ? getPerson(idx, targetId) : null;
  if (!requester) throw new IntroError('You are not in the web yet.', 404);
  if (!target) throw new IntroError('That person is not in the web.', 404);
  if (target.id === requester.id) throw new IntroError('You cannot ask for an intro to yourself.');

  let introducer: Person | null = null;
  let why: string[] = [];
  let pathPeople: PersonLite[] = [lite(requester), lite(target)];
  // Only a real two-sided tie skips the introducer; a one-way follow still gets a warm intro.
  if (!knowsDirectly(idx, requester.id, target.id)) {
    const ranked = rankIntroducers(idx, requester.id, target.id, 25);
    const wanted = typeof b.introducer === 'string' ? resolveId(idx, b.introducer.trim().toLowerCase()) : null;
    if (b.introducer !== undefined && b.introducer !== null && !wanted) throw new IntroError('That introducer is not in the web.', 404);
    const pick = wanted
      ? ranked.find((r) => r.introducer.id === wanted)
      : ranked.find((r) => getPerson(idx, r.introducer.id)?.isUploader);
    if (wanted && !pick) throw new IntroError('That person cannot introduce you: they are not a mutual connection with a warm path.', 409);
    if (!pick) {
      const nonMember = ranked[0]?.introducer.name;
      throw new IntroError(nonMember
        ? `Your best mutual connection, ${nonMember}, is not on Stan Campaigns yet. Invite them first, then ask again.`
        : `No warm path to ${target.name} yet. Try someone closer, or invite people you share with them.`, 409);
    }
    introducer = getPerson(idx, pick.introducer.id);
    if (!introducer?.isUploader) throw new IntroError(`${pick.introducer.name} is not on Stan Campaigns yet. Invite them first.`, 409);
    why = pick.reasons;
    pathPeople = pick.path.people.map((p) => {
      const full = getPerson(idx, p.id);
      return full ? lite(full) : { id: p.id, name: p.name, isUploader: false } as PersonLite;
    });
  } else {
    why = [`You are already connected with ${target.name}.`];
  }

  return locked(() => {
    const data = loadIntros();
    const t = now.getTime();
    const open = data.requests.find((r) => OPEN.includes(r.status) && r.requester.id === requester.id && r.target.id === target.id);
    if (open) return view(open, requester.id);
    if (data.requests.some((r) => r.status === 'accepted' && r.target.id === target.id && r.requester.id === requester.id)) {
      throw new IntroError(`You've already been introduced to ${target.name}. Message them directly.`, 409);
    }
    const today = data.requests.filter((r) => r.requester.id === requester.id && t - Date.parse(r.createdAt) < DAY_MS).length;
    if (today >= INTRO_LIMITS.perDay) throw new IntroError(`You can ask for ${INTRO_LIMITS.perDay} intros a day. Try again tomorrow.`, 429);
    if (data.requests.length >= INTRO_LIMITS.maxRecords) throw new IntroError('Intro requests are full for now. Try again later.', 429);
    const at = now.toISOString();
    const r: StoredIntro = {
      id: `intro_${randomBytes(6).toString('hex')}`,
      createdAt: at, updatedAt: at,
      status: introducer ? 'awaiting_introducer' : 'awaiting_target',
      requester: lite(requester), target: lite(target), introducer: introducer ? lite(introducer) : null,
      why, path: pathPeople, ...(note ? { note } : {}), vouched: false, incentive: introIncentive(),
    };
    data.requests.push(r);
    save(data);
    return view(r, requester.id);
  });
}

/** POST /api/intros/[id] */
export async function respondIntro(idRaw: string, body: unknown, now = new Date()): Promise<IntroRequest> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new IntroError('Send the answer as a JSON object.');
  const b = body as Record<string, unknown>;
  const action = b.action as IntroAction;
  if (!['approve', 'decline', 'accept', 'withdraw'].includes(action)) throw new IntroError('"action" must be approve, decline, accept or withdraw.');
  const me = member(b.viewer, b.token);
  const note = clean(b.note);
  const vouch = b.vouch === true;
  const idx = await getStore().getIndex();

  // Target not a member yet: approving sends them the introducer's invite (outside the intros lock).
  let inviteCode: string | undefined;
  const pre = loadIntros().requests.find((r) => r.id === idRaw);
  if (!pre) throw new IntroError('That intro request does not exist.', 404);
  if (action === 'approve' && pre.status === 'awaiting_introducer' && pre.introducer?.id === me.id && !getPerson(idx, pre.target.id)?.isUploader) {
    const { invite } = await createInvite({
      inviter: me.id, inviterToken: typeof b.token === 'string' ? b.token : '', target: pre.target.id, requestedBy: pre.requester.id,
      ...(note ? { note } : {}),
    });
    inviteCode = invite.code;
  }

  return locked(() => {
    const data = loadIntros();
    const r = data.requests.find((x) => x.id === idRaw);
    if (!r) throw new IntroError('That intro request does not exist.', 404);
    const role = roleOf(r, me.id);
    if (!role) throw new IntroError('This intro request is not yours.', 403);
    const at = now.toISOString();
    const done = (status: IntroStatus) => { r.status = status; r.updatedAt = at; if (status !== 'awaiting_target') r.closedAt = at; };

    if (action === 'withdraw') {
      if (role !== 'requester') throw new IntroError('Only the person who asked can withdraw.', 403);
      if (!OPEN.includes(r.status)) throw new IntroError('This request is already closed.', 409);
      done('withdrawn');
    } else if (role === 'introducer' && r.status === 'awaiting_introducer') {
      if (action === 'accept') throw new IntroError('As the introducer, approve or decline.');
      if (action === 'decline') { done('declined'); r.declinedBy = me.id; r.declinedAt = at; }
      else {
        done('awaiting_target');
        r.approvedAt = at;
        if (note) r.introducerNote = note;
        if (inviteCode) r.inviteCode = inviteCode;
        if (vouch) {
          r.vouched = true;
          addVouch(data, idx, me.id, r.requester.id, note, r.id, at);
        }
      }
    } else if (role === 'target' && r.status === 'awaiting_target') {
      if (action === 'approve') throw new IntroError('As the person being introduced, accept or decline.');
      done(action === 'accept' ? 'accepted' : 'declined');
      if (action === 'accept') r.acceptedAt = at;
      else { r.declinedBy = me.id; r.declinedAt = at; }
    } else if (role === 'target' && r.status === 'awaiting_introducer') {
      throw new IntroError('Waiting for the mutual connection to approve first.', 409);
    } else {
      throw new IntroError('Nothing to do: this request is not waiting on you.', 409);
    }
    save(data);
    return view(r, me.id);
  });
}

/** GET /api/intros?viewer (token in x-weft-token) */
export async function introInbox(viewerRaw: unknown, token: unknown): Promise<IntroInbox> {
  const me = member(viewerRaw, token);
  const data = loadIntros();
  const mine = data.requests.filter((r) => roleOf(r, me.id)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const inc = introIncentive();
  let pendingUsd = 0, earnedUsd = 0;
  for (const r of mine) {
    const amount = r.introducer?.id === me.id ? r.incentive.introducerUsd : r.target.id === me.id ? r.incentive.targetUsd : 0;
    if (!amount) continue;
    if (r.status === 'accepted') earnedUsd += amount;
    else if (OPEN.includes(r.status)) pendingUsd += amount;
  }
  return {
    outgoing: mine.filter((r) => r.requester.id === me.id).map((r) => view(r, me.id)),
    toApprove: mine.filter((r) => r.introducer?.id === me.id).map((r) => view(r, me.id)),
    incoming: mine.filter((r) => r.target.id === me.id && r.status !== 'awaiting_introducer').map((r) => view(r, me.id)),
    earned: { pendingUsd, earnedUsd, final: inc.final },
  };
}

// ---------------------------------------------------------------- vouches

function addVouch(data: IntrosFile, idx: GraphIndex, fromId: PersonId, aboutId: PersonId, note: string | undefined, introId: string | undefined, at: string): Vouch {
  if (fromId === aboutId) throw new IntroError('You cannot vouch for yourself.');
  if (!knowsDirectly(idx, fromId, aboutId)) throw new IntroError('You can only vouch for people you are directly connected with.', 403);
  if (!confirmedTie(idx, fromId, aboutId)) throw new IntroError("You can vouch once your connection shows up in their own data too (they need to upload theirs).", 403);
  const from = getPerson(idx, fromId), about = getPerson(idx, aboutId);
  if (!from || !about) throw new IntroError('That person is not in the web.', 404);
  const existing = data.vouches.find((v) => v.from.id === fromId && v.about.id === aboutId);
  if (existing) {
    if (note) existing.note = note;
    if (introId && !existing.introId) existing.introId = introId;
    return existing;
  }
  const v: Vouch = {
    id: `vouch_${randomBytes(6).toString('hex')}`, from: lite(from), about: lite(about),
    ...(note ? { note } : {}), ...(introId ? { introId } : {}), createdAt: at,
  };
  data.vouches.push(v);
  return v;
}

/** POST /api/vouches */
export async function vouchFor(body: unknown, now = new Date()): Promise<Vouch> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new IntroError('Send the vouch as a JSON object.');
  const b = body as Record<string, unknown>;
  const me = member(b.viewer, b.token);
  const note = clean(b.note);
  const idx = await getStore().getIndex();
  const aboutId = resolveId(idx, typeof b.about === 'string' ? b.about.trim().toLowerCase() : '');
  if (!aboutId) throw new IntroError('That person is not in the web.', 404);
  return locked(() => {
    const data = loadIntros();
    const v = addVouch(data, idx, me.id, aboutId, note, undefined, now.toISOString());
    save(data);
    return v;
  });
}

/** DELETE /api/vouches */
export async function removeVouch(body: unknown): Promise<{ removed: boolean }> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new IntroError('Send a JSON object.');
  const b = body as Record<string, unknown>;
  const me = member(b.viewer, b.token);
  const idx = await getStore().getIndex();
  const aboutId = resolveId(idx, typeof b.about === 'string' ? b.about.trim().toLowerCase() : '');
  return locked(() => {
    const data = loadIntros();
    const before = data.vouches.length;
    data.vouches = data.vouches.filter((v) => !(v.from.id === me.id && v.about.id === aboutId));
    const removed = data.vouches.length !== before;
    if (removed) save(data);
    return { removed };
  });
}

/** GET /api/vouches?person: public (names and notes only). */
export async function vouchesFor(personRaw: unknown): Promise<{ about: Vouch[]; given: Vouch[] }> {
  const idx = await getStore().getIndex();
  const id = resolveId(idx, typeof personRaw === 'string' ? personRaw.trim().toLowerCase() : '');
  if (!id) throw new IntroError('That person is not in the web.', 404);
  const { vouches } = loadIntros();
  const by = (a: Vouch, b: Vouch) => b.createdAt.localeCompare(a.createdAt);
  return { about: vouches.filter((v) => v.about.id === id).sort(by), given: vouches.filter((v) => v.from.id === id).sort(by) };
}

/** For the credit score: vouches received and intros made (accepted), per person. */
export function introCounts(): Map<PersonId, { vouches: string[]; intros: string[] }> {
  const out = new Map<PersonId, { vouches: string[]; intros: string[] }>();
  const get = (id: PersonId) => out.get(id) ?? out.set(id, { vouches: [], intros: [] }).get(id)!;
  const { requests, vouches } = loadIntros();
  for (const v of vouches) get(v.about.id).vouches.push(v.createdAt);
  // Intros that went through an invite are already counted by the invite once the target joined.
  for (const r of requests) if (r.status === 'accepted' && r.introducer && !r.inviteCode) get(r.introducer.id).intros.push(r.closedAt ?? r.updatedAt);
  return out;
}

/**
 * After a member deletes their data: drop vouches they gave or received and close their open intro requests,
 * so nothing keeps showing their name or counting towards anyone's score.
 */
export async function forgetPerson(personId: PersonId, now = new Date()): Promise<void> {
  await locked(() => {
    const data = loadIntros();
    const before = JSON.stringify(data);
    data.vouches = data.vouches.filter((v) => v.from.id !== personId && v.about.id !== personId);
    const at = now.toISOString();
    for (const r of data.requests) {
      const involved = r.requester.id === personId || r.target.id === personId || r.introducer?.id === personId;
      if (involved && OPEN.includes(r.status)) { r.status = 'withdrawn'; r.updatedAt = at; r.closedAt = at; }
    }
    if (JSON.stringify(data) !== before) save(data);
  });
}
