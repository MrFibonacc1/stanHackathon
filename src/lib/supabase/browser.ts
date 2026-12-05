'use client';
// Supabase client for the browser: sign up, sign in (email + password or Google), sign out.
// Only the publishable key is used here; data access goes through /api routes.
import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';

let client: SupabaseClient | null = null;

export function browserClient(): SupabaseClient {
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error('Supabase is not configured.');
  client = createBrowserClient(url, key);
  return client;
}

/** Where OAuth and email links come back to; `next` is where to go after (same-site paths only). */
export function authCallbackUrl(next = '/onboarding'): string {
  const safe = next.startsWith('/') && !next.startsWith('//') ? next : '/onboarding';
  return `${window.location.origin}/auth/callback?next=${encodeURIComponent(safe)}`;
}

export async function signUpWithEmail(email: string, password: string, name?: string) {
  return browserClient().auth.signUp({
    email, password,
    options: { data: name ? { name } : undefined, emailRedirectTo: authCallbackUrl() },
  });
}
export async function signInWithEmail(email: string, password: string) {
  return browserClient().auth.signInWithPassword({ email, password });
}
export async function signInWithGoogle(next = '/onboarding') {
  return browserClient().auth.signInWithOAuth({ provider: 'google', options: { redirectTo: authCallbackUrl(next) } });
}
/** Signs out and clears the tokens the app keeps in localStorage for this account. */
export async function signOut() {
  try {
    localStorage.removeItem('weft.me');
    localStorage.removeItem('weft.advertiser');
  } catch { /* storage blocked */ }
  return browserClient().auth.signOut();
}
