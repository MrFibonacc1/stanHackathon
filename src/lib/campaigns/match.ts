// Campaign matching: pure functions over the web index. No I/O.
// Rules: docs/plan/build-contract-v2.md ("Campaigns rules").
//
// A match is a partner who fits the campaign niche and sits exactly two social hops from the viewer
// (LinkedIn or Instagram, never an attribute-only link), together with the mutual friend who links them.
// score = niche fit x strength(viewer, mutual) x strength(mutual, partner).
import { CAMPAIGN_CATEGORIES, type Campaign, type CampaignCategoryId, type CampaignFit, type CampaignMatch, type CategoryCollab, type PersonLite } from '../api-client';
import type { GraphIndex } from '../graph';
import { buildPathResult } from '../graph/path';
import { hopMap, resolveId, socialSteps } from '../graph/traverse';
import type { Step } from '../graph/types';
import { FIELD_LABELS } from '../taxonomy';
import type { FieldId, PathResult, Person, PersonId } from '../types';

/** Fields close enough to a campaign niche that a person there is still a plausible collaborator. */
export const ADJACENT_FIELDS: Record<FieldId, FieldId[]> = {
  software: ['data_ai', 'product'],
  data_ai: ['software', 'education_research'],
  product: ['software', 'design', 'founder_exec'],
  design: ['creator_media', 'marketing', 'product'],
  marketing: ['creator_media', 'design', 'sales'],
  sales: ['marketing', 'founder_exec'],
  finance: ['founder_exec', 'sales'],
  founder_exec: ['product', 'finance'],
  creator_media: ['marketing', 'design'],
  health: ['education_research'],
  education_research: ['data_ai', 'creator_media', 'health'],
  ops_people: ['founder_exec'],
};

const FIT_PRIMARY = 1;
const FIT_SECONDARY = 0.9;
const FIT_ADJACENT = 0.6;
/** Ranking nudges only; the reported score stays the plain product. */
const UPLOADER_BOOST = 1.1;
const CREATOR_BOOST = 1.1;
/** Each repeat of the same mutual friend ranks a little lower, so the list names different friends. */
const REPEAT_MUTUAL_FACTOR = 0.8;

export interface NicheFit { fit: number; field: FieldId | null; exact: boolean }

/** 1 when the niche is the person's main field, 0.9 as second field, 0.6 for an adjacent field, else 0. */
export function nicheFit(fields: readonly FieldId[], niche: FieldId): NicheFit {
  const at = fields.indexOf(niche);
  if (at === 0) return { fit: FIT_PRIMARY, field: niche, exact: true };
  if (at > 0) return { fit: FIT_SECONDARY, field: niche, exact: true };
  const adjacent = fields.find((f) => ADJACENT_FIELDS[niche]?.includes(f));
  return adjacent ? { fit: FIT_ADJACENT, field: adjacent, exact: false } : { fit: 0, field: null, exact: false };
}

/** The person's fields plus the fields of their detected creator niches (src/lib/creator), own fields first. */
export function fitFields(index: GraphIndex, person: Person): FieldId[] {
  const detected = index.creatorNiches?.get(person.id);
  if (!detected?.length) return person.fields;
  const out = [...person.fields];
  for (const id of detected) {
    const field = CAMPAIGN_CATEGORIES.find((c) => c.id === id)?.field;
    if (field && !out.includes(field)) out.push(field);
  }
  return out;
}

const lite = (p: Person): PersonLite => ({ id: p.id, name: p.name, company: p.company, position: p.position, isUploader: p.isUploader });
const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

function year(since: string | undefined): string | null {
  if (!since) return null;
  const t = Date.parse(since);
  return Number.isNaN(t) ? null : String(new Date(t).getUTCFullYear());
}

/** "A and B ..." sentence fragment for one social step. `a` is the step's `from`. */
function linkPhrase(step: Step, a: string, b: string, aIsViewer: boolean): string {
  const pair = `${a} and ${b}`;
  switch (step.via) {
    case 'li': {
      const y = year(step.since);
      return y ? `${pair} have been connected on LinkedIn since ${y}` : `${pair} are connected on LinkedIn`;
    }
    case 'ig_mutual': return `${pair} follow each other on Instagram`;
    case 'ig_follows': return `${a} ${aIsViewer ? 'follow' : 'follows'} ${b} on Instagram`;
    case 'ig_followed_by': return `${b} follows ${a} on Instagram`;
    default: return `${pair} are linked`;
  }
}

function roleLine(p: Pick<Person, 'position' | 'company'>): string | null {
  if (p.position && p.company) return `${p.position} at ${p.company}`;
  return p.position || p.company || null;
}

/**
 * A "mutual friend" must plausibly know both sides. A one-way Instagram follow towards someone who
 * does not follow back (viewer -> mutual, or mutual -> partner) is a fan link, not a friend, so it never
 * makes a match on its own.
 */
const isFanStep = (s: Step) => s.via === 'ig_follows';

interface Candidate { partner: Person; mutual: Person; first: Step; second: Step; fit: NicheFit; score: number }

/** Strongest usable social step from the viewer to each direct contact. */
function directSteps(index: GraphIndex, viewerId: PersonId): Map<PersonId, Step> {
  const best = new Map<PersonId, Step>();
  for (const s of socialSteps(index, 'social', viewerId)) {
    if (isFanStep(s)) continue;
    const prev = best.get(s.to);
    if (!prev || s.strength > prev.strength) best.set(s.to, s);
  }
  return best;
}

function candidatesFor(index: GraphIndex, viewerId: PersonId, niche: FieldId): Candidate[] {
  const dist = hopMap(index, viewerId, 'social').dist;
  const best = new Map<PersonId, Candidate>();
  for (const [mutualId, first] of directSteps(index, viewerId)) {
    const mutual = index.people.get(mutualId);
    if (!mutual) continue;
    for (const second of socialSteps(index, 'social', mutualId)) {
      if (isFanStep(second)) continue;
      const partnerId = second.to;
      // Exactly one friend away: not the viewer, not a direct contact, not further out.
      if (partnerId === viewerId || dist.get(partnerId) !== 2) continue;
      const partner = index.people.get(partnerId);
      if (!partner) continue;
      const fit = nicheFit(fitFields(index, partner), niche);
      if (fit.fit <= 0) continue;
      const score = fit.fit * first.strength * second.strength;
      const prev = best.get(partnerId);
      const better =
        !prev || score > prev.score ||
        (score === prev.score && (Number(mutual.isUploader) - Number(prev.mutual.isUploader) > 0 ||
          (mutual.isUploader === prev.mutual.isUploader && mutual.id < prev.mutual.id)));
      if (better) best.set(partnerId, { partner, mutual, first, second, fit, score });
    }
  }
  return [...best.values()];
}

/** True only when the engine's own path says: viewer -> mutual -> partner, two real social steps. */
export function verifyMatchPath(path: PathResult, viewerId: PersonId, mutualId: PersonId, partnerId: PersonId): boolean {
  return (
    path.found && path.hops === 2 && path.steps.length === 2 && path.people.length === 3 &&
    path.people[0].id === viewerId && path.people[1].id === mutualId && path.people[2].id === partnerId &&
    path.steps[0].from === viewerId && path.steps[0].to === mutualId &&
    path.steps[1].from === mutualId && path.steps[1].to === partnerId &&
    path.steps.every((s) => s.via !== 'attr' && s.strength > 0)
  );
}

function rankValue(c: Candidate, niche: FieldId): number {
  const creator = niche !== 'creator_media' && c.partner.fields.includes('creator_media');
  return c.score * (c.partner.isUploader ? UPLOADER_BOOST : 1) * (creator ? CREATOR_BOOST : 1);
}

function reasonsFor(c: Candidate, campaign: Campaign): string[] {
  const nicheLabel = FIELD_LABELS[campaign.niche];
  const role = roleLine(c.partner);
  const reasons: string[] = [];
  if (c.fit.exact) {
    reasons.push(role ? `Works in ${nicheLabel}: ${role}` : `Works in ${nicheLabel}`);
  } else if (c.fit.field) {
    const label = FIELD_LABELS[c.fit.field];
    reasons.push(`${role ? `${role}. ` : ''}${label} sits close to ${nicheLabel}`);
  }
  reasons.push(linkPhrase(c.first, 'You', c.mutual.name, true));
  reasons.push(linkPhrase(c.second, c.mutual.name, c.partner.name, false));
  if (c.partner.isUploader) reasons.push(`${firstName(c.partner.name)} has shared their own web on Stan Campaigns`);
  return reasons;
}

/** Message the viewer sends to the mutual friend, with a note the friend can forward as is. */
export function buildIntroDraft(campaign: Campaign, viewer: PersonLite & { headline?: string }, mutual: PersonLite, partner: PersonLite): string {
  const v = firstName(viewer.name), m = firstName(mutual.name), p = firstName(partner.name);
  const partnerRole = roleLine(partner);
  const viewerRole = viewer.headline || roleLine(viewer);
  const lines = [
    `Hi ${m},`,
    '',
    `I'm making a short video for ${campaign.brand}'s "${campaign.title}" campaign and I'd love to make it with ${partner.name}${partnerRole ? ` (${partnerRole})` : ''}. You know us both. Would you be up for introducing us?`,
    '',
    'Here is a note you can forward as is:',
    '',
    `"${p}, meet ${viewer.name}${viewerRole ? ` (${viewerRole})` : ''}. ${v} is making a video for ${campaign.brand} and thought of you as the person to make it with. It pays ${campaign.reward}, with an intro bonus: ${campaign.introBonus}. I know you both, so I'll let you two take it from here."`,
    '',
    `No pressure either way. Thanks, ${m}.`,
    v,
  ];
  return lines.join('\n');
}

export interface MatchResult { matches: CampaignMatch[]; total: number }

interface Verified { c: Candidate; rank: number; path: PathResult }

/** Every partner who fits `niche` and is one friend away, each pair checked against the engine's own path. */
function verifiedCandidates(index: GraphIndex, viewerId: PersonId, niche: FieldId): Verified[] {
  const pool = candidatesFor(index, viewerId, niche)
    .map((c) => ({ c, rank: rankValue(c, niche) }))
    .sort((a, b) => b.rank - a.rank || a.c.partner.name.localeCompare(b.c.partner.name) || (a.c.partner.id < b.c.partner.id ? -1 : 1));

  // Build and verify each pair against the engine's path before it can be returned.
  const verified: Verified[] = [];
  for (const { c, rank } of pool) {
    const path = buildPathResult(index, viewerId, 'all', [c.first, c.second]);
    if (verifyMatchPath(path, viewerId, c.mutual.id, c.partner.id)) verified.push({ c, rank, path });
  }
  return verified;
}

/** Greedy pick: a mutual friend already used ranks lower each time, so the list is not one person's contacts. */
function pickDiverse(verified: Verified[], limit: number): Verified[] {
  const max = Math.max(0, Math.floor(Number(limit) || 0));
  const used = new Map<PersonId, number>();
  const remaining = [...verified];
  const picked: Verified[] = [];
  while (picked.length < max && remaining.length > 0) {
    let bestAt = 0, bestValue = -1;
    for (let i = 0; i < remaining.length; i++) {
      const value = remaining[i].rank * Math.pow(REPEAT_MUTUAL_FACTOR, used.get(remaining[i].c.mutual.id) ?? 0);
      if (value > bestValue) { bestValue = value; bestAt = i; }
    }
    const [next] = remaining.splice(bestAt, 1);
    used.set(next.c.mutual.id, (used.get(next.c.mutual.id) ?? 0) + 1);
    picked.push(next);
  }
  // Diversity decides who makes the list; the list itself reads best match first.
  return picked.sort((a, b) => b.c.score - a.c.score || b.rank - a.rank);
}

/**
 * Verified totals per (viewer, niche), cached on the index object: a new upload builds a new index, so the
 * cache never outlives the web it was computed from. Many campaigns share a niche, so the board computes each once.
 */
const totalsCache = new WeakMap<GraphIndex, Map<string, number>>();

/** How many partners fit `niche` and are one friend away from the viewer (verified). Cached per index. */
export function nicheMatchTotal(index: GraphIndex, viewerId: PersonId, niche: FieldId): number {
  let byKey = totalsCache.get(index);
  if (!byKey) { byKey = new Map(); totalsCache.set(index, byKey); }
  const key = `${viewerId}\u0000${niche}`;
  let total = byKey.get(key);
  if (total === undefined) {
    total = verifiedCandidates(index, viewerId, niche).length;
    byKey.set(key, total);
  }
  return total;
}

export interface MatchResult { matches: CampaignMatch[]; total: number }

/**
 * Top matches for a viewer and a campaign, best score first, chosen so that they do not all hang on one mutual friend.
 * `total` counts every partner who fits and is one friend away, before the limit.
 */
export function matchCampaign(index: GraphIndex, viewerRaw: PersonId, campaign: Campaign, limit = 12): MatchResult {
  const viewerId = resolveId(index, viewerRaw);
  const viewer = viewerId ? index.people.get(viewerId) : undefined;
  if (!viewerId || !viewer) return { matches: [], total: 0 };

  const verified = verifiedCandidates(index, viewerId, campaign.niche);
  const picked = pickDiverse(verified, limit);

  const viewerLite = { ...lite(viewer), headline: viewer.headline };
  const matches: CampaignMatch[] = picked.map(({ c, path }) => ({
    partner: lite(c.partner),
    mutual: lite(c.mutual),
    score: Math.min(1, c.score),
    reasons: reasonsFor(c, campaign),
    path,
    introDraft: buildIntroDraft(campaign, viewerLite, lite(c.mutual), lite(c.partner)),
  }));
  return { matches, total: verified.length };
}

/**
 * "Collab with" suggestions for a discover category: people one friend away who fit the category's field,
 * picked and verified exactly like campaign matches. Unknown viewer or category gives an empty list.
 */
export function categoryCollabs(index: GraphIndex, viewerRaw: PersonId, category: CampaignCategoryId, limit = 6): CategoryCollab[] {
  const def = CAMPAIGN_CATEGORIES.find((c) => c.id === category);
  const viewerId = resolveId(index, viewerRaw);
  if (!def || !viewerId || !index.people.get(viewerId)) return [];
  const picked = pickDiverse(verifiedCandidates(index, viewerId, def.field), limit);
  return picked.map(({ c, path }) => ({
    partner: lite(c.partner),
    mutual: lite(c.mutual),
    score: Math.min(1, c.score),
    reason: collabReason(c, def.label),
    path,
  }));
}

function collabReason(c: Candidate, categoryLabel: string): string {
  const role = roleLine(c.partner);
  const fit = c.fit.exact
    ? `${role ? `${role}, w` : 'W'}orks in ${FIELD_LABELS[c.fit.field!]}`
    : `${role ? `${role}, c` : 'C'}lose to ${categoryLabel} through ${FIELD_LABELS[c.fit.field!]}`;
  return `${fit}. ${firstName(c.mutual.name)} knows you both.`;
}

/** How well the viewer themself suits the campaign, from their own fields and who they already know. */
export function viewerFit(index: GraphIndex, viewerRaw: PersonId, campaign: Campaign, matchTotal?: number): CampaignFit {
  const viewerId = resolveId(index, viewerRaw);
  const viewer = viewerId ? index.people.get(viewerId) : undefined;
  if (!viewerId || !viewer) return { score: 0, reasons: ['Add your web to see how you fit.'] };

  const nicheLabel = FIELD_LABELS[campaign.niche];
  const own = nicheFit(fitFields(index, viewer), campaign.niche);
  // A detected creator niche (from the member's own posts) that is the campaign's category counts as the strongest fit.
  const detected = index.creatorNiches?.get(viewerId) ?? [];
  const categoryAt = campaign.category ? detected.indexOf(campaign.category) : -1;
  const categoryLabel = campaign.category ? CAMPAIGN_CATEGORIES.find((c) => c.id === campaign.category)?.label : undefined;
  let known = 0;
  for (const id of directSteps(index, viewerId).keys()) {
    const p = index.people.get(id);
    if (p && p.fields.includes(campaign.niche)) known += 1;
  }
  const total = matchTotal ?? nicheMatchTotal(index, viewerId, campaign.niche);

  // Own field carries most of it; a web that leans into the niche carries the rest.
  const base = categoryAt === 0 ? 0.75 : categoryAt > 0 ? 0.65 : own.exact ? (own.fit === FIT_PRIMARY ? 0.7 : 0.6) : own.fit > 0 ? 0.4 : 0.15;
  const score = Math.min(1, base + Math.min(0.15, known * 0.015) + Math.min(0.15, total * 0.01));

  const reasons: string[] = [];
  if (categoryAt >= 0 && categoryLabel) reasons.push(categoryAt === 0 ? `Your posts are mostly ${categoryLabel}` : `You also post ${categoryLabel} content`);
  else if (own.exact) reasons.push(`You work in ${nicheLabel}`);
  else if (own.field) reasons.push(`Your field, ${FIELD_LABELS[own.field]}, sits close to ${nicheLabel}`);
  else reasons.push(`${nicheLabel} is outside your own field, so a partner from it matters more`);
  if (known > 0) reasons.push(`You already know ${known} ${known === 1 ? 'person' : 'people'} in ${nicheLabel}`);
  if (total > 0) reasons.push(`${total} more ${total === 1 ? 'person fits' : 'people fit'} and ${total === 1 ? 'is' : 'are'} one friend away`);
  else reasons.push('No one a friend away fits yet');
  return { score, reasons };
}
