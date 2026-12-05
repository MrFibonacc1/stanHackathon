// GET /api/creator/niche?person -> NicheProfile | null. Public: only the profile (and its up to 3 example posts per niche).
import { connection, type NextRequest } from 'next/server';
import { getNicheProfile } from '@/lib/creator';
import { failFrom, json } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

export async function GET(request: NextRequest) {
  await syncData();
  await connection();
  try {
    return json(getNicheProfile(request.nextUrl.searchParams.get('person')));
  } catch (err) {
    return failFrom(err);
  }
}
