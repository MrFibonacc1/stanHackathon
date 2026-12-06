# Campaign-specific trends

User request (2026-12-05): search YouTube for trends specific to each campaign, e.g. for an indie multiplayer hide-and-seek game: "hide and seek multiplayer game funny", "prop hunt funny moments", "indie multiplayer game with friends", instead of only the generic niche search ("gaming shorts").

- On campaign create (brand or public post), 2-3 search phrases about the campaign's format and genre, never the brand/product name. Claude writes them with ANTHROPIC_API_KEY; otherwise a fallback finds known genres in the brief (hide and seek, prop hunt, air fryer, skincare...) and adds the category's popular formats (funny moments, with friends, recipe, tutorial...), plus the category search.
- They run once after the response: YouTube search (short videos, English, last 30 days, most viewed, 25 results) + videos.list. Uses 2-3 of the 100 daily searches; keeps 10 searches free for the daily niche discovery; stops when the quota runs out.
- Found videos go into the viral tracker (scored per niche) and are linked to the campaign in `<data>/campaign-trends.json`.
- Used for: auto team size (campaign videos first), the brand's viral features (its campaigns' videos first).
- `GET /api/campaigns/[id]/trends` → queries, source, status, videos. `POST` (brand token) re-runs, at most once a day. Demo campaigns are never searched (GET shows what would be searched).

## Exact match and watch to verify (2026-12-06)

Rules from the product owner: viral means at least 100,000 views (never relaxed), English only, and the video must be about the exact thing the campaign promotes (for a hide and seek game: people playing or reacting to that kind of game, not anything that mentions hide and seek). Fewer but exact results beat a full page of loose ones.

Pipeline (`discover` in `src/lib/campaign-trends/index.ts`):

1. Claude writes 2 product-type phrases and 1 brand phrase.
2. YouTube search for each: most viewed, Shorts length, English, last 180 days, 50 results.
3. Filter: English title, not made for kids, 180 seconds or less, 100,000 views or more.
4. Claude writes a match spec (what counts as on-topic) and grades each title and description 0 to 3. Grade 2 or more stays. A brand name in the title is grade 3.
5. Rank by grade then views, drop repeats, at most 3 per channel.
6. Gemini watches the top 24 and drops anything off-topic or not in English. Up to 6 vague-titled videos from the brand search are watched too and rescued when they match.
7. Fewer than 6 left (a thin niche): two more searches, for the everyday product type and for the brand, looking two years back; if still thin, the 16 most viewed uncertain videos are watched too.
8. Only watched-and-confirmed videos are shown. The top 12 get the full analysis.

Checks: `npx tsx scripts/trend-eval.ts` runs this on ten test campaigns in different niches (about 30 searches plus the watching cost). `campaign:refresh` (viral jobs) re-runs the oldest active campaigns; it is manual, not scheduled, because every run spends search quota and AI credits.

Research behind this is in `reports/Viral video discovery methods.md` (kept out of git).

Live results on ten test niches (2026-12-06, all 100K+ views, English, confirmed by watching): hide and seek game 24, co-op horror game 16, air fryer 26, vitamin C serum 18, language app 20, budgeting app 9, resistance bands 16, mechanical keyboard 17, farming game 23, dog toy 5.

## TikTok (added Dec 6)

- Every new campaign runs the same 2-3 phrases on TikTok too, right after the YouTube search (also when YouTube
  is not connected). Apify `clockworks/tiktok-scraper` with `searchQueries`, video tab, 10 results per phrase per
  country, in `TIKTOK_SEARCH_COUNTRIES` (default US, CA): about 60 results, ~$0.30 on the Apify free plan.
  English captions only. Each search is a `tt:search` run, so the $5 monthly TikTok budget counts it.
- TikTok ids are merged into the campaign's phrases (`perQuery`, `videoIds`); the record's `tiktok` field says
  how the TikTok search went.
- The campaign's videos are one list across platforms: on-topic (YouTube grade 2+), 100K+ views, at most 3 per
  creator, best first by views per day. `GET /api/campaigns/[id]/trends?platform=youtube|tiktok` filters it;
  `platformCounts` gives each platform's total.
- The analyzer watches TikToks too: Apify downloads the MP4 (~$0.004, a `tt:download` run) and the file is sent
  to Gemini inline (YouTube links are still watched directly).
