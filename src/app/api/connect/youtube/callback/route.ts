// GET /api/connect/youtube/callback: Google returns here; we read the user's own channel and save it to the account.
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { channelFromCode, saveConnection } from '@/lib/tracking/connections';
import { currentUser } from '@/lib/supabase/server';
import { refreshTracked } from '@/lib/tracking';
import { adminClient } from '@/lib/supabase/admin';
import { syncData } from '@/lib/data/files';

export async function GET(request: Request) {
  await syncData();
  const url = new URL(request.url);
  const jar = await cookies();
  let saved: { state?: string; next?: string; uid?: string } = {};
  try { saved = JSON.parse(jar.get('weft_yt_state')?.value ?? '{}'); } catch { /* bad cookie */ }
  const next = saved.next ?? '/home';
  const done = (q: string) => {
    const res = NextResponse.redirect(new URL(`${next}${next.includes('?') ? '&' : '?'}${q}`, url.origin));
    res.cookies.set('weft_yt_state', '', { path: '/api/connect/youtube', maxAge: 0 });
    return res;
  };
  const code = url.searchParams.get('code');
  const user = await currentUser();
  if (!code || !saved.state || url.searchParams.get('state') !== saved.state || !user || user.id !== saved.uid) {
    return done(`connect_error=${encodeURIComponent(url.searchParams.get('error') === 'access_denied' ? 'You cancelled connecting YouTube.' : 'Connecting YouTube did not finish. Please try again.')}`);
  }
  try {
    const channel = await channelFromCode(url.origin, code);
    await saveConnection(user.id, channel);
    // Re-check the creator's tracked videos so they show as verified right away.
    const { data } = await adminClient().from('accounts').select('person_id').eq('user_id', user.id).maybeSingle();
    if (data?.person_id) await refreshTracked({ personId: data.person_id }).catch(() => undefined);
    return done('connected=youtube');
  } catch (err) {
    return done(`connect_error=${encodeURIComponent((err as Error).message)}`);
  }
}
