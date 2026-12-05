# Creator niche detection from connected accounts

From the user's plan ("section 13"): a creator connects TikTok, YouTube or Instagram through the official login (Nango handles the popups). The app reads their bio and last 30-50 posts (captions, hashtags, titles, cover images, stats; on YouTube also subscriptions and likes), tags each post from a fixed niche list plus sub-niche, format and tone, and combines the tags weighted by each post's performance. The biggest share is the main niche; any other niche over 15% is secondary. The user sees the result with evidence ("Comedy → student life skits (72%), Toronto lifestyle (18%)" next to 3 example posts), can correct it, and corrections improve future tagging.

Backend (this session). UI: the UI session. Types: "creator niche detection" in `src/lib/api-client.ts`.

## Decisions
- **Niche list = `CAMPAIGN_CATEGORIES` ids** (13), so a detected niche plugs straight into campaigns, Trending and matching.
- **Nango** (`@nangohq/node`, server only; the UI uses `@nangohq/frontend`). Needs `NANGO_SECRET_KEY` and one Nango integration per platform (`NANGO_INTEGRATION_TIKTOK`, `_YOUTUBE`, `_INSTAGRAM`, defaults `tiktok`, `youtube`, `instagram`), each backed by the platform's official OAuth app (TikTok Login Kit + Display API `video.list`/`user.info.basic`; Google OAuth with `youtube.readonly`; Instagram API with Instagram Login, `instagram_business_basic`). None exist yet: without the key, `available: false` and the paste/upload path still works. Data is read through Nango's proxy to the official APIs only.
- **Connection id = the member's PersonId**, verified with their delete token; Nango's auth webhook (`POST /api/creator/webhook`, signature-checked) marks platforms connected.
- **Fallback inputs that work today:** posts sent in the analyze request (pasted captions/links), and the member's own posts from their Instagram export (`your_instagram_activity/media/posts_1.json` / `reels.json` captions and timestamps) if the parsers provide them.
- **Tagging:** Claude via `generateText`, strict JSON, batched; fixed enums validated, unknown values mapped to `other`/dropped; the member's past corrections included as examples. Without a key: a keyword/hashtag tagger built from the niche keyword lists (viral `NICHES` queries and hashtags, campaign categories).
- **Aggregation weight** per post = rank-normalised performance (views, else likes + comments), so best posts count more; shares sum to 1.
- **Privacy:** store only what tagging needs (post ids, captions truncated to 500 chars, hashtags, stats, cover URL, links); never store OAuth tokens (Nango holds them); `GET /api/creator/niche` is public but returns only the profile, not the raw posts beyond the 3 examples.
- **Use elsewhere:** a member's detected main + secondary niches count as that person's interests for campaign fit and matching (`interest` hubs / campaign category fit).
