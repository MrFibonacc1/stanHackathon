// OAuth (Google) and email-link landing: swaps the one-time code for a session cookie, then redirects.
import { NextResponse } from 'next/server';
import { serverClient } from '@/lib/supabase/server';

function safeNext(raw: string | null): string {
  return raw && raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/\\') ? raw : '/onboarding';
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const next = safeNext(url.searchParams.get('next'));
  if (code) {
    const db = await serverClient();
    const { error } = await db.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, url.origin));
  }
  const failed = new URL('/login', url.origin);
  failed.searchParams.set('error', url.searchParams.get('error_description') ?? 'Sign-in did not finish. Please try again.');
  return NextResponse.redirect(failed);
}
