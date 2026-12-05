// Request helpers shared by the src/app/api/advertisers/** route handlers.
import { fail, readBodyCapped } from '../store/http';
import { ADVERTISER_LIMITS, parseAdvertiserId, requireAdvertiser, tokenFrom } from './store';
import type { Advertiser } from '../api-client';

/** Parses a capped JSON body; returns a ready error Response instead when it is too big or not JSON. */
export async function jsonBody(request: Request): Promise<{ body: unknown } | { error: Response }> {
  const text = await readBodyCapped(request, ADVERTISER_LIMITS.maxBodyBytes);
  if (text === null) return { error: fail('That request is too large.', 413) };
  if (!text.trim()) return { body: {} };
  try { return { body: JSON.parse(text) as unknown }; } catch { return { error: fail('Body must be valid JSON.', 400) }; }
}

/** The brand account for `[id]`, checked against the request's token (seed brand allowed without one). Throws AdvertiserError. */
export async function advertiserFor(request: Request, ctx: { params: Promise<{ id: string }> }, body?: unknown): Promise<Advertiser> {
  const { id } = await ctx.params;
  return requireAdvertiser(parseAdvertiserId(id), tokenFrom(request, body));
}
