-- Viral video tracker: Postgres / Supabase schema (docs/plan/viral-tracker.md).
-- Not applied anywhere yet: the app uses the JSON store (src/lib/viral/store.ts). A later
-- SupabaseViralStore implements the same ViralStore interface against these tables.
-- Row level security: the public (anon/authenticated) can read niches, creators, videos and
-- snapshots; nobody but the service role (which bypasses RLS) can write. Runs, the quota ledger and
-- Instagram hashtag usage have no public policies at all.

create table if not exists niches (
  id                 smallint primary key,
  name               text not null unique,           -- 'comedy'
  label              text not null,                  -- 'Comedy'
  field              text,                           -- closest Weft FieldId
  youtube_queries    text[] not null default '{}',
  tiktok_hashtags    text[] not null default '{}',
  instagram_hashtags text[] not null default '{}'
);

create table if not exists creators (
  id            text primary key,                    -- '<platform>:<platform_id>'
  platform      text not null check (platform in ('youtube', 'tiktok', 'instagram')),
  platform_id   text not null,
  handle        text,
  display_name  text,
  followers     bigint check (followers >= 0),
  median_views  bigint check (median_views >= 0),    -- Instagram: median likes
  updated_at    timestamptz not null default now(),
  unique (platform, platform_id)
);

create table if not exists videos (
  id                text primary key,                -- '<platform>:<platform_id>'
  platform          text not null check (platform in ('youtube', 'tiktok', 'instagram')),
  platform_id       text not null,
  url               text not null,
  title             text,
  thumbnail_url     text,
  creator_id        text references creators (id) on delete set null,
  niche_id          smallint references niches (id),
  country           char(2),
  is_short          boolean,
  duration_sec      integer check (duration_sec >= 0),
  published_at      timestamptz,
  first_seen_at     timestamptz not null default now(),
  source            text not null check (source in ('yt_search', 'yt_chart', 'tt_trends', 'tt_hashtag', 'ig_top', 'ig_recent', 'sample')),
  latest_views      bigint,
  latest_likes      bigint,
  latest_comments   bigint,
  latest_shares     bigint,
  viral_score       real check (viral_score between 0 and 100),
  velocity_per_hour double precision,
  outlier_ratio     double precision,
  engagement_rate   double precision,
  is_viral          boolean not null default false,
  next_check_at     timestamptz,
  sample            boolean not null default false,
  unique (platform, platform_id)
);
create index if not exists videos_feed_idx on videos (platform, niche_id, published_at desc);
create index if not exists videos_score_idx on videos (viral_score desc);
create index if not exists videos_due_idx on videos (platform, next_check_at) where next_check_at is not null and not sample;

create table if not exists video_snapshots (
  id          bigserial primary key,
  video_id    text not null references videos (id) on delete cascade,
  captured_at timestamptz not null default now(),
  views       bigint,
  likes       bigint,
  comments    bigint,
  shares      bigint
);
create index if not exists video_snapshots_video_idx on video_snapshots (video_id, captured_at);

create table if not exists collector_runs (
  id          bigserial primary key,
  platform    text not null check (platform in ('youtube', 'tiktok', 'instagram', 'all')),
  job         text not null,
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  items       integer not null default 0,
  cost_usd    numeric(10, 4) not null default 0,
  quota_units integer not null default 0,
  status      text not null check (status in ('running', 'ok', 'skipped', 'error')),
  error       text
);
create index if not exists collector_runs_started_idx on collector_runs (started_at desc);
create index if not exists collector_runs_platform_month_idx on collector_runs (platform, started_at);

-- YouTube Data API quota per Pacific day (resets at midnight America/Los_Angeles).
create table if not exists quota_ledger (
  day      date primary key,
  units    integer not null default 0,
  searches integer not null default 0
);

-- Instagram allows 30 unique hashtags per rolling 7 days.
create table if not exists ig_hashtag_usage (
  name             text primary key,                 -- lowercase, no '#'
  hashtag_id       text,
  first_queried_at timestamptz not null,
  last_queried_at  timestamptz not null
);

-- ---------------------------------------------------------------- row level security
alter table niches           enable row level security;
alter table creators         enable row level security;
alter table videos           enable row level security;
alter table video_snapshots  enable row level security;
alter table collector_runs   enable row level security;
alter table quota_ledger     enable row level security;
alter table ig_hashtag_usage enable row level security;

drop policy if exists "public read niches" on niches;
create policy "public read niches" on niches for select to anon, authenticated using (true);
drop policy if exists "public read creators" on creators;
create policy "public read creators" on creators for select to anon, authenticated using (true);
drop policy if exists "public read videos" on videos;
create policy "public read videos" on videos for select to anon, authenticated using (true);
drop policy if exists "public read snapshots" on video_snapshots;
create policy "public read snapshots" on video_snapshots for select to anon, authenticated using (true);
-- No insert/update/delete policies anywhere: only the service role writes.

revoke insert, update, delete on niches, creators, videos, video_snapshots from anon, authenticated;
revoke all on collector_runs, quota_ledger, ig_hashtag_usage from anon, authenticated;
