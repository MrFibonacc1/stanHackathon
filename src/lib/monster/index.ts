// Each member's custom monster, saved to their account (<data>/monsters.json) so it follows them across devices
// and can be shown to others. Accessories unlock with the credit score, checked here on the server. Server only.
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { MONSTER_ACCESSORIES, MONSTER_LEVELS, type MonsterLook } from '../api-client';
import { creditScoresForSync } from '../credit';
import { dataDir, mirrorWrite } from '../data/files';
import { resolveId } from '../graph/traverse';
import { StoreError, checkMember, getStore } from '../store';
import type { PersonId } from '../types';

const HORNS = ['classic', 'antenna', 'bunny', 'none'] as const;
const EYES = ['round', 'sleepy', 'star'] as const;
const PATTERNS = ['spots', 'stripes', 'none'] as const;
const SLOTS = ['hat', 'face', 'neck'] as const;
const COLOR = /^(#[0-9a-f]{3,8}|[a-z]{3,20}|(rgb|hsl)a?\([0-9.,%\s/deg-]{3,40}\))$/i;
const MAX_MONSTERS = 20_000;

interface MonsterFile { version: 1; items: Record<PersonId, { look: MonsterLook; updatedAt: string }> }

function file(): string { return path.join(dataDir(), 'monsters.json'); }
function load(): MonsterFile {
  try {
    const p = JSON.parse(fs.readFileSync(file(), 'utf8')) as Partial<MonsterFile>;
    return { version: 1, items: p.items && typeof p.items === 'object' ? p.items : {} };
  } catch { return { version: 1, items: {} }; }
}
function save(data: MonsterFile) {
  const target = file();
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, target);
  mirrorWrite(target);
}

/** The monster level for a credit score: 1 below 600, then 2 at 600, 3 at 660, 4 at 720, 5 at 780. */
export function monsterLevel(score: number): number {
  let level = 1;
  for (const l of MONSTER_LEVELS) if (score >= l.from) level = l.level;
  return level;
}

/** Checks the shape and the enums. Throws StoreError (400) on anything unknown. */
export function validLook(raw: unknown): MonsterLook {
  const b = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null) as Record<string, unknown> | null;
  if (!b) throw new StoreError('"look" must be an object.', 400);
  const color = typeof b.color === 'string' ? b.color.trim() : '';
  if (!COLOR.test(color)) throw new StoreError('Pick a colour from the list.', 400);
  const pick = <T extends string>(v: unknown, list: readonly T[], name: string): T => {
    if (typeof v !== 'string' || !(list as readonly string[]).includes(v)) throw new StoreError(`Unknown ${name}.`, 400);
    return v as T;
  };
  const wearRaw = (b.wear && typeof b.wear === 'object' && !Array.isArray(b.wear) ? b.wear : {}) as Record<string, unknown>;
  const wear: MonsterLook['wear'] = {};
  for (const [slot, id] of Object.entries(wearRaw)) {
    if (id === undefined || id === null || id === '') continue;
    if (!(SLOTS as readonly string[]).includes(slot)) throw new StoreError('Unknown accessory slot.', 400);
    const acc = MONSTER_ACCESSORIES.find((a) => a.id === id);
    if (!acc || acc.slot !== slot) throw new StoreError('That accessory does not go there.', 400);
    wear[acc.slot] = acc.id;
  }
  return { color, horns: pick(b.horns, HORNS, 'horns'), eyes: pick(b.eyes, EYES, 'eyes'), pattern: pick(b.pattern, PATTERNS, 'pattern'), wear };
}

/** Anyone's saved monster (public), or null when they never saved one. */
export async function monsterOf(personRaw: unknown): Promise<{ look: MonsterLook | null }> {
  const index = await getStore().getIndex();
  const id = typeof personRaw === 'string' ? resolveId(index, personRaw.trim().toLowerCase()) : undefined;
  if (!id) throw new StoreError('That person is not in the web.', 404);
  return { look: load().items[id]?.look ?? null };
}

/** Saves the member's monster. Worn accessories must be unlocked at their current level. */
export async function saveMonster(viewerRaw: unknown, token: unknown, lookRaw: unknown, deps: { score?: number; now?: Date } = {}): Promise<{ look: MonsterLook }> {
  const index = await getStore().getIndex();
  const id = typeof viewerRaw === 'string' ? resolveId(index, viewerRaw.trim().toLowerCase()) : undefined;
  const m = id ? checkMember(id, typeof token === 'string' ? token : null) : null;
  if (!id || !m) throw new StoreError('Only members can save a monster.', 404);
  if (!m.isSeed && !m.tokenOk) throw new StoreError('That token does not match this member.', 403);
  const look = validLook(lookRaw);
  const level = monsterLevel(deps.score ?? creditScoresForSync([id]).get(id) ?? 600);
  for (const worn of Object.values(look.wear)) {
    const acc = MONSTER_ACCESSORIES.find((a) => a.id === worn)!;
    if (acc.level > level) throw new StoreError(`The ${acc.label.toLowerCase()} unlocks at level ${acc.level}. Your monster is level ${level}.`, 403);
  }
  const data = load();
  data.items[id] = { look, updatedAt: (deps.now ?? new Date()).toISOString() };
  const ids = Object.keys(data.items);
  if (ids.length > MAX_MONSTERS) {
    for (const old of ids.sort((a, b) => data.items[a].updatedAt.localeCompare(data.items[b].updatedAt)).slice(0, ids.length - MAX_MONSTERS)) delete data.items[old];
  }
  save(data);
  return { look };
}
