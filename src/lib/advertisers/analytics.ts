// Brand analytics (GET /api/advertisers/[id]/analytics): how each campaign is doing. Creators who joined (with
// team, credit score, personality type), their tracked videos for the campaign (live YouTube views), results the
// brand recorded, views over time and estimated spend. Read-only; no money moves.
import type {
  BrandAnalytics, BrandCampaignStats, BrandCreatorStats, Campaign, PersonLite, TrackedVideo,
} from '../api-client';
import type { PersonId } from '../types';
import { getStore } from '../store';
import { getPerson } from '../graph/people';
import { allRecords, creditScoresForSync } from '../credit';
import { readTeams } from '../teams/store';
import { effectivePayout } from '../teams/split';
import { allTracked } from '../tracking';
import { getProfile } from '../personality';
import { campaignSummaries, campaignsOf } from './campaigns';
import { groupEarnings } from '../campaigns/work';

const money = (n: number) => Math.round(n * 100) / 100;
const day = (iso: string) => iso.slice(0, 10);

/** Daily total views across videos: each video's latest snapshot per day, carried forward. */
export function viewsSeries(videos: Pick<TrackedVideo, 'id' | 'snapshots'>[]): { date: string; views: number }[] {
  const perVideo = new Map<string, Map<string, number>>();
  const days = new Set<string>();
  for (const v of videos) {
    const m = new Map<string, number>();
    for (const s of [...(v.snapshots ?? [])].sort((a, b) => a.at.localeCompare(b.at))) {
      if (typeof s.views !== 'number') continue;
      m.set(day(s.at), s.views);
      days.add(day(s.at));
    }
    perVideo.set(v.id, m);
  }
  const sorted = [...days].sort();
  const last = new Map<string, number>();
  return sorted.map((d) => {
    let total = 0;
    for (const [id, m] of perVideo) {
      if (m.has(d)) last.set(id, m.get(d)!);
      total += last.get(id) ?? 0;
    }
    return { date: d, views: total };
  });
}

export async function brandAnalytics(advertiserId: string): Promise<BrandAnalytics> {
  const idx = await getStore().getIndex();
  const lite = (id: PersonId): PersonLite => {
    const p = getPerson(idx, id);
    return p ? { id: p.id, name: p.name, company: p.company, position: p.position, isUploader: p.isUploader } : { id, name: id, isUploader: false } as PersonLite;
  };
  const campaigns: Campaign[] = await campaignsOf(advertiserId);
  const summaries = new Map((await campaignSummaries(advertiserId)).map((s) => [s.campaign.id, s]));
  const teams = readTeams();
  const { outcomes } = allRecords();
  const tracked = allTracked();
  const creatorIds = new Set<PersonId>();
  for (const t of teams) if (campaigns.some((c) => c.id === t.campaignId)) for (const j of t.joined) creatorIds.add(j.person);
  const scores = creditScoresForSync([...creatorIds]);

  const byCreator = new Map<PersonId, BrandCreatorStats>();
  const out: BrandCampaignStats[] = [];
  for (const c of campaigns) {
    const myTeams = teams.filter((t) => t.campaignId === c.id);
    const joined = [...new Set(myTeams.flatMap((t) => t.joined.map((j) => j.person)))];
    const videos = tracked.filter((v) => v.campaignId === c.id && joined.includes(v.personId))
      .map(({ personId, ...v }) => ({ ...v, creator: lite(personId) }));
    const recorded = outcomes.filter((o) => o.campaignId === c.id);
    const recordedBy = new Map(recorded.map((o) => [o.creator, o]));
    // Views: what the brand recorded, else the creator's live tracked views.
    let views = 0, likes = 0, comments = 0;
    for (const pid of joined) {
      const o = recordedBy.get(pid);
      const mine = videos.filter((v) => v.creator.id === pid);
      const tv = mine.reduce((t, v) => t + (v.views ?? 0), 0);
      views += typeof o?.views === 'number' ? o.views : tv;
      likes += typeof o?.likes === 'number' ? o.likes : mine.reduce((t, v) => t + (v.likes ?? 0), 0);
      comments += typeof o?.comments === 'number' ? o.comments : mine.reduce((t, v) => t + (v.comments ?? 0), 0);
    }
    const payout = effectivePayout(c);
    const summary = summaries.get(c.id);
    const estimatedSpendUsd = payout.kind === 'per_1k_views'
      ? money(Math.min(c.budget ?? Infinity, groupEarnings(c, joined).usd))
      : money(summary?.allocatedUsd ?? 0);
    const stats: BrandCampaignStats = {
      campaign: c,
      status: c.deadline && Date.parse(c.deadline) <= Date.now() ? 'ended' : (c.status ?? 'active'),
      teams: myTeams.length,
      creators: joined.map((pid) => ({
        person: lite(pid), creditScore: scores.get(pid) ?? 600,
        archetype: getProfile(pid)?.archetype ?? null,
        videos: videos.filter((v) => v.creator.id === pid).length,
        views: typeof recordedBy.get(pid)?.views === 'number' ? recordedBy.get(pid)!.views! : videos.filter((v) => v.creator.id === pid).reduce((t, v) => t + (v.views ?? 0), 0),
        completed: !!recordedBy.get(pid)?.completed,
      })),
      videos: videos.sort((a, b) => (b.views ?? 0) - (a.views ?? 0)),
      views, likes, comments,
      engagementRate: views > 0 ? Math.round(((likes + comments) / views) * 10000) / 10000 : null,
      viewsSeries: viewsSeries(videos),
      budgetUsd: c.budget ?? null,
      allocatedUsd: summary?.allocatedUsd ?? 0,
      remainingUsd: summary?.remainingUsd ?? null,
      estimatedSpendUsd,
      costPer1kViews: views > 0 && estimatedSpendUsd > 0 ? money(estimatedSpendUsd / (views / 1000)) : null,
    };
    out.push(stats);
    for (const cr of stats.creators) {
      const prev = byCreator.get(cr.person.id) ?? { person: cr.person, creditScore: cr.creditScore, archetype: cr.archetype, campaigns: 0, videos: 0, views: 0 };
      prev.campaigns += 1; prev.videos += cr.videos; prev.views += cr.views;
      byCreator.set(cr.person.id, prev);
    }
  }
  const allVideos = out.flatMap((s) => s.videos);
  const totals = {
    campaigns: out.length,
    activeCampaigns: out.filter((s) => s.status === 'active').length,
    creators: byCreator.size,
    videos: allVideos.length,
    views: out.reduce((t, s) => t + s.views, 0),
    likes: out.reduce((t, s) => t + s.likes, 0),
    comments: out.reduce((t, s) => t + s.comments, 0),
    budgetUsd: money(out.reduce((t, s) => t + (s.budgetUsd ?? 0), 0)),
    estimatedSpendUsd: money(out.reduce((t, s) => t + s.estimatedSpendUsd, 0)),
  };
  return {
    advertiserId, totals,
    viewsSeries: viewsSeries(allVideos),
    campaigns: out,
    creators: [...byCreator.values()].sort((a, b) => b.views - a.views),
    topVideos: [...allVideos].sort((a, b) => (b.views ?? 0) - (a.views ?? 0)).slice(0, 10),
    final: false,
  };
}
