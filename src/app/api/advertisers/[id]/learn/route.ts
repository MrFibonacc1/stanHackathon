// POST /api/advertisers/[id]/learn (LearnRequest + token) -> BusinessProfile
// PATCH /api/advertisers/[id]/learn (editable profile fields + token) -> BusinessProfile; 409 before the learner has run
import { advertiserFor, jsonBody } from '@/lib/advertisers/http';
import { learnBusiness, updateProfile } from '@/lib/advertisers/learner';
import { failFrom, json } from '@/lib/store/http';
import { syncData } from '@/lib/data/files';

type Ctx = { params: Promise<{ id: string }> };

/** Web research can take a while. */
export const maxDuration = 120;

export async function POST(request: Request, ctx: Ctx) {
  await syncData();
  try {
    const parsed = await jsonBody(request);
    if ('error' in parsed) return parsed.error;
    const advertiser = await advertiserFor(request, ctx, parsed.body);
    return json(await learnBusiness(advertiser.id, advertiser.name, parsed.body));
  } catch (err) {
    return failFrom(err);
  }
}

export async function PATCH(request: Request, ctx: Ctx) {
  await syncData();
  try {
    const parsed = await jsonBody(request);
    if ('error' in parsed) return parsed.error;
    const advertiser = await advertiserFor(request, ctx, parsed.body);
    const patch = { ...(parsed.body && typeof parsed.body === 'object' ? parsed.body : {}) } as Record<string, unknown>;
    delete patch.token;
    return json(await updateProfile(advertiser.id, patch));
  } catch (err) {
    return failFrom(err);
  }
}
