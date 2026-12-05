// GET /api/invites/terms -> RewardTerms (placeholders from env until `final` is true; no money moves)
import { connection } from 'next/server';
import { rewardTerms } from '@/lib/invites';
import { failFrom, json } from '@/lib/store/http';

export async function GET() {
  await connection();
  try {
    return json(rewardTerms());
  } catch (err) {
    return failFrom(err);
  }
}
