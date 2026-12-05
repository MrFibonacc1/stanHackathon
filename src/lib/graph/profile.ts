// The viewer's own position in the web: direct contacts with tie / confidence / role, and everyone one
// introduction away with the best introducer. Computed once per viewer and cached on the index; outreach,
// company reach, gap analysis and the coach summary all read from it.
//
// Roles (first match wins):
//   dormant   the tie itself is dormant.
//   bridge    opens people or fields the viewer could not otherwise reach, measured on the real web:
//             - they are the only way to several 2nd-degree people (exclusive reach), or
//             - 2+ of the people behind them work in a field the viewer barely touches directly, or
//             - their own field is rare among the viewer's contacts (and is not the viewer's home field).
//   anchor    a strong tie, or a moderate one inside the viewer's own group (same field, company or school).
//   explorer  everything else: a weak or loose tie in familiar territory.
import type { Confidence, FieldId, NetworkRole, Person, PersonId, TieCategory } from '../types';
import type { PersonLite } from '../api-client';
import type { GraphIndex, Step } from './types';
import { FIELD_IDS } from '../taxonomy';
import { hopMap, resolveId, socialSteps } from './traverse';

/** A field needs this many fielded contacts before "rare among your contacts" means anything. */
const MIN_FIELDED_FOR_RARITY = 6;
/** Fewest exclusive 2nd-degree people that make someone a bridge. */
const MIN_EXCLUSIVE_REACH = 3;
/** People behind a contact, in a barely-covered field, needed to say they open that field. */
const MIN_FIELD_OPENING = 2;

export interface DirectContact {
  person: Person;
  /** Strongest social step from the viewer to this person. */
  step: Step;
  strength: number;
  tie: TieCategory;
  confidence: Confidence;
  role: NetworkRole;
  /** 2nd-degree people this contact is linked to. */
  reach: number;
  /** ...of which nobody else among the viewer's contacts can reach. */
  exclusiveReach: number;
  /** Fields per 2nd-degree person behind this contact. */
  behindFields: Map<FieldId, number>;
  /** Barely-covered fields this contact leads into. */
  opensFields: FieldId[];
  /** Their own field, when it is rare among the viewer's contacts. */
  rareField?: FieldId;
  /** 0..1, how much new territory this contact opens (computed for every contact, whatever the role). */
  bridgeScore: number;
  /** Shares a field, company or school with the viewer. */
  inGroup: boolean;
}

export interface SecondDegree {
  person: Person;
  /** Best introducer: the direct contact with the highest first * onward strength. */
  via: PersonId;
  first: Step;
  /** via -> person, a real stored edge. */
  onward: Step;
  score: number;
  /** How many of the viewer's direct contacts are linked to this person. */
  mutuals: number;
}

export interface ViewerProfile {
  viewerId: PersonId;
  viewer: Person;
  /** Strongest first. */
  contacts: DirectContact[];
  byId: Map<PersonId, DirectContact>;
  second: Map<PersonId, SecondDegree>;
  /** Direct contacts per field. */
  fieldDirect: Map<FieldId, number>;
  fieldSecond: Map<FieldId, number>;
  /** Direct contacts with at least one inferred field. */
  fielded: number;
  /** A field with at most this many direct contacts is rare. */
  rareLimit: number;
  /** The viewer's own fields, or their contacts' top field when the viewer's are unknown. */
  homeFields: FieldId[];
}

export function lite(p: Person): PersonLite {
  return { id: p.id, name: p.name, company: p.company, position: p.position, isUploader: p.isUploader };
}

/** 'strong' | 'thin' | 'missing' for a field, from the viewer's direct contacts. */
export function fieldStatus(profile: ViewerProfile, field: FieldId): 'strong' | 'thin' | 'missing' {
  const direct = profile.fieldDirect.get(field) ?? 0;
  if (direct === 0) return 'missing';
  return direct >= 3 && direct / Math.max(1, profile.fielded) >= 0.06 ? 'strong' : 'thin';
}

function isRare(profile: Pick<ViewerProfile, 'fieldDirect' | 'fielded' | 'rareLimit'>, field: FieldId): boolean {
  return profile.fielded >= MIN_FIELDED_FOR_RARITY && (profile.fieldDirect.get(field) ?? 0) <= profile.rareLimit;
}

function build(index: GraphIndex, viewerId: PersonId): ViewerProfile {
  const viewer = index.people.get(viewerId) as Person;
  const { dist } = hopMap(index, viewerId, 'social');

  // Strongest social step to each direct contact.
  const firstSteps = new Map<PersonId, Step>();
  for (const s of socialSteps(index, 'social', viewerId)) {
    if (s.to === viewerId || !index.people.has(s.to)) continue;
    const prev = firstSteps.get(s.to);
    if (!prev || s.strength > prev.strength) firstSteps.set(s.to, s);
  }

  // Field coverage among direct contacts.
  const fieldDirect = new Map<FieldId, number>();
  const fieldSecond = new Map<FieldId, number>();
  for (const f of FIELD_IDS) {
    fieldDirect.set(f, 0);
    fieldSecond.set(f, 0);
  }
  let fielded = 0;
  for (const id of firstSteps.keys()) {
    const fields = (index.people.get(id) as Person).fields;
    if (fields.length > 0) fielded++;
    for (const f of fields) fieldDirect.set(f, (fieldDirect.get(f) ?? 0) + 1);
  }
  const rareLimit = Math.max(2, Math.floor(fielded * 0.03));
  let homeFields = viewer.fields.slice();
  if (homeFields.length === 0) {
    let top: FieldId | null = null;
    for (const f of FIELD_IDS) if ((fieldDirect.get(f) ?? 0) > (top ? (fieldDirect.get(top) ?? 0) : 0)) top = f;
    if (top) homeFields = [top];
  }

  // Who is behind each contact: 2nd-degree people, best introducer, how many contacts reach them.
  const second = new Map<PersonId, SecondDegree>();
  const behind = new Map<PersonId, PersonId[]>();
  for (const [cid, first] of firstSteps) {
    const best = new Map<PersonId, Step>();
    for (const s of socialSteps(index, 'social', cid)) {
      if (dist.get(s.to) !== 2) continue;
      const prev = best.get(s.to);
      if (!prev || s.strength > prev.strength) best.set(s.to, s);
    }
    if (best.size === 0) continue;
    behind.set(cid, [...best.keys()]);
    for (const [tid, onward] of best) {
      const score = first.strength * onward.strength;
      const known = second.get(tid);
      if (!known) {
        const person = index.people.get(tid);
        if (person) second.set(tid, { person, via: cid, first, onward, score, mutuals: 1 });
      } else {
        known.mutuals++;
        if (score > known.score || (score === known.score && cid < known.via)) {
          known.via = cid;
          known.first = first;
          known.onward = onward;
          known.score = score;
        }
      }
    }
  }
  for (const sd of second.values()) for (const f of sd.person.fields) fieldSecond.set(f, (fieldSecond.get(f) ?? 0) + 1);

  const viewerGroups = new Set(
    (index.personHubs.get(viewerId) ?? []).filter((l) => l.hub.kind === 'company' || l.hub.kind === 'school').map((l) => l.hub.id),
  );
  const coverage = { fieldDirect, fielded, rareLimit };
  const minExclusive = Math.max(MIN_EXCLUSIVE_REACH, Math.ceil(second.size * 0.02));

  const contacts: DirectContact[] = [];
  for (const [cid, step] of firstSteps) {
    const person = index.people.get(cid) as Person;
    const targets = behind.get(cid) ?? [];
    const behindFields = new Map<FieldId, number>();
    let exclusiveReach = 0;
    for (const tid of targets) {
      const sd = second.get(tid);
      if (!sd) continue;
      if (sd.mutuals === 1) exclusiveReach++;
      for (const f of sd.person.fields) behindFields.set(f, (behindFields.get(f) ?? 0) + 1);
    }
    const opensFields = FIELD_IDS.filter(
      (f) => (behindFields.get(f) ?? 0) >= MIN_FIELD_OPENING && (fieldDirect.get(f) ?? 0) <= rareLimit && !homeFields.includes(f),
    );
    const rareField = person.fields.find((f) => isRare(coverage, f) && !homeFields.includes(f));
    const reachBridge = exclusiveReach >= minExclusive;
    const rarity = rareField ? 1 - ((fieldDirect.get(rareField) ?? 1) - 1) / (rareLimit + 1) : 0;
    const bridgeScore = Math.min(
      1,
      0.5 * (exclusiveReach / (exclusiveReach + 8)) + 0.3 * Math.min(1, opensFields.length / 2) + 0.3 * rarity,
    );
    const inGroup =
      person.fields.some((f) => homeFields.includes(f)) ||
      (viewerGroups.size > 0 &&
        (index.personHubs.get(cid) ?? []).some((l) => viewerGroups.has(l.hub.id)));

    const tie: TieCategory = step.tie ?? 'weak';
    let role: NetworkRole;
    if (tie === 'dormant') role = 'dormant';
    else if (reachBridge || opensFields.length > 0 || rareField) role = 'bridge';
    else if (tie === 'strong' || (tie === 'moderate' && inGroup)) role = 'anchor';
    else role = 'explorer';

    contacts.push({
      person, step, strength: step.strength, tie, confidence: step.confidence ?? 'low', role,
      reach: targets.length, exclusiveReach, behindFields, opensFields, rareField, bridgeScore, inGroup,
    });
  }
  contacts.sort((a, b) => b.strength - a.strength || a.person.name.localeCompare(b.person.name) || (a.person.id < b.person.id ? -1 : 1));

  return {
    viewerId, viewer, contacts, byId: new Map(contacts.map((c) => [c.person.id, c])), second,
    fieldDirect, fieldSecond, fielded, rareLimit, homeFields,
  };
}

/** Null when the viewer is not in the web. */
export function viewerProfile(index: GraphIndex, viewerRaw: PersonId): ViewerProfile | null {
  const viewerId = resolveId(index, viewerRaw);
  if (!viewerId) return null;
  const cached = index.cache.profiles.get(viewerId) as ViewerProfile | undefined;
  if (cached) return cached;
  const profile = build(index, viewerId);
  index.cache.profiles.set(viewerId, profile);
  return profile;
}

/** The viewer's direct social contacts (LinkedIn or Instagram, either direction), strongest first. */
export function getDirectContacts(
  index: GraphIndex, viewerId: PersonId,
): { person: Person; strength: number; tie: TieCategory; confidence: Confidence; role: NetworkRole }[] {
  const profile = viewerProfile(index, viewerId);
  if (!profile) return [];
  return profile.contacts.map((c) => ({ person: c.person, strength: c.strength, tie: c.tie, confidence: c.confidence, role: c.role }));
}
