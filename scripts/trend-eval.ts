/**
 * Evaluation loop for campaign trend search (docs/plan/campaign-trends.md).
 * For each test campaign: write phrases → search YouTube → filter → grade → then have Gemini WATCH the top results
 * and say whether each one is truly on-topic. Reports precision, language and view checks, and what was missed.
 * Runs the app's own `discover` step live (3-4 YouTube searches per campaign, plus watching the top results) and
 * prints what a creator would see. Nothing is saved to campaigns; only the YouTube quota ledger is updated.
 *   npx tsx scripts/trend-eval.ts [--only=id,id] [--top=8]
 */
import fs from 'node:fs';
import path from 'node:path';
for (const f of ['.env.local', '.env']) { try { process.loadEnvFile(f); } catch { /* optional */ } }

import type { Campaign } from '../src/lib/api-client';

const CACHE = path.join(process.cwd(), '.eval-cache');
fs.mkdirSync(CACHE, { recursive: true });
const args = new Map(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? '1']; }));
const TOP = Number(args.get('top') ?? 8);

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
  { ...base, id: 'eval-budget', brand: 'YNAB', title: 'Give every dollar a job', category: 'finance',
    brief: 'YNAB is a budgeting app. Film a relatable short about budgeting your paycheck, paying off debt, or the moment your budget finally worked.' },
  { ...base, id: 'eval-bands', brand: 'Bodylastics', title: 'Full body workout with resistance bands', category: 'fitness',
    brief: 'Bodylastics makes stackable resistance bands for home workouts. Show a quick resistance band exercise routine or a clever way to use bands instead of weights.' },
  { ...base, id: 'eval-keyboard', brand: 'Keychron', title: 'The sound of a great keyboard', category: 'tech',
    brief: 'Keychron makes mechanical keyboards. Film a typing sound test, a desk setup reveal, or modding your keyboard for a better sound.' },
  { ...base, id: 'eval-farm', brand: 'Stardew Valley', title: 'Cozy farm moments', category: 'gaming',
    brief: 'Stardew Valley is a cozy farming simulation game. Film your farm tour, a funny moment with villagers, or a tip new players do not know.' },
  { ...base, id: 'eval-dogtoy', brand: 'KONG', title: 'Dogs vs the toughest toy', category: 'pets',
    brief: 'KONG makes durable rubber dog toys you stuff with treats. Film your dog trying a KONG for the first time or a clever way to fill it.' },
];

(async () => {
  const { syncData, flushData } = await import('../src/lib/data/files');
  await syncData({ force: true }); // the shared YouTube quota ledger must be current, and our usage must be saved
  const { campaignQueries, discover, TREND_LIMITS } = await import('../src/lib/campaign-trends');
  const { isEnglish } = await import('../src/lib/campaign-trends/relevance');
  const { getViralStore } = await import('../src/lib/viral/store');
  const only = args.get('only')?.split(',');
  const summary: string[] = [];
  let totalShown = 0, thin = 0;
  for (const c of CAMPAIGNS.filter((x) => !only || only.includes(x.id))) {
    const t0 = Date.now();
    const { queries, source } = await campaignQueries(c);
    const d = await discover(c, queries);
    const views = (id: string) => Number(d.pool.get(id)?.v.statistics?.viewCount ?? 0);
    const shown = d.sel.kept.filter((x) => d.sel.watchedOk.has(x.v.id));
    const verdicts = [...d.sel.verdicts.values()].filter((v) => v.kind !== 'unwatched');
    const offTopic = [...d.sel.verdicts.entries()].filter(([, v]) => v.kind !== 'unwatched' && !v.onTopic);
    const notEnglish = [...d.sel.verdicts.entries()].filter(([, v]) => v.kind !== 'unwatched' && v.onTopic && !isEnglish(v.language));
    const kinds = new Map<string, number>();
    for (const x of shown) kinds.set(d.sel.grades.get(x.v.id)!.kind, (kinds.get(d.sel.grades.get(x.v.id)!.kind) ?? 0) + 1);
    totalShown += shown.length; if (shown.length < 6) thin++;
    console.log(`\n${c.id}  ${Math.round((Date.now() - t0) / 1000)}s  [${source}] ${JSON.stringify(queries)}`);
    console.log(`   product type: ${d.spec.productType} | on-topic means: ${d.spec.subject.slice(0, 140)}`);
    console.log(`   funnel: found ${d.funnel.found} → English ${d.funnel.english} → 100K+ ${d.funnel.viral} → text on-topic ${d.funnel.onTopic} → watched ${verdicts.length}: confirmed ${shown.length}, off-topic ${offTopic.length}, not English ${notEnglish.length}${d.reason ? ` | ${d.reason}` : ''}`);
    console.log(`   SHOWN ${shown.length}: min views ${shown.length ? Math.min(...shown.map((x) => views(x.v.id))).toLocaleString() : '-'}, about the product itself ${shown.filter((x) => d.sel.grades.get(x.v.id)!.product).length}, kinds ${JSON.stringify([...kinds.entries()])}`);
    for (const x of shown.slice(0, TOP)) console.log(`     ${views(x.v.id).toLocaleString().padStart(12)}  ${d.sel.grades.get(x.v.id)!.kind.padEnd(13)} ${x.cand.title.slice(0, 70)}`);
    for (const [id, v] of offTopic.slice(0, 4)) console.log(`     dropped (off-topic): "${d.pool.get(id)!.cand.title.slice(0, 50)}" → ${v.shows.slice(0, 90)}`);
    for (const [id, v] of notEnglish.slice(0, 3)) console.log(`     dropped (${v.language}): "${d.pool.get(id)!.cand.title.slice(0, 60)}"`);
    summary.push(`${c.id.padEnd(16)} shown ${String(shown.length).padStart(2)}  searches ${d.searched}`);
  }
  console.log(`\nSUMMARY\n${summary.join('\n')}\ntotal shown ${totalShown}; campaigns with fewer than 6: ${thin}; quota ${JSON.stringify(await getViralStore().getYoutubeUsage(new Date()))}; min views rule ${TREND_LIMITS.minViews.toLocaleString()}`);
  await flushData();
})().catch((e) => { console.error('FAILED', e); process.exitCode = 1; });
