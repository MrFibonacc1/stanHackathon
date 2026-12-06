// Weft credit score: pure, explainable scoring. No I/O. Spec: docs/plan/advertisers-and-teams.md section 6.
//
// Everyone starts at a neutral 600. Each factor adds or takes away points from that start, and the
// returned factors always sum exactly to (score - 600): every factor is rounded first, then summed.
//
// Creators                                     range        how
//   campaigns completed                        0..+80       80 * (1 - e^(-n/4)), n = completed campaigns
//                                                           (each counts 0.5..1 by recency): diminishing returns
//   performance (views vs niche typical)       -45..+45     mean of clamp(log2(views / typical), -2, 2), recency
//                                                           weighted, shrunk toward 0 by W / (W + 2)
//   reliability (delivered, on time)           -100..+35    1 = delivered on time, 0.5 = late, 0 = not delivered;
//                                                           recency-weighted mean with a 0.8 prior worth 2 campaigns
//   ratings from people who worked together    -83..+50     mean stars with a 3.5 prior worth 3 ratings; one rating
//                                                           weighs at most 1 and one rater at most 1.5 in total
//   network (invites that joined, intros)      0..+25
//   tenure (light)                             0..+15       only once there is campaign or rating history
// Advertisers: campaigns completed (0..+80), creators' ratings (-83..+50), payments (neutral 0 until payouts
// exist), tenure (0..+15).
// The ranges sum to at most +250 and at least -228, so the score always stays inside 300..850.
//
// Bands: no campaign or rating history and under 620 -> New; under 650 -> Building; under 700 -> Good;
// under 750 -> Great; 750 and up -> Excellent.
import type { CampaignOutcome, CreditBand, CreditFactor, CreditScore, Rating } from '../api-client';

export const CREDIT = {
  neutral: 600,
  min: 300,
  max: 850,
  halfLifeDays: 180,
  campaigns: { max: 80, scale: 4 },
  performance: { max: 45, prior: 2, clampLog2: 2 },
  reliability: { prior: 0.8, priorWeight: 2, scale: 175, min: -100, max: 35 },
  ratings: { prior: 3.5, priorWeight: 3, perPoint: 100 / 3, maxRaterWeight: 1.5 },
  network: { joinedMax: 15, introsMax: 10, scale: 3 },
  /** Vouches from direct connections: diminishing returns, capped. */
  vouches: { max: 30, scale: 3 },
  /** Leaving a review after a completed campaign: a small thank-you, capped. */
  feedback: { per: 3, max: 15 },
  tenure: { max: 15, fullDays: 365 },
  bands: { newBelow: 620, building: 650, good: 700, great: 750 },
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;

/** An outcome as stored: the public record plus what scoring needs, snapshotted when it was recorded. */
export interface OutcomeRecord extends CampaignOutcome {
  /** The campaign's advertiser when it had one (brand campaigns). */
  advertiserId?: string;
  /** Typical views for the campaign's niche when recorded (viral tracker median or the built-in table). */
  typicalViews?: number;
  category?: string;
  /** Demo history for seed personas: never a real record. */
  seed?: true;
}
export interface RatingRecord extends Rating { seed?: true }
export interface NetworkCounts { joined: number; intros: number }

export interface ScoreInput {
  subject: string;
  kind: 'creator' | 'advertiser';
  outcomes: OutcomeRecord[];    // every outcome (filtered by subject here)
  ratings: RatingRecord[];      // every rating (filtered by subject here)
  network?: NetworkCounts;
  /**
   * Campaigns the subject accepted by joining a team (creators). Each counts as an accepted campaign for
   * reliability, like teams' hasCampaignHistory; one without an outcome yet is in progress and moves nothing.
   */
  accepted?: { campaignId: string; at: string }[];
  /** Earliest known activity (ISO), for tenure. */
  since?: string;
  /** Dates of vouches received from direct connections (creators). */
  vouches?: string[];
}

export const recencyWeight = (at: string, now: number): number => {
  const t = Date.parse(at);
  if (!Number.isFinite(t)) return 0.5;
  const ageDays = Math.max(0, (now - t) / DAY_MS);
  return Math.pow(0.5, ageDays / CREDIT.halfLifeDays);
};
const round = (n: number) => Math.round(n) + 0; // + 0 turns -0 into 0
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function isAdvertiserId(id: string): boolean { return id.startsWith('adv:'); }

export function bandFor(score: number, hasHistory: boolean): CreditBand {
  const b = CREDIT.bands;
  if (!hasHistory && score < b.newBelow) return 'New';
  if (score < b.building) return 'Building';
  if (score < b.good) return 'Good';
  if (score < b.great) return 'Great';
  return 'Excellent';
}

/** Up to +-1.08 / 0.95: a small ranking nudge, exactly 1 at the neutral 600. */
export function creditBoost(score: number | null | undefined): number {
  if (typeof score !== 'number' || !Number.isFinite(score)) return 1;
  const s = clamp(score, CREDIT.min, CREDIT.max);
  if (s >= CREDIT.neutral) return 1 + 0.08 * (s - CREDIT.neutral) / (CREDIT.max - CREDIT.neutral);
  return 1 - 0.05 * (CREDIT.neutral - s) / (CREDIT.neutral - CREDIT.min);
}

function campaignsEffect(dates: string[], now: number): number {
  const n = dates.reduce((t, at) => t + 0.5 + 0.5 * recencyWeight(at, now), 0);
  return CREDIT.campaigns.max * (1 - Math.exp(-n / CREDIT.campaigns.scale));
}

function ratingsFactor(received: RatingRecord[], now: number, who: string): CreditFactor {
  const c = CREDIT.ratings;
  if (received.length === 0) {
    return { key: 'ratings', label: 'Ratings', effect: 0, detail: `No ratings yet from ${who}.` };
  }
  // Recency weight per rating (at most 1), then each rater's total weight is capped so one person cannot carry it.
  const byRater = new Map<string, { w: number; s: number }[]>();
  for (const r of received) {
    const list = byRater.get(r.from) ?? [];
    list.push({ w: recencyWeight(r.createdAt, now), s: r.stars });
    byRater.set(r.from, list);
  }
  let sw = 0, sws = 0;
  for (const list of byRater.values()) {
    const total = list.reduce((t, x) => t + x.w, 0);
    const scale = total > c.maxRaterWeight ? c.maxRaterWeight / total : 1;
    for (const x of list) { sw += x.w * scale; sws += x.w * scale * x.s; }
  }
  const mean = (sws + c.prior * c.priorWeight) / (sw + c.priorWeight);
  const plain = received.reduce((t, r) => t + r.stars, 0) / received.length;
  return {
    key: 'ratings', label: 'Ratings',
    effect: round((mean - c.prior) * c.perPoint),
    detail: `${plain.toFixed(1)} stars on average from ${plural(received.length, 'rating')} by ${who} (one rating can only move this a little).`,
  };
}

function tenureFactor(since: string | undefined, hasHistory: boolean, now: number): CreditFactor {
  const t = since ? Date.parse(since) : NaN;
  if (!hasHistory || !Number.isFinite(t)) {
    return { key: 'tenure', label: 'Time on Stan Campaigns', effect: 0, detail: 'Counts lightly once there is campaign history.' };
  }
  const days = Math.max(0, (now - t) / DAY_MS);
  const months = Math.floor(days / 30);
  return {
    key: 'tenure', label: 'Time on Stan Campaigns',
    effect: round(Math.min(CREDIT.tenure.max, (CREDIT.tenure.max * days) / CREDIT.tenure.fullDays)),
    detail: months >= 1 ? `Active for ${plural(months, 'month')}.` : 'Active for less than a month.',
  };
}

/** "Gives feedback": +3 for each review the subject left on a completed campaign, at most +15. */
function feedbackFactor(input: ScoreInput, now: number): CreditFactor {
  const done = new Set(input.outcomes.filter((o) => o.completed).map((o) => o.campaignId));
  const given = input.ratings.filter((r) => r.from === input.subject && r.to !== input.subject && done.has(r.campaignId) && Date.parse(r.createdAt) <= now).length;
  return {
    key: 'feedback', label: 'Gives feedback',
    effect: Math.min(CREDIT.feedback.max, given * CREDIT.feedback.per),
    detail: given ? `Left ${plural(given, 'review')} after campaigns.` : 'Leaving a review after a campaign adds a little. Reviews are optional and anonymous.',
  };
}

function creatorFactors(input: ScoreInput, now: number): { factors: CreditFactor[]; hasHistory: boolean } {
  const mine = input.outcomes.filter((o) => o.creator === input.subject);
  const received = input.ratings.filter((r) => r.to === input.subject && r.from !== input.subject);
  const completed = mine.filter((o) => o.completed);
  const vouches = (input.vouches ?? []).filter((d) => Number.isFinite(Date.parse(d)) && Date.parse(d) <= now);
  const hasHistory = mine.length > 0 || received.length > 0 || vouches.length > 0;
  const factors: CreditFactor[] = [];

  factors.push({
    key: 'campaigns', label: 'Campaigns completed',
    effect: round(campaignsEffect(completed.map((o) => o.recordedAt), now)),
    detail: completed.length
      ? `${plural(completed.length, 'campaign')} completed; each extra one adds a little less, recent ones count more.`
      : 'No campaigns completed yet.',
  });

  // Performance: delivered views versus the typical result for the campaign's niche.
  const perf = completed.filter((o) => typeof o.views === 'number' && o.views >= 0 && (o.typicalViews ?? 0) > 0);
  if (perf.length) {
    let sw = 0, sws = 0, ratioSum = 0;
    for (const o of perf) {
      const ratio = Math.max(o.views!, 1) / o.typicalViews!;
      const s = clamp(Math.log2(ratio), -CREDIT.performance.clampLog2, CREDIT.performance.clampLog2);
      const w = recencyWeight(o.recordedAt, now);
      sw += w; sws += w * s; ratioSum += ratio;
    }
    const avg = sws / sw;
    const shrink = sw / (sw + CREDIT.performance.prior);
    const typical = ratioSum / perf.length;
    factors.push({
      key: 'performance', label: 'Performance',
      effect: round((CREDIT.performance.max / CREDIT.performance.clampLog2) * avg * shrink),
      detail: `Views averaged ${typical >= 10 ? Math.round(typical) : typical.toFixed(1)}x the typical result for the niche across ${plural(perf.length, 'campaign')}.`,
    });
  } else {
    factors.push({ key: 'performance', label: 'Performance', effect: 0, detail: 'No delivered stats yet.' });
  }

  // Reliability: delivered, and on time, out of every accepted campaign (an outcome, or a team join still in progress).
  const withOutcome = new Set(mine.map((o) => o.campaignId));
  const inProgress = new Set((input.accepted ?? []).map((a) => a.campaignId).filter((id) => !withOutcome.has(id))).size;
  const progressNote = inProgress ? `; ${inProgress} in progress` : '';
  if (mine.length) {
    const r = CREDIT.reliability;
    let sw = 0, sws = 0;
    for (const o of mine) {
      const s = !o.completed ? 0 : o.onTime === false ? 0.5 : 1;
      const w = recencyWeight(o.recordedAt, now);
      sw += w; sws += w * s;
    }
    const m = (sws + r.prior * r.priorWeight) / (sw + r.priorWeight);
    const onTime = completed.filter((o) => o.onTime !== false).length;
    factors.push({
      key: 'reliability', label: 'Reliability',
      effect: round(clamp((m - r.prior) * r.scale, r.min, r.max)),
      detail: `Delivered ${completed.length} of ${plural(mine.length + inProgress, 'accepted campaign')}, ${onTime} on time${progressNote}.`,
    });
  } else if (inProgress) {
    factors.push({
      key: 'reliability', label: 'Reliability', effect: 0,
      detail: `Delivered 0 of ${plural(inProgress, 'accepted campaign')}; ${inProgress} in progress. This counts once the brand records how it went.`,
    });
  } else {
    factors.push({ key: 'reliability', label: 'Reliability', effect: 0, detail: 'No accepted campaigns yet.' });
  }

  factors.push(ratingsFactor(received, now, 'people who worked with them'));

  const net = input.network ?? { joined: 0, intros: 0 };
  const n = CREDIT.network;
  const netEffect = n.joinedMax * (1 - Math.exp(-net.joined / n.scale)) + n.introsMax * (1 - Math.exp(-net.intros / n.scale));
  factors.push({
    key: 'network', label: 'Network contribution',
    effect: round(netEffect),
    detail: net.joined || net.intros
      ? `${plural(net.joined, 'person', 'people')} joined through their invites, ${plural(net.intros, 'intro')} made.`
      : 'No invites joined or intros made yet.',
  });

  const v = CREDIT.vouches;
  factors.push({
    key: 'vouches', label: 'Vouches',
    effect: round(v.max * (1 - Math.exp(-vouches.length / v.scale))),
    detail: vouches.length
      ? `${plural(vouches.length, 'direct connection')} vouched for them; each extra vouch adds a little less.`
      : 'No vouches yet. Mutual connections can vouch when they approve an intro.',
  });

  factors.push(feedbackFactor(input, now));
  factors.push(tenureFactor(input.since, hasHistory, now));
  return { factors, hasHistory };
}

function advertiserFactors(input: ScoreInput, now: number): { factors: CreditFactor[]; hasHistory: boolean } {
  const mine = input.outcomes.filter((o) => o.advertiserId === input.subject && o.completed);
  const received = input.ratings.filter((r) => r.to === input.subject && r.from !== input.subject);
  // One entry per campaign, dated by its latest completed outcome.
  const byCampaign = new Map<string, string>();
  for (const o of mine) {
    const prev = byCampaign.get(o.campaignId);
    if (!prev || o.recordedAt > prev) byCampaign.set(o.campaignId, o.recordedAt);
  }
  const hasHistory = byCampaign.size > 0 || received.length > 0;
  const factors: CreditFactor[] = [
    {
      key: 'campaigns', label: 'Campaigns completed',
      effect: round(campaignsEffect([...byCampaign.values()], now)),
      detail: byCampaign.size ? `${plural(byCampaign.size, 'campaign')} completed with creators.` : 'No campaigns completed yet.',
    },
    ratingsFactor(received, now, 'creators who worked with them'),
    { key: 'payments', label: 'Payments', effect: 0, detail: 'Payouts are not live yet, so payment history is neutral for now.' },
    feedbackFactor(input, now),
    tenureFactor(input.since, hasHistory, now),
  ];
  return { factors, hasHistory };
}

/** Score at `now`, from records up to `now` only (later ones are ignored). */
export function computeScore(input: ScoreInput, now: number): { score: number; band: CreditBand; factors: CreditFactor[]; hasHistory: boolean } {
  const upTo = (at: string) => { const t = Date.parse(at); return !Number.isFinite(t) || t <= now; };
  const scoped: ScoreInput = {
    ...input,
    outcomes: input.outcomes.filter((o) => upTo(o.recordedAt)),
    ratings: input.ratings.filter((r) => upTo(r.createdAt)),
    ...(input.accepted ? { accepted: input.accepted.filter((a) => upTo(a.at)) } : {}),
  };
  const { factors, hasHistory } = input.kind === 'advertiser' ? advertiserFactors(scoped, now) : creatorFactors(scoped, now);
  const score = clamp(CREDIT.neutral + factors.reduce((t, f) => t + f.effect, 0), CREDIT.min, CREDIT.max);
  return { score, band: bandFor(score, hasHistory), factors, hasHistory };
}

/** Full CreditScore with a history: the score as of each day something happened (last 12), then now. */
export function creditScore(input: ScoreInput, now: number = Date.now()): CreditScore {
  const current = computeScore(input, now);
  const events = new Set<number>();
  const endOfDay = (at: string) => { const t = Date.parse(at); return Number.isFinite(t) ? Math.ceil((t + 1) / DAY_MS) * DAY_MS - 1 : NaN; };
  for (const o of input.outcomes) if (o.creator === input.subject || o.advertiserId === input.subject) events.add(endOfDay(o.recordedAt));
  for (const r of input.ratings) if (r.to === input.subject) events.add(endOfDay(r.createdAt));
  const days = [...events].filter((t) => Number.isFinite(t) && t < now).sort((a, b) => a - b).slice(-12);
  const history = days.map((t) => ({ at: new Date(t).toISOString(), score: computeScore(input, t).score }));
  const nowIso = new Date(now).toISOString();
  history.push({ at: nowIso, score: current.score });
  return {
    subject: input.subject, kind: input.kind, score: current.score, band: current.band,
    factors: current.factors, history, updatedAt: nowIso,
  };
}
