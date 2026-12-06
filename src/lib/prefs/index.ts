// Match preferences: who a member would rather be matched with (near them, same school, same or past company,
// chosen niches). Saved per member in <data>/match-prefs.json and read by every matcher: growth partners (which
// also feed the campaign team auto-pick and the group "Find match") and People to meet.
// strict: false (default) boosts people who match; strict: true shows only people who match at least one
// turned-on preference. Server only.
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CAMPAIGN_CATEGORIES, type CampaignCategoryId, type MatchPrefs, type MatchPrefsOptions } from '../api-client';
import { dataDir, mirrorWrite } from '../data/files';
import type { GraphIndex } from '../graph';
import type { Person, PersonId } from '../types';
import { cityKey } from './city';

export const PREF_LIMITS = { list: 12, label: 120, members: 20_000 } as const;
/** Each matched preference lifts the rank by this much (at most three count). */
export const PREF_BOOST = 0.15;

interface PrefsFile { version: 1; items: Record<PersonId, MatchPrefs & { updatedAt: string }> }

function file(): string { return path.join(dataDir(), 'match-prefs.json'); }
function load(): PrefsFile {
  try {
    const p = JSON.parse(fs.readFileSync(file(), 'utf8')) as Partial<PrefsFile>;
    return { version: 1, items: p.items && typeof p.items === 'object' ? p.items : {} };
  } catch { return { version: 1, items: {} }; }
}

/** The member's saved preferences ({} when they never saved any). */
export function readPrefs(id: PersonId): MatchPrefs {
  const { updatedAt: _at, ...prefs } = load().items[id] ?? { updatedAt: '' };
  void _at;
  return prefs;
}

export function writePrefs(id: PersonId, prefs: MatchPrefs, now = new Date()): void {
  const data = load();
  data.items[id] = { ...prefs, updatedAt: now.toISOString() };
  const ids = Object.keys(data.items);
  if (ids.length > PREF_LIMITS.members) {
    for (const old of ids.sort((a, b) => data.items[a].updatedAt.localeCompare(data.items[b].updatedAt)).slice(0, ids.length - PREF_LIMITS.members)) delete data.items[old];
  }
  const target = file();
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, target);
  mirrorWrite(target);
}

const isCategory = (x: unknown): x is CampaignCategoryId => CAMPAIGN_CATEGORIES.some((c) => c.id === x);
function labels(x: unknown): string[] | undefined {
  if (!Array.isArray(x)) return undefined;
  const out = [...new Set(x.filter((v): v is string => typeof v === 'string').map((v) => v.replace(/\s+/g, ' ').trim().slice(0, PREF_LIMITS.label)).filter(Boolean))];
  return out.slice(0, PREF_LIMITS.list);
}

/** Keeps only known fields with sane values; anything else is dropped. */
export function cleanPrefs(raw: unknown): MatchPrefs {
  const b = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const schools = labels(b.schools);
  const companies = labels(b.companies);
  const niches = Array.isArray(b.niches) ? [...new Set(b.niches.filter(isCategory))].slice(0, PREF_LIMITS.list) : undefined;
  return {
    ...(b.near === true ? { near: true } : {}),
    ...(b.sameSchool === true ? { sameSchool: true } : {}),
    ...(schools?.length ? { schools } : {}),
    ...(b.sameCompany === true ? { sameCompany: true } : {}),
    ...(companies?.length ? { companies } : {}),
    ...(niches?.length ? { niches } : {}),
    ...(b.strict === true ? { strict: true } : {}),
  };
}

function hubLabels(index: GraphIndex, id: PersonId, kind: 'school' | 'company'): string[] {
  return [...new Set((index.personHubs.get(id) ?? []).filter((l) => l.hub.kind === kind).map((l) => l.hub.label))];
}

/** What the member can choose from: their own schools, their current and past companies, their city. */
export function prefOptions(index: GraphIndex, id: PersonId): MatchPrefsOptions {
  const me = index.people.get(id) as Person | undefined;
  const city = me?.location?.split(',')[0].trim();
  return {
    schools: hubLabels(index, id, 'school').filter((s) => s !== me?.schoolInferred).sort((a, b) => a.localeCompare(b)),
    companies: hubLabels(index, id, 'company').sort((a, b) => a.localeCompare(b)),
    ...(city && cityKey(me?.location) ? { city } : {}),
  };
}

export interface PrefMatcher {
  strict: boolean;
  /** Why this person matches the preferences, e.g. ["Near you", "Carleton University"]; [] when they do not. */
  hits(personId: PersonId): string[];
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * The viewer's preferences as a check on other people, or null when nothing is turned on.
 * `nicheFit` is the caller's own niche test (0..1), so this module needs nothing from the matchers.
 */
export function prefMatcher(
  index: GraphIndex, viewerId: PersonId, prefs: MatchPrefs = readPrefs(viewerId),
  nicheFit?: (person: Person, category: CampaignCategoryId) => number,
): PrefMatcher | null {
  const options = prefOptions(index, viewerId);
  const me = index.people.get(viewerId) as Person | undefined;
  const myCity = prefs.near ? cityKey(me?.location) : null;
  const schools = prefs.sameSchool ? new Set((prefs.schools?.length ? prefs.schools : options.schools).map(norm)) : new Set<string>();
  const companies = prefs.sameCompany ? new Set((prefs.companies?.length ? prefs.companies : options.companies).map(norm)) : new Set<string>();
  const niches = nicheFit ? prefs.niches ?? [] : [];
  if (!myCity && !schools.size && !companies.size && !niches.length) return null;
  const cache = new Map<PersonId, string[]>();
  return {
    strict: prefs.strict === true,
    hits(personId) {
      const known = cache.get(personId);
      if (known) return known;
      const out: string[] = [];
      const p = index.people.get(personId) as Person | undefined;
      if (p) {
        if (myCity && cityKey(p.location) === myCity) out.push('Near you');
        for (const l of index.personHubs.get(personId) ?? []) {
          if (l.hub.kind === 'school' && schools.has(norm(l.hub.label)) && !out.includes(l.hub.label)) out.push(l.hub.label);
          if (l.hub.kind === 'company' && companies.has(norm(l.hub.label)) && !out.includes(l.hub.label)) out.push(l.hub.label);
        }
        for (const c of niches) {
          if (nicheFit!(p, c) >= 0.8) out.push(CAMPAIGN_CATEGORIES.find((x) => x.id === c)?.label ?? c);
        }
      }
      cache.set(personId, out);
      return out;
    },
  };
}

/** Rank multiplier for a person with these hits: 1 with none, up to 1.45 with three or more. */
export const prefBoost = (hits: string[]): number => 1 + PREF_BOOST * Math.min(3, hits.length);
