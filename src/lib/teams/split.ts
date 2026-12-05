// Even split of a team's payout and the first-campaign bonus terms. Pure. No money moves: these are
// amounts promised on paper; real payouts are a later decision.
import type { Campaign, PersonLite, TeamSplit } from '../api-client';

/** Placeholder platform-funded bonus for a creator's first campaign (FIRST_CAMPAIGN_BONUS_USD, default 25). */
export function firstTimerTerms(env: Record<string, string | undefined> = process.env): { amountUsd: number; final: boolean } {
  const raw = env.FIRST_CAMPAIGN_BONUS_USD;
  const n = raw === undefined || raw.trim() === '' ? NaN : Number(raw);
  const amountUsd = Number.isFinite(n) && n >= 0 && n <= 1000 ? Math.round(n * 100) / 100 : 25;
  return { amountUsd, final: env.FIRST_CAMPAIGN_BONUS_FINAL === 'true' };
}

export type EffectivePayout =
  | { kind: 'fixed_per_creator'; perCreator: number }
  | { kind: 'per_1k_views'; ratePer1k: number }
  | { kind: 'reward'; text: string };

/** The payout model a campaign actually uses (older campaigns have no `payoutModel`, only a rate or a reward line). */
export function effectivePayout(c: Pick<Campaign, 'payoutModel' | 'fixedPerCreator' | 'ratePer1k' | 'reward'>): EffectivePayout {
  if (c.payoutModel === 'fixed_per_creator' && typeof c.fixedPerCreator === 'number' && c.fixedPerCreator > 0) {
    return { kind: 'fixed_per_creator', perCreator: c.fixedPerCreator };
  }
  if ((c.payoutModel === 'per_1k_views' || !c.payoutModel) && typeof c.ratePer1k === 'number' && c.ratePer1k > 0) {
    return { kind: 'per_1k_views', ratePer1k: c.ratePer1k };
  }
  if (!c.payoutModel && typeof c.fixedPerCreator === 'number' && c.fixedPerCreator > 0) {
    return { kind: 'fixed_per_creator', perCreator: c.fixedPerCreator };
  }
  return { kind: 'reward', text: c.reward || 'the campaign reward' };
}

/**
 * Splits `total` into `n` parts to the cent, evenly, with the leftover cents on the first part,
 * so the parts always add up to exactly `total`.
 */
export function evenParts(total: number, n: number): number[] {
  if (n <= 0) return [];
  const cents = Math.round(Math.max(0, total) * 100);
  const base = Math.floor(cents / n);
  return Array.from({ length: n }, (_, i) => (base + (i === 0 ? cents - base * n : 0)) / 100);
}

export const usd = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;

/** The team's total payout in USD (0 when it depends on views). */
export function teamPayoutUsd(c: Pick<Campaign, 'payoutModel' | 'fixedPerCreator' | 'ratePer1k' | 'reward'>, size: number): number {
  const p = effectivePayout(c);
  return p.kind === 'fixed_per_creator' ? Math.round(p.perCreator * size * 100) / 100 : 0;
}

/**
 * USD promised for a campaign: every team formed for it holds its full payout (fixed amount per creator x team
 * size) from the moment it forms, joined or not, so open spots are never promised twice. 0 when the payout
 * depends on views. The one number used by the join check, the brand dashboard and the creator board.
 */
export function promisedUsd(
  c: Pick<Campaign, 'id' | 'payoutModel' | 'fixedPerCreator' | 'ratePer1k' | 'reward'>, teams: { campaignId: string; size: number }[],
): number {
  const total = teams.filter((t) => t.campaignId === c.id).reduce((n, t) => n + teamPayoutUsd(c, t.size), 0);
  return Math.round(total * 100) / 100;
}

/** Even split for the team, plus the plain-words payout note. */
export function evenSplit(
  campaign: Pick<Campaign, 'payoutModel' | 'fixedPerCreator' | 'ratePer1k' | 'reward'>, people: PersonLite[],
): { split: TeamSplit[]; payoutNote: string } {
  const n = people.length;
  const pct = evenParts(100, n);
  const payout = effectivePayout(campaign);
  const amounts = payout.kind === 'fixed_per_creator' ? evenParts(payout.perCreator * n, n) : people.map(() => 0);
  const split = people.map((person, i) => ({ person, sharePct: pct[i], amountUsd: amounts[i] }));
  let payoutNote: string;
  if (payout.kind === 'fixed_per_creator') {
    const total = Math.round(payout.perCreator * n * 100) / 100;
    payoutNote = n === 1 ? `${usd(total)} for this video` : `${usd(total)} for the team, ${usd(amounts[n - 1])} each`;
  } else if (payout.kind === 'per_1k_views') {
    payoutNote = n === 1
      ? `${usd(payout.ratePer1k)} per 1,000 views, all yours`
      : `${usd(payout.ratePer1k)} per 1,000 views, split ${n} ways evenly; amounts depend on views`;
  } else {
    payoutNote = n === 1 ? `${payout.text}, all yours` : `${payout.text}, split ${n} ways`;
  }
  return { split, payoutNote };
}
