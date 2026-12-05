# Viral video tracker — backend contract

Goal: collect short-form videos from YouTube, TikTok and Instagram on a schedule, keep their stats over time, score how viral each one is, and serve a ranked feed by platform, niche and country. In Weft this feeds campaigns: advertisers see what is working in their niche, and campaign scripts can follow a real viral video's structure.

This is **backend only** (this session). The UI session owns every page and component; do not touch `src/app/**` outside `src/app/api/**`, or `src/components/**`. Shared types are in `src/lib/api-client.ts` (section "viral video tracker"; do not change their shape without telling the coordinator).

The source plan is the user's "Viral Video Tracker: Build Plan" (summarised here; where this file differs, this file wins).

## Decisions for the hackathon
- **Next.js 16 app we already have**, not a separate Next 14 app.
- **Storage is pluggable.** `ViralStore` interface with a JSON-file implementation now (`<WEFT_DATA_DIR or ./data>/viral/*.json`, git-ignored, atomic writes). The Postgres/Supabase schema ships as `db/viral-schema.sql` (from the plan, plus RLS policies) so a `SupabaseViralStore` can be added later without changing callers. Do not create cloud resources.
- **No API keys exist on this machine.** Every collector must check its env and return a `skipped` run with a clear reason when keys are missing, never throw. Real network calls are untestable here: test request building and response parsing with recorded-shape fixtures and an injected `fetch`.
- **Sample data**: `npm run viral:sample` (script) writes a deterministic, clearly fake dataset (source `'sample'`, `sample: true`, URLs on `example.com`, titles prefixed "Sample:") so the feed works in the demo without keys. `ViralFeed.sampleData` is true when any sample video is returned. Real collection replaces it (`viral:sample --clear`).
- Official APIs where they exist; Apify only for logged-out public TikTok data. Never log in, never create accounts, never store passwords, never download or re-host videos (store stats and links only). Keys stay server-side.

## Layout (backend paths)
| Path | What |
|---|---|
| `src/lib/viral/config.ts` | env parsing, flags, score weights, re-check schedule, limits — every tunable in one place |
| `src/lib/viral/niches.ts` | the 10 seed niches (comedy, fitness, food, tech, finance, beauty, gaming, music, pets, motivation) with YouTube queries, TikTok hashtags, Instagram hashtags, and the closest Weft `FieldId` |
| `src/lib/viral/store.ts` | `ViralStore` interface + `JsonViralStore` (videos, creators, snapshots, runs, quota ledger, IG hashtag usage) |
| `src/lib/viral/score.ts` | velocity, outlier ratio, engagement rate, per-cohort percentiles, viral score, `isViral` (pure) |
| `src/lib/viral/schedule.ts` | `nextCheckAt(video, now)` per the age table (pure) |
| `src/lib/viral/ingest.ts` | `upsertObservation(...)`: upsert creator + video, append snapshot, set next check (shared by all collectors) |
| `src/lib/viral/jobs.ts` | job registry and `runJob(name)`: writes a `collector_runs` row, retries a failed call once, rescoring touched cohorts afterwards |
| `src/lib/viral/collectors/youtube.ts` | `yt:discover`, `yt:charts`, YouTube re-check; quota tracker |
| `src/lib/viral/collectors/tiktok.ts` | `tt:trends`, `tt:hashtags`, TikTok re-check via Apify; monthly budget guard |
| `src/lib/viral/collectors/instagram.ts` | `ig:hashtags` via Graph API; 30-hashtags/7-days counter; behind `ENABLE_INSTAGRAM` |
| `src/lib/viral/feed.ts` | feed query, video detail with breakdown, niches with top videos, status |
| `src/app/api/viral/**` | `GET /api/viral`, `GET /api/viral/videos/[id]`, `GET /api/viral/niches`, `GET /api/viral/status`, `POST /api/viral/jobs/[job]` (admin, `Authorization: Bearer <ADMIN_PASSWORD>`, 401 otherwise; 503 when `ADMIN_PASSWORD` unset) |
| `scripts/viral.ts` | CLI: `npx tsx scripts/viral.ts <job>|all|sample [--clear]`; package scripts `viral:job`, `viral:sample` |
| `.github/workflows/viral-*.yml` | cron per job (hourly / 6-hourly / daily), `workflow_dispatch`, secrets from repo settings. They call the deployed app's admin job endpoint (`VIRAL_APP_URL` + `ADMIN_PASSWORD` secrets) so storage stays wherever the app runs; skip cleanly when secrets are absent |
| `db/viral-schema.sql` | Postgres schema from the plan + RLS |
| `src/lib/viral/__tests__/**` | tests |

## Behaviour (from the plan)
- **YouTube** (Data API v3, `YOUTUBE_API_KEY`): discover = for each niche query `search.list` (type=video, order=viewCount, publishedAfter=now−48h, videoDuration=short (under 4 min), relevanceLanguage=en, regionCode, maxResults=50; searches have their own bucket of 100 calls a day since June 2026 and use none of the 10,000 units), only in `YOUTUBE_SEARCH_REGIONS` (default: the first of `YOUTUBE_REGIONS`) → `videos.list` (part=snippet,statistics,contentDetails, ≤50 ids, 1 unit) → `channels.list` (≤50 ids, 1 unit) for subscribers. Charts = `videos.list?chart=mostPopular&regionCode=XX` for configured countries, plus the Music (10) and Gaming (20) category charts (1 unit each; the mostPopular chart only covers Music, Movies and Gaming since July 2025; a missing chart is skipped). `is_short` when duration ≤ 180 s (config). Quota tracker: daily units (10,000) and searches (100), reset at midnight Pacific; refuse calls that would pass either limit.
- **TikTok** (Apify, `APIFY_TOKEN`, `apify-client`): trends actor (default `data_xplorer/tiktok-trends`, env-overridable) daily for US/JP/VN/TH/ID; hashtag actor (env `APIFY_TIKTOK_HASHTAG_ACTOR`, no hard-coded choice beyond a default) ~15 videos per niche hashtag; re-check by URL. Record each run's `costUsd` from the Apify run's usage; skip a run when month-to-date spend + estimate would pass `TIKTOK_MONTHLY_BUDGET_USD` (default 5). Parse actor output defensively (field names vary by actor).
- **Instagram** (Graph API, `IG_USER_ID`, `IG_ACCESS_TOKEN`, `ENABLE_INSTAGRAM=true`): `ig_hashtag_search` (cache id) → `top_media` and `recent_media` (fields id,caption,media_type,like_count,comments_count,permalink,timestamp; limit 50). Refuse new hashtags past 30 unique per rolling 7 days. No views: score on likes/comments. Do not rely on the hashtag being present in results.
- **Score** after every snapshot: velocity = Δviews/Δhours (first sighting: views / hours since published); outlier = views / creator median views, else / followers; engagement = (likes+comments+shares)/views (Instagram: (likes+comments)/followers, else likes velocity). `viralScore = 50·velocityPct + 30·outlierPct + 20·engagementPct`, percentiles within the same platform **and** niche over the last 7 days (never across platforms). `isViral` when outlier ≥ 10 or top 5% velocity in its niche, and never when a known view count is under the platform floor (YouTube and TikTok 100K: about the top 1% of Shorts and top 4–6% of TikToks in viral.app's 2026 benchmark of 3.3M videos, whose own definition is top 1% for the platform or 10× the account's median). Weights in config.
- **Re-check** schedule: age < 6 h → 1 h; 6–48 h → 3 h; 2–7 d → 12 h; > 7 d → stop unless top 1% score. Hourly `recheck` job takes due videos oldest-first within each platform's budget.
- Every job writes a run row (items, costUsd, quotaUnits, status, error) and retries a failed call once.

## Env (add to `.env.example`)
`YOUTUBE_API_KEY`, `YOUTUBE_REGIONS` (default `US,CA,GB`), `YOUTUBE_SEARCH_REGIONS` (default: first of `YOUTUBE_REGIONS`), `APIFY_TOKEN`, `APIFY_TIKTOK_TRENDS_ACTOR`, `APIFY_TIKTOK_HASHTAG_ACTOR`, `APIFY_TIKTOK_URL_ACTOR`, `TIKTOK_MONTHLY_BUDGET_USD=5`, `IG_USER_ID`, `IG_ACCESS_TOKEN`, `ENABLE_INSTAGRAM=false`, `ADMIN_PASSWORD`, `VIRAL_SUPABASE_URL` / `VIRAL_SUPABASE_SERVICE_ROLE_KEY` (reserved for the later Postgres store).
