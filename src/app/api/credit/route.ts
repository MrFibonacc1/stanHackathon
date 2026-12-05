// GET /api/credit?subject=<PersonId or advertiser id> -> CreditScore (300-850, band, every factor, history).
// People with no history read as a neutral 600, band 'New'.
import { connection, type NextRequest } from 'next/server';
import { getCreditScore } from '@/lib/credit';
import { fail, failFrom, json } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

export async function GET(request: NextRequest) {
  await syncData();
  await connection();
  try {
    const sp = request.nextUrl.searchParams;
    const subject = sp.get('subject') ?? sp.get('person');
    if (!subject) return fail('Add ?subject=<person or brand id>.', 400);
    return json(getCreditScore(subject));
  } catch (err) {
    return failFrom(err);
  }
}
