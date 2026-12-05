// Closeness per field: how many people in each field the viewer can reach, and who opens the door.
import type { NicheCloseness } from '../api-client';
import type { FieldId, PersonId } from '../types';
import type { GraphIndex } from './types';
import { FIELD_IDS, FIELD_LABELS } from '../taxonomy';
import { hopMap, resolveId, socialSteps } from './traverse';

const HOP_WEIGHT: Record<number, number> = { 1: 1, 2: 0.4, 3: 0.15 };
const DOOR_OPENERS = 3;

/**
 * Distances come from the social web only (LinkedIn + Instagram, either direction): sharing a field hub
 * with someone is not the same as being able to reach them, and would put the viewer's whole field at hop 1.
 * A door-opener is a direct contact; "opens" counts the 2nd-degree people in the field they are linked to.
 */
export function nicheCloseness(index: GraphIndex, viewerRaw: PersonId): NicheCloseness[] {
  const viewerId = resolveId(index, viewerRaw);
  if (!viewerId) return [];
  const { dist } = hopMap(index, viewerId, 'social');

  const counts = new Map<FieldId, { 1: number; 2: number; 3: number }>();
  const opens = new Map<FieldId, Map<PersonId, number>>();
  for (const f of FIELD_IDS) {
    counts.set(f, { 1: 0, 2: 0, 3: 0 });
    opens.set(f, new Map());
  }

  for (const [id, d] of dist) {
    const p = index.people.get(id);
    if (!p) continue;
    if (d === 1 || d === 2 || d === 3) for (const f of p.fields) (counts.get(f) as { 1: number; 2: number; 3: number })[d]++;
    if (d !== 1) continue;
    // Which 2nd-degree people does this direct contact lead to?
    const behind = new Set<PersonId>();
    for (const s of socialSteps(index, 'social', id)) if (dist.get(s.to) === 2) behind.add(s.to);
    for (const other of behind) {
      for (const f of index.people.get(other)?.fields ?? []) {
        const perContact = opens.get(f) as Map<PersonId, number>;
        perContact.set(id, (perContact.get(id) ?? 0) + 1);
      }
    }
  }

  const result: NicheCloseness[] = FIELD_IDS.map((field) => {
    const c = counts.get(field) as { 1: number; 2: number; 3: number };
    const doorOpeners = [...(opens.get(field) as Map<PersonId, number>).entries()]
      .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
      .slice(0, DOOR_OPENERS)
      .map(([id, n]) => ({ id, name: index.people.get(id)?.name ?? id, opens: n }));
    const closeness = Math.round((c[1] * HOP_WEIGHT[1] + c[2] * HOP_WEIGHT[2] + c[3] * HOP_WEIGHT[3]) * 100) / 100;
    return { field, label: FIELD_LABELS[field], counts: c, closeness, doorOpeners };
  });
  // Closest fields first; the taxonomy order breaks ties.
  return result.sort((a, b) => b.closeness - a.closeness);
}
