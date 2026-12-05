// GET /api/advertisers/[id] -> AdvertiserDashboard; PATCH { name?, website? } -> Advertiser; DELETE -> { deleted }
// Token in x-weft-token (or bearer header).
import { connection, type NextRequest } from 'next/server';
import { dashboard } from '@/lib/advertisers/campaigns';
import { advertiserFor, jsonBody } from '@/lib/advertisers/http';
import { deleteAdvertiserData, updateAdvertiser } from '@/lib/advertisers/store';
import { fail, failFrom, json } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  await syncData();
  await connection();
  try {
    const advertiser = await advertiserFor(request, ctx);
    return json(await dashboard(advertiser));
  } catch (err) {
    return failFrom(err);
  }
}

export async function PATCH(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  await syncData();
  try {
    const parsed = await jsonBody(request);
    if ('error' in parsed) return parsed.error;
    const advertiser = await advertiserFor(request, ctx, parsed.body);
    return json(await updateAdvertiser(advertiser.id, parsed.body));
  } catch (err) {
    return failFrom(err);
  }
}

export async function DELETE(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  await syncData();
  try {
    const advertiser = await advertiserFor(request, ctx);
    const deleted = await deleteAdvertiserData(advertiser.id);
    if (!deleted) return fail('The demo brand cannot be deleted.', 403);
    return json({ deleted });
  } catch (err) {
    return failFrom(err);
  }
}
