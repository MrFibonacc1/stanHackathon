// GET /api/circle?viewer -> { people: CircleEntry[] } (verified relationships only)
import { connection } from 'next/server';
import { circleFor } from '@/lib/circle';
import { syncData } from '@/lib/data/files';
import { failFrom, json } from '@/lib/store/http';

export async function GET(request: Request) {
  await connection();
  await syncData();
  try {
    return json(await circleFor(new URL(request.url).searchParams.get('viewer')));
  } catch (err) {
    return failFrom(err);
  }
}
