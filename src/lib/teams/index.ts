// Team matching on the creator side (docs/plan/advertisers-and-teams.md section 5). Server only.
// GET  /api/campaigns/[id]/team?viewer     -> teamView
// POST /api/campaigns/[id]/team/join       -> joinTeam
// NO MONEY MOVES: amounts are promises recorded on paper; the first-campaign bonus is a placeholder.
import { isGrowthId } from '../growth/store';
import type { Campaign, CampaignCategoryId, CampaignTeam, PersonLite, ViralVideo } from '../api-client';
import { getCampaign } from '../campaigns/store';
import { loadCredit } from '../credit';
import { seedOutcomes } from '../credit/seed';
import type { GraphIndex } from '../graph';
import { resolveId } from '../graph/traverse';
import { callName, categoryDef } from '../growth/match';
import { viralNicheFor } from '../growth/ideas';
import { StoreError, checkMember, getStore } from '../store';
import type { Person, PersonId } from '../types';
import { NICHES } from '../viral/niches';
import { getViralStore } from '../viral/store';
import { creditSource, safeBoost, safeScores, type CreditSource } from './credit';
import { campaignCategory, pairCompat, reachPhrase, selectTeam, teamCandidates } from './select';
import { decideTeamSize, type TeamSizeDecision } from './size';
import { effectivePayout, evenSplit, firstTimerTerms, promisedUsd, teamPayoutUsd } from './split';
import { MAX_TEAMS, newTeamId, readTeams, withTeamsLock, writeTeams, type TeamRecord } from './store';
import { groupEarnings } from '../campaigns/work';
import { campaignVideos } from '../campaign-trends';
import { getProfile } from '../personality';
import { assignRoles, VIDEO_ROLES, type VideoRoleId } from '../personality/roles';
import type { BigFive, VideoRole } from '../api-client';

export { decideTeamSize, multiPersonCues } from './size';
export { evenParts, evenSplit, firstTimerTerms, promisedUsd, teamPayoutUsd } from './split';
export type { TeamRecord } from './store';

export class TeamError extends StoreError {
  constructor(message: string, status = 400) { super(message, status); this.name = 'TeamError'; }
}

/** A team as one viewer sees it; `teamId` is set once the team exists (someone joined). */
export type TeamView = CampaignTeam & { teamId?: string };

export interface TeamDeps {
  index?: GraphIndex;
  credit?: CreditSource;
  /** Trending videos for the campaign niche (loaded from the viral tracker when absent). */
  trending?: Pick<ViralVideo, 'title' | 'sample'>[];
  now?: Date;
  /** The viewer's choice for a new team: 'solo' (just them) or 'team' (matched teammates, at least 2). */
  mode?: TeamMode;
}
export type TeamMode = 'solo' | 'team';

const TRENDING_TOP = 20;
const lite = (p: Person): PersonLite => ({ id: p.id, name: p.name, company: p.company, position: p.position, isUploader: p.isUploader });
const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/** Top trending videos (by viral score) in the viral tracker niche closest to `category`. Empty on any error. */
export async function trendingFor(category: CampaignCategoryId): Promise<ViralVideo[]> {
  try {
    const nicheName = viralNicheFor(category);
    const niche = NICHES.find((n) => n.name === nicheName);
    if (!niche) return [];
    const videos = await getViralStore().listVideos();
    return videos.filter((v) => v.nicheId === niche.id)
      .sort((a, b) => (b.viralScore ?? -1) - (a.viralScore ?? -1) || a.id.localeCompare(b.id))
      .slice(0, TRENDING_TOP);
  } catch (err) {
    console.warn('[weft teams] trending videos unavailable:', (err as Error).message);
    return [];
  }
}

// ---------------------------------------------------------------- history

/**
 * True when the person has joined a team for any campaign (other than `exceptCampaignId`) or has a recorded
 * campaign outcome. Used for the first-campaign bonus.
 */
export async function hasCampaignHistory(personId: PersonId, exceptCampaignId?: string): Promise<boolean> {
  const id = personId.trim().toLowerCase();
  const teams = readTeams();
  // Once the person has joined `exceptCampaignId`, only history from before that join counts: joining a
  // second campaign later must not take the first campaign's bonus away.
  const joinedHere = exceptCampaignId === undefined ? undefined
    : teams.filter((t) => t.campaignId === exceptCampaignId).flatMap((t) => t.joined).find((j) => j.person === id)?.at;
  const before = (at: string) => joinedHere === undefined || at < joinedHere;
  const joinedElsewhere = teams.some((t) => t.campaignId !== exceptCampaignId && !isGrowthId(t.campaignId) && t.joined.some((j) => j.person === id && before(j.at)));
  if (joinedElsewhere) return true;
  return hasRecordedOutcome(id, exceptCampaignId, before);
}

/** A campaign outcome recorded by the credit module (real records plus the seed personas' demo history). */
async function hasRecordedOutcome(personId: PersonId, exceptCampaignId: string | undefined, before: (at: string) => boolean): Promise<boolean> {
  try {
    const outcomes = [...seedOutcomes(), ...loadCredit().outcomes];
    return outcomes.some((o) => o.creator === personId && o.campaignId !== exceptCampaignId && before(o.recordedAt));
  } catch (err) {
    console.warn('[weft teams] campaign outcomes unavailable:', (err as Error).message);
    return false;
  }
}

// ---------------------------------------------------------------- views

interface Plan {
  kind: 'joined' | 'invited' | 'open_spot' | 'new';
  record?: TeamRecord;
  size: number;
  trendReason?: string;
  /** Member ids in display order, viewer first. */
  members: PersonId[];
  reason: string;
}

async function resolveDeps(deps: TeamDeps): Promise<Required<Pick<TeamDeps, 'index' | 'credit'>>> {
  return { index: deps.index ?? (await getStore().getIndex()), credit: deps.credit ?? (await creditSource()) };
}

function viewerOf(index: GraphIndex, raw: unknown): Person {
  const id = resolveId(index, raw);
  const p = id ? index.people.get(id) : undefined;
  if (!p) throw new TeamError('That person is not in the web.', 404);
  return p;
}

function nameOf(index: GraphIndex, id: PersonId): string {
  const p = index.people.get(id);
  return p ? callName(p) : id;
}

function sizeFor(campaign: Campaign, category: CampaignCategoryId, trending: Pick<ViralVideo, 'title' | 'sample'>[]): TeamSizeDecision {
  return decideTeamSize(campaign, trending, categoryDef(category).label);
}

/** Works out which team the viewer sees: theirs, one they were picked for, an open spot next to a friend, or a new one. */
async function plan(campaign: Campaign, viewer: Person, index: GraphIndex, credit: CreditSource, deps: TeamDeps, teams: TeamRecord[]): Promise<Plan> {
  const vid = viewer.id;
  const mine = teams.filter((t) => t.campaignId === campaign.id);

  const joined = mine.find((t) => t.joined.some((j) => j.person === vid));
  if (joined) {
    const others = joined.roster.filter((id) => id !== vid);
    const waiting = others.filter((id) => !joined.joined.some((j) => j.person === id));
    const reason = joined.roster[0] === vid
      ? `You formed this team${waiting.length ? `; waiting on ${list(waiting.map((id) => nameOf(index, id)))} to join` : ' and everyone has joined'}.`
      : `You joined ${nameOf(index, joined.roster[0])}'s team${waiting.length ? `; waiting on ${list(waiting.map((id) => nameOf(index, id)))}` : ''}.`;
    return { kind: 'joined', record: joined, size: joined.size, trendReason: joined.trendReason, members: [vid, ...others], reason };
  }

  const invited = mine.find((t) => t.roster.includes(vid) && t.joined.length < t.size);
  // Picked for someone's team but not joined: choosing solo is still allowed (joining solo frees the spot).
  if (invited && deps.mode !== 'solo') {
    const lead = invited.roster[0];
    return {
      kind: 'invited', record: invited, size: invited.size, trendReason: invited.trendReason,
      members: [vid, ...invited.roster.filter((id) => id !== vid)],
      reason: `${nameOf(index, lead)} formed this team for the campaign and picked you as one of their closest matches. Join to take your spot.`,
    };
  }

  const category = campaignCategory(index, vid, campaign);
  // Everyone already on a team for this campaign (joined or picked and pending): never suggested for a second one.
  const committed = new Set(mine.flatMap((t) => t.roster));

  // An open spot on a team formed by someone the viewer knows or reaches through one friend (warm by construction).
  const reach = new Map(teamCandidates(index, vid, category).map((p) => [p.person.id, p]));
  const gaps = mine
    .filter((t) => !t.inviteOnly && t.roster.length < t.size && t.joined.length < t.size)
    .map((t) => ({ t, known: t.joined.map((j) => j.person).filter((id) => reach.has(id)) }))
    .filter((g) => g.known.length > 0)
    .sort((a, b) => b.known.length - a.known.length || a.t.createdAt.localeCompare(b.t.createdAt));
  if (gaps.length && deps.mode !== 'solo') {
    const { t, known } = gaps[0];
    return {
      kind: 'open_spot', record: t, size: t.size, trendReason: t.trendReason,
      members: [vid, ...t.roster],
      reason: `${list(known.map((id) => reachPhrase(reach.get(id)!)))} ${known.length === 1 ? 'is' : 'are'} on a team for this campaign with an open spot. Join to fill it.`,
    };
  }

  const own = deps.trending ? [] : campaign.teamSize === 'auto' ? await campaignVideos(campaign.id, TRENDING_TOP).catch(() => []) : [];
  const decision: { size: number; trendReason?: string } = deps.mode === 'solo'
    ? { size: 1 }
    : sizeFor(campaign, category, deps.trending ?? (campaign.teamSize === 'auto' ? (own.length >= 5 ? own : [...own, ...await trendingFor(category)].slice(0, TRENDING_TOP)) : []));
  if (deps.mode === 'team' && decision.size < 2) decision.size = 2;
  if (decision.size === 1) {
    const reason = deps.mode === 'solo'
      ? `You chose to make this one on your own.${overBudget(campaign, teams, 1) ? ` ${BUDGET_FULL}` : ''}`
      : `Solo campaign: you make this one on your own.${overBudget(campaign, teams, 1) ? ` ${BUDGET_FULL}` : ''}`;
    return { kind: 'new', size: 1, trendReason: decision.trendReason, members: [vid], reason };
  }
  const sel = await selectTeam(index, vid, category, {
    slots: decision.size - 1,
    exclude: committed,
    scores: (ids) => safeScores(credit, ids),
    boost: (s) => safeBoost(credit, s),
    minCreditScore: campaign.minCreditScore,
  });
  const ids = sel.picked.map((c) => c.partner.person.id);
  const label = categoryDef(category).label;
  const parts: string[] = [];
  if (ids.length) {
    parts.push(`Closest ${label} matches you can reach warmly: ${list(sel.picked.map((c) => reachPhrase(c.partner)))}.`);
    if (ids.length > 1) {
      const cache = new Map<PersonId, Set<PersonId>>();
      let know = 0, pairs = 0;
      for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) { pairs++; if (pairCompat(index, ids[i], ids[j], vid, cache) === 1) know++; }
      if (know === pairs) parts.push('They already know each other too.');
      else if (know > 0) parts.push('Some of them already know each other.');
    }
  }
  const open = decision.size - 1 - ids.length;
  if (open > 0) parts.push(`${open} ${open === 1 ? 'spot is' : 'spots are'} still open: no one else who fits is someone you know or reach through one friend.`);
  if (sel.belowMinCredit > 0) parts.push(`${sel.belowMinCredit} ${sel.belowMinCredit === 1 ? 'person was' : 'people were'} left out by the campaign's minimum credit score of ${campaign.minCreditScore}.`);
  if (overBudget(campaign, teams, decision.size)) parts.push(BUDGET_FULL);
  return { kind: 'new', size: decision.size, trendReason: decision.trendReason, members: [vid, ...ids], reason: parts.join(' ') };
}

/** Each member's part on camera: personality decides (best distinct parts); people without a profile get what's left. */
export function castRoles(ids: PersonId[], names: string[] = []): VideoRole[] {
  const profiles = ids.map((id) => getProfile(id));
  const known = profiles.map((p, i) => ({ p, i })).filter((x) => !!x.p);
  const assigned = new Map<number, VideoRoleId>();
  if (known.length) {
    const { roles } = assignRoles(known.map((x) => x.p!.bigFive));
    known.forEach((x, k) => assigned.set(x.i, roles[k]));
  }
  const order: VideoRoleId[] = ['host', 'reactor', 'skeptic', 'hype', 'storyteller', 'wildcard'];
  const used = new Set(assigned.values());
  return ids.map((id, i) => {
    let r = assigned.get(i);
    if (!r) { r = order.find((x) => !used.has(x)) ?? 'reactor'; used.add(r); }
    const name = (names[i] ?? profiles[i]?.name ?? 'They').trim().split(/\s+/)[0];
    const traits = profiles[i] ? ` (${traitWords(profiles[i]!.bigFive, r)})` : '';
    return { id: r, label: VIDEO_ROLES[r].label, why: `${name} ${VIDEO_ROLES[r].does}${traits}.` };
  });
}
function traitWords(b: BigFive, r: VideoRoleId): string {
  switch (r) {
    case 'host': return 'confident and steady on camera';
    case 'hype': return 'very outgoing';
    case 'skeptic': return 'straight-talking';
    case 'reactor': return 'warm and expressive';
    case 'storyteller': return b.extraversion < 40 ? 'calm and warm' : 'warm and curious';
    case 'wildcard': return 'curious and spontaneous';
  }
}

async function render(campaign: Campaign, p: Plan, index: GraphIndex, credit: CreditSource): Promise<TeamView> {
  const people = p.members.map((id) => index.people.get(id)).map((person, i) => person ? lite(person) : { id: p.members[i], name: p.members[i], isUploader: false } as PersonLite);
  const scores = await safeScores(credit, p.members);
  const joinedSet = new Set(p.record?.joined.map((j) => j.person) ?? []);
  const firsts = await Promise.all(p.members.map(async (id) => !(await hasCampaignHistory(id, campaign.id))));
  const terms = firstTimerTerms();
  const roles = p.members.length > 1 ? castRoles(p.members, people.map((x) => x.name)) : [];
  const members = people.map((person, i) => ({
    ...person, creditScore: scores.get(person.id), joined: joinedSet.has(person.id), firstCampaign: firsts[i],
    ...(roles[i] ? { videoRole: roles[i] } : {}),
  }));
  const { split, payoutNote } = evenSplit(campaign, people);
  const open = p.size - people.length;
  return {
    campaignId: campaign.id,
    size: p.size,
    members,
    split,
    firstTimerBonus: members.filter((m) => m.firstCampaign).map((m) => ({ person: people.find((x) => x.id === m.id)!, amountUsd: terms.amountUsd })),
    bonusTerms: terms,
    reason: p.reason,
    ...(p.trendReason ? { trendReason: p.trendReason } : {}),
    mode: p.record?.mode ?? (p.size === 1 ? 'solo' : 'team'),
    payoutNote: open > 0 ? `${payoutNote} (split between the ${people.length} on the team now; ${open} open ${open === 1 ? 'spot' : 'spots'})` : payoutNote,
    ...(p.record ? { teamId: p.record.id } : {}),
  };
}

/** The team a viewer sees for a campaign. Throws TeamError 404 for an unknown viewer. */
export async function teamView(campaign: Campaign, viewerRaw: unknown, deps: TeamDeps = {}): Promise<TeamView> {
  const { index, credit } = await resolveDeps(deps);
  const viewer = viewerOf(index, viewerRaw);
  return render(campaign, await plan(campaign, viewer, index, credit, deps, readTeams()), index, credit);
}

// ---------------------------------------------------------------- join

const BUDGET_FULL = 'This campaign\'s budget is fully promised to other teams, so a new team cannot form right now.';

/** True when forming one more team of `size` would promise more than the campaign's budget. */
/**
 * Per-1,000-views campaigns: what the views the brand recorded have earned so far (rate x views / 1000), the part
 * of the budget already used up. 0 for fixed payouts (their teams hold the money up front).
 */
export function viewsCostUsd(campaign: Campaign): number {
  const p = effectivePayout(campaign);
  if (p.kind !== 'per_1k_views') return 0;
  try {
    // Everyone who joined a team for it: recorded results, else tracked videos, with per-platform rates and min/max.
    const people = readTeams().filter((t) => t.campaignId === campaign.id).flatMap((t) => t.joined.map((j) => j.person));
    return groupEarnings(campaign, people).usd;
  } catch { return 0; }
}

function overBudget(campaign: Campaign, teams: TeamRecord[], size: number): boolean {
  if (typeof campaign.budget !== 'number') return false;
  // Per-views: once recorded views have used the whole budget, no new teams.
  if (effectivePayout(campaign).kind === 'per_1k_views') return viewsCostUsd(campaign) >= campaign.budget - 1e-9;
  const extra = teamPayoutUsd(campaign, size);
  return extra > 0 && promisedUsd(campaign, teams) + extra > campaign.budget + 1e-9;
}

/**
 * Records the viewer's acceptance. Members prove it with their delete token; seed personas may join without one
 * (demo). Joining twice returns the same team. 409 when the team is full, the budget is fully promised or the
 * campaign is not active. `teamId` (optional) asks for a specific team.
 */
export async function joinTeam(campaign: Campaign, viewerRaw: unknown, token: unknown, deps: TeamDeps & { teamId?: string } = {}): Promise<TeamView> {
  const { index, credit } = await resolveDeps(deps);
  const viewer = viewerOf(index, viewerRaw);
  const member = checkMember(viewer.id, typeof token === 'string' ? token : null);
  if (!member) throw new TeamError('Only members who have added their web can join a team.', 403);
  if (!member.isSeed && !member.tokenOk) throw new TeamError('That token does not match this member.', 403);
  const vid = member.id;

  const before = readTeams();
  if (before.some((t) => t.campaignId === campaign.id && t.joined.some((j) => j.person === vid))) {
    return teamView(campaign, vid, { ...deps, index, credit });
  }
  if (campaign.status && campaign.status !== 'active') throw new TeamError('This campaign is not taking new creators.', 409);
  const deadline = campaign.deadline ? Date.parse(campaign.deadline) : NaN;
  if (Number.isFinite(deadline) && deadline <= (deps.now ?? new Date()).getTime()) {
    throw new TeamError('This campaign\'s deadline has passed, so it is not taking new creators.', 409);
  }

  if (typeof campaign.minCreditScore === 'number') {
    const mine = (await safeScores(credit, [vid])).get(vid) ?? 600;
    if (mine < campaign.minCreditScore) {
      throw new TeamError(`This campaign needs a credit score of at least ${campaign.minCreditScore}; yours is ${mine}. Finish more campaigns or collect vouches to raise it.`, 403);
    }
  }

  const p = deps.teamId ? null : await plan(campaign, viewer, index, credit, deps, before);
  const now = (deps.now ?? new Date()).toISOString();

  // Re-read, re-check and write under the teams lock, so two simultaneous joins can never both pass the checks.
  await withTeamsLock(() => {
    const teams = readTeams();
    const mine = teams.filter((t) => t.campaignId === campaign.id);
    if (mine.some((t) => t.joined.some((j) => j.person === vid))) return;
    const wantedId = deps.teamId ?? (p && p.kind !== 'new' ? p.record!.id : undefined);
    if (wantedId) {
      // An existing team already holds its whole payout, so filling a spot on it promises nothing new.
      const t = mine.find((x) => x.id === wantedId);
      if (!t) throw new TeamError('That team does not exist for this campaign.', 404);
      const inRoster = t.roster.includes(vid);
      if (t.inviteOnly && !inRoster) throw new TeamError('This group is invite-only. Ask its leader to invite you.', 403);
      if (t.joined.length >= t.size || (!inRoster && t.roster.length >= t.size)) throw new TeamError('That team is already full.', 409);
      if (!inRoster) t.roster.push(vid);
      t.joined.push({ person: vid, at: now });
      if (t.invited) t.invited = t.invited.filter((x) => x.person !== vid);
    } else {
      if (overBudget(campaign, teams, p!.size)) throw new TeamError('This campaign\'s budget is fully promised to other creators.', 409);
      if (teams.length >= MAX_TEAMS) throw new TeamError('Too many teams for now. Try again later.', 429);
      // Suggested teammates who were put on another team for this campaign since the plan was made stay off this one.
      const taken = new Set(mine.flatMap((t) => t.roster));
      teams.push({
        id: newTeamId(), campaignId: campaign.id, size: p!.size, mode: p!.size === 1 ? 'solo' : 'team', roster: p!.members.filter((id) => id === vid || !taken.has(id)),
        joined: [{ person: vid, at: now }], createdAt: now,
        ...(p!.trendReason ? { trendReason: p!.trendReason } : {}),
      });
    }
    // Once someone commits to a team, they are no longer a pending pick on any other team for this campaign.
    for (const t of mine) {
      if (t.joined.some((j) => j.person === vid)) continue;
      t.roster = t.roster.filter((id) => id !== vid);
    }
    writeTeams(teams.filter((t) => t.roster.length > 0));
  });
  return teamView(campaign, vid, { ...deps, index, credit });
}

// ---------------------------------------------------------------- read API for the advertiser dashboard

/** Every team formed for a campaign, seen from the person who formed it. Empty for an unknown campaign. */
export async function teamsForCampaign(campaignId: string, deps: TeamDeps & { campaign?: Campaign } = {}): Promise<TeamView[]> {
  const campaign = deps.campaign ?? (await getCampaign(campaignId));
  if (!campaign) return [];
  const records = readTeams().filter((t) => t.campaignId === campaign.id);
  if (!records.length) return [];
  const { index, credit } = await resolveDeps(deps);
  const out: TeamView[] = [];
  for (const t of records) {
    const lead = t.roster[0];
    const waiting = t.roster.filter((id) => !t.joined.some((j) => j.person === id));
    out.push(await render(campaign, {
      kind: 'joined', record: t, size: t.size, trendReason: t.trendReason, members: t.roster,
      reason: `Formed by ${nameOf(index, lead)}; ${t.joined.length} of ${t.size} joined${waiting.length ? `, waiting on ${list(waiting.map((id) => nameOf(index, id)))}` : ''}.`,
    }, index, credit));
  }
  return out;
}

/**
 * USD promised to the teams formed for a campaign: each team holds its full payout (fixed amount per creator x
 * team size), the same number the join check uses. Per-1,000-views payouts depend on views, so 0. Bonuses are
 * platform-funded and not included.
 */
export async function allocatedUsd(campaignId: string, campaign?: Campaign): Promise<number> {
  const c = campaign ?? (await getCampaign(campaignId));
  if (!c) return 0;
  const used = promisedUsd(c, readTeams()) + viewsCostUsd(c);
  return typeof c.budget === 'number' ? Math.min(c.budget, Math.round(used * 100) / 100) : used;
}

/** How many creators joined teams for a campaign. */
export function joinedCount(campaignId: string): number {
  return readTeams().filter((t) => t.campaignId === campaignId).reduce((n, t) => n + t.joined.length, 0);
}
