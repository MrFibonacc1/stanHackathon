// Growth campaigns, partner side: who a creator should collab with. Pure functions over the web index. No I/O.
// Spec: docs/plan/growth-campaigns.md.
//
// score = compatibility x reachability x audience fit
//   compatibility = 0.6 * niche fit (detected creator niche > interest > field, see nicheCompat)
//                 + 0.4 * shared things (hubs both people belong to, same weights as graph/match.ts)
//   reachability  = already know them (hop 1) or one friend away (hop 2, mutual named). Further out: excluded.
//   audience fit  = Instagram followers seen, similar size counts more, so neither side only gives.
// Every path is built by the engine and checked before a partner can be returned; never the viewer.
import { schoolGuessed } from '../graph/schools';
import { CAMPAIGN_CATEGORIES, type CampaignCategoryId, type GrowthMatch, type PersonalityFit, type PersonLite } from '../api-client';
import { fitFields, nicheFit, verifyMatchPath } from '../campaigns/match';
import { creditBoost, creditScoresForSync } from '../credit';
import { allProfiles, fitBetween, personalityBoost } from '../personality'; // personality: ranking nudge + reason // credit score: ranking nudge only (see below)
import type { GraphIndex } from '../graph';
import { followersSeen } from '../graph/lenses';
import { buildPathResult } from '../graph/path';
import { hopMap, resolveId, socialSteps } from '../graph/traverse';
import type { Step } from '../graph/types';
import { prefBoost, prefMatcher } from '../prefs';
import { FIELD_LABELS } from '../taxonomy';
import type { FieldId, Hub, PathResult, Person, PersonId } from '../types';

export const DEFAULT_PARTNER_LIMIT = 6;
export const MAX_PARTNER_LIMIT = 12;

/** Each repeat of the same mutual friend ranks this much lower, so one friend's contacts do not fill the list. */
const REPEAT_MUTUAL_FACTOR = 0.7;
/** Same for a repeated employer, so the list is not one newsroom. */
const REPEAT_COMPANY_FACTOR = 0.75;
/** Past this share of the list, people the viewer already knows rank lower, so friends-of-friends get a look in. */
const DIRECT_SHARE = 2 / 3;
const DIRECT_OVER_SHARE_FACTOR = 0.6;
/** Ranking nudges only; the reported score stays the plain product. */
const CREATOR_BOOST = 1.12;
const UPLOADER_BOOST = 1.05;
/** Followers seen below this (for someone who has not uploaded) say nothing about their real audience. */
const KNOWN_AUDIENCE_MIN = 20;

export type CategoryDef = (typeof CAMPAIGN_CATEGORIES)[number];
export const categoryDef = (id: CampaignCategoryId): CategoryDef => CAMPAIGN_CATEGORIES.find((c) => c.id === id)!;
export function isCategoryId(v: unknown): v is CampaignCategoryId {
  return typeof v === 'string' && CAMPAIGN_CATEGORIES.some((c) => c.id === v);
}

/** Related categories, closest first: used for crossover ideas and partners whose niche sits next to the campaign's. */
export const ADJACENT_CATEGORIES: Record<CampaignCategoryId, CampaignCategoryId[]> = {
  comedy: ['pets', 'food', 'gaming', 'music'],
  food: ['travel', 'fitness', 'comedy'],
  beauty: ['fashion', 'fitness', 'motivation'],
  gaming: ['tech', 'comedy', 'music'],
  music: ['comedy', 'fitness', 'fashion'],
  pets: ['comedy', 'travel'],
  fitness: ['food', 'motivation', 'beauty'],
  tech: ['gaming', 'finance', 'education'],
  finance: ['motivation', 'tech', 'education'],
  motivation: ['fitness', 'finance', 'education'],
  fashion: ['beauty', 'music', 'travel'],
  travel: ['food', 'comedy', 'fashion'],
  education: ['tech', 'motivation', 'finance'],
};

/** Words in an interest label (LinkedIn skill, self-picked niche, Instagram topic) that point at a category. */
const INTEREST_WORDS: Record<CampaignCategoryId, string[]> = {
  comedy: ['comedy', 'humor', 'humour', 'memes', 'skits', 'funny', 'stand up', 'improv'],
  food: ['food', 'cooking', 'recipes', 'baking', 'restaurants', 'foodie', 'chef', 'culinary'],
  beauty: ['beauty', 'makeup', 'skincare', 'cosmetics'],
  gaming: ['gaming', 'games', 'esports', 'video games', 'game development'],
  music: ['music', 'singing', 'dj', 'music production', 'songwriting'],
  pets: ['pets', 'dogs', 'cats', 'animals'],
  fitness: ['fitness', 'gym', 'running', 'workout', 'yoga', 'wellness', 'nutrition'],
  tech: ['technology', 'tech', 'developer tools', 'react', 'open source', 'software', 'gadgets', 'ai', 'programming'],
  finance: ['finance', 'investing', 'personal finance', 'fintech', 'crypto', 'money'],
  motivation: ['motivation', 'self improvement', 'productivity', 'mindset', 'leadership'],
  fashion: ['fashion', 'style', 'streetwear', 'clothing'],
  travel: ['travel', 'city guides', 'adventure'],
  education: ['education', 'learning', 'teaching', 'study', 'edtech'],
};

/** A person's strongest field when nothing more specific is known. creator_media covers many categories: comedy is the broadest. */
const FIELD_CATEGORY: Record<FieldId, CampaignCategoryId> = {
  software: 'tech', data_ai: 'tech', product: 'tech', design: 'fashion', marketing: 'comedy', sales: 'finance', finance: 'finance',
  founder_exec: 'motivation', creator_media: 'comedy', health: 'fitness', education_research: 'education', ops_people: 'motivation',
};

const lite = (p: Person): PersonLite => ({ id: p.id, name: p.name, company: p.company, position: p.position, isUploader: p.isUploader });
export const firstName = (name: string) => (/\s/.test(name.trim()) ? name.trim().split(/\s+/)[0] : name.trim());

/**
 * True when all Weft knows about someone is their Instagram handle: an Instagram-only person, whose `name`
 * is the username (no display name in any upload).
 */
export function isHandleOnly(p: Pick<Person, 'id' | 'name'>): boolean {
  return p.id.startsWith('ig:') && p.name.trim().toLowerCase() === p.id.slice(3);
}

/**
 * How to call someone in a sentence: their first name when a display name is known, else "@handle" so the
 * text reads as an Instagram handle rather than a name.
 */
export function callName(p: Pick<Person, 'id' | 'name'>): string {
  return isHandleOnly(p) ? `@${p.name.trim()}` : firstName(p.name);
}

function categoryOfInterest(label: string): CampaignCategoryId | null {
  const l = ` ${label.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
  for (const c of CAMPAIGN_CATEGORIES) {
    if (INTEREST_WORDS[c.id].some((w) => l.includes(` ${w} `))) return c.id;
  }
  return null;
}

/** Categories from an uploader's own interests (skills, niches, topics), in the order they appear. */
export function interestCategories(index: GraphIndex, id: PersonId): CampaignCategoryId[] {
  const out: CampaignCategoryId[] = [];
  // interestSources holds every interest, including ones nobody else shares (no hub is built for those).
  for (const hubId of index.interestSources.get(id)?.keys() ?? []) {
    const label = index.hubs.get(hubId)?.label ?? hubId.replace(/^hub:interest:/, '').replace(/[-_]+/g, ' ');
    const c = categoryOfInterest(label);
    if (c && !out.includes(c)) out.push(c);
  }
  return out;
}

/** What a person is known to make or care about: detected creator niches first, then interest categories. */
export function knownCategories(index: GraphIndex, id: PersonId): CampaignCategoryId[] {
  const out = [...(index.creatorNiches?.get(id) ?? [])];
  for (const c of interestCategories(index, id)) if (!out.includes(c)) out.push(c);
  return out;
}

export type CategorySource = 'given' | 'detected' | 'field';

/**
 * The campaign category: the one given, else the viewer's detected main niche, else their strongest field mapped
 * to a category (refined by their own interests within that field when they have any).
 */
export function resolveCategory(index: GraphIndex, viewerId: PersonId, given?: CampaignCategoryId): { category: CampaignCategoryId; source: CategorySource } {
  if (given && isCategoryId(given)) return { category: given, source: 'given' };
  const detected = index.creatorNiches?.get(viewerId)?.[0];
  if (detected) return { category: detected, source: 'detected' };
  const viewer = index.people.get(viewerId);
  const field = viewer?.fields[0];
  const interests = interestCategories(index, viewerId);
  if (field) {
    const inField = interests.find((c) => categoryDef(c).field === field);
    return { category: inField ?? FIELD_CATEGORY[field], source: 'field' };
  }
  return { category: interests[0] ?? 'comedy', source: 'field' };
}

// ---------------------------------------------------------------- compatibility

export interface NicheCompat {
  fit: number;
  /** How the fit was found, for the reason line. */
  how: 'detected' | 'interest' | 'field' | 'adjacent_category' | 'adjacent_field' | 'none';
  /** The category or field behind it. */
  category?: CampaignCategoryId;
  field?: FieldId;
}

/** How well a person fits a category: their own detected niche > their interests > their field > something adjacent. */
export function nicheCompat(index: GraphIndex, person: Person, category: CampaignCategoryId): NicheCompat {
  const def = categoryDef(category);
  const detected = index.creatorNiches?.get(person.id) ?? [];
  if (detected[0] === category) return { fit: 1, how: 'detected', category };
  if (detected.includes(category)) return { fit: 0.92, how: 'detected', category };
  if (interestCategories(index, person.id).includes(category)) return { fit: 0.88, how: 'interest', category };
  const field = nicheFit(fitFields(index, person), def.field);
  if (field.exact) return { fit: field.fit === 1 ? 0.8 : 0.72, how: 'field', field: field.field ?? def.field };
  const near = detected.find((c) => ADJACENT_CATEGORIES[category].includes(c));
  if (near) return { fit: 0.65, how: 'adjacent_category', category: near };
  if (field.fit > 0 && field.field) return { fit: 0.5, how: 'adjacent_field', field: field.field };
  return { fit: 0, how: 'none' };
}

const SHARED_WEIGHT: Record<string, number> = {
  company: 1, past_company: 0.55, school: 0.8, degree: 0.45, interest: 0.45, follows: 0.3, field: 0.15,
};
const specificity = (hub: Hub) => 1 / (1 + 0.5 * Math.log10(Math.max(1, hub.size)));

interface SharedHit { kind: string; label: string; weight: number; guessed?: boolean }

/** Everything the viewer shares with each other person, by walking the viewer's own hubs once. */
function sharedHubs(index: GraphIndex, viewerId: PersonId, keep: Set<PersonId>): Map<PersonId, SharedHit[]> {
  const out = new Map<PersonId, SharedHit[]>();
  for (const link of index.personHubs.get(viewerId) ?? []) {
    const hub = link.hub;
    if (!(hub.kind in SHARED_WEIGHT) && hub.kind !== 'company') continue;
    for (const m of index.hubMembers.get(hub.id) ?? []) {
      if (m.personId === viewerId || !keep.has(m.personId)) continue;
      const kind = hub.kind === 'company' ? (link.current && m.current ? 'company' : 'past_company') : hub.kind;
      const weight = (SHARED_WEIGHT[kind] ?? 0) * specificity(hub);
      if (weight <= 0) continue;
      let list = out.get(m.personId);
      if (!list) out.set(m.personId, (list = []));
      list.push({ kind, label: hub.label, weight, ...(kind === 'school' && schoolGuessed(index.people, hub.label, viewerId, m.personId) ? { guessed: true } : {}) });
    }
  }
  for (const list of out.values()) list.sort((a, b) => b.weight - a.weight || a.label.localeCompare(b.label));
  return out;
}

/** 0..1, same shape as graph/match.ts: each further thing of the same kind counts half as much. */
function sharedScore(hits: SharedHit[]): number {
  const seen = new Map<string, number>();
  let raw = 0;
  for (const h of hits) {
    const n = seen.get(h.kind) ?? 0;
    seen.set(h.kind, n + 1);
    raw += h.weight * 0.5 ** n;
  }
  return 1 - Math.exp(-raw / 1.2);
}

// ---------------------------------------------------------------- audience

export interface AudienceFit { fit: number; known: boolean; viewer: number; partner: number }

/** Instagram followers seen. Known only for people who uploaded (or are followed by enough uploaders to say something). */
export function audienceFit(index: GraphIndex, viewer: Person, partner: Person): AudienceFit {
  const a = followersSeen(index, viewer.id), b = followersSeen(index, partner.id);
  const knownA = a > 0 && (viewer.isUploader || a >= KNOWN_AUDIENCE_MIN);
  const knownB = b > 0 && (partner.isUploader || b >= KNOWN_AUDIENCE_MIN);
  if (!knownA || !knownB) return { fit: 0.5, known: false, viewer: a, partner: b };
  const la = Math.log1p(a), lb = Math.log1p(b);
  return { fit: Math.min(la, lb) / Math.max(la, lb), known: true, viewer: a, partner: b };
}

// ---------------------------------------------------------------- reach

/** A one-way follow towards someone who does not follow back is a fan link, not a friend. */
const isFanStep = (s: Step) => s.via === 'ig_follows';

function bestSteps(index: GraphIndex, id: PersonId): Map<PersonId, Step> {
  const best = new Map<PersonId, Step>();
  for (const s of socialSteps(index, 'social', id)) {
    if (isFanStep(s)) continue;
    const prev = best.get(s.to);
    if (!prev || s.strength > prev.strength) best.set(s.to, s);
  }
  return best;
}

interface Reach { hop: 1 | 2; steps: Step[]; mutual?: Person; strength: number }

/** Everyone the viewer already knows (hop 1) or can reach through one friend (hop 2), strongest route each. */
function reachable(index: GraphIndex, viewerId: PersonId): Map<PersonId, Reach> {
  const out = new Map<PersonId, Reach>();
  const direct = bestSteps(index, viewerId);
  for (const [id, step] of direct) if (id !== viewerId) out.set(id, { hop: 1, steps: [step], strength: step.strength });
  const dist = hopMap(index, viewerId, 'social').dist;
  for (const [mutualId, first] of direct) {
    const mutual = index.people.get(mutualId);
    if (!mutual) continue;
    for (const second of bestSteps(index, mutualId).values()) {
      const pid = second.to;
      if (pid === viewerId || direct.has(pid) || dist.get(pid) !== 2) continue;
      const strength = first.strength * second.strength;
      const prev = out.get(pid);
      // A mutual friend with a display name is preferred over one known only by an Instagram handle, so reasons
      // and intros name a person whenever one links the two; the handle is used only when no one else does.
      const named = !isHandleOnly(mutual), prevNamed = !!prev?.mutual && !isHandleOnly(prev.mutual);
      const better = !prev || (named && !prevNamed) || (named === prevNamed && (strength > prev.strength ||
        (strength === prev.strength && prev.mutual && (Number(mutual.isUploader) > Number(prev.mutual.isUploader) ||
          (mutual.isUploader === prev.mutual.isUploader && mutual.id < prev.mutual.id)))));
      if (better) out.set(pid, { hop: 2, steps: [first, second], mutual, strength });
    }
  }
  return out;
}

function reachFactor(r: Reach): number {
  return r.hop === 1 ? 0.75 + 0.25 * Math.sqrt(r.strength) : 0.65 + 0.3 * Math.sqrt(r.strength);
}

/** True only when the engine's own path says viewer -> partner in one real social step. */
export function verifyDirectPath(path: PathResult, viewerId: PersonId, partnerId: PersonId): boolean {
  return path.found && path.hops === 1 && path.steps.length === 1 && path.people.length === 2 &&
    path.people[0].id === viewerId && path.people[1].id === partnerId &&
    path.steps[0].from === viewerId && path.steps[0].to === partnerId && path.steps[0].via !== 'attr' && path.steps[0].strength > 0;
}

// ---------------------------------------------------------------- partners

/** A ranked partner before ideas and intro are added. */
export interface GrowthPartner {
  person: Person;
  hop: 1 | 2;
  mutual?: Person;
  path: PathResult;
  score: number;
  reasons: string[];
  sharedNiches: CampaignCategoryId[];
  audienceFit: string;
  /** The partner's own category when it differs from the campaign's (crossover ideas), else undefined. */
  partnerCategory?: CampaignCategoryId;
  compat: NicheCompat;
  /** Instagram followers seen in the data (same metric as the 'followed' lens). */
  followersSeen: { partner: number; you: number };
  /** Personality fit with the viewer when both have a profile. */
  personalityFit?: PersonalityFit;
  /** The viewer's saved match preferences this person meets. */
  prefHits?: string[];
}

interface Scored { prefHits?: string[]; person: Person; reach: Reach; compat: NicheCompat; shared: SharedHit[]; audience: AudienceFit; score: number; rank: number; pfit?: PersonalityFit }

function year(since?: string): string | null {
  if (!since) return null;
  const t = Date.parse(since);
  return Number.isNaN(t) ? null : String(new Date(t).getUTCFullYear());
}

function roleLine(p: Pick<Person, 'position' | 'company'>): string | null {
  if (p.position && p.company) return `${p.position} at ${p.company}`;
  return p.position || p.company || null;
}

/** "connected on LinkedIn since 2024", "follow each other on Instagram"... from one real step. */
export function tiePhrase(via: Step['via'], since?: string): string {
  switch (via) {
    case 'li': { const y = year(since); return y ? `connected on LinkedIn since ${y}` : 'connected on LinkedIn'; }
    case 'ig_mutual': return 'follow each other on Instagram';
    case 'ig_followed_by': return 'linked on Instagram';
    default: return 'linked';
  }
}

function nicheReason(s: Scored, category: CampaignCategoryId): string {
  const label = categoryDef(category).label;
  const role = roleLine(s.person);
  const c = s.compat;
  switch (c.how) {
    case 'detected': return `Their own posts are ${label} content`;
    case 'interest': return `${role ? `${role}, i` : 'I'}nto ${label}`;
    case 'field': return `Works in ${FIELD_LABELS[c.field!]}${role ? `: ${role}` : ''}`;
    case 'adjacent_category': return `Posts ${categoryDef(c.category!).label}, which sits close to ${label}`;
    case 'adjacent_field': return `${role ? `${role}. ` : ''}${FIELD_LABELS[c.field!]} sits close to ${label}`;
    default: return role ?? '';
  }
}

function sharedReason(hits: SharedHit[]): string | null {
  const useful = hits.filter((h) => h.kind !== 'field');
  if (!useful.length) return null;
  const top = useful[0];
  const same = useful.filter((h) => h.kind === top.kind).slice(0, 2).map((h) => h.label);
  const labels = same.join(' and ');
  switch (top.kind) {
    case 'company': return `You both work at ${labels}`;
    case 'past_company': return `You have both worked at ${labels}`;
    case 'school': return useful.some((h) => h.kind === 'school' && h.guessed) ? `You both have ties to ${labels}` : `You both went to ${labels}`;
    case 'degree': return `You both studied ${labels}`;
    case 'interest': return `You both list ${labels}`;
    case 'follows': return `You both follow ${labels}`;
    default: return null;
  }
}

function reachReason(s: Scored): string {
  const [first, second] = s.reach.steps;
  if (s.reach.hop === 1) return `You already know each other: ${tiePhrase(first.via, first.since)}`;
  const m = callName(s.reach.mutual!);
  return `${m} knows you both (you are ${tiePhrase(first.via, first.since)}; ${m} and ${callName(s.person)} are ${tiePhrase(second.via, second.since)})`;
}

function audienceText(s: Scored, shared: boolean): string {
  const p = callName(s.person);
  const niche = shared ? 'same niche, so both audiences already care about it' : 'different but related niches, so each of you reaches people the other has not';
  const a = s.audience;
  if (!a.known) return `${p}'s audience size is not in the uploads yet; ${niche}`;
  if (a.fit >= 0.85) return `Similar audience size (${a.viewer} and ${a.partner} Instagram followers seen), ${niche}`;
  if (a.partner > a.viewer) return `${p} has the bigger audience (${a.partner} vs ${a.viewer} followers seen); you bring fresh content to it, ${niche}`;
  return `You have the bigger audience (${a.viewer} vs ${a.partner} followers seen); ${p} brings content your followers have not seen, ${niche}`;
}

const companyKey = (p: Person) => p.company?.trim().toLowerCase() || null;

/** Greedy pick: a mutual friend (or an employer) already used ranks lower each time. */
function pickDiverse(pool: Scored[], limit: number): Scored[] {
  const used = new Map<PersonId, number>();
  const companies = new Map<string, number>();
  const remaining = [...pool];
  const picked: Scored[] = [];
  const directCap = Math.max(1, Math.ceil(limit * DIRECT_SHARE));
  let direct = 0;
  while (picked.length < limit && remaining.length) {
    let bestAt = 0, bestValue = -1;
    for (let i = 0; i < remaining.length; i++) {
      const m = remaining[i].reach.mutual?.id, c = companyKey(remaining[i].person);
      const value = remaining[i].rank
        * (m ? REPEAT_MUTUAL_FACTOR ** (used.get(m) ?? 0) : 1)
        * (c ? REPEAT_COMPANY_FACTOR ** (companies.get(c) ?? 0) : 1)
        * (remaining[i].reach.hop === 1 && direct >= directCap ? DIRECT_OVER_SHARE_FACTOR : 1);
      if (value > bestValue) { bestValue = value; bestAt = i; }
    }
    const [next] = remaining.splice(bestAt, 1);
    const m = next.reach.mutual?.id, c = companyKey(next.person);
    if (m) used.set(m, (used.get(m) ?? 0) + 1);
    if (c) companies.set(c, (companies.get(c) ?? 0) + 1);
    if (next.reach.hop === 1) direct++;
    picked.push(next);
  }
  return picked.sort((a, b) => b.score - a.score || b.rank - a.rank || a.person.name.localeCompare(b.person.name));
}

/**
 * The best collab partners for a viewer in a category, best first. Only people the viewer already knows or can
 * reach through one friend; each path is the engine's own and verified; never the viewer.
 */
export type GrowthReach = 'any' | 'new';

export function findGrowthPartners(
  index: GraphIndex, viewerRaw: PersonId, category: CampaignCategoryId, limitRaw = DEFAULT_PARTNER_LIMIT,
  /** 'new': only people one friend away, not ones the viewer already knows. */
  reachMode: GrowthReach = 'any',
): GrowthPartner[] {
  const viewerId = resolveId(index, viewerRaw);
  const viewer = viewerId ? index.people.get(viewerId) : undefined;
  if (!viewerId || !viewer || !isCategoryId(category)) return [];
  const limit = Math.min(MAX_PARTNER_LIMIT, Math.max(1, Math.floor(Number(limitRaw) || DEFAULT_PARTNER_LIMIT)));

  const reach = reachable(index, viewerId);
  const shared = sharedHubs(index, viewerId, new Set(reach.keys()));
  const viewerCats = knownCategories(index, viewerId);
  // Credit score (src/lib/credit): a small ranking nudge for members (0.95..1.08, exactly 1 at a neutral 600).
  // Never excludes anyone and never changes the reported score.
  const credit = creditScoresForSync([...reach.keys()].filter((id) => index.people.get(id)?.isUploader));
  const pool: Scored[] = [];
  // Saved match preferences (src/lib/prefs): a boost per preference met, or a filter when the member chose strict.
  const prefs = prefMatcher(index, viewerId, undefined, (p, c) => nicheCompat(index, p, c).fit);
  const profiles = (() => { try { return allProfiles(); } catch { return new Map(); } })();
  for (const [id, r] of reach) {
    const person = index.people.get(id);
    if (!person || id === viewerId) continue;
    if (reachMode === 'new' && r.hop !== 2) continue;
    const compat = nicheCompat(index, person, category);
    if (compat.fit <= 0) continue;
    const prefHits = prefs?.hits(id) ?? [];
    if (prefs?.strict && !prefHits.length) continue;
    const hits = shared.get(id) ?? [];
    const audience = audienceFit(index, viewer, person);
    const score = (0.6 * compat.fit + 0.4 * sharedScore(hits)) * reachFactor(r) * (0.6 + 0.4 * audience.fit);
    const creator = person.fields.includes('creator_media') || (index.creatorNiches?.get(id)?.length ?? 0) > 0;
    const pfit = fitBetween(profiles.get(viewerId), profiles.get(id)) ?? undefined;
    const rank = score * (creator ? CREATOR_BOOST : 1) * (person.isUploader ? UPLOADER_BOOST : 1) * creditBoost(credit.get(id)) * personalityBoost(pfit?.score) * prefBoost(prefHits); // credit + personality + preference nudge
    pool.push({ ...(prefHits.length ? { prefHits } : {}), person, reach: r, compat, shared: hits, audience, score, rank, ...(pfit ? { pfit } : {}) });
  }
  pool.sort((a, b) => b.rank - a.rank || a.person.name.localeCompare(b.person.name) || (a.person.id < b.person.id ? -1 : 1));

  // Verify paths in rank order until there are enough to choose from (diversity needs some spare), per hop so
  // a long list of direct contacts never crowds out the friends-of-friends before diversity can weigh them.
  const verified: (Scored & { path: PathResult })[] = [];
  const want = limit * 4;
  const perHop = { 1: 0, 2: 0 };
  for (const s of pool) {
    if (perHop[s.reach.hop] >= want) continue;
    const path = buildPathResult(index, viewerId, 'all', s.reach.steps);
    const ok = s.reach.hop === 1
      ? verifyDirectPath(path, viewerId, s.person.id)
      : verifyMatchPath(path, viewerId, s.reach.mutual!.id, s.person.id);
    if (ok) { verified.push({ ...s, path }); perHop[s.reach.hop]++; }
  }

  const byId = new Map(verified.map((v) => [v.person.id, v]));
  return pickDiverse(verified, limit).map((s) => {
    const { path } = byId.get(s.person.id)!;
    const partnerCats = knownCategories(index, s.person.id);
    const fitsCategory = ['detected', 'interest', 'field'].includes(s.compat.how);
    const sharedNiches: CampaignCategoryId[] = fitsCategory ? [category] : [];
    for (const c of partnerCats) if (viewerCats.includes(c) && !sharedNiches.includes(c)) sharedNiches.push(c);
    const partnerCategory = s.compat.how === 'adjacent_category' ? s.compat.category
      : partnerCats.find((c) => c !== category);
    const base = [nicheReason(s, category), sharedReason(s.shared), reachReason(s)].filter((r): r is string => !!r);
    // A good personality fit earns a reason slot (kept to 3 reasons).
    const reasons = (s.pfit && s.pfit.score >= 0.55 ? [base[0], s.pfit.reason, ...base.slice(1)] : base).filter(Boolean).slice(0, 3) as string[];
    return {
      person: s.person, hop: s.reach.hop, ...(s.reach.mutual ? { mutual: s.reach.mutual } : {}), path,
      score: Math.min(1, Math.round(s.score * 1000) / 1000), reasons, sharedNiches,
      audienceFit: audienceText(s, sharedNiches.length > 0),
      ...(partnerCategory ? { partnerCategory } : {}),
      compat: s.compat,
      followersSeen: { partner: s.audience.partner, you: s.audience.viewer },
      ...(s.pfit ? { personalityFit: s.pfit } : {}),
      ...(s.prefHits ? { prefHits: s.prefHits } : {}),
    };
  });
}

/** The public shape, minus ideas and intro (added by the caller). */
export function toMatch(p: GrowthPartner): Omit<GrowthMatch, 'ideas' | 'introDraft'> {
  return {
    partner: lite(p.person), hop: p.hop, ...(p.mutual ? { mutual: lite(p.mutual) } : {}), path: p.path,
    score: p.score, reasons: p.reasons, sharedNiches: p.sharedNiches, followersSeen: p.followersSeen, audienceFit: p.audienceFit,
    ...(p.personalityFit ? { personalityFit: p.personalityFit } : {}),
    ...(p.prefHits ? { prefHits: p.prefHits } : {}),
  };
}

export { lite as personLite };
