// Team selection: the viewer plus the closest matches for the campaign niche. Pure over the web index.
// Candidates come from growth/match.ts (compatibility x reachability x audience fit), so every one is someone
// the viewer already knows or reaches through one friend, with an engine-built, verified path; never the viewer.
// On top of that: teammates should get on with each other (know each other or share a friend), come from
// different places, clear the campaign's minimum credit score, and get a small credit-score nudge.
import { CAMPAIGN_CATEGORIES, type Campaign, type CampaignCategoryId } from '../api-client';
import type { GraphIndex } from '../graph';
import { socialSteps } from '../graph/traverse';
import { callName, findGrowthPartners, isCategoryId, MAX_PARTNER_LIMIT, resolveCategory, type GrowthPartner } from '../growth/match';
import type { Step } from '../graph/types';
import type { Person, PersonId } from '../types';
import { allProfiles, compatibility, personalityBoost } from '../personality';

/** Teammates who already know each other rank highest; sharing a friend is next; otherwise only through the viewer. */
const PAIR_KNOW = 1;
const PAIR_SHARED_FRIEND = 0.9;
const PAIR_ONLY_VIA_VIEWER = 0.7;
/** A second teammate from the same employer ranks lower, so a team is not one office. */
const SAME_COMPANY_FACTOR = 0.8;

export interface TeamCandidate {
  partner: GrowthPartner;
  creditScore: number;
  rank: number;
}

export interface Selection {
  picked: TeamCandidate[];
  /** How many people who otherwise fit were left out by the minimum credit score. */
  belowMinCredit: number;
  /** Total verified candidates considered. */
  considered: number;
}

/** The campaign's category: its own, else the viewer's niche when it maps to the campaign field, else the first category for that field. */
export function campaignCategory(index: GraphIndex, viewerId: PersonId, campaign: Pick<Campaign, 'category' | 'niche'>): CampaignCategoryId {
  if (campaign.category && isCategoryId(campaign.category)) return campaign.category;
  const mine = resolveCategory(index, viewerId).category;
  if (CAMPAIGN_CATEGORIES.find((c) => c.id === mine)?.field === campaign.niche) return mine;
  return CAMPAIGN_CATEGORIES.find((c) => c.field === campaign.niche)?.id ?? mine;
}

/** A real two-way tie: a LinkedIn connection or a mutual Instagram follow (never a one-way follow either way). */
const isTwoWay = (via: Step['via']) => via === 'li' || via === 'ig_mutual';

/** People someone has a real two-way social tie with. */
function friendsOf(index: GraphIndex, id: PersonId): Set<PersonId> {
  const out = new Set<PersonId>();
  for (const s of socialSteps(index, 'social', id)) if (isTwoWay(s.via)) out.add(s.to);
  return out;
}

export function pairCompat(index: GraphIndex, a: PersonId, b: PersonId, viewerId: PersonId, cache = new Map<PersonId, Set<PersonId>>()): number {
  const get = (id: PersonId) => cache.get(id) ?? cache.set(id, friendsOf(index, id)).get(id)!;
  const fa = get(a), fb = get(b);
  if (fa.has(b) || fb.has(a)) return PAIR_KNOW;
  for (const f of fa) if (f !== viewerId && fb.has(f)) return PAIR_SHARED_FRIEND;
  return PAIR_ONLY_VIA_VIEWER;
}

const companyKey = (p: Person) => p.company?.trim().toLowerCase() || null;

export interface SelectOptions {
  /** Slots to fill besides the viewer. */
  slots: number;
  /** People who cannot be suggested (already committed to another team for this campaign). */
  exclude?: Set<PersonId>;
  /** Credit scores for candidates (missing means neutral). */
  scores?: (ids: PersonId[]) => Promise<Map<PersonId, number>>;
  boost?: (score: number) => number;
  minCreditScore?: number;
  /** People already on the team besides the viewer: teammates should get on with them too. */
  teammates?: PersonId[];
}

/** Verified candidates for the viewer and campaign, best first (growth partner ranking, up to 12). */
export function teamCandidates(index: GraphIndex, viewerId: PersonId, category: CampaignCategoryId, exclude: Set<PersonId> = new Set()): GrowthPartner[] {
  return findGrowthPartners(index, viewerId, category, MAX_PARTNER_LIMIT)
    .filter((p) => p.person.id !== viewerId && !exclude.has(p.person.id));
}

/** Greedy pick of `slots` teammates: candidate score x credit boost x how well they get on with the team so far. */
export async function selectTeam(index: GraphIndex, viewerId: PersonId, category: CampaignCategoryId, opts: SelectOptions): Promise<Selection> {
  const pool = teamCandidates(index, viewerId, category, opts.exclude);
  const scores = opts.scores ? await opts.scores(pool.map((p) => p.person.id)) : new Map<PersonId, number>();
  const boost = opts.boost ?? (() => 1);
  const min = typeof opts.minCreditScore === 'number' && Number.isFinite(opts.minCreditScore) ? opts.minCreditScore : null;

  let belowMinCredit = 0;
  const eligible: TeamCandidate[] = [];
  for (const partner of pool) {
    const creditScore = scores.get(partner.person.id) ?? 600;
    if (min !== null && creditScore < min) { belowMinCredit++; continue; }
    eligible.push({ partner, creditScore, rank: partner.score * boost(creditScore) });
  }

  const cache = new Map<PersonId, Set<PersonId>>();
  const team: PersonId[] = [...(opts.teammates ?? [])];
  const companies = new Map<string, number>();
  for (const id of team) { const c = index.people.get(id); const k = c && companyKey(c); if (k) companies.set(k, (companies.get(k) ?? 0) + 1); }
  const picked: TeamCandidate[] = [];
  const remaining = [...eligible];
  // Personality: how the whole team (viewer + picked + candidate) fits; a gentle nudge when everyone has a profile.
  const profiles = (() => { try { return allProfiles(); } catch { return new Map(); } })();
  const teamFit = (candidate: PersonId): number => {
    const ids = [viewerId, ...team, candidate];
    const bf = ids.map((id) => profiles.get(id)?.bigFive).filter((x): x is NonNullable<typeof x> => !!x);
    return bf.length === ids.length ? personalityBoost(compatibility(bf)) : 1;
  };
  while (picked.length < Math.max(0, opts.slots) && remaining.length) {
    let bestAt = -1, bestValue = -1;
    for (let i = 0; i < remaining.length; i++) {
      const c = remaining[i];
      const pair = team.length ? team.reduce((s, id) => s + pairCompat(index, c.partner.person.id, id, viewerId, cache), 0) / team.length : 1;
      const k = companyKey(c.partner.person);
      const value = c.rank * pair * (k ? SAME_COMPANY_FACTOR ** (companies.get(k) ?? 0) : 1) * teamFit(c.partner.person.id);
      if (value > bestValue || (value === bestValue && c.partner.person.id < remaining[bestAt].partner.person.id)) { bestValue = value; bestAt = i; }
    }
    const [next] = remaining.splice(bestAt, 1);
    picked.push(next);
    team.push(next.partner.person.id);
    const k = companyKey(next.partner.person);
    if (k) companies.set(k, (companies.get(k) ?? 0) + 1);
  }
  return { picked, belowMinCredit, considered: pool.length };
}

/** One short phrase on how the viewer reaches a teammate. */
/** Worded from the steps of the engine path returned with the partner, so the text always matches that path. */
export function reachPhrase(p: GrowthPartner): string {
  const name = callName(p.person);
  const steps = p.path.steps;
  if (p.hop === 1) {
    const via = steps[0]?.via;
    if (via === 'li') return `${name} (you are connected on LinkedIn)`;
    if (via === 'ig_mutual') return `${name} (you follow each other on Instagram)`;
    if (via === 'ig_followed_by') return `${name} (follows you on Instagram)`;
    return `${name} (one step away)`;
  }
  const mutual = callName(p.mutual!);
  return steps.length === 2 && steps.every((s) => isTwoWay(s.via))
    ? `${name} (${mutual} knows you both)`
    : `${name} (through ${mutual})`;
}
