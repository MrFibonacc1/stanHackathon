// Team records in <WEFT_DATA_DIR or ./data>/teams.json. Server only. Reads are cheap and always fresh
// (the file is small); writes are atomic (temp file + rename), synchronous so one process never interleaves them.
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { StoreError } from '../store';
import type { PersonId } from '../types';
import { mirrorWrite } from '../data/files';

export interface TeamRecord {
  id: string;                     // "team-<hex>"
  campaignId: string;
  /** Slots on the team (fixed when the team is formed). */
  size: number;
  /** Everyone on the team, joined or still invited; the first is who formed it. At most `size`. */
  roster: PersonId[];
  joined: { person: PersonId; at: string }[];
  createdAt: string;
  trendReason?: string;
  /** What the person who formed it chose: just them, or a matched team. */
  mode?: 'solo' | 'team';
  /** A group formed by inviting people: only invited people can join, and a person may hold several invites. */
  inviteOnly?: boolean;
  /** When each pending person was invited (groups). */
  invited?: { person: PersonId; at: string }[];
  /** People who said no to an invite (shown to the leader as an update). */
  declined?: { person: PersonId; at: string }[];
  /** People asking to join (growth campaign groups); the leader accepts or declines. */
  requests?: { person: PersonId; at: string; note?: string }[];
  /** Answered join requests, so the person who asked hears back. */
  answered?: { person: PersonId; at: string; accepted: boolean }[];
}

interface TeamsFile { version: 1; teams: TeamRecord[] }

/** Keeps the file bounded; an absurd number of teams means something is wrong. */
export const MAX_TEAMS = 5_000;

export function teamsFile(): string {
  const dataDir = process.env.WEFT_DATA_DIR ? path.resolve(process.env.WEFT_DATA_DIR) : path.join(process.cwd(), 'data');
  return path.join(dataDir, 'teams.json');
}

const ID_RE = /^(li|ig):\S{1,300}$/;

function stamps(v: unknown): { person: PersonId; at: string }[] {
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is { person: string; at: string } => !!x && typeof x === 'object' && typeof (x as { person?: unknown }).person === 'string' && ID_RE.test((x as { person: string }).person) && typeof (x as { at?: unknown }).at === 'string')
    .map((x) => ({ person: x.person, at: x.at }));
}

function revive(raw: unknown): TeamRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.campaignId !== 'string' || !r.campaignId) return null;
  const size = typeof r.size === 'number' && Number.isInteger(r.size) && r.size >= 1 && r.size <= 5 ? r.size : null;
  if (!size || !Array.isArray(r.roster) || !Array.isArray(r.joined)) return null;
  const roster = [...new Set(r.roster.filter((x): x is string => typeof x === 'string' && ID_RE.test(x)))].slice(0, size);
  const joined: TeamRecord['joined'] = [];
  for (const j of r.joined) {
    const person = (j as { person?: unknown })?.person, at = (j as { at?: unknown })?.at;
    if (typeof person === 'string' && roster.includes(person) && typeof at === 'string' && !joined.some((x) => x.person === person)) joined.push({ person, at });
  }
  return {
    id: r.id, campaignId: r.campaignId, size, roster, joined,
    createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date(0).toISOString(),
    ...(typeof r.trendReason === 'string' ? { trendReason: r.trendReason } : {}),
    ...(r.mode === 'solo' || r.mode === 'team' ? { mode: r.mode } : {}),
    ...(r.inviteOnly === true ? { inviteOnly: true } : {}),
    ...(stamps(r.invited).length ? { invited: stamps(r.invited).filter((x) => roster.includes(x.person)) } : {}),
    ...(stamps(r.declined).length ? { declined: stamps(r.declined).slice(-20) } : {}),
    ...(stamps(r.requests).length ? {
      requests: stamps(r.requests).filter((x) => !roster.includes(x.person)).slice(-20).map((x) => {
        const note = (r.requests as { person?: unknown; note?: unknown }[]).find((y) => y?.person === x.person)?.note;
        return typeof note === 'string' && note ? { ...x, note: note.slice(0, 280) } : x;
      }),
    } : {}),
    ...(stamps(r.answered).length ? {
      answered: stamps(r.answered).slice(-40).map((x) => ({ ...x, accepted: (r.answered as { person?: unknown; at?: unknown; accepted?: unknown }[]).find((y) => y?.person === x.person && y?.at === x.at)?.accepted === true })),
    } : {}),
  };
}

/**
 * A person is on at most one team per campaign. Joins always stand; a pending (invited) spot is dropped when the
 * person has joined another team for the campaign or is already pending on an earlier-formed one. Teams left
 * with nobody on them are dropped.
 */
export function oneTeamPerPerson(teams: TeamRecord[]): TeamRecord[] {
  const claimed = new Map<string, Set<PersonId>>();
  const claim = (campaignId: string) => claimed.get(campaignId) ?? claimed.set(campaignId, new Set()).get(campaignId)!;
  for (const t of teams) for (const j of t.joined) claim(t.campaignId).add(j.person);
  const joinedBy = new Map<string, Set<PersonId>>();
  for (const t of teams) for (const j of t.joined) (joinedBy.get(t.campaignId) ?? joinedBy.set(t.campaignId, new Set()).get(t.campaignId)!).add(j.person);
  const order = [...teams].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  const keep = new Map<TeamRecord, PersonId[]>();
  for (const t of order) {
    const taken = claim(t.campaignId);
    const everJoined = joinedBy.get(t.campaignId) ?? new Set<PersonId>();
    const joined = new Set(t.joined.map((j) => j.person));
    // Invite-only groups: an invite stands until the person joins a team (they may hold several invites).
    const roster = t.inviteOnly ? t.roster.filter((id) => joined.has(id) || !everJoined.has(id)) : t.roster.filter((id) => joined.has(id) || !taken.has(id));
    if (!t.inviteOnly) for (const id of roster) taken.add(id);
    keep.set(t, roster);
  }
  return teams
    .map((t) => (keep.get(t)!.length === t.roster.length ? t : { ...t, roster: keep.get(t)! }))
    .filter((t) => t.roster.length > 0);
}

export function readTeams(): TeamRecord[] {
  let raw: unknown;
  try { raw = JSON.parse(fs.readFileSync(teamsFile(), 'utf8')); } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') console.warn(`[weft teams] unreadable ${teamsFile()}: ${(err as Error).message}`);
    return [];
  }
  const list = Array.isArray(raw) ? raw : Array.isArray((raw as TeamsFile)?.teams) ? (raw as TeamsFile).teams : [];
  return oneTeamPerPerson(list.map(revive).filter((t): t is TeamRecord => !!t));
}

export function writeTeams(teams: TeamRecord[]): void {
  const file = teamsFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  const body: TeamsFile = { version: 1, teams };
  fs.writeFileSync(tmp, JSON.stringify(body, null, 2));
  fs.renameSync(tmp, file);
  mirrorWrite(file);
}

export const newTeamId = () => `team-${randomBytes(5).toString('hex')}`;

/**
 * Cross-process guard: an exclusive lock file next to teams.json, so two server processes never interleave a
 * read-check-write. A lock older than LOCK_STALE_MS was left behind by a crashed process.
 */
const LOCK_STALE_MS = 5_000;
function withFileLock<T>(fn: () => T): T {
  const lock = `${teamsFile()}.lock`;
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  const deadline = Date.now() + 3_000;
  for (;;) {
    try { fs.closeSync(fs.openSync(lock, 'wx')); break; } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
      try { if (Date.now() - fs.statSync(lock).mtimeMs > LOCK_STALE_MS) { fs.rmSync(lock, { force: true }); continue; } } catch { continue; }
      if (Date.now() > deadline) throw new StoreError('The team records are busy. Try again in a moment.', 503);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
    }
  }
  try { return fn(); } finally { fs.rmSync(lock, { force: true }); }
}

/**
 * Runs a synchronous read-check-write of teams.json under the teams lock: serialised in this process (promise
 * chain) and across processes (lock file), so two simultaneous joins cannot both pass a check.
 */
const LOCK_KEY = Symbol.for('weft.teams.lock');
export function withTeamsLock<T>(fn: () => T): Promise<T> {
  const g = globalThis as unknown as Record<symbol, Promise<unknown> | undefined>;
  const guarded = () => withFileLock(fn);
  const run = (g[LOCK_KEY] ?? Promise.resolve()).then(guarded, guarded);
  g[LOCK_KEY] = run.catch(() => undefined);
  return run;
}
