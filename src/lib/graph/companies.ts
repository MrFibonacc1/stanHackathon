// Company search: who the viewer knows at a company, directly or one introduction away.
// Counts and paths come from the viewer profile, so every introducer is a real direct contact with a
// real stored edge to the person they introduce.
import type { CompanyReach, CompanySummary } from '../api-client';
import type { HubId, PersonId } from '../types';
import type { GraphIndex } from './types';
import { stepLabel } from './path';
import { lite, viewerProfile } from './profile';
import type { ViewerProfile } from './profile';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 500;
const MAX_PEOPLE = 300;

interface CompanyEntry { hubId: HubId; label: string; members: { personId: PersonId; current: boolean }[] }

function companyEntry(index: GraphIndex, hubId: unknown): CompanyEntry | null {
  if (typeof hubId !== 'string') return null;
  const id = index.hubs.has(hubId) || index.soloCompanies.has(hubId) ? hubId : hubId.trim().toLowerCase();
  const hub = index.hubs.get(id);
  if (hub) return hub.kind === 'company' ? { hubId: hub.id, label: hub.label, members: index.hubMembers.get(hub.id) ?? [] } : null;
  const solo = index.soloCompanies.get(id);
  return solo ? { hubId: id, label: solo.label, members: [{ personId: solo.personId, current: solo.current }] } : null;
}

function summarise(entry: CompanyEntry, profile: ViewerProfile | null): CompanySummary {
  let direct = 0;
  let reachable = 0;
  if (profile) {
    for (const m of entry.members) {
      if (m.personId === profile.viewerId) continue;
      if (profile.byId.has(m.personId)) direct++;
      else if (profile.second.has(m.personId)) reachable++;
    }
  }
  return { hubId: entry.hubId, label: entry.label, direct, reachable };
}

/**
 * Companies ranked by how reachable they are: most direct contacts first, then most people one
 * introduction away. `reachable` counts only the 2nd-degree people (it does not include `direct`).
 * Without a search, companies the viewer cannot reach are left out; with one, they are listed last
 * so the answer "nobody within one intro" is still visible.
 */
export function listCompanies(index: GraphIndex, viewerId: PersonId, search?: string, limit: number = DEFAULT_LIMIT): CompanySummary[] {
  const profile = viewerProfile(index, viewerId);
  const tokens = (typeof search === 'string' ? search : '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  const size = Math.min(MAX_LIMIT, Math.max(1, Math.floor(Number(limit) || DEFAULT_LIMIT)));
  const matches = (label: string) => {
    const hay = label.toLowerCase();
    return tokens.every((t) => hay.includes(t));
  };

  const out: CompanySummary[] = [];
  const consider = (entry: CompanyEntry) => {
    if (tokens.length > 0 && !matches(entry.label)) return;
    const summary = summarise(entry, profile);
    if (tokens.length === 0 && summary.direct + summary.reachable === 0) return;
    out.push(summary);
  };
  for (const hub of index.hubs.values()) {
    if (hub.kind === 'company') consider({ hubId: hub.id, label: hub.label, members: index.hubMembers.get(hub.id) ?? [] });
  }
  for (const [hubId, solo] of index.soloCompanies) {
    consider({ hubId, label: solo.label, members: [{ personId: solo.personId, current: solo.current }] });
  }
  const needle = tokens.join(' ');
  const prefix = (s: CompanySummary) => (needle !== '' && s.label.toLowerCase().startsWith(needle) ? 1 : 0);
  out.sort(
    (a, b) =>
      Number(b.direct + b.reachable > 0) - Number(a.direct + a.reachable > 0) ||
      b.direct - a.direct || b.reachable - a.reachable || prefix(b) - prefix(a) ||
      a.label.localeCompare(b.label) || (a.hubId < b.hubId ? -1 : 1),
  );
  return out.slice(0, size);
}

/**
 * The people at one company the viewer can get to: direct contacts (hop 1, with tie and confidence),
 * then people one introduction away (hop 2, with the best introducer as `via`). Unknown company:
 * `{ company: null, people: [] }`.
 */
export function getCompanyReach(index: GraphIndex, viewerId: PersonId, hubId: HubId): CompanyReach {
  const entry = companyEntry(index, hubId);
  if (!entry) return { company: null, people: [] };
  const profile = viewerProfile(index, viewerId);
  const company = summarise(entry, profile);
  if (!profile) return { company, people: [] };

  const rows: { row: CompanyReach['people'][number]; rank: number }[] = [];
  for (const m of entry.members) {
    if (m.personId === profile.viewerId) continue;
    const former = m.current ? '' : ' (worked there before)';
    const contact = profile.byId.get(m.personId);
    if (contact) {
      rows.push({
        rank: 2 + contact.strength,
        row: {
          person: lite(contact.person), hop: 1, tie: contact.tie, confidence: contact.confidence,
          pathLabel: `${stepLabel(index, contact.step, profile.viewerId)}${former}`,
        },
      });
      continue;
    }
    const sd = profile.second.get(m.personId);
    const friend = sd ? profile.byId.get(sd.via) : undefined;
    if (!sd || !friend) continue;
    rows.push({
      rank: sd.score,
      row: {
        person: lite(sd.person), hop: 2, via: lite(friend.person),
        pathLabel: `through ${friend.person.name}, ${stepLabel(index, sd.onward, profile.viewerId)}${former}`,
      },
    });
  }
  rows.sort((a, b) => b.rank - a.rank || a.row.person.name.localeCompare(b.row.person.name) || (a.row.person.id < b.row.person.id ? -1 : 1));
  return { company, people: rows.slice(0, MAX_PEOPLE).map((r) => r.row) };
}
