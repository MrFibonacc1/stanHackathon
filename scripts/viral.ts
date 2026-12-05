/**
 * Viral video tracker CLI. Writes to the JSON store (<WEFT_DATA_DIR or ./data>/viral).
 *   npx tsx scripts/viral.ts <job>        run one job (e.g. yt:discover, tt:trends, recheck, score)
 *   npx tsx scripts/viral.ts all          every collector job, then recheck, then score
 *   npx tsx scripts/viral.ts list         list registered jobs
 *   npx tsx scripts/viral.ts sample       (re)generate the clearly fake demo dataset
 *   npx tsx scripts/viral.ts sample --clear   remove the demo dataset
 * Package scripts: `npm run viral:job -- <job>`, `npm run viral:sample [-- --clear]`.
 */
import { listJobs, runJob } from '../src/lib/viral/jobs';
import { clearSample, writeSample } from '../src/lib/viral/sample';
import { getViralStore, viralDataDir } from '../src/lib/viral/store';
import { flushData, syncData } from '../src/lib/data/files';

for (const f of ['.env.local', '.env']) {
  try { process.loadEnvFile(f); } catch { /* optional */ }
}

async function main(argv: string[]): Promise<number> {
  const [cmd, ...rest] = argv;
  const store = getViralStore();
  if (!cmd || cmd === 'help' || cmd === '--help') {
    console.log('usage: viral.ts <job>|all|list|sample [--clear]');
    console.log('jobs:', listJobs().map((j) => j.name).join(', '));
    return cmd ? 0 : 1;
  }
  if (cmd === 'list') {
    for (const j of listJobs()) console.log(`${j.name}\t${j.platform}`);
    return 0;
  }
  if (cmd === 'sample') {
    if (rest.includes('--clear')) {
      const n = await clearSample(store);
      console.log(`removed ${n} sample videos from ${viralDataDir()}`);
    } else {
      const r = await writeSample(store);
      console.log(`wrote ${r.videos} sample videos and ${r.snapshots} snapshots to ${viralDataDir()}`);
    }
    return 0;
  }
  const names = cmd === 'all'
    ? [...listJobs().map((j) => j.name).filter((n) => n !== 'recheck' && n !== 'score'), 'recheck', 'score']
    : [cmd];
  let failed = 0;
  for (const name of names) {
    const run = await runJob(name);
    const extra = [run.costUsd ? `$${run.costUsd.toFixed(4)}` : '', run.quotaUnits ? `${run.quotaUnits} units` : '', run.error ?? '']
      .filter(Boolean).join(' · ');
    console.log(`${name}: ${run.status}, ${run.items} items${extra ? ` (${extra})` : ''}`);
    if (run.status === 'error') failed++;
  }
  return failed ? 1 : 0;
}

// With Supabase configured: start from the shared data and push every write before exiting.
syncData().then(() => main(process.argv.slice(2))).then(async (code) => { await flushData(); process.exitCode = code; }, (err) => {
  console.error((err as Error).message);
  process.exitCode = 1;
});
