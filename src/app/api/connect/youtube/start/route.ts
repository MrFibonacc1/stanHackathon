// GET /api/connect/youtube/start?next=/home: signed-in account → Google read-only YouTube consent.
import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { authorizeUrl, googleOAuthConfig } from '@/lib/tracking/connections';
import { currentUser } from '@/lib/supabase/server';

const safeNext = (raw: string | null) => (raw && raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/\\') ? raw : '/home');

export async function GET(request: Request) {
  const url = new URL(request.url);
  const next = safeNext(url.searchParams.get('next'));
  const back = (error: string) => NextResponse.redirect(new URL(`${next}${next.includes('?') ? '&' : '?'}connect_error=${encodeURIComponent(error)}`, url.origin));
  if (!googleOAuthConfig()) return back('Connecting YouTube is not set up on this server yet.');
  const user = await currentUser();
  if (!user) return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(next)}`, url.origin));
  const state = randomBytes(18).toString('base64url');
  const res = NextResponse.redirect(authorizeUrl(url.origin, state));
  res.cookies.set('weft_yt_state', JSON.stringify({ state, next, uid: user.id }), {
    httpOnly: true, sameSite: 'lax', secure: url.protocol === 'https:', path: '/api/connect/youtube', maxAge: 600,
  });
  return res;
}
