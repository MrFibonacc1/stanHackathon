// Lookups over everyone in the index (not just the slice on screen).
import type { PeopleQuery, UploaderSummary } from '../api-client';
import type { Person, PersonId } from '../types';
import type { GraphIndex } from './types';
import { makeMatcher } from './select';
import { hopMap, resolveId } from './traverse';

export function getPerson(index: GraphIndex, id: PersonId): Person | null {
  const resolved = resolveId(index, id);
  return resolved ? index.people.get(resolved) ?? null : null;
}

/** isSeed is always false here; the store knows which uploads are seeds and overrides it. */
export function listUploaders(index: GraphIndex): UploaderSummary[] {
  const out: UploaderSummary[] = [];
  for (const id of index.uploaderIds) {
    const p = index.people.get(id);
    if (p) out.push({ id: p.id, name: p.name, headline: p.headline, isSeed: false });
  }
  return out;
}

/**
 * Search across everyone by name, company or position. `hop` is the social distance: fewest hops through
 * real ties (LinkedIn, Instagram follows), the same number as the person detail's `hops.social`. A shared
 * school, company or field never makes someone "1 hop"; null when not reachable through real ties.
 * Order: name-prefix matches, then nearest first, then by name.
 */
export function listPeople(
  index: GraphIndex, viewerRaw: PersonId, q: PeopleQuery,
): { people: (Person & { hop: number | null })[]; total: number } {
  const query = q ?? {};
  const viewerId = resolveId(index, viewerRaw);
  const maps = viewerId ? (['direct', 'following', 'followers'] as const).map((w) => hopMap(index, viewerId, w).dist) : [];
  // Same number as socialHop (path.ts), read from the three cached maps.
  const hopOf = (id: PersonId): number | null => {
    let best: number | null = null;
    for (const m of maps) {
      const h = m.get(id);
      if (h !== undefined && (best === null || h < best)) best = h;
    }
    return best;
  };
  const matches = makeMatcher(index, { search: query.search, fields: query.fields, hubId: query.hubId });
  const needle = query.search?.trim().toLowerCase() ?? '';

  const found: { p: Person; hop: number | null; prefix: boolean }[] = [];
  for (const p of index.people.values()) {
    if (!matches(p)) continue;
    found.push({ p, hop: hopOf(p.id), prefix: needle !== '' && p.name.toLowerCase().startsWith(needle) });
  }
  found.sort(
    (a, b) =>
      Number(b.prefix) - Number(a.prefix) ||
      (a.hop ?? 99) - (b.hop ?? 99) ||
      a.p.name.localeCompare(b.p.name) ||
      (a.p.id < b.p.id ? -1 : 1),
  );

  const offset = Math.max(0, Math.floor(Number(query.offset) || 0));
  const limit = Math.min(500, Math.max(1, Math.floor(Number(query.limit) || 50)));
  return {
    people: found.slice(offset, offset + limit).map(({ p, hop }) => ({ ...p, hop })),
    total: found.length,
  };
}
