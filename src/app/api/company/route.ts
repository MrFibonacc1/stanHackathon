// GET /api/company?viewer&hub -> CompanyReach
import { connection, type NextRequest } from 'next/server';
import type { CompanyReach } from '@/lib/api-client';
import { getStore } from '@/lib/store';
import { fail, failFrom, json, parseId } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

export async function GET(request: NextRequest) {
  await syncData();
  await connection();
  try {
    const q = request.nextUrl.searchParams;
    const hub = parseId(q.get('hub'));
    if (!hub) return fail('Missing "hub".', 400);
    if (!hub.startsWith('hub:company:')) return fail('"hub" must be a company hub id.', 400);
    const store = getStore();
    const viewerId = await store.resolveViewer(parseId(q.get('viewer')));
    if (!viewerId) return fail('No webs have been uploaded yet.', 404);
    const reach: CompanyReach = await store.companyReach(viewerId, hub);
    if (!reach.company) return fail('That company is not in the web.', 404);
    return json(reach);
  } catch (err) {
    return failFrom(err);
  }
}
