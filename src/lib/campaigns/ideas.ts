// Video ideas a creator picks from for a campaign (GET/POST /api/campaigns/[id]/ideas).
// Built from the brief, the campaign's stored trend videos (or its category's top videos) and the viral analysis
// tips. Reads only what is stored: never searches YouTube. Claude writes them when ANTHROPIC_API_KEY is set
// (validated JSON); otherwise templates for proven short-form formats. Solo ideas are for one person on camera;
// team ideas give each matched teammate a role. Cached per campaign + viewer + mode, so a pick refers to a real
// idea. Records: <data>/campaign-ideas.json (mirrored).
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import type { Campaign, CampaignCategoryId, CampaignIdea, CampaignIdeas, PersonLite, ViralVideo } from '../api-client';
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

interface Context {
  campaign: Campaign; mode: IdeaMode; teammates: PersonLite[];
  videos: ViralVideo[]; hookTechnique?: string; hookExample?: string; triggers: string[]; takeaways: string[];
}

async function context(campaign: Campaign, mode: IdeaMode, teammates: PersonLite[]): Promise<Context> {
  let videos = await campaignVideos(campaign.id, 8).catch(() => [] as ViralVideo[]);
  if (videos.length < 3 && campaign.category) {
    const more = await topVideosFor(campaign.category as CampaignCategoryId).catch(() => [] as ViralVideo[]);
    const seen = new Set(videos.map((v) => v.id));
    videos = [...videos, ...more.filter((v) => !seen.has(v.id))].slice(0, 8);
  }
  videos = videos.filter((v) => !v.sample);
  const tips = tipsFrom(campaign.id, videos.map((v) => v.id));
  return {
    campaign, mode, teammates, videos,
    hookTechnique: tips.hooks[0]?.technique, hookExample: tips.hooks[0]?.example,
    triggers: tips.triggers.map((t) => t.trigger), takeaways: tips.takeaways,
  };
}

const basedOn = (vs: ViralVideo[]) => vs.map((v) => ({ videoId: v.id, title: (v.title ?? 'Trending video').slice(0, 120), url: v.url }));

// ---------------------------------------------------------------- templates

export function templateIdeas(c: Context): CampaignIdea[] {
  const brand = c.campaign.brand;
  const msg = core(c.campaign.brief);
  const team = c.mode === 'team' && c.teammates.length > 0;
  const mate = team ? first(c.teammates[0].name) : '';
  const mates = team ? c.teammates.map((t) => first(t.name)) : [];
  const v = (i: number) => basedOn(c.videos.slice(i * 2 % Math.max(1, c.videos.length), i * 2 % Math.max(1, c.videos.length) + 2));
  const trendHook = c.hookTechnique ? ` (the top videos in this trend open with a ${c.hookTechnique.toLowerCase()})` : '';
  const ideas: CampaignIdea[] = [
    {
      id: 'bold-claim', title: 'Bold claim, then prove it', format: 'Claim and test',
      hook: team ? `You: "${mate} says there's no way ${brand} can do this." ${mate}: "Prove it."` : `"There's no way ${brand} can do this. Let's find out."`,
      beats: team
        ? [`You state the claim straight to camera${trendHook}.`, `${mate} sets the challenge and the stakes.`, `Both of you try ${brand} on camera: ${msg}.`, `${mate} reacts to the result, unscripted.`, `Close: who won the bet, and a one-line ask to try ${brand}.`]
        : [`Open on the claim, no intro${trendHook}.`, `Show the setup in two quick cuts.`, `Use ${brand} on camera: ${msg}.`, `Real reaction to the result.`, `Close with the verdict and a one-line ask to try ${brand}.`],
      why: 'A claim the video then tests makes people stay to see if it holds; it is one of the most common hooks in trending shorts.',
    },
    {
      id: 'versus', title: team ? 'Debate: pick a side' : 'This vs that', format: 'A vs B',
      hook: team ? `"${mate} thinks the old way is better. I'm about to change their mind."` : `"Old way vs ${brand}. Which one actually wins?"`,
      beats: team
        ? [`Each of you picks a side in one line.`, `${mate} shows the old way, you show ${brand}.`, `Quick side-by-side of the same task.`, `${mate} admits (or refuses to admit) who won.`, `Ask viewers to pick a side in the comments.`]
        : [`Split screen: the old way on the left, ${brand} on the right.`, `Same task, both ways, fast cuts.`, `Point out the one moment that decides it: ${msg}.`, `Your verdict in one line.`, `Ask viewers which side they're on.`],
      why: '"A vs B" questions get people arguing in the comments, which pushes the video to more viewers.',
    },
    {
      id: 'pov', title: 'POV: the relatable moment', format: 'POV skit',
      hook: `"POV: you just found out about ${brand}."`,
      beats: team
        ? [`${mate} plays the person stuck with the problem.`, `You walk in with ${brand}.`, `${mate}'s reaction while trying it: ${msg}.`, `A small twist or punchline at the end.`, `On-screen text with the campaign name.`]
        : [`Act out the everyday problem in five seconds.`, `The moment you discover ${brand}.`, `Show it solving the problem: ${msg}.`, `End on a punchline or a satisfied look to camera.`, `On-screen text with the campaign name.`],
      why: 'Relatable situations get shared and tagged ("this is so you"), one of the most common virality triggers.',
    },
    {
      id: 'first-try', title: team ? 'First try, no rehearsal' : 'Trying it for the first time', format: 'Reaction',
      hook: team ? `"${mate} has never seen ${brand}. I gave them 30 seconds."` : `"I've never tried ${brand}. Let's see if it's worth it."`,
      beats: team
        ? [`${mate} goes in blind while you film.`, `First honest reaction, no cuts.`, `You show the part they missed: ${msg}.`, `${mate} tries again and gets it.`, `Both rate it out of ten.`]
        : [`Unbox or open ${brand} on camera.`, `Your honest first reaction.`, `The moment it clicks: ${msg}.`, `One thing that surprised you.`, `Rate it out of ten.`],
      why: 'Unscripted first reactions feel real, and real reactions are what people rewatch and share.',
    },
    {
      id: 'loop', title: 'The rewatchable loop', format: 'Loop / payoff',
      hook: `Start on the most satisfying second of using ${brand}, then rewind.`,
      beats: team
        ? [`Open on the payoff shot.`, `"Wait, let's go back." Rewind to the start.`, ...mates.slice(0, 2).map((n) => `${n} does one quick step.`), `End on the exact frame you opened with, so it loops.`]
        : [`Open on the payoff shot.`, `"Wait, let's go back." Rewind to the start.`, `Three fast steps to get there: ${msg}.`, `End on the exact frame you opened with, so it loops.`],
      why: 'Videos that loop cleanly get rewatched, and rewatches count heavily for Shorts and TikTok.',
    },
  ];
  // Put the trend's own hook style first when we know it.
  if (c.hookTechnique && /question|vs|versus|debate/i.test(c.hookTechnique)) ideas.unshift(ideas.splice(1, 1)[0]);
  if (c.hookTechnique && /pov|relatable/i.test(c.hookTechnique)) ideas.unshift(ideas.splice(2, 1)[0]);
  return ideas.map((idea, i) => ({ ...idea, ...(c.videos.length ? { basedOn: v(i) } : {}) }));
}

// ---------------------------------------------------------------- AI

const SYSTEM = [
  'You suggest short-form video ideas (TikTok, Reels, Shorts) for a creator joining a brand campaign.',
  'Use only facts from the brief; never invent product features, prices or claims. Borrow structure from the trend notes, never copy their jokes or words.',
  'Solo mode: one person on camera. Team mode: give each named teammate a clear role in the beats.',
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
const key = (campaignId: string, viewer: string, mode: IdeaMode) => `${campaignId}|${viewer}|${mode}`;

export async function campaignIdeas(campaign: Campaign, viewer: string, mode: IdeaMode, teammates: PersonLite[], opts: { refresh?: boolean; generate?: typeof generateText } = {}): Promise<CampaignIdeas> {
  const k = key(campaign.id, viewer, mode);
  const cached = load().entries[k];
  if (cached && !opts.refresh) return { campaignId: campaign.id, mode, ideas: cached.ideas, source: cached.source, ...(cached.picked ? { picked: cached.picked.ideaId } : {}) };
  const c = await context(campaign, mode, teammates);
  const prompt = JSON.stringify({
    campaign: { title: c.campaign.title, brand: c.campaign.brand, brief: c.campaign.brief.slice(0, 1200), category: c.campaign.category },
    mode, teammates: teammates.map((t) => first(t.name)),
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
