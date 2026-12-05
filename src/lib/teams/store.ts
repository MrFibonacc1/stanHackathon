// Team records in <WEFT_DATA_DIR or ./data>/teams.json. Server only. Reads are cheap and always fresh
// (the file is small); writes are atomic (temp file + rename), synchronous so one process never interleaves them.
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { PersonId } from '../types';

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
}

interface TeamsFile { version: 1; teams: TeamRecord[] }

/** Keeps the file bounded; an absurd number of teams means something is wrong. */
export const MAX_TEAMS = 5_000;

export function teamsFile(): string {
  const dataDir = process.env.WEFT_DATA_DIR ? path.resolve(process.env.WEFT_DATA_DIR) : path.join(process.cwd(), 'data');
  return path.join(dataDir, 'teams.json');
}

const ID_RE = /^(li|ig):\S{1,300}$/;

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
  };
}

export function readTeams(): TeamRecord[] {
  let raw: unknown;
  try { raw = JSON.parse(fs.readFileSync(teamsFile(), 'utf8')); } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') console.warn(`[weft teams] unreadable ${teamsFile()}: ${(err as Error).message}`);
    return [];
  }
  const list = Array.isArray(raw) ? raw : Array.isArray((raw as TeamsFile)?.teams) ? (raw as TeamsFile).teams : [];
  return list.map(revive).filter((t): t is TeamRecord => !!t);
}

export function writeTeams(teams: TeamRecord[]): void {
  const file = teamsFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  const body: TeamsFile = { version: 1, teams };
  fs.writeFileSync(tmp, JSON.stringify(body, null, 2));
  fs.renameSync(tmp, file);
}

export const newTeamId = () => `team-${randomBytes(5).toString('hex')}`;
