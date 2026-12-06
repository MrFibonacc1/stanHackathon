// GET /api/credit/feedback?viewer (x-weft-token) -> MyFeedback: reviews the member received, never who wrote them.
import { connection } from 'next/server';
import { myFeedback } from '@/lib/credit';
import { syncData } from '@/lib/data/files';
import { failFrom, json } from '@/lib/store/http';

export async function GET(request: Request) {
  await connection();
  await syncData();
  try {
    return json(await myFeedback(new URL(request.url).searchParams.get('viewer'), request.headers.get('x-weft-token')));
  } catch (err) {
    return failFrom(err);
  }
}
