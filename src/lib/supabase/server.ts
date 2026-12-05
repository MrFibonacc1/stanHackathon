// Supabase client for route handlers and server components: reads the signed-in user from cookies.
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import type { User } from '@supabase/supabase-js';

export function supabasePublicConfig(): { url: string; key: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  return url && key ? { url, key } : null;
}

export async function serverClient() {
  const cfg = supabasePublicConfig();
  if (!cfg) throw new Error('Supabase is not configured: set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.');
  const store = await cookies();
  return createServerClient(cfg.url, cfg.key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try { for (const { name, value, options } of list) store.set(name, value, options); } catch {
          // Server components cannot set cookies; src/proxy.ts refreshes the session instead.
        }
      },
    },
  });
}

/** The signed-in user (verified with Supabase Auth), or null. */
export async function currentUser(): Promise<User | null> {
  if (!supabasePublicConfig()) return null;
  const db = await serverClient();
  const { data, error } = await db.auth.getUser();
  if (error || !data.user) return null;
  return data.user;
}
