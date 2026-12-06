// Video ideas a creator picks from for a campaign (GET/POST /api/campaigns/[id]/ideas).
// Built from the brief, the campaign's stored trend videos (or its category's top videos) and the viral analysis
// tips. Reads only what is stored: never searches YouTube. Claude writes them when ANTHROPIC_API_KEY is set
// (validated JSON); otherwise templates for proven short-form formats. Solo ideas are for one person on camera;
// team ideas give each matched teammate a role. Cached per campaign + viewer + mode, so a pick refers to a real
// idea. Records: <data>/campaign-ideas.json (mirrored).
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import type { Campaign, CampaignCategoryId, CampaignIdea, CampaignIdeas, EditTemplateStats, ViralVideo, VideoRole } from '../api-client';
import { dataDir, mirrorWrite } from '../data/files';
import { generateText } from '../ai';
import { campaignVideos } from '../campaign-trends';
import { topVideosFor } from '../advertisers/features';
import { tipsFrom } from '../video-analysis';
import { StoreError } from '../store';

export type IdeaMode = 'solo' | 'team';
export class IdeaError extends StoreError { constructor(m: string, s = 400) { super(m, s); } }

const first = (name: string) => name.trim().split(/\s+/)[0] || name;
const clip = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n) : '');
function core(brief: string): string {
  const s = brief.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+/)[0] ?? brief;
  return s.replace(/[.!?]+$/, '').slice(0, 140);
}

/** Who is on camera in a team idea: the viewer first, then teammates, each with their part. */
export interface CastMember { name: string; role?: VideoRole }

interface Context {
  campaign: Campaign; mode: IdeaMode; cast: CastMember[];
  videos: ViralVideo[]; hookTechnique?: string; hookExample?: string; triggers: string[]; takeaways: string[];
  /** Best performing editing template from the analysed trend videos. */
  topTemplate?: EditTemplateStats;
}

async function context(campaign: Campaign, mode: IdeaMode, cast: CastMember[]): Promise<Context> {
  let videos = await campaignVideos(campaign.id, 8).catch(() => [] as ViralVideo[]);
  if (videos.length < 3 && campaign.category) {
    const more = await topVideosFor(campaign.category as CampaignCategoryId).catch(() => [] as ViralVideo[]);
    const seen = new Set(videos.map((v) => v.id));
    videos = [...videos, ...more.filter((v) => !seen.has(v.id))].slice(0, 8);
  }
  videos = videos.filter((v) => !v.sample);
  const tips = tipsFrom(campaign.id, videos.map((v) => v.id), new Map(videos.map((v) => [v.id, v])));
  return {
    campaign, mode, cast, videos,
    hookTechnique: tips.hooks[0]?.technique, hookExample: tips.hooks[0]?.example,
    ...(tips.templates?.[0] ? { topTemplate: tips.templates[0] } : {}),
    triggers: tips.triggers.map((t) => t.trigger), takeaways: tips.takeaways,
  };
}

const basedOn = (vs: ViralVideo[]) => vs.map((v) => ({ videoId: v.id, title: (v.title ?? 'Trending video').slice(0, 120), url: v.url }));

// ---------------------------------------------------------------- templates

export function templateIdeas(c: Context): CampaignIdea[] {
  const brand = c.campaign.brand;
  const msg = core(c.campaign.brief);
  const team = c.mode === 'team' && c.cast.length > 1;
  const v = (i: number) => basedOn(c.videos.slice(i * 2 % Math.max(1, c.videos.length), i * 2 % Math.max(1, c.videos.length) + 2));
  const trendHook = c.hookTechnique ? ` (the top videos in this trend open with a ${c.hookTechnique.toLowerCase()})` : '';
  const ideas = team ? teamTemplates(c, brand, msg, trendHook) : soloTemplates(brand, msg, trendHook);
  // The editing template that performed best in this trend goes first, with its real numbers.
  if (c.topTemplate) ideas.unshift(templateIdea(c.topTemplate, brand, msg, team ? c.cast.map((m) => first(m.name)) : []));
  if (c.hookTechnique && /question|vs|versus|debate/i.test(c.hookTechnique)) ideas.unshift(ideas.splice(1, 1)[0]);
  if (c.hookTechnique && /pov|relatable/i.test(c.hookTechnique)) ideas.unshift(ideas.splice(2, 1)[0]);
  return ideas.map((idea, i) => ({ ...idea, ...(c.videos.length ? { basedOn: v(i) } : {}) }));
}

const TEMPLATE_BEATS: Partial<Record<EditTemplateStats['id'], (brand: string, msg: string) => string[]>> = {
  ranking: (b) => ['On-screen title: "Ranking the best moments", number 3 first.', 'Number 3: a good moment with ' + b + ', quick cut.', 'Number 2: a better one, bigger reaction.', 'Number 1: the best moment, held a beat longer.', 'End on the number 1 shot so it loops.'],
  versus: (b, m) => ['Split or back-to-back: "Normal player vs the pro".', 'Normal side: the obvious, clumsy way.', `Pro side: the clever way with ${b}: ${m}.`, 'Freeze-frame or zoom on the pro move.', 'Caption asks: "which one are you?"'],
  compilation: (b) => [`Three to five of the funniest ${b} moments, 3-6 seconds each.`, 'Hard cuts on the punchline, no intro.', 'Big captions on each moment.', 'Save the best for last.', 'End on a reaction that loops back.'],
  reaction: (b, m) => ['Facecam in a corner, the clip full screen.', `Play the moment: ${m}.`, 'Pause right before the payoff; real reaction.', `Replay the payoff with a zoom, then ${b} on screen.`],
  pov: (b, m) => ['On-screen "POV:" line in the first second.', 'Act out the relatable situation.', `The turn: ${b} changes it (${m}).`, 'Punchline, then a loop back to the start.'],
  challenge: (b, m) => ['State the challenge and the stakes on screen.', `Attempt with ${b}: ${m}.`, 'Near-fail moment, zoom in.', 'Result and a one-line verdict.'],
  expectation: (b) => ['"Expectation" card: the dream version.', '"Reality" card: what actually happens.', `The twist: ${b} saves (or ruins) it.`, 'End on the funniest frame.'],
  story: (b, m) => ['Voiceover opens on the most dramatic line.', `Tell it in three beats with gameplay of ${b} behind.`, `The moment it pays off: ${m}.`, 'One-line lesson to finish.'],
  one_take: (b, m) => ['One continuous clip, no intro.', `The single best moment with ${b}: ${m}.`, 'Caption that sets up the joke.', 'Let the reaction play out, then cut.'],
  tutorial: (b, m) => ['On-screen promise: "Do this to win".', `Step 1-3 with ${b}: ${m}.`, 'Show the result.', 'Caption: save this for later.'],
  before_after: (b, m) => ['"Before" in two seconds.', `The change with ${b}: ${m}.`, '"After" reveal with a zoom.', 'Loop back to "before".'],
};

/** An idea built on the editing template that got the most views in this trend. */
function templateIdea(t: EditTemplateStats, brand: string, msg: string, cast: string[]): CampaignIdea {
  const name = t.patterns[0] ?? t.label;
  const style = [t.style.layout, t.style.captions && `${t.style.captions} captions`, t.style.sound, t.style.avgCutsPerMinute ? `about ${t.style.avgCutsPerMinute} cuts a minute` : ''].filter(Boolean).join(', ');
  const beats = (TEMPLATE_BEATS[t.id] ?? TEMPLATE_BEATS.one_take!)(brand, msg);
  const withCast = cast.length > 1 ? beats.map((b, i) => (i < cast.length ? `${cast[i]}: ${b}` : b)) : beats;
  return {
    id: `template-${t.id}`, title: `Top template: ${name}`, format: t.label,
    hook: beats[0],
    beats: [...withCast, ...(style ? [`Edit it like the originals: ${style}.`] : [])],
    why: `This template averaged ${t.avgViews.toLocaleString('en-US')} views across ${t.videos} trending ${t.videos === 1 ? 'video' : 'videos'} in this campaign's niche, the best of the templates we analysed.`,
    basedOn: t.examples.map((e) => ({ videoId: e.videoId, title: e.title, url: e.url })),
  };
}

function soloTemplates(brand: string, msg: string, trendHook: string): CampaignIdea[] {
  return [
    { id: 'bold-claim', title: 'Bold claim, then prove it', format: 'Claim and test', hook: `"There's no way ${brand} can do this. Let's find out."`,
      beats: [`Open on the claim, no intro${trendHook}.`, 'Show the setup in two quick cuts.', `Use ${brand} on camera: ${msg}.`, 'Real reaction to the result.', `Close with the verdict and a one-line ask to try ${brand}.`],
      why: 'A claim the video then tests makes people stay to see if it holds; it is one of the most common hooks in trending shorts.' },
    { id: 'versus', title: 'This vs that', format: 'A vs B', hook: `"Old way vs ${brand}. Which one actually wins?"`,
      beats: [`Split screen: the old way on the left, ${brand} on the right.`, 'Same task, both ways, fast cuts.', `Point out the one moment that decides it: ${msg}.`, 'Your verdict in one line.', "Ask viewers which side they're on."],
      why: '"A vs B" questions get people arguing in the comments, which pushes the video to more viewers.' },
    { id: 'pov', title: 'POV: the relatable moment', format: 'POV skit', hook: `"POV: you just found out about ${brand}."`,
      beats: ['Act out the everyday problem in five seconds.', `The moment you discover ${brand}.`, `Show it solving the problem: ${msg}.`, 'End on a punchline or a satisfied look to camera.', 'On-screen text with the campaign name.'],
      why: 'Relatable situations get shared and tagged ("this is so you"), one of the most common virality triggers.' },
    { id: 'first-try', title: 'Trying it for the first time', format: 'Reaction', hook: `"I've never tried ${brand}. Let's see if it's worth it."`,
      beats: [`Open ${brand} on camera.`, 'Your honest first reaction.', `The moment it clicks: ${msg}.`, 'One thing that surprised you.', 'Rate it out of ten.'],
      why: 'Unscripted first reactions feel real, and real reactions are what people rewatch and share.' },
    { id: 'loop', title: 'The rewatchable loop', format: 'Loop / payoff', hook: `Start on the most satisfying second of using ${brand}, then rewind.`,
      beats: ['Open on the payoff shot.', '"Wait, let\'s go back." Rewind to the start.', `Three fast steps to get there: ${msg}.`, 'End on the exact frame you opened with, so it loops.'],
      why: 'Videos that loop cleanly get rewatched, and rewatches count heavily for Shorts and TikTok.' },
  ];
}

/** Team ideas: every beat says who is on camera, in which part, and what they say or do. */
function teamTemplates(c: Context, brand: string, msg: string, trendHook: string): CampaignIdea[] {
  const cast = c.cast.map((m) => ({ ...m, first: first(m.name), part: m.role?.label.replace(/^The /, '').toLowerCase() }));
  const tag = (m: (typeof cast)[number]) => (m.part ? `${m.first} (${m.part})` : m.first);
  /** The cast member best suited to one of these parts, else the next unused one. */
  const used = new Set<number>();
  const pickPart = (...parts: string[]) => {
    let i = cast.findIndex((m, k) => !used.has(k) && parts.includes(m.role?.id ?? ''));
    if (i < 0) i = cast.findIndex((_, k) => !used.has(k));
    if (i < 0) i = 0;
    used.add(i);
    return cast[i];
  };
  const fresh = () => used.clear();
  const others = (...xs: (typeof cast)[number][]) => cast.filter((m) => !xs.includes(m));

  fresh();
  const a1 = pickPart('host', 'hype'), b1 = pickPart('skeptic', 'wildcard'), r1 = others(a1, b1)[0];
  fresh();
  const a2 = pickPart('hype', 'host'), b2 = pickPart('skeptic', 'storyteller'), j2 = others(a2, b2)[0];
  fresh();
  const s3 = pickPart('storyteller', 'host'), w3 = pickPart('wildcard', 'hype'), r3 = others(s3, w3)[0];
  fresh();
  const t4 = pickPart('reactor', 'wildcard', 'storyteller'), h4 = pickPart('host', 'hype'), k4 = others(t4, h4)[0];
  fresh();
  const order5 = [pickPart('host', 'hype'), ...others()].filter((m, i, arr) => arr.indexOf(m) === i);

  return [
    { id: 'bold-claim', title: 'Bold claim, then prove it', format: 'Claim and test',
      hook: `${tag(a1)} to camera: "There's no way ${brand} can do this." ${tag(b1)}: "Prove it."`,
      beats: [
        `${tag(a1)} states the claim straight to camera${trendHook}.`,
        `${tag(b1)} cuts in: "Prove it." and sets the stakes.`,
        `Both try ${brand} on camera: ${msg}.`,
        r1 ? `${tag(r1)} reacts on camera to the result, unscripted.` : `${tag(b1)} reacts to the result, unscripted.`,
        `${tag(a1)} closes: who won the bet, and a one-line ask to try ${brand}.`,
      ],
      why: 'A claim one person makes and another doubts keeps people watching for the payoff.' },
    { id: 'versus', title: 'Debate: pick a side', format: 'A vs B',
      hook: `${tag(a2)}: "${brand} wins, easy." ${tag(b2)}: "Not a chance."`,
      beats: [
        `${tag(a2)} picks ${brand}; ${tag(b2)} defends the old way.`,
        'Same task, side by side, fast cuts between them.',
        `${tag(a2)} shows the moment that decides it: ${msg}.`,
        j2 ? `${tag(j2)} judges on camera and gives the verdict.` : `${tag(b2)} admits (or refuses to admit) who won.`,
        'Both ask viewers to pick a side in the comments.',
      ],
      why: 'Two people arguing opposite sides gets viewers arguing too, which pushes the video further.' },
    { id: 'pov', title: 'POV skit: the relatable moment', format: 'POV skit',
      hook: `${tag(s3)}: "POV: you've been doing this the hard way for years."`,
      beats: [
        `${tag(s3)} plays the person stuck with the everyday problem.`,
        `${tag(w3)} bursts in with ${brand}, over the top.`,
        `${tag(s3)} tries it: ${msg}.`,
        r3 ? `${tag(r3)} reacts in the background, then delivers the punchline.` : `${tag(w3)} delivers the punchline.`,
        'On-screen text with the campaign name.',
      ],
      why: 'Relatable situations with a clear character for each person get shared and tagged ("this is so us").' },
    { id: 'first-try', title: 'First try, no rehearsal', format: 'Reaction',
      hook: `${tag(h4)}: "${t4.first} has never seen ${brand}. I gave them 30 seconds."`,
      beats: [
        `${tag(h4)} sets it up to camera and starts the timer.`,
        `${tag(t4)} goes in blind: first honest reaction, no cuts.`,
        k4 ? `${tag(k4)} predicts it'll go wrong, on camera.` : `${tag(h4)} teases what they're missing.`,
        `${tag(h4)} shows the part ${t4.first} missed: ${msg}.`,
        'Everyone rates it out of ten.',
      ],
      why: 'Unscripted first reactions feel real, and real reactions are what people rewatch and share.' },
    { id: 'loop', title: 'The rewatchable loop', format: 'Loop / payoff',
      hook: `Open on ${order5[0].first} at the most satisfying second of using ${brand}, then rewind.`,
      beats: [
        `${tag(order5[0])} on the payoff shot, then: "Wait, let's go back."`,
        ...order5.slice(1, 3).map((m) => `${tag(m)} does one quick step on camera.`),
        `Back to ${order5[0].first} on the exact frame you opened with, so it loops.`,
      ],
      why: 'Videos that loop cleanly get rewatched, and rewatches count heavily for Shorts and TikTok.' },
  ];
}

// ---------------------------------------------------------------- AI

const SYSTEM = [
  'You suggest short-form video ideas (TikTok, Reels, Shorts) for a creator joining a brand campaign.',
  'Use only facts from the brief; never invent product features, prices or claims. Borrow structure from the trend notes, never copy their jokes or words.',
  'Solo mode: one person on camera. Team mode: every beat says who is on camera, by name and part (e.g. "Jay (host): ...", "Noah (skeptic) cuts in: ..."), and what they say or do. Use the parts given; nobody edits or plans, they are all on camera.',
  'If a top editing template is given, make the first idea use it (same structure and edit style, with its real average views in "why").',
  'Reply with JSON only: {"ideas":[{"title":"max 60 chars","format":"e.g. A vs B, POV skit, reaction","hook":"first line or first shot","beats":["4-6 short steps"],"why":"one sentence on why it should spread"}]} with 4 or 5 ideas.',
].join(' ');

function parseAiIdeas(text: string | null, c: Context): CampaignIdea[] | null {
  if (!text) return null;
  let j: { ideas?: unknown };
  try { j = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch { return null; }
  if (!Array.isArray(j.ideas)) return null;
  const out = j.ideas.slice(0, 5).map((raw, i) => {
    const o = (raw ?? {}) as Record<string, unknown>;
    const beats = Array.isArray(o.beats) ? o.beats.map((b) => clip(b, 240)).filter(Boolean).slice(0, 6) : [];
    return {
      id: `ai-${i + 1}`, title: clip(o.title, 80), format: clip(o.format, 40) || undefined,
      hook: clip(o.hook, 300), beats, why: clip(o.why, 300),
      ...(c.videos.length ? { basedOn: basedOn(c.videos.slice(i % c.videos.length, (i % c.videos.length) + 2)) } : {}),
    } as CampaignIdea;
  }).filter((x) => x.title && x.hook && x.beats.length >= 3);
  return out.length >= 3 ? out : null;
}

// ---------------------------------------------------------------- cache + API

interface IdeasFile { version: 1; entries: Record<string, { ideas: CampaignIdea[]; source: 'ai' | 'template'; createdAt: string; picked?: { ideaId: string; at: string } }> }
function file(): string { return path.join(dataDir(), 'campaign-ideas.json'); }
function load(): IdeasFile {
  try { const p = JSON.parse(fs.readFileSync(file(), 'utf8')) as Partial<IdeasFile>; return { version: 1, entries: p.entries && typeof p.entries === 'object' ? p.entries : {} }; }
  catch { return { version: 1, entries: {} }; }
}
function save(d: IdeasFile) {
  const t = file();
  fs.mkdirSync(path.dirname(t), { recursive: true });
  const tmp = `${t}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(d));
  fs.renameSync(tmp, t);
  mirrorWrite(t);
}
const key = (campaignId: string, viewer: string, mode: IdeaMode) => `v2|${campaignId}|${viewer}|${mode}`;

export async function campaignIdeas(campaign: Campaign, viewer: string, mode: IdeaMode, cast: CastMember[], opts: { refresh?: boolean; generate?: typeof generateText } = {}): Promise<CampaignIdeas> {
  const k = key(campaign.id, viewer, mode);
  const cached = load().entries[k];
  if (cached && !opts.refresh) return { campaignId: campaign.id, mode, ideas: cached.ideas, source: cached.source, ...(cached.picked ? { picked: cached.picked.ideaId } : {}) };
  const c = await context(campaign, mode, cast);
  const prompt = JSON.stringify({
    campaign: { title: c.campaign.title, brand: c.campaign.brand, brief: c.campaign.brief.slice(0, 1200), category: c.campaign.category },
    mode, cast: c.cast.map((m) => ({ name: first(m.name), part: m.role?.label })),
    topEditingTemplate: c.topTemplate ? { name: c.topTemplate.patterns[0] ?? c.topTemplate.label, avgViews: c.topTemplate.avgViews, videos: c.topTemplate.videos, style: c.topTemplate.style, notes: c.topTemplate.notes } : undefined,
    trend: { hookStyle: c.hookTechnique, hookExample: c.hookExample, triggers: c.triggers.slice(0, 5), takeaways: c.takeaways.slice(0, 5), topVideos: c.videos.slice(0, 5).map((v) => v.title) },
  });
  const ai = parseAiIdeas(await (opts.generate ?? generateText)({ system: SYSTEM, prompt, maxTokens: 1500 }), c);
  const ideas = ai ?? templateIdeas(c);
  const entry = { ideas, source: ai ? 'ai' as const : 'template' as const, createdAt: new Date().toISOString(), ...(cached?.picked && ideas.some((i) => i.id === cached.picked!.ideaId) ? { picked: cached.picked } : {}) };
  const d = load(); d.entries[k] = entry; save(d);
  return { campaignId: campaign.id, mode, ideas, source: entry.source, ...(entry.picked ? { picked: entry.picked.ideaId } : {}) };
}

export function pickIdea(campaignId: string, viewer: string, mode: IdeaMode, ideaId: string): CampaignIdeas {
  const d = load();
  const k = key(campaignId, viewer, mode);
  const e = d.entries[k];
  if (!e) throw new IdeaError('Load the ideas first, then pick one.', 409);
  if (!e.ideas.some((i) => i.id === ideaId)) throw new IdeaError('That idea is not in your list.', 404);
  e.picked = { ideaId, at: new Date().toISOString() };
  save(d);
  return { campaignId, mode, ideas: e.ideas, source: e.source, picked: ideaId };
}
