// Tie strength, confidence and tie category for stored edges. Pure functions, no index needed.
//
// LinkedIn strength = depth(duration) + shared context + interaction evidence, capped at 0.95.
//   depth:        0.42 + 0.24 * (1 - exp(-years / 1.5))   a week-old connection is a near-stranger (0.42);
//                 the relationship deepens over the first few years and then levels off (0.66).
//                 With no interaction data at all, a very old connection drifts down by up to 0.08.
//   context:      +0.05 attested by both people's uploads, +0.10 same current company, +0.10 same school,
//                 +0.10 mutual on Instagram too.
//   interaction:  two-way messages 0.14..0.22, one-way messages 0.05..0.08 (both scaled by how recent the
//                 last message is), recommendations 0.07 each (max 0.12), endorsements up to 0.03 per
//                 direction, a known invitation 0.015.
import type { Confidence, Edge, LiSignals, PersonId, TieCategory } from '../types';

export const YEAR_MS = 365.25 * 24 * 3600 * 1000;
/** Assumed age of a LinkedIn connection whose date is missing. */
export const UNKNOWN_CONNECTION_YEARS = 5;
export const STRENGTH_CAP = 0.95;

/** Tie thresholds on strength. */
export const TIE_STRONG = 0.75;
export const TIE_MODERATE = 0.58;
/** A connection this old with no signals and nothing shared is dormant. */
export const DORMANT_YEARS = 6;
/** A conversation that stopped this long ago (and nothing else holds the tie) is dormant. */
export const LAPSED_YEARS = 3;

const DEPTH_FLOOR = 0.42;
const DEPTH_RANGE = 0.24;
const DEPTH_YEARS = 1.5;
const DRIFT_AFTER_YEARS = 5;
const DRIFT_MAX = 0.08;
const COUNT_CAP = 100000;

export function validDate(s: string | undefined | null): number | null {
  if (!s || typeof s !== 'string') return null;
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : t;
}

function count(v: unknown): number {
  const n = typeof v === 'number' ? v : Number.NaN;
  return Number.isFinite(n) && n > 0 ? Math.min(COUNT_CAP, Math.floor(n)) : 0;
}

/** Keeps only well-formed, non-empty values. Returns undefined when nothing is left. */
export function cleanSignals(raw: unknown): LiSignals | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const out: LiSignals = {};
  const sent = count(r.messagesSent);
  const received = count(r.messagesReceived);
  if (sent) out.messagesSent = sent;
  if (received) out.messagesReceived = received;
  if ((sent || received) && validDate(r.lastMessageAt as string) !== null) out.lastMessageAt = r.lastMessageAt as string;
  const er = count(r.endorsementsReceived);
  const eg = count(r.endorsementsGiven);
  if (er) out.endorsementsReceived = er;
  if (eg) out.endorsementsGiven = eg;
  if (r.recommendationReceived === true) out.recommendationReceived = true;
  if (r.recommendationGiven === true) out.recommendationGiven = true;
  if (r.invitedBy === 'me' || r.invitedBy === 'them') out.invitedBy = r.invitedBy;
  return Object.keys(out).length > 0 ? out : undefined;
}

/** The same facts seen from the other person's side. */
export function flipSignals(s: LiSignals): LiSignals {
  const out: LiSignals = {};
  if (s.messagesSent) out.messagesReceived = s.messagesSent;
  if (s.messagesReceived) out.messagesSent = s.messagesReceived;
  if (s.lastMessageAt) out.lastMessageAt = s.lastMessageAt;
  if (s.endorsementsReceived) out.endorsementsGiven = s.endorsementsReceived;
  if (s.endorsementsGiven) out.endorsementsReceived = s.endorsementsGiven;
  if (s.recommendationReceived) out.recommendationGiven = true;
  if (s.recommendationGiven) out.recommendationReceived = true;
  if (s.invitedBy) out.invitedBy = s.invitedBy === 'me' ? 'them' : 'me';
  return out;
}

/**
 * Merges two views of the same relationship (both already in the same perspective). Two uploads describe
 * the same messages, so counts take the larger value rather than adding up.
 */
export function mergeSignals(a: LiSignals | undefined, b: LiSignals | undefined): LiSignals | undefined {
  if (!a) return b;
  if (!b) return a;
  const out: LiSignals = {};
  const max = (x?: number, y?: number) => Math.max(x ?? 0, y ?? 0);
  const sent = max(a.messagesSent, b.messagesSent);
  const received = max(a.messagesReceived, b.messagesReceived);
  const er = max(a.endorsementsReceived, b.endorsementsReceived);
  const eg = max(a.endorsementsGiven, b.endorsementsGiven);
  if (sent) out.messagesSent = sent;
  if (received) out.messagesReceived = received;
  if (er) out.endorsementsReceived = er;
  if (eg) out.endorsementsGiven = eg;
  const ta = validDate(a.lastMessageAt);
  const tb = validDate(b.lastMessageAt);
  if (ta !== null || tb !== null) out.lastMessageAt = (tb ?? -Infinity) > (ta ?? -Infinity) ? b.lastMessageAt : a.lastMessageAt;
  if (a.recommendationReceived || b.recommendationReceived) out.recommendationReceived = true;
  if (a.recommendationGiven || b.recommendationGiven) out.recommendationGiven = true;
  const invitedBy = a.invitedBy ?? b.invitedBy;
  if (invitedBy) out.invitedBy = invitedBy;
  return out;
}

/** Edge.signals is stored from Edge.source's point of view; this returns it from `personId`'s. */
export function signalsFor(edge: Edge, personId: PersonId): LiSignals | undefined {
  if (!edge.signals) return undefined;
  return personId === edge.target ? flipSignals(edge.signals) : edge.signals;
}

export function isTwoWay(s: LiSignals | undefined): boolean {
  return !!s && (s.messagesSent ?? 0) > 0 && (s.messagesReceived ?? 0) > 0;
}

export function hasSignals(s: LiSignals | undefined): boolean {
  if (!s) return false;
  return (s.messagesSent ?? 0) > 0 || (s.messagesReceived ?? 0) > 0 || (s.endorsementsReceived ?? 0) > 0 ||
    (s.endorsementsGiven ?? 0) > 0 || !!s.recommendationReceived || !!s.recommendationGiven || !!s.invitedBy;
}

/** Years since the last message, or null when there are no messages or no date. */
export function yearsSinceLastMessage(s: LiSignals | undefined, now: number): number | null {
  if (!s || (s.messagesSent ?? 0) + (s.messagesReceived ?? 0) === 0) return null;
  const t = validDate(s.lastMessageAt);
  return t === null ? null : Math.max(0, (now - t) / YEAR_MS);
}

/** Depth from duration alone: rises over the first few years, then levels off. */
export function durationDepth(years: number | null): number {
  const y = years === null ? UNKNOWN_CONNECTION_YEARS : Math.max(0, years);
  return DEPTH_FLOOR + DEPTH_RANGE * (1 - Math.exp(-y / DEPTH_YEARS));
}

/** With no interaction data, a very old connection has probably drifted a little. */
export function unsignalledDrift(years: number | null): number {
  if (years === null) return 0;
  return DRIFT_MAX * (1 - Math.exp(-Math.max(0, years - DRIFT_AFTER_YEARS) / 6));
}

/** Evidence of real interaction, 0..~0.42. Order of weight: two-way messages, one-way, recommendations, endorsements, invitation. */
export function interactionBoost(s: LiSignals | undefined, now: number): number {
  if (!s) return 0;
  const sent = s.messagesSent ?? 0;
  const received = s.messagesReceived ?? 0;
  const total = sent + received;
  let messages = 0;
  if (total > 0) {
    const volume = 1 - Math.exp(-total / 20);
    messages = sent > 0 && received > 0 ? 0.14 + 0.08 * volume : 0.05 + 0.03 * volume;
    const idle = yearsSinceLastMessage(s, now);
    // Within a year counts in full; older conversations fade but never below 40%; an unknown date sits in between.
    messages *= idle === null ? 0.75 : idle <= 1 ? 1 : Math.max(0.4, Math.exp(-(idle - 1) / 3));
  }
  const recommendations = Math.min(0.12, (s.recommendationReceived ? 0.07 : 0) + (s.recommendationGiven ? 0.07 : 0));
  const endorsements =
    0.03 * (1 - Math.exp(-(s.endorsementsReceived ?? 0) / 3)) + 0.03 * (1 - Math.exp(-(s.endorsementsGiven ?? 0) / 3));
  const invitation = s.invitedBy ? 0.015 : 0;
  return messages + recommendations + endorsements + invitation;
}

export interface LiContext {
  /** Years since connecting; null when the date is unknown. */
  years: number | null;
  bothAttest: boolean;
  sameCompany: boolean;
  sameSchool: boolean;
  igMutual: boolean;
  signals?: LiSignals;
}

export function liStrength(c: LiContext, now: number): number {
  let s = durationDepth(c.years);
  if (!hasSignals(c.signals)) s -= unsignalledDrift(c.years);
  if (c.bothAttest) s += 0.05;
  if (c.sameCompany) s += 0.1;
  if (c.sameSchool) s += 0.1;
  if (c.igMutual) s += 0.1;
  s += interactionBoost(c.signals, now);
  return Math.min(STRENGTH_CAP, s);
}

/** high = two-way messages; medium = any other signal, or both uploads attest, or mutual on Instagram too; low = a connection row only. */
export function liConfidence(c: LiContext): Confidence {
  if (isTwoWay(c.signals)) return 'high';
  if (hasSignals(c.signals) || c.bothAttest || c.igMutual) return 'medium';
  return 'low';
}

export function tieFromStrength(strength: number): Exclude<TieCategory, 'dormant'> {
  return strength >= TIE_STRONG ? 'strong' : strength >= TIE_MODERATE ? 'moderate' : 'weak';
}

/**
 * dormant = nothing shared (company, school, Instagram) and either an old connection with no signals,
 * or a conversation that stopped years ago with no recommendation holding the tie. Otherwise by strength.
 */
export function liTie(c: LiContext, strength: number, now: number): TieCategory {
  const shared = c.sameCompany || c.sameSchool || c.igMutual;
  if (!shared && strength < TIE_STRONG) {
    if (!hasSignals(c.signals)) {
      if (c.years !== null && c.years >= DORMANT_YEARS) return 'dormant';
    } else {
      const idle = yearsSinceLastMessage(c.signals, now);
      const recommended = !!c.signals?.recommendationGiven || !!c.signals?.recommendationReceived;
      if (idle !== null && idle >= LAPSED_YEARS && !recommended) return 'dormant';
    }
  }
  return tieFromStrength(strength);
}
