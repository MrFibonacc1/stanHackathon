// The campaign's virality playbook: one object for the tabbed campaign page (videos, hooks, templates, what the
// winners have in common). Assembled from stored trend videos and their analyses; makes no outside calls.
import type { Campaign, CampaignPlaybook, HookGroup, PlaybookVideo, VideoAnalysis, VideoKind } from '../api-client';
import { campaignVideos, storedTrends, TREND_LIMITS } from './index';
import { analysesFor, templateStats, tooLong } from '../video-analysis';

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : 0; };
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
/** "Bold claim / challenge" and "bold claim" are the same hook: first words, lowercased. */
const hookKey = (t: string) => t.toLowerCase().split(/[/,(]| and | with /)[0].replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();

function commonalities(analyses: VideoAnalysis[]): string[] {
  const n = analyses.length;
  if (n < 2) return [];
  const out: string[] = [];
  const most = <T extends string>(xs: (T | undefined)[]) => {
    const c = new Map<string, number>();
    for (const x of xs) if (x) c.set(x.toLowerCase(), (c.get(x.toLowerCase()) ?? 0) + 1);
    return [...c.entries()].sort((a, b) => b[1] - a[1])[0];
  };
  const hook = most(analyses.map((a) => hookKey(a.hook.technique)));
  if (hook && hook[1] >= 2) out.push(`${hook[1]} of ${n} open with a ${hook[0]}.`);
  const spoken = analyses.filter((a) => a.hook.firstWords.trim().length > 0).length;
  out.push(spoken >= n / 2 ? `${spoken} of ${n} have someone talking in the first 10 seconds.` : `${n - spoken} of ${n} open with no talking: the first shot and on-screen text do the work.`);
  const energy = most(analyses.map((a) => a.hook.delivery.energy));
  if (energy && energy[1] >= 2) out.push(`${energy[1]} of ${n} open with ${energy[0]} energy.`);
  const tpl = most(analyses.map((a) => a.editing?.template));
  if (tpl && tpl[1] >= 2) out.push(`${tpl[1]} of ${n} use the "${tpl[0].replace(/_/g, ' ')}" edit template.`);
  const caps = analyses.filter((a) => a.editing && !/^none|no captions/i.test(a.editing.captions)).length;
  const withEdit = analyses.filter((a) => a.editing).length;
  if (withEdit >= 2) out.push(`${caps} of ${withEdit} have captions or text on screen.`);
  const cuts = analyses.map((a) => a.editing?.cutsPerMinute ?? a.structure.cutsPerMinuteEstimate).filter((x): x is number => typeof x === 'number');
  if (cuts.length >= 2) out.push(`They cut about ${Math.round(avg(cuts))} times a minute on average.`);
  const lens = analyses.map((a) => a.durationSeconds).filter((x): x is number => typeof x === 'number' && x > 0);
  if (lens.length >= 2) out.push(`Typical length: ${Math.round(median(lens))} seconds.`);
  const timed = analyses.filter((a) => a.editing?.speedEffects);
  if (timed.length >= 2) {
    const slow = timed.filter((a) => a.editing!.speedEffects!.some((e) => e.kind === 'slow motion')).length;
    const fast = timed.filter((a) => a.editing!.speedEffects!.some((e) => e.kind === 'fast forward' || e.kind === 'speed ramp')).length;
    const spedVoice = timed.filter((a) => a.editing!.voiceSpeed === 'sped up' || a.editing!.voiceSpeed === 'fast').length;
    if (slow >= 2) out.push(`${slow} of ${timed.length} use slow motion on the key moment.`);
    if (fast >= 2) out.push(`${fast} of ${timed.length} speed up part of the footage.`);
    if (spedVoice >= 2) out.push(`${spedVoice} of ${timed.length} have fast or sped-up talking.`);
    if (!slow && !fast) out.push(`None of the ${timed.length} change the playback speed: they play at normal speed.`);
  }
  const loops = analyses.filter((a) => a.editing?.loops).length;
  if (loops >= 2) out.push(`${loops} of ${withEdit} loop back to the start.`);
  const solo = analyses.filter((a) => a.speakerCount <= 1).length;
  out.push(solo > n / 2 ? `${solo} of ${n} have one voice or none.` : `${n - solo} of ${n} have two or more voices.`);
  return out.slice(0, 10);
}

export async function campaignPlaybook(campaign: Campaign): Promise<CampaignPlaybook> {
  const rec = storedTrends(campaign.id);
  const empty = { videos: [], kinds: [], hooks: [], templates: [], triggers: [], takeaways: [], common: [], stats: { videos: 0, analysed: 0, medianViews: 0, totalViews: 0, medianLengthSec: null, avgCutsPerMinute: null, avgVoices: null } };
  if (!rec) return { campaignId: campaign.id, status: 'not_run', search: { queries: [], minViews: TREND_LIMITS.minViews }, ...empty };
  const watchedCount = Object.values(rec.matches ?? {}).filter((m) => m.watched && m.grade >= 2).length;
  const search: CampaignPlaybook['search'] = { queries: rec.queries, ...(rec.matchSpec ? { matchSpec: rec.matchSpec } : {}), ...(rec.funnel ? { funnel: { ...rec.funnel, ...(rec.funnel.confirmed == null && watchedCount ? { confirmed: watchedCount } : {}) } } : {}), ...(rec.ranAt ? { ranAt: rec.ranAt } : {}), minViews: TREND_LIMITS.minViews };
  if (rec.status === 'pending') return { campaignId: campaign.id, status: 'searching', search, ...empty };
  if (rec.status === 'skipped') return { campaignId: campaign.id, status: 'skipped', ...(rec.reason ? { reason: rec.reason } : {}), search, ...empty };

  const vids = (await campaignVideos(campaign.id, 24)).filter((v) => !tooLong(v));
  const analyses = new Map(analysesFor(vids.map((v) => v.id)).map((a) => [a.videoId, a]));
  const perDay = (v: (typeof vids)[number]) => Math.round((v.latestViews ?? 0) / Math.max(1, (Date.now() - Date.parse(v.publishedAt ?? v.firstSeenAt)) / 86_400_000));
  const videos: PlaybookVideo[] = vids.map((v) => {
    const subs = v.creator?.followers;
    return {
      video: v, match: rec.matches?.[v.id] ?? null, viewsPerDay: perDay(v), analysis: analyses.get(v.id) ?? null,
      ...(subs && subs > 0 ? { timesSubscribers: Math.round(((v.latestViews ?? 0) / subs) * 10) / 10 } : {}),
    };
  });
  if (search.funnel) search.funnel = { ...search.funnel, shown: videos.length };
  const analysed = videos.filter((x) => x.analysis).map((x) => x.analysis!);
  const viewsOf = new Map(vids.map((v) => [v.id, v.latestViews ?? 0]));

  const kindMap = new Map<VideoKind, number[]>();
  for (const x of videos) { const k = x.match?.kind ?? 'other'; kindMap.set(k, [...(kindMap.get(k) ?? []), x.video.latestViews ?? 0]); }
  const kinds = [...kindMap.entries()].map(([kind, vs]) => ({ kind, count: vs.length, avgViews: Math.round(avg(vs)) })).sort((a, b) => b.count - a.count);

  const hookMap = new Map<string, HookGroup>();
  for (const x of videos) {
    const a = x.analysis; if (!a?.hook.technique) continue;
    const key = hookKey(a.hook.technique);
    const g = hookMap.get(key) ?? hookMap.set(key, { technique: cap(key), count: 0, avgViews: 0, examples: [] }).get(key)!;
    g.count++;
    g.examples.push({
      videoId: a.videoId, title: x.video.title ?? '', url: x.video.url, views: x.video.latestViews ?? 0,
      firstWords: a.hook.firstWords, onScreen: a.hook.onScreen, ...(a.hook.onScreenText ? { onScreenText: a.hook.onScreenText } : {}), why: a.hook.whyItHooks,
      delivery: [a.hook.delivery.tone, a.hook.delivery.pace && `${a.hook.delivery.pace} pace`, a.hook.delivery.energy && `${a.hook.delivery.energy} energy`].filter(Boolean).join(', '),
    });
  }
  const hooks = [...hookMap.values()].map((g) => ({ ...g, avgViews: Math.round(avg(g.examples.map((e) => e.views))), examples: g.examples.sort((a, b) => b.views - a.views).slice(0, 4) }))
    .sort((a, b) => b.avgViews * Math.sqrt(b.count) - a.avgViews * Math.sqrt(a.count));

  const trig = new Map<string, { trigger: string; count: number; examples: string[] }>();
  for (const a of analysed) for (const t of a.viralityTriggers) {
    const k = hookKey(t.trigger) || t.trigger.toLowerCase();
    const cur = trig.get(k) ?? trig.set(k, { trigger: cap(k), count: 0, examples: [] }).get(k)!;
    cur.count++; if (cur.examples.length < 3) cur.examples.push(t.evidence);
  }
  // Speed trends: how fast the talking is, and where slow motion / fast forward is used.
  const timed = analysed.filter((a) => a.editing?.speedEffects);
  const titleOf = new Map(vids.map((v) => [v.id, v.title ?? '']));
  const voiceMap = new Map<string, number[]>(), fxMap = new Map<string, { views: number[]; examples: Array<{ videoId: string; title: string; at: string; note: string }> }>();
  for (const a of timed) {
    const k = a.editing!.voiceSpeed ?? 'normal';
    voiceMap.set(k, [...(voiceMap.get(k) ?? []), viewsOf.get(a.videoId) ?? 0]);
    for (const kind of new Set(a.editing!.speedEffects!.map((e) => e.kind))) {
      const g = fxMap.get(kind) ?? fxMap.set(kind, { views: [], examples: [] }).get(kind)!;
      const first = a.editing!.speedEffects!.find((e) => e.kind === kind)!;
      g.views.push(viewsOf.get(a.videoId) ?? 0);
      if (g.examples.length < 3) g.examples.push({ videoId: a.videoId, title: titleOf.get(a.videoId) ?? '', at: first.start, note: first.note });
    }
  }
  const wpm = timed.map((a) => a.editing!.wordsPerMinute).filter((x): x is number => typeof x === 'number' && x > 0);
  const speed: CampaignPlaybook['speed'] = timed.length ? {
    of: timed.length,
    voice: [...voiceMap.entries()].map(([kind, vs]) => ({ kind, count: vs.length, avgViews: Math.round(avg(vs)) })).sort((a, b) => b.count - a.count),
    avgWordsPerMinute: wpm.length ? Math.round(avg(wpm)) : null,
    effects: [...fxMap.entries()].map(([kind, g]) => ({ kind, videos: g.views.length, avgViews: Math.round(avg(g.views)), examples: g.examples })).sort((a, b) => b.videos - a.videos),
    normalSpeed: timed.filter((a) => !a.editing!.speedEffects!.length).length,
  } : undefined;
  const lens = analysed.map((a) => a.durationSeconds ?? 0).filter((x) => x > 0);
  const cuts = analysed.map((a) => a.editing?.cutsPerMinute ?? a.structure.cutsPerMinuteEstimate).filter((x): x is number => typeof x === 'number');
  const allViews = videos.map((x) => x.video.latestViews ?? 0);
  return {
    campaignId: campaign.id, status: videos.length ? 'ready' : 'empty', ...(rec.reason ? { reason: rec.reason } : {}), search, videos, kinds, hooks,
    templates: templateStats(analysed, new Map(vids.map((v) => [v.id, v]))),
    triggers: [...trig.values()].sort((a, b) => b.count - a.count).slice(0, 8),
    takeaways: [...new Set(analysed.sort((a, b) => (viewsOf.get(b.videoId) ?? 0) - (viewsOf.get(a.videoId) ?? 0)).flatMap((a) => a.scriptTakeaways.slice(0, 2)))].slice(0, 8),
    common: commonalities(analysed),
    ...(speed ? { speed } : {}),
    stats: {
      videos: videos.length, analysed: analysed.length, medianViews: Math.round(median(allViews)), totalViews: allViews.reduce((a, b) => a + b, 0),
      medianLengthSec: lens.length ? Math.round(median(lens)) : null, avgCutsPerMinute: cuts.length ? Math.round(avg(cuts)) : null,
      avgVoices: analysed.length ? Math.round(avg(analysed.map((a) => a.speakerCount)) * 10) / 10 : null,
      ...(analysed.length ? { talking: { count: analysed.filter((a) => a.speakerCount > 0).length, of: analysed.length } } : {}),
    },
  };
}
