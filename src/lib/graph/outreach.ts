// Outreach queue: who to reach next. Mixes the viewer's own contacts worth reaching now (weak-tie bridges
// first, then dormant ties worth re-activating) with 2nd-degree people behind a solid introducer.
// Every person, introducer and edge named here is read straight from the index; nothing is inferred.
import { schoolGuessed } from './schools';
import type { OutreachTarget } from '../api-client';
import type { FieldId, LiSignals, Person, PersonId } from '../types';
import type { GraphIndex, Step } from './types';
import { FIELD_LABELS } from '../taxonomy';
import { stepLabel } from './path';
import { fieldStatus, lite, viewerProfile } from './profile';
import type { DirectContact, SecondDegree, ViewerProfile } from './profile';
import { TIE_MODERATE, isTwoWay, signalsFor, yearsSinceLastMessage, LAPSED_YEARS } from './strength';

const DEFAULT_LIMIT = 12;
const MAX_LIMIT = 100;
/** The introducer's link to the target must be more than a one-way follow. */
const MIN_ONWARD_STRENGTH = 0.35;
/** Each repeat of a field / introducer / kind in the queue lowers the next one's priority by this factor. */
const FIELD_REPEAT = 0.85;
const INTRODUCER_REPEAT = 0.6;
const KIND_REPEAT = 0.96;

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

export function yearOf(iso: string | undefined): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : String(new Date(t).getUTCFullYear());
}

function seniorWeight(p: Person): number {
  switch (p.seniority) {
    case 'founder': case 'exec': return 1;
    case 'director': return 0.7;
    case 'manager': return 0.35;
    default: return 0;
  }
}

/** LinkedIn signals between the viewer and a direct contact, from the viewer's side. */
export function viewerSignals(index: GraphIndex, viewerId: PersonId, otherId: PersonId): LiSignals | undefined {
  const [a, b] = viewerId < otherId ? [viewerId, otherId] : [otherId, viewerId];
  const edge = index.edges.get(`li|${a}|${b}`);
  return edge ? signalsFor(edge, viewerId) : undefined;
}

function lapsed(index: GraphIndex, profile: ViewerProfile, c: DirectContact): string | null {
  const s = viewerSignals(index, profile.viewerId, c.person.id);
  const idle = yearsSinceLastMessage(s, index.builtAt);
  return idle !== null && idle >= LAPSED_YEARS ? yearOf(s?.lastMessageAt) : null;
}

/** A shared company or school with the viewer, for openers. */
function sharedGroup(index: GraphIndex, viewerId: PersonId, otherId: PersonId): { kind: 'company' | 'school'; label: string; guessed?: boolean } | null {
  const mine = index.personHubs.get(viewerId) ?? [];
  const theirs = index.personHubs.get(otherId) ?? [];
  for (const kind of ['company', 'school'] as const) {
    for (const l of mine) {
      if (l.hub.kind === kind && theirs.some((t) => t.hub === l.hub)) {
        return { kind, label: l.hub.label, guessed: kind === 'school' && schoolGuessed(index.people, l.hub.label, viewerId, otherId) };
      }
    }
  }
  return null;
}

/** How the viewer and a direct contact are linked, as a sentence fragment. */
function tieReason(index: GraphIndex, profile: ViewerProfile, c: DirectContact): string {
  const step = c.step;
  if (step.via !== 'li') {
    return step.via === 'ig_mutual' ? 'You follow each other on Instagram'
      : step.via === 'ig_followed_by' ? 'Follows you on Instagram'
      : 'You follow them on Instagram';
  }
  const y = yearOf(step.since);
  const lastYear = lapsed(index, profile, c);
  if (lastYear) return `You last messaged in ${lastYear}`;
  if (c.tie === 'dormant') return y ? `Connected since ${y}, with no sign of contact since` : 'Connected, with no sign of recent contact';
  if (c.tie === 'weak') return y ? `Connected in ${y}, still a light tie` : 'A light tie so far';
  return y ? `Connected since ${y}` : 'Connected on LinkedIn';
}

function bridgeReasons(c: DirectContact, profile: ViewerProfile): string[] {
  const out: string[] = [];
  if (c.rareField) {
    const n = profile.fieldDirect.get(c.rareField) ?? 1;
    out.push(n <= 1 ? `Your only direct contact in ${FIELD_LABELS[c.rareField]}` : `One of only ${n} people you know in ${FIELD_LABELS[c.rareField]}`);
  }
  if (c.opensFields.length > 0) {
    out.push(`Knows people in ${c.opensFields.slice(0, 2).map((f) => FIELD_LABELS[f]).join(' and ')}, where you have few contacts`);
  }
  if (c.exclusiveReach >= 3) out.push(`Knows ${c.exclusiveReach} people you cannot reach through anyone else`);
  return out;
}

function roleLine(p: Person): string | null {
  if (p.position && p.company) return `${p.position} at ${p.company}`;
  return p.position ?? (p.company ? `Works at ${p.company}` : null);
}

function workPhrase(p: Person): string {
  return p.company ? `your work at ${p.company}` : p.fields[0] ? `your work in ${FIELD_LABELS[p.fields[0]]}` : 'what you are working on';
}

// ---------- openers (templates; only facts from the index) ----------

function directOpener(index: GraphIndex, profile: ViewerProfile, c: DirectContact): string {
  const p = c.person;
  const hi = `Hi ${firstName(p.name)},`;
  const y = c.step.via === 'li' ? yearOf(c.step.since) : null;
  const group = sharedGroup(index, profile.viewerId, p.id);
  const context =
    group ? (group.kind === 'school' && !group.guessed ? `we both went to ${group.label}` : `we have ${group.label} in common`)
    : y ? `we connected here in ${y}`
    : c.step.via === 'li' ? 'we are connected here'
    : 'we follow each other';
  if (c.tie === 'dormant') {
    const last = lapsed(index, profile, c);
    const since = last ? `since we last spoke in ${last}` : y ? `since we connected in ${y}` : 'since we were last in touch';
    return `${hi} it has been a while ${since}. I would love to hear about ${workPhrase(p)}. Open to a quick catch-up sometime?`;
  }
  if (c.tie === 'weak') {
    return `${hi} ${context} and I have been meaning to say hello properly. I am curious about ${workPhrase(p)}. Would you be up for a 15-minute chat?`;
  }
  return `${hi} hope you are doing well. ${context[0].toUpperCase()}${context.slice(1)}, and I would really value your take on something I am working on. I would also like to hear more about ${workPhrase(p)}. Do you have time for a call in the next couple of weeks?`;
}

function introOpener(index: GraphIndex, sd: SecondDegree): string {
  const friend = firstName(index.people.get(sd.via)?.name ?? '');
  const p = sd.person;
  return `Hi ${firstName(p.name)}, we both know ${friend}. I came across ${workPhrase(p)} and would like to learn more. Would you be open to a short chat? I am happy to ask ${friend} to introduce us properly first.`;
}

// ---------- scoring ----------

interface Candidate {
  target: OutreachTarget;
  raw: number;
  field: FieldId | null;
  via: PersonId | null;
}

function directCandidate(index: GraphIndex, profile: ViewerProfile, c: DirectContact): Candidate | null {
  const senior = seniorWeight(c.person);
  const reasons: string[] = [];
  let raw: number;
  if (c.role === 'bridge' && c.tie === 'weak') {
    raw = 0.72 + 0.25 * c.bridgeScore;
    reasons.push(...bridgeReasons(c, profile), tieReason(index, profile, c));
  } else if (c.role === 'bridge' && c.tie === 'moderate') {
    raw = 0.5 + 0.2 * c.bridgeScore;
    reasons.push(...bridgeReasons(c, profile), tieReason(index, profile, c));
  } else if (c.tie === 'dormant') {
    const wasActive = lapsed(index, profile, c) !== null;
    const worth = Math.max(c.bridgeScore, senior * 0.8, wasActive ? 0.6 : 0);
    if (worth < 0.25) return null; // not every old connection is worth waking up
    raw = 0.42 + 0.26 * worth;
    reasons.push(tieReason(index, profile, c), ...bridgeReasons(c, profile));
  } else if (c.role === 'explorer' && c.tie === 'weak') {
    raw = 0.3 + 0.15 * senior;
    reasons.push(tieReason(index, profile, c));
  } else {
    return null; // anchors and strong bridges are already active relationships
  }
  const signals = viewerSignals(index, profile.viewerId, c.person.id);
  if (signals?.invitedBy === 'them') reasons.push('They sent the invitation to connect');
  if (senior >= 0.7) {
    const line = roleLine(c.person);
    if (line) reasons.push(line);
  }
  return {
    raw, field: c.person.fields[0] ?? null, via: null,
    target: {
      person: lite(c.person), hop: 1, score: raw, role: c.role, tie: c.tie, confidence: c.confidence,
      reasons: reasons.slice(0, 3), opener: directOpener(index, profile, c),
    },
  };
}

function introCandidate(index: GraphIndex, profile: ViewerProfile, sd: SecondDegree): Candidate | null {
  if (sd.first.strength < TIE_MODERATE || sd.onward.strength < MIN_ONWARD_STRENGTH) return null;
  const introducer = profile.byId.get(sd.via);
  if (!introducer || introducer.tie === 'dormant') return null;
  const p = sd.person;
  const gapField = p.fields.find((f) => fieldStatus(profile, f) !== 'strong');
  const sharesHome = p.fields.some((f) => profile.homeFields.includes(f));
  const value =
    0.5 + 0.25 * (gapField ? 1 : sharesHome ? 0.5 : 0) + 0.15 * seniorWeight(p) + 0.1 * Math.min(1, (sd.mutuals - 1) / 3);
  const raw = 0.2 + 0.7 * Math.min(1, sd.score / 0.7) * value;

  const friend = introducer.person;
  const onwardStep: Step = sd.onward;
  const reasons = [`${friend.name} can introduce you (${stepLabel(index, onwardStep, profile.viewerId)})`];
  const signals = viewerSignals(index, profile.viewerId, friend.id);
  reasons.push(
    isTwoWay(signals) ? `You and ${firstName(friend.name)} message each other`
      : `You have a ${introducer.tie} tie with ${firstName(friend.name)}`,
  );
  if (gapField) {
    const status = fieldStatus(profile, gapField);
    reasons.push(`Works in ${FIELD_LABELS[gapField]}, where you have ${status === 'missing' ? 'no' : 'few'} direct contacts`);
  } else if (sd.mutuals > 1) {
    reasons.push(`${sd.mutuals} of your contacts know them`);
  } else {
    const line = roleLine(p);
    if (line) reasons.push(line);
  }
  return {
    raw, field: p.fields[0] ?? null, via: sd.via,
    target: {
      person: lite(p), hop: 2, via: lite(friend), score: raw,
      tie: introducer.tie, confidence: introducer.confidence,
      reasons: reasons.slice(0, 3), opener: introOpener(index, sd),
    },
  };
}

/**
 * Ranked, diversified queue. `score` is the priority after diversification, so the list is always in
 * descending score order. For hop-2 targets, `tie` and `confidence` describe the viewer's tie with `via`.
 */
export function getOutreach(index: GraphIndex, viewerId: PersonId, limit: number = DEFAULT_LIMIT): OutreachTarget[] {
  const profile = viewerProfile(index, viewerId);
  if (!profile) return [];
  const size = Math.min(MAX_LIMIT, Math.max(1, Math.floor(Number(limit) || DEFAULT_LIMIT)));

  const candidates: Candidate[] = [];
  for (const c of profile.contacts) {
    const cand = directCandidate(index, profile, c);
    if (cand) candidates.push(cand);
  }
  for (const sd of profile.second.values()) {
    const cand = introCandidate(index, profile, sd);
    if (cand) candidates.push(cand);
  }
  const order = (a: Candidate, b: Candidate) =>
    b.raw - a.raw || a.target.person.name.localeCompare(b.target.person.name) || (a.target.person.id < b.target.person.id ? -1 : 1);
  candidates.sort(order);
  // Greedy pick with a penalty for repeating a field, an introducer or a kind, over a bounded pool.
  const pool = candidates.slice(0, Math.max(200, size * 10));
  const maxPerIntroducer = Math.max(2, Math.ceil(size / 5));

  const fieldUsed = new Map<FieldId, number>();
  const viaUsed = new Map<PersonId, number>();
  const kindUsed = [0, 0, 0];
  const taken = new Array<boolean>(pool.length).fill(false);
  const out: OutreachTarget[] = [];
  while (out.length < size) {
    let bestIdx = -1;
    let bestScore = -1;
    for (let i = 0; i < pool.length; i++) {
      if (taken[i]) continue;
      const c = pool[i];
      if (c.raw <= bestScore) break; // pool is sorted by raw score and penalties only lower it
      const viaCount = c.via ? viaUsed.get(c.via) ?? 0 : 0;
      if (c.via && viaCount >= maxPerIntroducer) continue;
      const adjusted =
        c.raw *
        Math.pow(FIELD_REPEAT, c.field ? fieldUsed.get(c.field) ?? 0 : 0) *
        Math.pow(INTRODUCER_REPEAT, viaCount) *
        Math.pow(KIND_REPEAT, kindUsed[c.target.hop]);
      if (adjusted > bestScore) {
        bestScore = adjusted;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) break;
    taken[bestIdx] = true;
    const picked = pool[bestIdx];
    if (picked.field) fieldUsed.set(picked.field, (fieldUsed.get(picked.field) ?? 0) + 1);
    if (picked.via) viaUsed.set(picked.via, (viaUsed.get(picked.via) ?? 0) + 1);
    kindUsed[picked.target.hop]++;
    out.push({ ...picked.target, score: Math.round(bestScore * 1000) / 1000 });
  }
  return out;
}
