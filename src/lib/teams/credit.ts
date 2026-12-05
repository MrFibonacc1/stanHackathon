// Adapter over the Weft credit score module (src/lib/credit, owned separately).
// Team matching only needs two things from it: scores for a set of people and a small ranking multiplier.
// If it fails, everyone reads as a neutral 600 ("New") with no boost.
import { creditBoost, creditScoresFor } from '../credit';
import type { PersonId } from '../types';

export const NEUTRAL_CREDIT_SCORE = 600;

export interface CreditSource {
  scoresFor(ids: PersonId[]): Promise<Map<PersonId, number>>;
  boost(score: number): number;
}

export const neutralCredit: CreditSource = {
  scoresFor: async (ids) => new Map(ids.map((id) => [id, NEUTRAL_CREDIT_SCORE])),
  boost: () => 1,
};

/** The live credit module (src/lib/credit); safeScores/safeBoost fall back to neutral when it throws. */
export const liveCredit: CreditSource = { scoresFor: (ids) => creditScoresFor(ids), boost: (score) => creditBoost(score) };

export async function creditSource(): Promise<CreditSource> {
  return liveCredit;
}

/** Scores for `ids`, every id present (neutral when the source has none). */
export async function safeScores(source: CreditSource, ids: PersonId[]): Promise<Map<PersonId, number>> {
  let got: Map<PersonId, number> = new Map();
  try { got = await source.scoresFor(ids); } catch (err) { console.warn('[weft teams] credit scores unavailable:', (err as Error).message); }
  return new Map(ids.map((id) => {
    const s = got.get(id);
    return [id, typeof s === 'number' && Number.isFinite(s) ? Math.round(s) : NEUTRAL_CREDIT_SCORE];
  }));
}

/** The source's boost, kept within 0.8..1.2 so credit nudges a ranking but never decides it. */
export function safeBoost(source: CreditSource, score: number): number {
  try {
    const b = source.boost(score);
    return Number.isFinite(b) ? Math.min(1.2, Math.max(0.8, b)) : 1;
  } catch { return 1; }
}
