// Creator home dashboard (GET /api/dashboard): one call for the signed-in creator's home page.
// Pulls together views delivered, expected and earned payouts (placeholder amounts; no money moves),
// credit score, intro requests, vouches, teams and a notification feed derived from those records.
import { isGrowthId, loadGrowth } from '../growth/store';
import { groupHref, growthAsCampaign } from '../teams/group-campaign';
import type {
  CreatorDashboard, DashboardCampaign, DashboardNotification, PersonLite,
} from '../api-client';
import { checkMember, getStore, StoreError } from '../store';
import { getPerson } from '../graph/people';
import { allRecords, getCreditScore } from '../credit';
import { introInbox, loadIntros } from '../intros';
import { rewardsSummary } from '../invites';
import { readTeams } from '../teams/store';
import { circleNotices } from '../circle';
import { teamsForCampaign } from '../teams';
import { getCampaign } from '../campaigns/store';
import { listGrowthByOwner } from '../growth/store';
import { getProfile } from '../personality';
import { trackedOf, trackedViewsByCampaign } from '../tracking';
import { groupEarnings } from '../campaigns/work';

const money = (n: number) => Math.round(n * 100) / 100;
/** Rate used for demo history with no campaign record (USD per 1,000 views). */
const DEMO_RATE_PER_1K = 2;
/** "demo-past-harbor-light-trailer" -> "Harbor light trailer" */
function titleFromId(id: string): string {
  const s = id.replace(/^demo-past-/, '').replace(/[-_]+/g, ' ').trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : id;
}

export async function creatorDashboard(viewerRaw: unknown, token: unknown, now = new Date()): Promise<CreatorDashboard> {
  if (typeof viewerRaw !== 'string' || !viewerRaw.trim()) throw new StoreError('Missing "viewer".');
  const m = checkMember(viewerRaw.trim().toLowerCase(), typeof token === 'string' ? token : null);
  if (!m) throw new StoreError('Upload your data first to get a dashboard.', 403);
  if (!m.isSeed && !m.tokenOk) throw new StoreError('That token does not match this member.', 403);
  const id = m.id;
  const idx = await getStore().getIndex();
  const nameOf = (pid: string) => getPerson(idx, pid)?.name ?? (pid.startsWith('adv:') ? 'A brand' : pid);
  const liteOf = (pid: string): PersonLite => {
    const p = getPerson(idx, pid);
    return p ? { id: p.id, name: p.name, company: p.company, position: p.position, isUploader: p.isUploader } : { id: pid, name: nameOf(pid), isUploader: false } as PersonLite;
  };

  // ---- campaigns: teams I am on, with my split; outcomes for views
  const { outcomes, ratings } = allRecords();
  const mine = outcomes.filter((o) => o.creator === id);
  const trackedByCampaign = trackedViewsByCampaign(id);
  const trackedVideos = trackedOf(id);
  const teamRecords = readTeams().filter((t) => t.roster.includes(id));
  const campaigns: DashboardCampaign[] = [];
  for (const t of teamRecords) {
    const c = await getCampaign(t.campaignId);
    if (!c) continue;
    let amountUsd: number | null = null;
    let bonusUsd = 0;
    try {
      const views = await teamsForCampaign(c.id, { campaign: c });
      const team = views.find((v) => v.teamId === t.id) ?? views.find((v) => v.members.some((x) => x.id === id));
      const split = team?.split.find((s) => s.person.id === id);
      if (split && split.amountUsd > 0) amountUsd = split.amountUsd;
      bonusUsd = team?.firstTimerBonus.find((b) => b.person.id === id)?.amountUsd ?? 0;
    } catch { /* keep going */ }
    const outcome = mine.filter((o) => o.campaignId === c.id).sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))[0];
    const tracked = trackedByCampaign.get(c.id);
    const joined = t.joined.some((j) => j.person === id);
    // Per-1,000-views payouts: the team earns rate x the views of everyone who joined (results the brand
    // recorded, else their live tracked views), split evenly between the members who joined. The brand pages
    // add up the same numbers, so both sides always match.
    // Per-platform rates and min/max come from campaigns/payout.ts, the same math as the brand pages.
    if (amountUsd === null && c.payoutModel !== 'fixed_per_creator' && (c.ratePer1k || c.platformRates?.length) && joined) {
      const members = t.joined.map((j) => j.person);
      const team = groupEarnings(c, members);
      if (team.usd > 0) amountUsd = money(team.usd / Math.max(1, members.length));
    }
    campaigns.push({
      campaignId: c.id, title: c.title, brand: c.brand, category: c.category,
      status: outcome?.completed ? 'completed' : joined ? 'in_progress' : 'invited',
      teamSize: t.size, joined, views: outcome?.views ?? tracked ?? null, ...(outcome?.views === undefined && tracked !== undefined ? { viewsSource: 'tracked' as const } : {}),
      payoutUsd: amountUsd, bonusUsd, payoutModel: c.payoutModel ?? (c.ratePer1k ? 'per_1k_views' : 'fixed_per_creator'),
      ...(c.deadline ? { deadline: c.deadline } : {}),
    });
  }
  // Past campaigns without a team record (solo campaigns, and the seed personas' demo history).
  const seen = new Set(campaigns.map((c) => c.campaignId));
  for (const o of mine) {
    if (seen.has(o.campaignId) || !o.completed) continue;
    seen.add(o.campaignId);
    const c = await getCampaign(o.campaignId);
    const rate = c?.ratePer1k ?? DEMO_RATE_PER_1K;
    const payout = c?.payoutModel === 'fixed_per_creator' && c.fixedPerCreator ? c.fixedPerCreator : o.views ? money((o.views / 1000) * rate) : null;
    campaigns.push({
      campaignId: o.campaignId,
      title: c?.title ?? titleFromId(o.campaignId),
      ...(c?.brand ? { brand: c.brand } : {}), ...(c?.category ? { category: c.category } : {}),
      status: 'completed', teamSize: 1, joined: true, views: o.views ?? null, payoutUsd: payout, bonusUsd: 0,
      payoutModel: c?.payoutModel ?? 'per_1k_views', ...(o.seed ? { demo: true } : {}),
    });
  }
  // Views across everything delivered.
  // Tracked videos count too, except campaigns whose views the brand already recorded.
  const recorded = new Set(mine.filter((o) => typeof o.views === 'number').map((o) => o.campaignId));
  const trackedViews = trackedVideos.filter((v) => !(v.campaignId && recorded.has(v.campaignId))).reduce((t, v) => t + (v.views ?? 0), 0);
  const viewsTotal = mine.reduce((t, o) => t + (o.views ?? 0), 0) + trackedViews;
  const likesTotal = mine.reduce((t, o) => t + (o.likes ?? 0), 0);
  const viewsByCampaign = mine.filter((o) => (o.views ?? 0) > 0).map((o) => ({ campaignId: o.campaignId, views: o.views!, at: o.recordedAt }))
    .sort((a, b) => a.at.localeCompare(b.at));

  const earnedCampaignUsd = campaigns.filter((c) => c.status === 'completed').reduce((t, c) => t + (c.payoutUsd ?? 0) + c.bonusUsd, 0);
  const expectedCampaignUsd = campaigns.filter((c) => c.status !== 'completed').reduce((t, c) => t + (c.payoutUsd ?? 0) + c.bonusUsd, 0);

  // ---- intros, rewards, credit, personality
  const inbox = await introInbox(id, token);
  let rewards = { earnedUsd: 0, pendingUsd: 0 };
  try { const r = await rewardsSummary(id, typeof token === 'string' ? token : null); rewards = { earnedUsd: r.earnedUsd, pendingUsd: r.pendingUsd }; } catch { /* none */ }
  const credit = getCreditScore(id, now.getTime());
  const { vouches, requests } = loadIntros();
  const vouchesAbout = vouches.filter((v) => v.about.id === id);
  const personality = getProfile(id);
  const growth = (() => { try { return listGrowthByOwner(id); } catch { return []; } })();

  // ---- notifications (newest first)
  const n: DashboardNotification[] = [];
  for (const r of inbox.toApprove) if (r.status === 'awaiting_introducer') {
    n.push({ id: `${r.id}:approve`, kind: 'intro_to_approve', at: r.createdAt, actionable: true, href: '/intros',
      text: `${r.requester.name} wants an intro to ${r.target.name}. You're the mutual connection.` });
  }
  for (const r of inbox.incoming) if (r.status === 'awaiting_target') {
    n.push({ id: `${r.id}:incoming`, kind: 'intro_incoming', at: r.approvedAt ?? r.updatedAt, actionable: true, href: '/intros',
      text: r.introducer ? `${r.requester.name} wants to meet you, introduced by ${r.introducer.name}${r.vouched ? ' (vouched)' : ''}.` : `${r.requester.name} wants to meet you.` });
  }
  for (const r of inbox.outgoing) {
    if (r.status === 'awaiting_target' && r.introducer && r.approvedAt) n.push({ id: `${r.id}:approved`, kind: 'intro_update', at: r.approvedAt, actionable: false, href: '/intros', text: `${r.introducer.name} approved your intro to ${r.target.name}${r.vouched ? ' and vouched for you' : ''}.` });
    if (r.status === 'accepted') n.push({ id: `${r.id}:accepted`, kind: 'intro_update', at: r.acceptedAt ?? r.updatedAt, actionable: false, href: '/intros', text: `${r.target.name} accepted your intro. Say hi!` });
    if (r.status === 'declined') n.push({ id: `${r.id}:declined`, kind: 'intro_update', at: r.declinedAt ?? r.updatedAt, actionable: false, href: '/intros', text: `Your intro to ${r.target.name} was declined${r.declinedBy ? ` by ${nameOf(r.declinedBy)}` : ''}.` });
  }
  for (const v of vouchesAbout) n.push({ id: `${v.id}:vouch`, kind: 'vouch', at: v.createdAt, actionable: false, href: '/credit', text: `${v.from.name} vouched for you${v.note ? `: "${v.note}"` : '.'}` });
  for (const rt of ratings.filter((x) => x.to === id && !('seed' in x && x.seed))) {
    n.push({ id: `${rt.id}:rating`, kind: 'rating', at: rt.createdAt, actionable: false, href: '/credit', text: 'You got a new review after a campaign. Reviews are anonymous.' });
  }
  for (const t of teamRecords) {
    const g = isGrowthId(t.campaignId) ? loadGrowth(t.campaignId)?.campaign : undefined;
    const c = g ? { title: growthAsCampaign(g).title, joined: t.joined.some((j) => j.person === id) } : campaigns.find((x) => x.campaignId === t.campaignId);
    if (!c) continue;
    if (!c.joined) n.push({ id: `${t.id}:invited`, kind: 'team_invite', at: t.createdAt, actionable: true, href: groupHref(t.campaignId), text: t.inviteOnly ? `${nameOf(t.roster[0])} invited you to their group for "${c.title}". Accept to take your spot.` : `${nameOf(t.roster[0])} picked you for a team on "${c.title}". Join to take your spot.` });
    if (t.roster[0] === id) for (const r of t.requests ?? []) n.push({ id: `${t.id}:${r.person}:request`, kind: 'team_invite', at: r.at, actionable: true, href: groupHref(t.campaignId), text: `${nameOf(r.person)} asked to join your growth campaign. Accept or decline.` });
    if (t.roster[0] === id) for (const d of t.declined ?? []) n.push({ id: `${t.id}:${d.person}:declined`, kind: 'team_update', at: d.at, actionable: false, href: groupHref(t.campaignId), text: `${nameOf(d.person)} declined your group invite for "${c.title}".` });
    for (const j of t.joined) if (j.person !== id) n.push({ id: `${t.id}:${j.person}`, kind: 'team_update', at: j.at, actionable: false, href: groupHref(t.campaignId), text: `${nameOf(j.person)} joined your team on "${c.title}".` });
  }
  // Answers to the viewer's own join requests (a declined asker is on no roster, so look at every team).
  for (const t of readTeams()) {
    const a = (t.answered ?? []).find((x) => x.person === id);
    const g = a && isGrowthId(t.campaignId) ? loadGrowth(t.campaignId)?.campaign : undefined;
    if (!a || !g) continue;
    const title = growthAsCampaign(g).title;
    n.push({ id: `${t.id}:${id}:answered`, kind: 'team_update', at: a.at, actionable: false, href: groupHref(t.campaignId), text: a.accepted ? `${nameOf(t.roster[0])} accepted your request to join "${title}". You are in.` : `${nameOf(t.roster[0])} declined your request to join "${title}".` });
  }
  for (const o of mine.filter((x) => !x.seed)) n.push({ id: `${o.id}:outcome`, kind: 'campaign_result', at: o.recordedAt, actionable: false, href: '/credit', text: `Results recorded for a campaign${o.views ? `: ${o.views.toLocaleString('en-US')} views` : ''}.` });
  try { n.push(...circleNotices(await getStore().getIndex(), id)); } catch { /* none */ }
  n.sort((a, b) => b.at.localeCompare(a.at));

  return {
    person: liteOf(id),
    stats: {
      viewsTotal, likesTotal, campaignsCompleted: mine.filter((o) => o.completed).length,
      activeCampaigns: campaigns.filter((c) => c.status === 'in_progress').length,
      introsMade: requests.filter((r) => r.introducer?.id === id && r.status === 'accepted').length,
      vouchesReceived: vouchesAbout.length,
      growthCampaigns: growth.length,
    },
    viewsByCampaign,
    earnings: {
      earnedUsd: money(earnedCampaignUsd + inbox.earned.earnedUsd + rewards.earnedUsd),
      expectedUsd: money(expectedCampaignUsd + inbox.earned.pendingUsd + rewards.pendingUsd),
      breakdown: {
        campaignsEarnedUsd: money(earnedCampaignUsd), campaignsExpectedUsd: money(expectedCampaignUsd),
        introsEarnedUsd: inbox.earned.earnedUsd, introsPendingUsd: inbox.earned.pendingUsd,
        referralsEarnedUsd: rewards.earnedUsd, referralsPendingUsd: rewards.pendingUsd,
      },
      final: false,
    },
    credit: { score: credit.score, band: credit.band, history: credit.history.slice(-12), topFactors: [...credit.factors].sort((a, b) => b.effect - a.effect).slice(0, 3) },
    intros: {
      waitingOnYou: inbox.toApprove.filter((r) => r.status === 'awaiting_introducer').length + inbox.incoming.filter((r) => r.status === 'awaiting_target').length,
      outgoingOpen: inbox.outgoing.filter((r) => r.status === 'awaiting_introducer' || r.status === 'awaiting_target').length,
      recent: [...inbox.toApprove, ...inbox.incoming, ...inbox.outgoing].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 5),
    },
    campaigns: campaigns.sort((a, b) => (a.status === 'completed' ? 1 : 0) - (b.status === 'completed' ? 1 : 0)),
    tracked: {
      count: trackedVideos.length, views: trackedVideos.reduce((t, v) => t + (v.views ?? 0), 0),
      verified: trackedVideos.filter((v) => v.verified).length,
      top: [...trackedVideos].sort((a, b) => (b.views ?? 0) - (a.views ?? 0)).slice(0, 6),
    },
    personality: personality ? { archetype: personality.archetype, secondary: personality.secondary, approximate: personality.approximate } : null,
    notifications: n.slice(0, 30),
    unread: n.filter((x) => x.actionable).length,
  };
}
