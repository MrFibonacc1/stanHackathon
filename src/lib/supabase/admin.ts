// Server-only Supabase client with the secret key: bypasses RLS. Never import from client code.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export function supabaseUrl(): string | undefined {
  return process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || undefined;
}
function secretKey(): string | undefined {
  return process.env.SUPABASE_SECRET_KEY?.trim() || undefined;
}
export function supabaseAdminConfigured(): boolean {
  return !!supabaseUrl() && !!secretKey();
}

const KEY = Symbol.for('weft.supabase.admin');
export function adminClient(): SupabaseClient {
  const url = supabaseUrl(), key = secretKey();
  if (!url || !key) throw new Error('Supabase is not configured: set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY.');
  const g = globalThis as unknown as Record<symbol, { key: string; client: SupabaseClient } | undefined>;
  const cached = g[KEY];
  if (cached && cached.key === `${url}|${key}`) return cached.client;
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  g[KEY] = { key: `${url}|${key}`, client };
  return client;
}
