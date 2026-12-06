'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { api, type BigFive, type CreditScore, type PersonalityProfile } from '@/lib/api-client';
import { memberToken } from '@/components/campaigns/teamUtil';

/**
 * Your own monster. Its look starts from your personality, its strength (level) comes from your trust
 * score, and accessories unlock as it levels up. You can change everything you have unlocked.
 */
export type Horns = 'classic' | 'antenna' | 'bunny' | 'none';
export type Eyes = 'round' | 'sleepy' | 'star';
export type Pattern = 'spots' | 'stripes' | 'none';
export type Slot = 'hat' | 'face' | 'neck';
export type AccessoryId =
  | 'cap' | 'beanie' | 'headphones' | 'party' | 'crown'
  | 'glasses' | 'shades' | 'monocle'
  | 'bowtie' | 'scarf' | 'medal';

export interface MonsterLook {
  color: string;               // any CSS colour
  horns: Horns;
  eyes: Eyes;
  pattern: Pattern;
  wear: Partial<Record<Slot, AccessoryId>>;
}

export interface Accessory { id: AccessoryId; slot: Slot; label: string; level: number }
export const ACCESSORIES: Accessory[] = [
  { id: 'cap', slot: 'hat', label: 'Cap', level: 1 },
  { id: 'beanie', slot: 'hat', label: 'Beanie', level: 1 },
  { id: 'glasses', slot: 'face', label: 'Glasses', level: 1 },
  { id: 'bowtie', slot: 'neck', label: 'Bow tie', level: 1 },
  { id: 'headphones', slot: 'hat', label: 'Headphones', level: 2 },
  { id: 'scarf', slot: 'neck', label: 'Scarf', level: 2 },
  { id: 'shades', slot: 'face', label: 'Shades', level: 3 },
  { id: 'party', slot: 'hat', label: 'Party hat', level: 3 },
  { id: 'monocle', slot: 'face', label: 'Monocle', level: 4 },
  { id: 'medal', slot: 'neck', label: 'Medal', level: 4 },
  { id: 'crown', slot: 'hat', label: 'Crown', level: 5 },
];

export const COLORS: { id: string; label: string; value: string }[] = [
  { id: 'blue', label: 'Blue', value: '#4DA3FF' },
  { id: 'pink', label: 'Pink', value: '#F06BB4' },
  { id: 'green', label: 'Green', value: '#34C77B' },
  { id: 'purple', label: 'Purple', value: '#9B6BFF' },
  { id: 'orange', label: 'Orange', value: '#FF8A3D' },
  { id: 'yellow', label: 'Yellow', value: '#F5C030' },
  { id: 'teal', label: 'Teal', value: '#1FB8A8' },
  { id: 'red', label: 'Red', value: '#F0525A' },
];

/* ---------- levels: from the trust score (300..850) ---------- */

export const LEVELS = [
  { level: 1, name: 'Hatchling', from: 0 },
  { level: 2, name: 'Buddy', from: 600 },
  { level: 3, name: 'Pro', from: 660 },
  { level: 4, name: 'Star', from: 720 },
  { level: 5, name: 'Legend', from: 780 },
] as const;
export function levelFor(score: number | null | undefined) {
  const s = score ?? 0;
  let cur: (typeof LEVELS)[number] = LEVELS[0];
  for (const l of LEVELS) if (s >= l.from) cur = l;
  const next = LEVELS.find((l) => l.level === cur.level + 1) ?? null;
  const progress = next ? Math.max(0, Math.min(1, (s - cur.from) / (next.from - cur.from))) : 1;
  return { ...cur, next, progress, toNext: next ? Math.max(0, next.from - s) : 0 };
}
export const unlocked = (a: Accessory, level: number) => level >= a.level;

/* ---------- the starting look, from personality ---------- */

export const BASE_LOOK: MonsterLook = { color: '#4DA3FF', horns: 'classic', eyes: 'round', pattern: 'spots', wear: {} };

/** Outgoing → bright pink and antennae; curious → purple and star eyes; organised → glasses; kind → green; calm → sleepy eyes. */
export function suggestLook(b: BigFive | null | undefined): MonsterLook {
  if (!b) return BASE_LOOK;
  const top = (Object.entries(b) as [keyof BigFive, number][])
    .filter(([k]) => k !== 'neuroticism')
    .sort((x, y) => y[1] - x[1])[0]?.[0];
  const color = top === 'extraversion' ? '#F06BB4' : top === 'openness' ? '#9B6BFF' : top === 'agreeableness' ? '#34C77B' : top === 'conscientiousness' ? '#4DA3FF' : '#FF8A3D';
  return {
    color,
    horns: b.extraversion >= 60 ? 'antenna' : b.agreeableness >= 65 ? 'bunny' : 'classic',
    eyes: b.openness >= 65 ? 'star' : b.neuroticism <= 35 ? 'sleepy' : 'round',
    pattern: b.openness >= 55 ? 'stripes' : 'spots',
    wear: b.conscientiousness >= 60 ? { face: 'glasses' } : {},
  };
}

/* ---------- saved per person (this browser) ---------- */

const KEY = (id: string) => `weft.monster.${id}`;
const EVENT = 'weft:monster';
const cache = new Map<string, { raw: string | null; value: MonsterLook | null }>();
function read(id: string | null): MonsterLook | null {
  if (!id) return null;
  let raw: string | null = null;
  try { raw = window.localStorage.getItem(KEY(id)); } catch { /* blocked */ }
  const hit = cache.get(id);
  if (hit && hit.raw === raw) return hit.value;
  let value: MonsterLook | null = null;
  try { value = raw ? { ...BASE_LOOK, ...(JSON.parse(raw) as Partial<MonsterLook>) } : null; } catch { /* bad json */ }
  cache.set(id, { raw, value });
  return value;
}
function keepLocal(id: string, look: MonsterLook) {
  try { window.localStorage.setItem(KEY(id), JSON.stringify(look)); } catch { /* blocked */ }
  window.dispatchEvent(new Event(EVENT));
}
/** Saves to the account (and this browser, as a fast copy). Rejects with the server's message, e.g. a locked accessory. */
export async function saveLook(id: string, look: MonsterLook): Promise<MonsterLook> {
  const clean: MonsterLook = { ...look, wear: Object.fromEntries(Object.entries(look.wear).filter(([, v]) => !!v)) as MonsterLook['wear'] };
  const r = await api.saveMonster({ viewer: id, token: memberToken(id), look: clean });
  keepLocal(id, r.look);
  return r.look;
}
function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener('storage', cb);
  return () => { window.removeEventListener(EVENT, cb); window.removeEventListener('storage', cb); };
}

export interface MyMonster {
  /** The saved look, else the one suggested by personality. */
  look: MonsterLook;
  saved: boolean;
  suggested: MonsterLook;
  credit: CreditScore | null;
  personality: PersonalityProfile | null;
  level: ReturnType<typeof levelFor>;
  ready: boolean;
}

const info = new Map<string, Promise<{ credit: CreditScore | null; personality: PersonalityProfile | null }>>();
const fetched = new Set<string>();
function loadInfo(id: string) {
  // The account's saved monster replaces this browser's copy (once per page load).
  if (!fetched.has(id)) {
    fetched.add(id);
    api.monster(id).then((r) => { if (r.look) keepLocal(id, { ...BASE_LOOK, ...r.look }); }, () => undefined);
  }
  let p = info.get(id);
  if (!p) {
    p = Promise.all([
      api.credit(id).catch(() => null),
      api.personality(id).then((r) => r.profile, () => null),
    ]).then(([credit, personality]) => ({ credit, personality }));
    info.set(id, p);
  }
  return p;
}

export function useMyMonster(id: string | null): MyMonster {
  const saved = useSyncExternalStore(subscribe, () => read(id), () => null);
  const [data, setData] = useState<{ id: string; credit: CreditScore | null; personality: PersonalityProfile | null } | null>(null);
  useEffect(() => {
    if (!id) return;
    let alive = true;
    loadInfo(id).then((d) => { if (alive) setData({ id, ...d }); });
    return () => { alive = false; };
  }, [id]);
  const d = data && data.id === id ? data : null;
  const suggested = suggestLook(d?.personality?.bigFive);
  const level = levelFor(d?.credit?.score);
  // Never wear what is still locked (a score can drop).
  const base = saved ?? suggested;
  const wear = Object.fromEntries(Object.entries(base.wear).filter(([, a]) => {
    const acc = ACCESSORIES.find((x) => x.id === a);
    return acc && (!d || unlocked(acc, level.level));
  })) as MonsterLook['wear'];
  return { look: { ...base, wear }, saved: !!saved, suggested, credit: d?.credit ?? null, personality: d?.personality ?? null, level, ready: !!d || !id };
}
