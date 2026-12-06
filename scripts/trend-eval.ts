/**
 * Evaluation loop for campaign trend search (docs/plan/campaign-trends.md).
 * For each test campaign: write phrases → search YouTube → filter → grade → then have Gemini WATCH the top results
 * and say whether each one is truly on-topic. Reports precision, language and view checks, and what was missed.
 * Raw search results and watch verdicts are cached in .eval-cache/, so re-runs after changing the filters or the
 * grader cost no YouTube searches.
 *   npx tsx scripts/trend-eval.ts [--only=id] [--fresh-grades] [--top=12] [--no-watch] [--order=relevance]
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
for (const f of ['.env.local', '.env']) { try { process.loadEnvFile(f); } catch { /* optional */ } }

import type { Campaign, MatchSpec } from '../src/lib/api-client';

const CACHE = path.join(process.cwd(), '.eval-cache');
fs.mkdirSync(CACHE, { recursive: true });
const args = new Map(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? '1']; }));
const TOP = Number(args.get('top') ?? 12);
const cached = async <T>(name: string, make: () => Promise<T>, fresh = false): Promise<T> => {
  const file = path.join(CACHE, `${name}.json`);
  if (!fresh && fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
  const v = await make();
  fs.writeFileSync(file, JSON.stringify(v));
  return v;
};
const h = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 10);

const base = { niche: 'creator_media', reward: 'x', introBonus: 'y', createdAt: '2026-12-01T00:00:00Z' } as const;
export const CAMPAIGNS: Campaign[] = [
  { ...base, id: 'eval-chameleon', brand: 'Meccha Chameleon', title: 'Hide in plain sight with your friends', category: 'gaming',
    brief: 'MECCHA CHAMELEON is an indie multiplayer hide and seek game: paint yourself to blend into the map while your friends hunt you. Film a funny round with friends.' },
  { ...base, id: 'eval-lethal', brand: 'Lethal Company', title: 'Scariest and funniest co-op moments', category: 'gaming',
    brief: 'Lethal Company is a co-op horror game where a crew scavenges abandoned moons for scrap. Film your funniest or scariest moment with friends using proximity voice chat.' },
  { ...base, id: 'eval-airfryer', brand: 'Ninja', title: 'Air fryer recipes in under 60 seconds', category: 'food',
    brief: 'Show a quick, tasty recipe made in a Ninja air fryer. Crispy results, simple ingredients, and the finished dish in the first seconds.' },
  { ...base, id: 'eval-serum', brand: 'CeraVe', title: 'Vitamin C serum morning routine', category: 'beauty',
    brief: 'Show how you use the CeraVe vitamin C serum in your morning skincare routine and the glow after a few weeks. Honest first impressions welcome.' },
  { ...base, id: 'eval-duolingo', brand: 'Duolingo', title: 'Learn a language streak challenge', category: 'education',
    brief: 'Duolingo is a language learning app. Film a funny or relatable video about keeping your streak, the owl reminders, or trying to speak the language you are learning.' },
  { ...base, id: 'eval-dogtoy', brand: 'KONG', title: 'Dogs vs the toughest toy', category: 'pets',
    brief: 'KONG makes durable rubber dog toys you stuff with treats. Film your dog trying a KONG for the first time or a clever way to fill it.' },
];

interface Verdict { onTopic: boolean; shows: string; language: string; kind: string }

(async () => {
  const { campaignQueries, searchCandidates, filterCandidates, selectOnTopic, TREND_LIMITS } = await import('../src/lib/campaign-trends');
  const { matchSpec, gradeCandidates, isEnglish } = await import('../src/lib/campaign-trends/relevance');
  const { getViralStore } = await import('../src/lib/viral/store');
  const { readViralEnv } = await import('../src/lib/viral/config');
  const { YoutubeApi, YoutubeQuota } = await import('../src/lib/viral/collectors/youtube');
  const { watchVideo } = await import('../src/lib/video-analysis');
  const { syncData, flushData } = await import('../src/lib/data/files');
  await syncData({ force: true }); // the shared YouTube quota ledger must be current, and our usage must be saved
  const store = getViralStore(); const now = new Date(); const env = readViralEnv();
  const quota = new YoutubeQuota(store, now);
  const api = new YoutubeApi({ store, now, fetch, env, log: () => {} }, quota, env.youtubeApiKey!);
  const order = (args.get('order') as 'viewCount' | 'relevance') ?? 'viewCount';
  const rows: string[] = [];
  const report: Record<string, unknown> = {};

  for (const c of CAMPAIGNS.filter((x) => !args.has('only') || x.id === args.get('only'))) {
    const queries = await cached(`${c.id}.queries.${args.get('qv') ?? 'v1'}`, () => campaignQueries(c));
    const raw = await cached(`${c.id}.raw.${order}.${h(queries.queries.join('|'))}`, async () => {
      const r = await searchCandidates(queries.queries, c.category, { api, quota, region: 'US', publishedAfter: new Date(now.getTime() - TREND_LIMITS.windowDays * 86_400_000).toISOString(), order });
      if (r.reason) console.log('  !', r.reason);
      return r.raw;
    });
    const { pool, funnel } = filterCandidates(raw);
    const spec: MatchSpec = await cached(`${c.id}.spec.${args.get('sv') ?? 'v1'}`, () => matchSpec(c), args.has('fresh-grades'));
    // Same selection code as the app; the watcher and grader are wrapped with a disk cache.
    const watchCached: typeof watchVideo = async (url, prompt, schema) => cached(`watch3.${url.split('v=')[1]}.${h(prompt)}`, () => watchVideo(url, prompt, schema));
    const gradeCached: typeof gradeCandidates = async (cc, sp, items) => new Map(await cached(`${c.id}.grades.${args.get('gv') ?? 'v1'}.${h(items.map((x) => x.id).join())}`, async () => [...(await gradeCandidates(cc, sp, items)).entries()], args.has('fresh-grades')));
    const textOnly = await selectOnTopic(c, spec, new Map(pool), { verify: false, grade: gradeCached });
    const sel = args.has('no-watch') ? textOnly : await selectOnTopic(c, spec, new Map(pool), { verify: true, grade: gradeCached, watch: watchCached });
    const grades = sel.grades;
    const views = (id: string) => Number(pool.get(id)!.v.statistics?.viewCount ?? 0);
    const kept = sel.kept.map((x) => x.cand);
    const top = kept.slice(0, TOP);
    // How good was the text-only grade? (its top results vs what watching said)
    const textTop = textOnly.kept.slice(0, 16);
    let watched = 0, ok = 0, english = 0; const misses: string[] = [], falseNeg: string[] = [];
    for (const x of textTop) {
      const v = sel.verdicts.get(x.v.id); if (!v || v.kind === 'unwatched') continue;
      watched++; if (v.onTopic) ok++; else misses.push(`     ✗ ${views(x.v.id).toLocaleString()} "${x.cand.title.slice(0, 60)}" → ${v.shows.slice(0, 110)}`);
      if (isEnglish(v.language)) english++; else if (v.onTopic) misses.push(`     ✗ not English (${v.language}) ${views(x.v.id).toLocaleString()} "${x.cand.title.slice(0, 60)}"`);
    }
    const rescued = [...sel.verdicts.entries()].filter(([id, v]) => v.onTopic && isEnglish(v.language) && !textOnly.kept.some((x) => x.v.id === id));
    for (const [id] of rescued) falseNeg.push(`     + rescued ${views(id).toLocaleString()} "${pool.get(id)!.cand.title.slice(0, 70)}"`);
    const minViews = top.length ? Math.min(...top.map((x) => views(x.id))) : 0;
    rows.push(`\n${c.id}  [${queries.source}] ${JSON.stringify(queries.queries)}\n   spec: ${spec.productType} | ${spec.subject.slice(0, 120)}\n   funnel: found ${funnel.found} → english ${funnel.english} → 100K+ ${funnel.viral} → text on-topic ${textOnly.kept.length} (product ${kept.filter((x) => grades.get(x.id)?.product).length})\n   top ${top.length}: text-grade precision ${watched ? Math.round((ok / watched) * 100) : '-'}% (${ok}/${watched} watched), English ${english}/${watched}, FINAL list ${kept.length} (watched-confirmed ${sel.watchedOk.size}), min views ${minViews.toLocaleString()}`
      + (misses.length ? `\n   dropped after watching:\n${misses.join('\n')}` : '') + (falseNeg.length ? `\n   rescued by watching:\n${falseNeg.join('\n')}` : '')
      + `\n   top 5: ${top.slice(0, 5).map((x) => `${(views(x.id) / 1e6).toFixed(1)}M "${x.title.slice(0, 40)}"`).join(' | ')}`);
    report[c.id] = { queries: queries.queries, funnel, kept: kept.length, watched, ok, english, minViews, misses, falseNeg };
  }
  console.log(rows.join('\n'));
  const tot = Object.values(report) as Array<{ watched: number; ok: number; kept: number }>;
  const w = tot.reduce((s, r) => s + r.watched, 0), o = tot.reduce((s, r) => s + r.ok, 0);
  console.log(`\nOVERALL precision ${w ? Math.round((o / w) * 100) : '-'}% (${o}/${w}); campaigns with <5 results: ${tot.filter((r) => r.kept < 5).length}; searches used today: ${JSON.stringify(await store.getYoutubeUsage(now))}`);
  fs.writeFileSync(path.join(CACHE, `report.${Date.now()}.json`), JSON.stringify(report, null, 1));
  await flushData();
})().catch((e) => { console.error('FAILED', e); process.exitCode = 1; });
