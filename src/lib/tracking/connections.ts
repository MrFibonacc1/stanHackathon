// "Connect YouTube": read-only Google sign-in that proves which channel belongs to a signed-in account.
// Own OAuth flow (works for email and Google accounts alike); only the channel id/title is stored, never tokens.
// Needs GOOGLE_OAUTH_CLIENT_ID / GOOGLE_OAUTH_CLIENT_SECRET (the Google Cloud OAuth client) and the redirect URI
// <site>/api/connect/youtube/callback added to that client. While the Google app is in Testing mode, only the
// test users listed in Google Cloud can connect.
import type { ConnectedChannel } from '../api-client';
import type { PersonId } from '../types';
import { adminClient, supabaseAdminConfigured } from '../supabase/admin';

export const YOUTUBE_SCOPE = 'https://www.googleapis.com/auth/youtube.readonly';

export function googleOAuthConfig(): { clientId: string; clientSecret: string } | null {
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

export function authorizeUrl(origin: string, state: string): string {
  const cfg = googleOAuthConfig();
  if (!cfg) throw new Error('Google OAuth is not configured');
  const qs = new URLSearchParams({
    client_id: cfg.clientId, redirect_uri: `${origin}/api/connect/youtube/callback`, response_type: 'code',
    scope: YOUTUBE_SCOPE, access_type: 'online', include_granted_scopes: 'true', prompt: 'select_account', state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${qs}`;
}

/** Exchanges the code and reads the signed-in Google user's own YouTube channel. The token is dropped afterwards. */
export async function channelFromCode(origin: string, code: string, f: typeof fetch = fetch): Promise<ConnectedChannel> {
  const cfg = googleOAuthConfig();
  if (!cfg) throw new Error('Google OAuth is not configured');
  const tok = await f('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: cfg.clientId, client_secret: cfg.clientSecret, redirect_uri: `${origin}/api/connect/youtube/callback`, grant_type: 'authorization_code' }),
  });
  if (!tok.ok) throw new Error(`Google sign-in failed (${tok.status}).`);
  const { access_token } = (await tok.json()) as { access_token?: string };
  if (!access_token) throw new Error('Google sign-in returned no token.');
  const res = await f('https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true', { headers: { authorization: `Bearer ${access_token}` } });
  if (!res.ok) throw new Error(`YouTube did not return your channel (${res.status}).`);
  const body = (await res.json()) as { items?: Array<{ id: string; snippet?: { title?: string; customUrl?: string; thumbnails?: Record<string, { url?: string }> }; statistics?: { subscriberCount?: string; hiddenSubscriberCount?: boolean; videoCount?: string } }> };
  const ch = body.items?.[0];
  if (!ch) throw new Error('This Google account has no YouTube channel.');
  const subs = Number(ch.statistics?.subscriberCount);
  return {
    platform: 'youtube', channelId: ch.id, title: ch.snippet?.title ?? 'YouTube channel',
    ...(ch.snippet?.customUrl ? { handle: ch.snippet.customUrl } : {}),
    ...(ch.snippet?.thumbnails?.default?.url ? { avatarUrl: ch.snippet.thumbnails.default.url } : {}),
    ...(!ch.statistics?.hiddenSubscriberCount && Number.isFinite(subs) ? { subscribers: subs } : {}),
    connectedAt: new Date().toISOString(),
  };
}

export async function saveConnection(userId: string, channel: ConnectedChannel): Promise<void> {
  const db = adminClient();
  const { data, error } = await db.from('accounts').select('connections').eq('user_id', userId).maybeSingle();
  if (error) throw new Error(error.message);
  const connections = { ...((data?.connections as Record<string, unknown> | null) ?? {}), youtube: channel };
  const { error: e2 } = await db.from('accounts').update({ connections }).eq('user_id', userId);
  if (e2) throw new Error(e2.message);
}

export async function removeConnection(userId: string, platform: 'youtube'): Promise<void> {
  const db = adminClient();
  const { data, error } = await db.from('accounts').select('connections').eq('user_id', userId).maybeSingle();
  if (error) throw new Error(error.message);
  const connections = { ...((data?.connections as Record<string, unknown> | null) ?? {}) };
  delete connections[platform];
  const { error: e2 } = await db.from('accounts').update({ connections }).eq('user_id', userId);
  if (e2) throw new Error(e2.message);
}

/** The YouTube channel id connected by the account linked to this member, or null. */
export async function connectedChannelFor(personId: PersonId): Promise<string | null> {
  if (!supabaseAdminConfigured()) return null;
  const { data } = await adminClient().from('accounts').select('connections').eq('person_id', personId).limit(1);
  const yt = (data?.[0]?.connections as { youtube?: ConnectedChannel } | undefined)?.youtube;
  return yt?.channelId ?? null;
}
