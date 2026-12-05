// Budget ledger math. Pure functions over ledger entries; storage lives in ./store.
// NO MONEY MOVES: a 'commit' records the budget a brand set for a campaign, an 'allocate' records an amount
// promised to joined creators/teams, a 'release' gives an allocation back. Nothing is charged or paid out.

export type LedgerKind = 'commit' | 'allocate' | 'release';
export interface LedgerEntry {
  id: string;
  advertiserId: string;
  campaignId: string;
  kind: LedgerKind;
  amountUsd: number;              // always positive; the kind says which way it counts
  at: string;
  note?: string;
}
export interface BudgetSummary { committedUsd: number; allocatedUsd: number; remainingUsd: number }

const cents = (n: number) => Math.round(n * 100) / 100;
const valid = (e: LedgerEntry) => Number.isFinite(e.amountUsd) && e.amountUsd > 0;

/**
 * Committed, allocated and remaining USD for one campaign. `extraAllocatedUsd` adds allocations known from
 * elsewhere (team joins). Allocations never go below zero or above the commitment; remaining never below zero.
 */
export function summarize(entries: LedgerEntry[], campaignId: string, extraAllocatedUsd = 0): BudgetSummary {
  let committed = 0, allocated = 0;
  for (const e of entries) {
    if (e.campaignId !== campaignId || !valid(e)) continue;
    if (e.kind === 'commit') committed += e.amountUsd;
    else if (e.kind === 'allocate') allocated += e.amountUsd;
    else if (e.kind === 'release') allocated -= e.amountUsd;
  }
  const extra = Number.isFinite(extraAllocatedUsd) && extraAllocatedUsd > 0 ? extraAllocatedUsd : 0;
  committed = cents(Math.max(0, committed));
  allocated = cents(Math.min(committed, Math.max(0, allocated + extra)));
  return { committedUsd: committed, allocatedUsd: allocated, remainingUsd: cents(Math.max(0, committed - allocated)) };
}

/** Totals across every campaign in `campaignIds`. */
export function totals(perCampaign: BudgetSummary[]): BudgetSummary {
  const t = perCampaign.reduce((a, s) => ({
    committedUsd: a.committedUsd + s.committedUsd, allocatedUsd: a.allocatedUsd + s.allocatedUsd, remainingUsd: a.remainingUsd + s.remainingUsd,
  }), { committedUsd: 0, allocatedUsd: 0, remainingUsd: 0 });
  return { committedUsd: cents(t.committedUsd), allocatedUsd: cents(t.allocatedUsd), remainingUsd: cents(t.remainingUsd) };
}
