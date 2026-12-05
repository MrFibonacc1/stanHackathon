/**
 * Copies the local data folder (<WEFT_DATA_DIR or ./data>) into Supabase table weft_files, so a deployed
 * site starts with today's demo data. Run once: npm run data:push
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local. Overwrites rows with the same path.
 */
import fs from 'node:fs';
import path from 'node:path';
for (const f of ['.env.local', '.env']) {
  try { process.loadEnvFile(f); } catch { /* optional */ }
}

async function main() {
  const { dataDir } = await import('../src/lib/data/files');
  const { adminClient, supabaseAdminConfigured } = await import('../src/lib/supabase/admin');
  if (!supabaseAdminConfigured()) throw new Error('Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local first.');
  const root = dataDir();
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.json')) files.push(p);
    }
  };
  walk(root);
  const db = adminClient();
  let bytes = 0;
  for (const abs of files) {
    const rel = path.relative(root, abs).split(path.sep).join('/');
    const content = fs.readFileSync(abs, 'utf8');
    const { error } = await db.from('weft_files').upsert({ path: rel, content, deleted: false }, { onConflict: 'path' });
    if (error) throw new Error(`${rel}: ${error.message}`);
    bytes += content.length;
    console.log(`pushed ${rel} (${Math.round(content.length / 1024)} KB)`);
  }
  console.log(`done: ${files.length} files, ${Math.round(bytes / 1024)} KB`);
}

main().catch((err) => { console.error((err as Error).message); process.exitCode = 1; });
