// Campaign groups: a creator invites up to 3 people to make a campaign together (4 spots with the leader).
// A group IS a team record (store.ts) marked inviteOnly, so joining, ideas, splits and the dashboard all use it:
// roster[0] is the leader (joined), invited people sit in the roster until they accept (joinTeam) or decline.
// GET  /api/campaigns/[id]/group?viewer          -> groupView
// POST /api/campaigns/[id]/group/invite|respond|remove
// GET  /api/campaigns/[id]/group/suggest?viewer  -> groupSuggestions ("Find match")
// NO MONEY MOVES: a spot only holds a promised payout on paper, like any team.
import { reliabilityLevel } from '../api-client';
import type { Campaign, CampaignGroup, GroupCompatibility, GroupMember, GroupSuggestion, PersonLite } from '../api-client';
import { videoRoleBonus } from '../personality/roles';
import type { GraphIndex } from '../graph';
import { resolveId } from '../graph/traverse';
import { callName, categoryDef, nicheCompat } from '../growth/match';
import { allProfiles, compatibility, fitBetween } from '../personality';
import { checkMember, getStore } from '../store';
import type { Person, PersonId } from '../types';
import { creditSource, safeScores } from './credit';
import { castRoles, joinTeam, TeamError } from './index';
import { campaignCategory, pairCompat, teamCandidates } from './select';
import { effectivePayout, promisedUsd, teamPayoutUsd } from './split';
import { MAX_TEAMS, newTeamId, readTeams, withTeamsLock, writeTeams, type TeamRecord } from './store';

export const GROUP_MAX = 4;

const lite = (index: GraphIndex, id: PersonId): PersonLite => {
  const p = index.people.get(id);
  return p ? { id: p.id, name: p.name, company: p.company, position: p.position, isUploader: p.isUploader } : { id, name: id, isUploader: false } as PersonLite;
};

function personOf(index: GraphIndex, raw: unknown, what = 'person'): Person {
  const id = resolveId(index, raw);
  const p = id ? index.people.get(id) : undefined;
  if (!p) throw new TeamError(`That ${what} is not in the web.`, 404);
  return p;
}

/** The acting member: uploaders only; real members prove it with their token, seed personas may act without one (demo). */
function actor(index: GraphIndex, viewerRaw: unknown, token: unknown): PersonId {
  const viewer = personOf(index, viewerRaw);
  const member = checkMember(viewer.id, typeof token === 'string' ? token : null);
  if (!member) throw new TeamError('Only members who have added their web can use groups.', 403);
  if (!member.isSeed && !member.tokenOk) throw new TeamError('That token does not match this member.', 403);
  return member.id;
}

function checkOpen(campaign: Campaign, now: Date): void {
  if (campaign.status && campaign.status !== 'active') throw new TeamError('This campaign is not taking new creators.', 409);
  const deadline = campaign.deadline ? Date.parse(campaign.deadline) : NaN;
  if (Number.isFinite(deadline) && deadline <= now.getTime()) throw new TeamError('This campaign\'s deadline has passed, so it is not taking new creators.', 409);
}

/** A join request's id: the group and the person asking. */
export const requestId = (teamId: string, person: PersonId) => `${teamId}:${person}`;

const joinedOn = (t: TeamRecord, id: PersonId) => t.joined.some((j) => j.person === id);

/**
 * How well a set of people fits one campaign together, 0-100: personality (30%), on-camera parts (20%),
 * niche match with the campaign (25%), how well they know each other (15%), credit (10%).
 */
export function groupCompatibility(campaign: Campaign, index: GraphIndex, ids: PersonId[], credit: Map<PersonId, number>): GroupCompatibility {
  const profiles = (() => { try { return allProfiles(); } catch { return new Map(); } })();
  const names = ids.map((id) => lite(index, id).name.split(/\s+/)[0]);
  const clamp = (x: number) => Math.max(0, Math.min(100, Math.round(x)));
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const pairs: Array<[number, number]> = [];
  for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++) pairs.push([a, b]);
  const solo = ids.length < 2;

  const bf = ids.map((id) => profiles.get(id)?.bigFive);
  const known = bf.filter((x): x is NonNullable<typeof x> => !!x);
  const fits = pairs.filter(([a, b]) => bf[a] && bf[b]).map(([a, b]) => ({ a, b, fit: compatibility([bf[a]!, bf[b]!]) }));
  const missing = ids.length - known.length;
  const best = [...fits].sort((x, y) => y.fit - x.fit)[0];
  const personality = {
    key: 'personality' as const, label: 'Personality', score: fits.length ? clamp(avg(fits.map((f) => f.fit)) * 100) : 50,
    note: solo ? 'Add people to see how your personalities fit.'
      : !fits.length ? 'Not enough personality tests taken yet to compare.'
      : `${names[best.a]} and ${names[best.b]} fit best${missing ? `; ${missing} ${missing === 1 ? 'person has' : 'people have'} not taken the test` : ''}.`,
  };

  const roleNames = ids.length > 1 ? castRoles(ids, ids.map((id) => lite(index, id).name)).map((r) => r.label.toLowerCase()) : [];
  const roles = {
    key: 'roles' as const, label: 'On-camera parts', score: known.length >= 2 ? clamp(55 + videoRoleBonus(known) * 220) : 50,
    note: solo ? 'On your own you play every part.' : known.length >= 2 ? `Parts that play off each other: ${roleNames.join(', ')}.` : 'Parts are a first guess until more people take the personality test.',
  };

  const category = campaignCategory(index, ids[0], campaign);
  const nf = ids.map((id) => { const p = index.people.get(id); return p ? nicheCompat(index, p, category).fit : 0; });
  const inNiche = nf.filter((x) => x >= 0.8).length;
  const niche = {
    key: 'niche' as const, label: 'Niche match', score: clamp(avg(nf) * 100),
    note: `${inNiche} of ${ids.length} make ${categoryDef(category).label.toLowerCase()} content or work in that field.`,
  };

  const cache = new Map<PersonId, Set<PersonId>>();
  const ties = pairs.map(([a, b]) => pairCompat(index, ids[a], ids[b], '' as PersonId, cache));
  const direct = ties.filter((t) => t === 1).length;
  const reach = {
    key: 'reach' as const, label: 'Know each other', score: solo ? 50 : clamp(avg(ties.map((t) => (t === 1 ? 100 : t >= 0.9 ? 70 : 35)))),
    note: solo ? 'Just you so far.' : `${direct} of ${pairs.length} ${pairs.length === 1 ? 'pair is' : 'pairs are'} directly connected.`,
  };

  const scores = ids.map((id) => credit.get(id) ?? 600);
  const mean = Math.round(avg(scores));
  const min = typeof campaign.minCreditScore === 'number' ? campaign.minCreditScore : null;
  const creditPart = {
    key: 'credit' as const, label: 'Credit', score: clamp(((mean - 450) / 350) * 100),
    note: min !== null ? `Average credit score ${mean}; the campaign asks for ${min}.` : `Average credit score ${mean}.`,
  };

  const parts = [personality, roles, niche, reach, creditPart];
  const weights = { personality: 0.3, roles: 0.2, niche: 0.25, reach: 0.15, credit: 0.1 };
  const score = clamp(parts.reduce((s2, p) => s2 + p.score * weights[p.key], 0));
  const label: GroupCompatibility['label'] = solo ? 'Early' : score >= 75 ? 'Great fit' : score >= 60 ? 'Good fit' : 'Mixed';
  const ranked = [...parts].sort((a, b) => b.score - a.score);
  const summary = solo ? 'Invite people to see how well your group fits this campaign.'
    : `${label === 'Mixed' ? 'A mixed fit' : `A ${label.toLowerCase()}`} for this campaign: strongest on ${ranked[0].label.toLowerCase()}, weakest on ${ranked[ranked.length - 1].label.toLowerCase()}.`;
  return { score, label, parts, summary };
}

/** The viewer's group for a campaign (the team they joined) and the invites waiting for them. */
export async function groupView(campaign: Campaign, viewerRaw: unknown, deps: { index?: GraphIndex } = {}): Promise<CampaignGroup> {
  const index = deps.index ?? (await getStore().getIndex());
  const vid = personOf(index, viewerRaw).id;
  const mine = readTeams().filter((t) => t.campaignId === campaign.id);
  const team = mine.find((t) => joinedOn(t, vid));
  const invitesForMe = team ? [] : mine
    .filter((t) => t.roster.includes(vid) && !joinedOn(t, vid) && t.roster[0] !== vid)
    .map((t) => ({ groupId: t.id, from: lite(index, t.roster[0]), campaignId: campaign.id, invitedAt: t.invited?.find((x) => x.person === vid)?.at ?? t.createdAt }))
    .sort((a, b) => b.invitedAt.localeCompare(a.invitedAt));
  const asked = mine.map((t) => ({ t, r: (t.requests ?? []).find((x) => x.person === vid) })).find((x) => x.r);
  const myRequest = asked ? { id: requestId(asked.t.id, vid), at: asked.r!.at } : undefined;
  if (!team) return { campaignId: campaign.id, groupId: null, leaderId: null, maxSize: GROUP_MAX, members: [], invitesForMe, requests: [], ...(myRequest ? { myRequest, myRequestAt: myRequest.at } : {}) };

  const leader = team.roster[0];
  const profiles = (() => { try { return allProfiles(); } catch { return new Map(); } })();
  const roles = team.roster.length > 1 ? castRoles(team.roster, team.roster.map((id) => lite(index, id).name)) : [];
  const credit = await safeScores(await creditSource(), team.roster);
  const members: GroupMember[] = team.roster.map((id, i) => {
    const fit = id === vid ? null : fitBetween(profiles.get(vid), profiles.get(id));
    const invitedAt = team.invited?.find((x) => x.person === id)?.at;
    return {
      person: lite(index, id),
      level: reliabilityLevel(credit.get(id) ?? 600), creditScore: credit.get(id) ?? 600,
      status: id === leader ? 'leader' as const : joinedOn(team, id) ? 'joined' as const : 'invited' as const,
      ...(invitedAt ? { invitedAt } : {}),
      ...(roles[i] ? { videoRole: roles[i] } : {}),
      ...(fit ? { fit: { score: Math.round(fit.score * 100), reason: fit.reason } } : {}),
    };
  });
  const joinedIds = team.roster.filter((id) => joinedOn(team, id));
  const compat = groupCompatibility(campaign, index, joinedIds, credit);
  for (const m of members) if (m.status === 'invited') m.compatibilityIfAdded = groupCompatibility(campaign, index, [...joinedIds, m.person.id], credit).score;
  const order = { leader: 0, joined: 1, invited: 2 } as const;
  members.sort((a, b) => order[a.status] - order[b.status]);
  let requests: CampaignGroup['requests'] = [];
  if (leader === vid && team.requests?.length) {
    const asking = await safeScores(await creditSource(), team.requests.map((r) => r.person));
    requests = team.requests.map((r) => {
      const fit = fitBetween(profiles.get(vid), profiles.get(r.person));
      return {
        id: requestId(team.id, r.person), person: lite(index, r.person), at: r.at, ...(r.note ? { note: r.note } : {}),
        level: reliabilityLevel(asking.get(r.person) ?? 600),
        ...(fit ? { fit: { score: Math.round(fit.score * 100), reason: fit.reason } } : {}),
      };
    });
  }
  return { campaignId: campaign.id, groupId: team.id, leaderId: leader, maxSize: GROUP_MAX, members, invitesForMe, compatibility: compat, requests, ...(requests.length ? { joinRequests: requests } : {}) };
}

/** The leader invites someone. Forms the group (the viewer joins the campaign as its leader) when there is none. */
export async function inviteToGroup(campaign: Campaign, viewerRaw: unknown, token: unknown, inviteeRaw: unknown, deps: { index?: GraphIndex; now?: Date } = {}): Promise<CampaignGroup> {
  const index = deps.index ?? (await getStore().getIndex());
  const vid = actor(index, viewerRaw, token);
  const invitee = personOf(index, inviteeRaw, 'invited person');
  if (invitee.id === vid) throw new TeamError('You cannot invite yourself.', 409);
  if (!invitee.isUploader) throw new TeamError(`${callName(invitee)} has not joined yet, so they cannot be invited to a group.`, 409);
  const now = deps.now ?? new Date();
  checkOpen(campaign, now);
  if (typeof campaign.minCreditScore === 'number') {
    const scores = await safeScores(await creditSource(), [vid, invitee.id]);
    if ((scores.get(vid) ?? 600) < campaign.minCreditScore) throw new TeamError(`This campaign needs a credit score of at least ${campaign.minCreditScore}.`, 403);
    if ((scores.get(invitee.id) ?? 600) < campaign.minCreditScore) throw new TeamError(`${callName(invitee)} is below this campaign's minimum credit score of ${campaign.minCreditScore}.`, 409);
  }
  const at = now.toISOString();
  await withTeamsLock(() => {
    const teams = readTeams();
    const mine = teams.filter((t) => t.campaignId === campaign.id);
    if (mine.some((t) => joinedOn(t, invitee.id))) throw new TeamError(`${callName(invitee)} is already in a group for this campaign.`, 409);
    let team = mine.find((t) => joinedOn(t, vid));
    if (team && team.roster[0] !== vid) throw new TeamError('Only the group leader can invite people.', 403);
    if (team?.roster.includes(invitee.id)) throw new TeamError(`${callName(invitee)} is already invited.`, 409);
    if (team && team.roster.length >= GROUP_MAX) throw new TeamError(`The group is full: ${GROUP_MAX} spots counting pending invites.`, 409);
    // Each spot holds its promised payout on fixed-payout campaigns: check the budget for the new spots.
    const newSpots = team ? 1 : 2;
    const fixed = effectivePayout(campaign).kind === 'fixed_per_creator';
    if (fixed && typeof campaign.budget === 'number' && promisedUsd(campaign, teams) + teamPayoutUsd(campaign, newSpots) > campaign.budget + 1e-9) {
      throw new TeamError('This campaign\'s budget is fully promised to other creators.', 409);
    }
    if (!team) {
      if (teams.length >= MAX_TEAMS) throw new TeamError('Too many teams for now. Try again later.', 429);
      team = { id: newTeamId(), campaignId: campaign.id, size: 1, roster: [vid], joined: [{ person: vid, at }], createdAt: at, mode: 'team', inviteOnly: true };
      teams.push(team);
      // Leading a group means leaving any pending spot on someone else's team.
      for (const t of mine) t.roster = t.roster.filter((id) => id !== vid || joinedOn(t, id));
    }
    // Suggested picks who never joined give way to real invites.
    if (!team.inviteOnly) { team.roster = team.roster.filter((id) => joinedOn(team!, id)); team.inviteOnly = true; }
    team.roster.push(invitee.id);
    team.size = team.roster.length;
    team.mode = 'team';
    team.invited = [...(team.invited ?? []).filter((x) => x.person !== invitee.id), { person: invitee.id, at }];
    team.declined = (team.declined ?? []).filter((x) => x.person !== invitee.id);
    writeTeams(teams.filter((t) => t.roster.length > 0));
  });
  return groupView(campaign, vid, { index });
}

/** The invited person accepts (joins the group; their other invites for this campaign drop) or declines. */
export async function respondToGroup(campaign: Campaign, viewerRaw: unknown, token: unknown, groupId: unknown, accept: boolean, deps: { index?: GraphIndex; now?: Date } = {}): Promise<CampaignGroup> {
  const index = deps.index ?? (await getStore().getIndex());
  const vid = actor(index, viewerRaw, token);
  if (typeof groupId !== 'string') throw new TeamError('Missing "groupId".', 400);
  const now = deps.now ?? new Date();
  const invite = readTeams().find((t) => t.id === groupId && t.campaignId === campaign.id);
  if (!invite || !invite.roster.includes(vid) || joinedOn(invite, vid)) throw new TeamError('That invite is no longer open.', 404);
  if (accept) {
    // joinTeam re-checks the campaign, the credit minimum and the spot under the lock, then clears other invites.
    await joinTeam(campaign, vid, token, { index, teamId: groupId, now });
  } else {
    await withTeamsLock(() => {
      const teams = readTeams();
      const t = teams.find((x) => x.id === groupId);
      if (!t || joinedOn(t, vid)) return;
      t.roster = t.roster.filter((id) => id !== vid);
      t.invited = (t.invited ?? []).filter((x) => x.person !== vid);
      t.declined = [...(t.declined ?? []).filter((x) => x.person !== vid), { person: vid, at: now.toISOString() }];
      t.size = Math.max(1, t.roster.length);
      writeTeams(teams.filter((x) => x.roster.length > 0));
    });
  }
  return groupView(campaign, vid, { index });
}

/** The leader cancels an invite or removes a member; a member leaves. When the leader leaves, the next joined member leads. */
export async function removeFromGroup(campaign: Campaign, viewerRaw: unknown, token: unknown, personRaw: unknown, deps: { index?: GraphIndex } = {}): Promise<CampaignGroup> {
  const index = deps.index ?? (await getStore().getIndex());
  const vid = actor(index, viewerRaw, token);
  const target = personOf(index, personRaw).id;
  await withTeamsLock(() => {
    const teams = readTeams();
    const t = teams.find((x) => x.campaignId === campaign.id && joinedOn(x, vid));
    if (!t) throw new TeamError('You are not in a group for this campaign.', 404);
    if (!t.roster.includes(target)) throw new TeamError('That person is not in your group.', 404);
    if (target !== vid && t.roster[0] !== vid) throw new TeamError('Only the group leader can remove people.', 403);
    t.roster = t.roster.filter((id) => id !== target);
    t.joined = t.joined.filter((j) => j.person !== target);
    t.invited = (t.invited ?? []).filter((x) => x.person !== target);
    // The leader left: the longest-joined member leads; pending invites stay.
    if (t.joined.length) {
      const lead = [...t.joined].sort((a, b) => a.at.localeCompare(b.at))[0].person;
      t.roster = [lead, ...t.roster.filter((id) => id !== lead)];
    } else t.roster = [];
    t.size = Math.max(1, t.roster.length);
    writeTeams(teams.filter((x) => x.roster.length > 0));
  });
  return groupView(campaign, vid, { index });
}

/**
 * Asking to join a growth campaign's group (they are open to browse on Discover, but joining needs the owner's yes).
 * 'ask' / 'cancel' come from the person asking; 'accept' / 'decline' from the group's leader, about `personRaw`.
 * The owner's group is formed on the first ask if they have none yet.
 */
export async function groupRequest(
  campaign: Campaign, viewerRaw: unknown, token: unknown, action: unknown, personRaw: unknown, deps: { index?: GraphIndex; now?: Date; note?: unknown } = {},
): Promise<CampaignGroup> {
  const index = deps.index ?? (await getStore().getIndex());
  const vid = actor(index, viewerRaw, token);
  const owner = campaign.createdBy;
  if (!owner || !index.people.get(owner)) throw new TeamError('This campaign does not take join requests.', 409);
  const at = (deps.now ?? new Date()).toISOString();
  if (action !== 'ask' && action !== 'cancel' && action !== 'accept' && action !== 'decline') throw new TeamError('"action" must be ask, cancel, accept or decline.', 400);
  // `personRaw` is the person asking, or a request id ("team-..:li:...").
  const who = typeof personRaw === 'string' && /^team-[a-f0-9]+:/.test(personRaw) ? personRaw.replace(/^team-[a-f0-9]+:/, '') : personRaw;
  const about = action === 'accept' || action === 'decline' ? personOf(index, who).id : vid;
  const note = typeof deps.note === 'string' ? deps.note.replace(/\s+/g, ' ').trim().slice(0, 280) : '';
  await withTeamsLock(() => {
    const teams = readTeams();
    const mine = teams.filter((t) => t.campaignId === campaign.id);
    if (action === 'ask') {
      if (vid === owner) throw new TeamError('This is your own campaign.', 409);
      if (mine.some((t) => joinedOn(t, vid))) throw new TeamError('You are already in a group for this campaign.', 409);
      let team = mine.find((t) => t.roster[0] === owner && joinedOn(t, owner));
      if (team?.roster.includes(vid)) throw new TeamError('You are already invited. Accept the invite to join.', 409);
      if (team && team.roster.length >= GROUP_MAX) throw new TeamError('That group is full.', 409);
      if (!team) {
        if (teams.length >= MAX_TEAMS) throw new TeamError('Too many teams for now. Try again later.', 429);
        team = { id: newTeamId(), campaignId: campaign.id, size: 1, roster: [owner], joined: [{ person: owner, at }], createdAt: at, mode: 'team', inviteOnly: true };
        teams.push(team);
      }
      if ((team.requests ?? []).some((r) => r.person === vid)) throw new TeamError('You already asked to join. The host has not answered yet.', 409);
      if ((team.requests ?? []).length >= 20) throw new TeamError('That group has too many requests waiting. Try again later.', 429);
      team.requests = [...(team.requests ?? []), { person: vid, at, ...(note ? { note } : {}) }];
    } else if (action === 'cancel') {
      for (const t of mine) t.requests = (t.requests ?? []).filter((r) => r.person !== vid);
    } else {
      const team = mine.find((t) => t.roster[0] === vid && joinedOn(t, vid));
      if (!team) throw new TeamError('Only the group leader can answer join requests.', 403);
      if (!(team.requests ?? []).some((r) => r.person === about)) throw new TeamError('That request is no longer open.', 404);
      if (action === 'accept') {
        if (mine.some((t) => joinedOn(t, about))) throw new TeamError(`${callName(lite(index, about))} already joined a group for this campaign.`, 409);
        if (team.roster.length >= GROUP_MAX) throw new TeamError(`The group is full: ${GROUP_MAX} spots counting pending invites.`, 409);
        team.roster.push(about);
        team.joined.push({ person: about, at });
        team.size = team.roster.length;
        // Joining one group ends their other requests and invites on this campaign.
        for (const t of mine) {
          t.requests = (t.requests ?? []).filter((r) => r.person !== about);
          if (t !== team) { t.roster = t.roster.filter((id) => id !== about); t.invited = (t.invited ?? []).filter((x) => x.person !== about); t.size = Math.max(1, t.roster.length); }
        }
      } else {
        team.requests = (team.requests ?? []).filter((r) => r.person !== about);
      }
      team.answered = [...(team.answered ?? []).filter((x) => x.person !== about), { person: about, at, accepted: action === 'accept' }];
    }
    writeTeams(teams.filter((t) => t.roster.length > 0));
  });
  return groupView(campaign, vid, { index });
}

/**
 * "Find match": the best people to invite, from those the viewer knows or reaches through one friend.
 * Rank = niche and reach score x personality fit of the whole group with them in it (complementary on-camera
 * parts included) x how well they already know the group. Never people already in or invited.
 */
export async function groupSuggestions(campaign: Campaign, viewerRaw: unknown, limit = 6, deps: { index?: GraphIndex; prefer?: PersonId[] } = {}): Promise<{ suggestions: GroupSuggestion[] }> {
  const prefer = new Set(deps.prefer ?? []);
  const index = deps.index ?? (await getStore().getIndex());
  const vid = personOf(index, viewerRaw).id;
  const mine = readTeams().filter((t) => t.campaignId === campaign.id);
  const team = mine.find((t) => joinedOn(t, vid));
  const group = team ? team.roster : [vid];
  const exclude = new Set<PersonId>([...group, ...mine.flatMap((t) => t.joined.map((j) => j.person))]);
  const pool = teamCandidates(index, vid, campaignCategory(index, vid, campaign), exclude).filter((p) => p.person.isUploader);
  const scores = await safeScores(await creditSource(), pool.map((p) => p.person.id));
  const profiles = (() => { try { return allProfiles(); } catch { return new Map(); } })();
  const groupBf = group.map((id) => profiles.get(id)?.bigFive).filter((x): x is NonNullable<typeof x> => !!x);
  const cache = new Map<PersonId, Set<PersonId>>();
  const top = Math.max(...pool.map((p) => p.score), 1e-9);
  const out = pool
    .filter((p) => typeof campaign.minCreditScore !== 'number' || (scores.get(p.person.id) ?? 600) >= campaign.minCreditScore)
    .map((p) => {
      const id = p.person.id;
      const bf = profiles.get(id)?.bigFive;
      const fit = bf && groupBf.length === group.length ? compatibility([...groupBf, bf]) : null;
      const others = group.filter((g) => g !== vid);
      const know = others.length ? others.reduce((s, g) => s + pairCompat(index, id, g, vid, cache), 0) / others.length : 1;
      // 45% personality and on-camera parts, 35% niche and audience match, 20% how warmly they are reached.
      // People already matched in this growth campaign come first.
      const score = Math.min(1, 0.45 * (fit ?? 0.5) + 0.35 * (p.score / top) * know + 0.2 * (p.hop === 1 ? 1 : 0.6) + (prefer.has(id) ? 0.15 : 0));
      const role = castRoles([...group, id], [...group, id].map((g) => lite(index, g).name)).at(-1);
      const pair = fitBetween(profiles.get(vid), profiles.get(id));
      const reason = pair?.reason ?? (p.reasons[0] ? `${callName(p.person)}: ${p.reasons[0]}` : `${callName(p.person)} makes content in this niche.`);
      return {
        person: lite(index, id), score: Math.round(score * 100), reason,
        ...(p.prefHits ? { prefHits: p.prefHits } : {}),
        ...(role ? { videoRole: role } : {}),
        ...(scores.has(id) ? { creditScore: scores.get(id)!, level: reliabilityLevel(scores.get(id)!) } : {}),
        reach: p.hop === 1 ? 'Direct contact' : `Through ${callName(p.mutual!)}`,
      };
    })
    .sort((a, b) => b.score - a.score || a.person.id.localeCompare(b.person.id))
    .slice(0, Math.max(1, Math.min(12, Math.floor(limit) || 6)));
  return { suggestions: out };
}
