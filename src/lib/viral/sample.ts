// Deterministic, clearly fake demo dataset so the feed works without API keys.
// Every video: source 'sample', sample: true, URL on example.com, title prefixed "Sample:".
// About 300 videos (10 niches x 3 platforms x 10) with multi-snapshot histories that follow the
// re-check schedule, so velocity, outlier ratios and scores vary realistically.
import type { VideoPlatform } from '../api-client';
import { rescore, upsertObservations, type Observation } from './ingest';
import { NICHES } from './niches';
import { checkIntervalHours } from './schedule';
import { MemoryViralStore, type ViralStore } from './store';

const HOUR_MS = 3_600_000;
const SEED = 20261205;
const PER_CELL = 10;          // videos per niche x platform
const CREATORS_PER_CELL = 4;
const COUNTRIES: Record<VideoPlatform, string[]> = {
  youtube: ['US', 'US', 'CA', 'GB'], tiktok: ['US', 'US', 'JP', 'VN', 'TH', 'ID'], instagram: ['US', 'GB', 'CA'],
};
const HOOKS = [
  'I tried this for 30 days', 'Nobody talks about this', 'The 10-second trick', 'Watch until the end', 'Day 1 vs day 100',
  'Rating every', 'POV: you finally', 'This changed everything about', 'Stop doing this with', 'The easiest way to start',
];

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const SAMPLE_URL_PREFIX = 'https://example.com/sample/';

/** Builds the sample dataset in a fresh in-memory store as of `now` (same `now`, same data). */
export async function buildSampleStore(now: Date): Promise<MemoryViralStore> {
  const rand = mulberry32(SEED);
  const between = (a: number, b: number) => a + (b - a) * rand();
  const pick = <T,>(arr: readonly T[]) => arr[Math.floor(rand() * arr.length)];
  const logUniform = (a: number, b: number) => Math.exp(between(Math.log(a), Math.log(b)));
  const nowMs = now.getTime();
  const mem = new MemoryViralStore();
  const byTime = new Map<number, Observation[]>();

  for (const niche of NICHES) {
    for (const platform of ['youtube', 'tiktok', 'instagram'] as const) {
      const creators = Array.from({ length: CREATORS_PER_CELL }, (_, i) => {
        const followers = Math.round(logUniform(4_000, 3_000_000));
        // Instagram has no views: medianViews holds the creator's median likes
        const median = Math.round(followers * (platform === 'instagram' ? between(0.01, 0.05) : between(0.05, 0.5)));
        const handle = `sample_${niche.name}_${platform.slice(0, 2)}${i + 1}`;
        return { platformId: `sample-${platform}-${niche.name}-c${i + 1}`, handle, displayName: `Sample ${niche.label} Creator ${i + 1}`, followers, medianViews: median };
      });
      for (let i = 0; i < PER_CELL; i++) {
        const creator = pick(creators);
        const platformId = `sample-${niche.name}-${platform}-${String(i + 1).padStart(2, '0')}`;
        const ageH = rand() < 0.3 ? between(0.5, 24) : between(24, 6.8 * 24);
        const published = nowMs - ageH * HOUR_MS;
        const outlier = rand() < 0.06;
        const multiplier = outlier ? between(12, 40) : logUniform(0.15, 4);
        const final = creator.medianViews * multiplier;
        const tau = between(6, 48);                     // hours to ~63% of final reach
        const curve = (h: number) => final * (1 - Math.exp(-Math.max(0, h) / tau));
        const likeRate = between(0.02, 0.12), commentRate = between(0.001, 0.01), shareRate = between(0.002, 0.02);
        const durationSec = platform === 'youtube' && rand() < 0.2 ? Math.round(between(300, 900)) : Math.round(between(8, 90));
        const base: Omit<Observation, 'views' | 'likes' | 'comments' | 'shares'> = {
          platform, platformId, source: 'sample',
          url: `${SAMPLE_URL_PREFIX}${platform}/${platformId}`,
          title: `Sample: ${pick(HOOKS)} ${niche.label.toLowerCase()} (${platform} #${i + 1})`,
          publishedAt: new Date(published).toISOString(),
          durationSec, isShort: platform === 'youtube' ? durationSec <= 180 : true,
          country: pick(COUNTRIES[platform]), nicheName: niche.name,
          creator,
        };
        // first seen shortly after publishing, then re-checked on the age schedule
        let t = published + between(0.2, Math.min(3, ageH * 0.8)) * HOUR_MS;
        let taken = 0;
        while (t <= nowMs) {
          const h = (t - published) / HOUR_MS;
          const reach = curve(h);
          const o: Observation = platform === 'instagram'
            ? { ...base, likes: Math.round(reach), comments: Math.round(reach * commentRate * 4) }
            : { ...base, views: Math.round(reach), likes: Math.round(reach * likeRate), comments: Math.round(reach * commentRate),
                ...(platform === 'tiktok' ? { shares: Math.round(reach * shareRate) } : {}) };
          const key = Math.round(t / 60_000) * 60_000;   // minute resolution
          (byTime.get(key) ?? byTime.set(key, []).get(key)!).push(o);
          taken++;
          const every = checkIntervalHours(h) ?? 24;
          // a video too young for its second scheduled check was just re-checked now
          t = taken === 1 && t + every * HOUR_MS > nowMs && t < nowMs ? nowMs : t + every * HOUR_MS;
        }
      }
    }
  }
  for (const time of [...byTime.keys()].sort((a, b) => a - b)) {
    await upsertObservations(mem, byTime.get(time)!, new Date(time));
  }
  await rescore(mem, { all: true }, now);
  return mem;
}

/** Removes every sample video (and its snapshots and now-unused creators). */
export async function clearSample(store: ViralStore): Promise<number> {
  const ids = (await store.listVideos({ sample: true })).map((v) => v.id);
  return ids.length ? store.deleteVideos(ids) : 0;
}

/** Replaces any existing sample data in `store` with a fresh dataset as of `now`. */
export async function writeSample(store: ViralStore, now: Date = new Date(Math.floor(Date.now() / HOUR_MS) * HOUR_MS)): Promise<{ videos: number; snapshots: number }> {
  const mem = await buildSampleStore(now);
  await clearSample(store);
  const videos = await mem.listVideos();
  const snaps = await mem.getSnapshotsFor(videos.map((v) => v.id));
  const all = [...snaps.values()].flat();
  await store.putCreators(await mem.listCreators());
  await store.putVideos(videos);
  await store.appendSnapshots(all);
  return { videos: videos.length, snapshots: all.length };
}
