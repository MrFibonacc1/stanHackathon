// Small adapter over the Weft credit score (src/lib/credit, another module) for the brand dashboard.
// Any failure reads as the neutral starting score, so the dashboard never breaks because of credit.
import type { CreditScore } from '../api-client';
import { getCreditScore } from '../credit';

export function neutralCredit(subject: string, now = new Date()): CreditScore {
  return { subject, kind: 'advertiser', score: 600, band: 'New', factors: [], history: [], updatedAt: now.toISOString() };
}

export function creditFor(advertiserId: string): CreditScore {
  try {
    return getCreditScore(advertiserId);
  } catch (err) {
    console.warn(`[weft advertisers] credit unavailable: ${(err as Error).message}`);
    return neutralCredit(advertiserId);
  }
}
