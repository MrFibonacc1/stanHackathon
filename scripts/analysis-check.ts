/**
 * Consistency check for the video analysis: runs the full analysis on a few videos with two models and compares
 * the fields we show (first words, voice count, edit template, moments). Disagreement = fields not to trust yet.
 *   npx tsx scripts/analysis-check.ts <youtubeId> [<youtubeId> ...] [--a=google/gemini-3.8-flash] [--b=google/gemini-4-hydrogen]
 * Results are cached in .eval-cache/.
 */
import fs from 'node:fs';
import path from 'node:path';
for (const f of ['.env.local', '.env']) { try { process.loadEnvFile(f); } catch { /* optional */ } }
process.env.WEFT_MIRROR = 'off';
const CACHE = path.join(process.cwd(), '.eval-cache'); fs.mkdirSync(CACHE, { recursive: true });
const flags = new Map(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const [k, v] = a.slice(2).split('='); return [k, v ?? '1']; }));
const ids = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const A = flags.get('a') ?? 'google/gemini-3.8-flash', B = flags.get('b') ?? 'google/gemini-4-hydrogen';
const toSec = (t: string) => { const m = /^(\d+):(\d\d)$/.exec(t ?? ''); return m ? +m[1] * 60 + +m[2] : -1; };
const words = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2));
const overlap = (a: string, b: string) => { const x = words(a), y = words(b); const n = [...x].filter((w) => y.has(w)).length; return x.size && y.size ? n / Math.min(x.size, y.size) : (x.size === y.size ? 1 : 0); };

(async () => {
  const { watchVideo, ANALYSIS_PROMPT, RESPONSE_SCHEMA, parseAnalysis } = await import('../src/lib/video-analysis');
  const run = async (id: string, model: string) => {
    const file = path.join(CACHE, `analysis.${id}.${model.replace(/[^a-z0-9.]/gi, '_')}.${flags.get('pv') ?? 'v1'}.json`);
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
    process.env.OPENROUTER_VIDEO_MODEL = model;
    const r = await watchVideo(`https://www.youtube.com/watch?v=${id}`, ANALYSIS_PROMPT, RESPONSE_SCHEMA);
    const a = parseAnalysis(r.parsed);
    fs.writeFileSync(file, JSON.stringify(a));
    return a;
  };
  let n = 0; const agree = { firstWords: 0, voices: 0, template: 0, moments: 0, technique: 0, duration: 0 };
  for (const id of ids) {
    try {
      const [a, b] = await Promise.all([run(id, A), run(id, B)]);
      n++;
      const fw = overlap(a.hook.firstWords, b.hook.firstWords);
      const ma = a.moments.map((m: { start: string }) => toSec(m.start)), mb = b.moments.map((m: { start: string }) => toSec(m.start));
      const mom = ma.length ? ma.filter((t: number) => mb.some((u: number) => Math.abs(u - t) <= 3)).length / ma.length : 0;
      const dur = a.durationSeconds && b.durationSeconds ? Math.abs(a.durationSeconds - b.durationSeconds) <= 3 : false;
      if (fw >= 0.7) agree.firstWords++; if (a.speakerCount === b.speakerCount) agree.voices++; if (a.editing?.template === b.editing?.template) agree.template++;
      if (mom >= 0.6) agree.moments++; if (overlap(a.hook.technique, b.hook.technique) >= 0.5) agree.technique++; if (dur) agree.duration++;
      console.log(`\n${id}  dur ${a.durationSeconds}/${b.durationSeconds}s`);
      console.log(`  first words  ${Math.round(fw * 100)}%  A: "${a.hook.firstWords.slice(0, 90)}"\n                    B: "${b.hook.firstWords.slice(0, 90)}"`);
      console.log(`  voices       A ${a.speakerCount} (${a.speakers.map((s: { label: string }) => s.label).join(', ')})  B ${b.speakerCount} (${b.speakers.map((s: { label: string }) => s.label).join(', ')})`);
      console.log(`  hook         A ${a.hook.technique} | B ${b.hook.technique}`);
      console.log(`  template     A ${a.editing?.template} "${a.editing?.templateLabel}" | B ${b.editing?.template} "${b.editing?.templateLabel}"`);
      console.log(`  cuts/min     A ${a.editing?.cutsPerMinute} | B ${b.editing?.cutsPerMinute};  captions A ${a.editing?.captions} | B ${b.editing?.captions}`);
      console.log(`  moments      ${Math.round(mom * 100)}% within 3s  A [${a.moments.map((m: { start: string; type: string }) => `${m.start} ${m.type}`).join(', ')}]  B [${b.moments.map((m: { start: string; type: string }) => `${m.start} ${m.type}`).join(', ')}]`);
    } catch (e) { console.log(id, 'failed:', (e as Error).message); }
  }
  console.log(`\nAGREEMENT over ${n} videos (${A} vs ${B}):`, Object.entries(agree).map(([k, v]) => `${k} ${v}/${n}`).join(', '));
})();
