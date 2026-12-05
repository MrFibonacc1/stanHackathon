# View tracking and connected channels

User request (2026-12-05): add a connector that monitors a creator's video views (YouTube now, other platforms later). YouTube is the fastest: public video stats need only the API key; "Sign in with Google" with read-only YouTube access proves the channel is theirs; testing mode allows up to 100 test users without Google review.

## Tracking (works with the existing YOUTUBE_API_KEY)
- `POST /api/tracking { viewer, token?, url, campaignId? }`: parses YouTube links (watch, youtu.be, shorts, live, embed), reads views/likes/comments now (videos.list, 1 unit, counted in the shared daily quota), stores a snapshot. TikTok / Instagram links are recognised and answered with "coming soon" (501).
- `GET /api/tracking?viewer` (token header) → `{ videos, platforms }`; `DELETE` removes one; `POST /api/tracking/refresh` re-reads the viewer's videos (each at most every 10 minutes).
- Scheduled: job `track:refresh` (viral job registry, cron or `npx tsx scripts/viral.ts track:refresh`) re-checks due videos by age (1 h → 3 h → 12 h → daily). 1 unit per 50 videos.
- Feeds the home dashboard: total views, `tracked` block, and per-1,000-views payout estimates for campaign videos (until the brand records results).

## Ownership: Connect YouTube
- `GET /api/connect/youtube/start?next=/home` (signed-in account) → Google consent with `youtube.readonly` → `/api/connect/youtube/callback` reads `channels.list?mine=true`, saves `{ channelId, title, handle, subscribers }` to `accounts.connections.youtube`. Tokens are never stored. `DELETE /api/connect/youtube` disconnects.
- A tracked video is `verified` when its channel id equals the connected channel; a video verified by one creator cannot be claimed by another.
- Needs `GOOGLE_OAUTH_CLIENT_ID` / `GOOGLE_OAUTH_CLIENT_SECRET` (same Google Cloud OAuth client as Supabase's Google login), the redirect URI `<site>/api/connect/youtube/callback` on that client, the `youtube.readonly` scope under Data Access, and test users under Audience while in Testing mode.

## Later platforms
`src/lib/tracking/platforms.ts` has one connector per platform; add TikTok (Display API after app review, or Apify) and Instagram (Graph API, business accounts) there and flip `PLATFORM_STATUS[...].live`.
