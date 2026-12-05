// Shared wrapper for /api/account/** routes: Supabase must be configured and a user signed in.
import type { User } from '@supabase/supabase-js';
import { syncData } from '../data/files';
import { supabaseAdminConfigured } from '../supabase/admin';
import { currentUser, supabasePublicConfig } from '../supabase/server';
import { fail, failFrom, json, readBodyCapped } from '../store/http';

export async function withUser(handler: (user: User) => Promise<unknown>): Promise<Response> {
  await syncData();
  if (!supabasePublicConfig() || !supabaseAdminConfigured()) return fail('Accounts are not set up on this server yet.', 503);
  try {
    const user = await currentUser();
    if (!user) return fail('Please sign in.', 401);
    return json(await handler(user));
  } catch (err) {
    return failFrom(err);
  }
}

/** Parses a small JSON body (null when missing or not JSON). */
export async function jsonBody(request: Request): Promise<unknown> {
  const text = await readBodyCapped(request, 64_000);
  if (text === null) return { __tooLarge: true };
  try { return text ? JSON.parse(text) : {}; } catch { return null; }
}
