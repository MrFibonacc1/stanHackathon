// GET /api/viral/niches -> (ViralNiche & { top: ViralVideo[] })[]
import { connection } from 'next/server';
import { failFrom, json } from '@/lib/store/http';
import { getNiches } from '@/lib/viral/feed';
import { getViralStore } from '@/lib/viral/store';
import { syncData } from '@/lib/data/files';

export async function GET() {
  await syncData();
  await connection();
  try {
    return json(await getNiches(getViralStore()));
  } catch (err) {
    return failFrom(err);
  }
}
