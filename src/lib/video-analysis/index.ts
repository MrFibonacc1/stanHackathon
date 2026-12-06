// "Why did this video go viral?" (docs/plan/video-analysis.md).
//
// One Gemini call per video, given its public YouTube link (Google fetches the video, so nothing is
// downloaded, which YouTube's terms forbid). Gemini sees the frames and hears the audio and returns strict JSON:
//  - the first 10 seconds: the exact words, how they were said (tone, pace, energy), what is on screen, the hook
//    technique and why it stops the scroll;
//  - every distinct voice over the whole video: who it seems to be, how they sound, their share of talking, and
//    what each one says with timestamps;
//  - key / funny moments with MM:SS, the beat structure and pacing, and the likely virality triggers;
//  - takeaways a campaign script can reuse.
// It is our own AI's reading of the video, labelled as such; not YouTube data, and not a claim about the creator.
// Needs GEMINI_API_KEY (Google AI Studio). Model in GEMINI_VIDEO_MODEL. Results cached in <data>/video-analyses.json.
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import type { CampaignViralTips, EditTemplateStats, VideoAnalysis, ViralVideo } from '../api-client';
import { dataDir, mirrorWrite } from '../data/files';
import { StoreError } from '../store';
import { tiktokVideoFile } from '../viral/collectors/tiktok';

export class AnalysisError extends StoreError {
  constructor(message: string, status = 400) { super(message, status); }
}

/** Only videos up to 5 minutes are analysed for now (longer ones answer "we don't know that right now"). */
export const ANALYSIS_LIMITS = { maxSeconds: 5 * 60, perCampaign: 12, timeoutMs: 120_000 } as const;

/** Editing templates the analysis sorts every video into, so views can be compared per template. */
export const EDIT_TEMPLATES = {
  ranking: 'Ranking / countdown',
  versus: 'This vs that (normal vs pro, $1 vs $1M)',
  expectation: 'Expectation vs reality',
  pov: 'POV skit',
  challenge: 'Challenge or trial',
  reaction: 'Reaction (facecam over clip)',
  compilation: 'Funny moments compilation',
  story: 'Story / narrated',
  tutorial: 'Tips / tutorial',
  before_after: 'Before and after',
  one_take: 'Single clip, one moment',
  other: 'Other',
} as const;
export type EditTemplateId = keyof typeof EDIT_TEMPLATES;
/** Most new analyses per day (cost guard; env VIDEO_ANALYSIS_DAILY_MAX). */
export function dailyMax(): number {
  const n = Number(process.env.VIDEO_ANALYSIS_DAILY_MAX);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 100;
}
const DEFAULT_MODEL = 'gemini-flash-latest';

/** Video analysis works with the team OpenRouter key (used first) or the direct Gemini key. */
export function geminiConfigured(): boolean { return !!process.env.GEMINI_API_KEY?.trim() || !!process.env.OPENROUTER_API_KEY?.trim(); }
function model(): string { return process.env.GEMINI_VIDEO_MODEL?.trim() || DEFAULT_MODEL; }

// ---------------------------------------------------------------- prompt and schema

export const ANALYSIS_PROMPT = [
  'You are a short-form video analyst. Watch AND listen to this whole video, then answer in the JSON schema.',
  'Use MM:SS timestamps from the start of the video. Quote speech verbatim where asked (in the original language; add an English gloss in brackets if it is not English).',
  'hook: only the first 10 seconds. firstWords = exactly what is said in 0:00-0:10 (empty string if nobody speaks). onScreen = what is seen in the first 10 seconds. onScreenText = the exact words of the main text overlay shown in the first 10 seconds, copied letter for letter (empty string when there is no text on screen).',
  'delivery = how it is said: tone (e.g. deadpan, excited, whispering, sarcastic), pace (slow/normal/fast), energy (low/medium/high), and anything notable (shouting, pause, laugh).',
  'technique = the hook type, e.g. question, bold claim, shock visual, "POV", mid-action start, challenge, promise of a payoff, relatable problem.',
  'speakers: every distinct REAL PERSON who talks in the video (the creator, a narrator or AI voiceover, friends, an interviewer, people off camera). Count a person once. Do NOT list game characters, in-game voice lines, movie or meme audio clips, sound effects or singing in a song: put those in editing.sound instead. For each speaker: a neutral label (e.g. "main creator", "friend off camera", "voiceover narrator"), how the voice sounds, their share of speaking time in percent, and their lines with start times. Do not guess names or identities.',
  'If the speech is only music or there is no speech, return an empty speakers list and say so in summary.',
  'moments: the 3-8 moments that make the video work (funny, reveal, reaction, twist, payoff, hook), each with start/end and why it works.',
  'viralityTriggers: the likely reasons it spread (e.g. relatable situation, unexpected twist, strong reaction, rewatchable loop, trend/sound, satisfying payoff, controversy, utility), each with the evidence you saw or heard and a timestamp.',
  'scriptTakeaways: 3-5 concrete things a brand campaign video could reuse (structure, hook style, pacing), without copying the creator.',
  `editing: how the video is edited. template = the closest of: ${Object.keys(EDIT_TEMPLATES).join(', ')} (ranking = a numbered list or countdown, e.g. "top 3 funniest"; versus = two things compared side by side or one after the other, e.g. "normal spot vs this spot", "noob vs pro", "$1 vs $1000"; expectation = an explicit expectation-then-reality structure; pov = an acted skit framed as POV; challenge = someone attempts a stated task or dare; reaction = a person on camera reacting to a clip; compilation = several unrelated funny moments stitched together with no comparison or numbering; story = a narrated story with a beginning and end; tutorial = teaches how to do something step by step; before_after = a transformation; one_take = one continuous moment or clip; other = none fit. Pick by STRUCTURE, and use the title's wording as a clue). templateLabel = a short name for this exact pattern (e.g. "Normal players vs the pro"). layout (exactly one of: full-screen footage, facecam + footage, split screen, talking head, acted skit, slideshow, other), captions (exactly one of: none, word-by-word, full subtitles, headline text, mixed), sound (exactly one of: original audio, voiceover, music, meme sounds, voice chat, mixed), cutsPerMinute (count the hard cuts you see, divide by the length in minutes; a single continuous clip is 0), zoomsOrPunchIns (true/false), textOnScreen (what persistent text there is), loops (does the end flow back into the start), and editingNotes (what about the edit makes it work). SPEED: voiceSpeed = how fast the talking is, exactly one of: none (nobody talks), slow, normal, fast, sped up (the voice was clearly sped up in the edit, chipmunk-like or unnaturally quick), slowed (the voice or audio was slowed down in the edit), mixed. wordsPerMinute = spoken words divided by the minutes of talking (0 when nobody talks). speedEffects = every part where the PICTURE speed was changed in the edit: kind is exactly one of slow motion, fast forward, speed ramp (speed changes smoothly within one shot), freeze frame; with its start time and one short note on what it shows and why it is used there. Empty list when the whole video plays at normal speed. Only list a speed effect you actually see; do not guess.`,
  'Describe only what is in the video. No speculation about who the people are, their age, ethnicity or private life.',
].join('\n');

/** Gemini responseSchema (OpenAPI subset). */
export const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    summary: { type: 'STRING' },
    language: { type: 'STRING' },
    durationSeconds: { type: 'NUMBER' },
    hook: {
      type: 'OBJECT',
      properties: {
        firstWords: { type: 'STRING' },
        delivery: {
          type: 'OBJECT',
          properties: { tone: { type: 'STRING' }, pace: { type: 'STRING' }, energy: { type: 'STRING' }, notes: { type: 'STRING' } },
          required: ['tone', 'pace', 'energy'],
        },
        onScreen: { type: 'STRING' },
        onScreenText: { type: 'STRING' },
        technique: { type: 'STRING' },
        whyItHooks: { type: 'STRING' },
      },
      required: ['firstWords', 'delivery', 'onScreen', 'technique', 'whyItHooks'],
    },
    speakers: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          id: { type: 'STRING' }, label: { type: 'STRING' }, voice: { type: 'STRING' }, speakingSharePct: { type: 'NUMBER' },
          lines: { type: 'ARRAY', items: { type: 'OBJECT', properties: { start: { type: 'STRING' }, text: { type: 'STRING' } }, required: ['start', 'text'] } },
        },
        required: ['id', 'label', 'voice', 'lines'],
      },
    },
    moments: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { start: { type: 'STRING' }, end: { type: 'STRING' }, type: { type: 'STRING' }, description: { type: 'STRING' }, whyItWorks: { type: 'STRING' } },
        required: ['start', 'type', 'description', 'whyItWorks'],
      },
    },
    structure: {
      type: 'OBJECT',
      properties: {
        beats: { type: 'ARRAY', items: { type: 'OBJECT', properties: { start: { type: 'STRING' }, label: { type: 'STRING' } }, required: ['start', 'label'] } },
        pacing: { type: 'STRING' },
        cutsPerMinuteEstimate: { type: 'NUMBER' },
      },
      required: ['beats', 'pacing'],
    },
    viralityTriggers: {
      type: 'ARRAY',
      items: { type: 'OBJECT', properties: { trigger: { type: 'STRING' }, evidence: { type: 'STRING' }, at: { type: 'STRING' } }, required: ['trigger', 'evidence'] },
    },
    scriptTakeaways: { type: 'ARRAY', items: { type: 'STRING' } },
    editing: {
      type: 'OBJECT',
      properties: {
        template: { type: 'STRING', enum: Object.keys(EDIT_TEMPLATES) },
        templateLabel: { type: 'STRING' }, layout: { type: 'STRING' }, captions: { type: 'STRING' }, sound: { type: 'STRING' },
        cutsPerMinute: { type: 'NUMBER' }, zoomsOrPunchIns: { type: 'BOOLEAN' }, textOnScreen: { type: 'STRING' }, loops: { type: 'BOOLEAN' }, editingNotes: { type: 'STRING' },
        voiceSpeed: { type: 'STRING' }, wordsPerMinute: { type: 'NUMBER' },
        speedEffects: { type: 'ARRAY', items: { type: 'OBJECT', properties: { start: { type: 'STRING' }, kind: { type: 'STRING' }, note: { type: 'STRING' } }, required: ['start', 'kind', 'note'] } },
      },
      required: ['template', 'templateLabel', 'layout', 'captions', 'sound', 'editingNotes', 'voiceSpeed', 'speedEffects'],
    },
  },
  required: ['summary', 'hook', 'speakers', 'moments', 'structure', 'viralityTriggers', 'scriptTakeaways', 'editing'],
} as const;

// ---------------------------------------------------------------- parsing (defensive: never trust model output)

const MMSS = /^(\d{1,2}):([0-5]\d)$/;
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const ts = (v: unknown) => { const s = str(v, 8); const m = MMSS.exec(s.replace(/^0(\d:)/, '$1')); return m ? `${Number(m[1])}:${m[2]}` : (MMSS.test(s) ? s : ''); };
const arr = (v: unknown) => (Array.isArray(v) ? v : []);
const num = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined);

/** Free-text caption descriptions to five fixed kinds, so videos can be compared. */
function captionKind(c: string): string {
  const t = c.toLowerCase();
  if (!t || /^(none|no\b)/.test(t)) return 'none';
  if (/mixed|and/.test(t) && /headline|title|banner/.test(t) && /word|subtitle|kinetic/.test(t)) return 'mixed';
  if (/word|kinetic|animated/.test(t)) return 'word-by-word';
  if (/full|subtitle|closed/.test(t)) return 'full subtitles';
  if (/headline|title|banner|big text|text overlay/.test(t)) return 'headline text';
  return 'mixed';
}

function layoutKind(l: string): string {
  const t = l.toLowerCase();
  if (/split/.test(t)) return 'split screen';
  if (/facecam|face cam|avatar|pngtuber|picture.in.picture|webcam|corner/.test(t)) return 'facecam + footage';
  if (/talking head|to camera|selfie/.test(t)) return 'talking head';
  if (/skit|acted/.test(t)) return 'acted skit';
  if (/slideshow|photos|carousel/.test(t)) return 'slideshow';
  if (/full|gameplay|footage|capture|screen recording|vertical/.test(t)) return 'full-screen footage';
  return t ? 'other' : '';
}
function soundKind(x: string): string {
  const t = x.toLowerCase();
  const hits = [/meme|sound bite|sfx|sound effect/.test(t) && 'meme sounds', /voice ?over|narrat|tts/.test(t) && 'voiceover', /voice chat|proximity|discord/.test(t) && 'voice chat',
    /music|song|beat|track|vocals/.test(t) && 'music', /original|game audio|in-game|raw/.test(t) && 'original audio'].filter(Boolean) as string[];
  if (!hits.length) return t ? 'mixed' : '';
  return hits.length > 2 ? 'mixed' : hits[0];
}

function parseEditing(e: Record<string, unknown>): NonNullable<VideoAnalysis['editing']> {
  const t = typeof e.template === 'string' && e.template in EDIT_TEMPLATES ? e.template as EditTemplateId : 'other';
  return {
    template: t, templateLabel: str(e.templateLabel, 80) || EDIT_TEMPLATES[t],
    layout: layoutKind(str(e.layout, 120)), captions: captionKind(str(e.captions, 120)), sound: soundKind(str(e.sound, 160)),
    cutsPerMinute: num(e.cutsPerMinute, 0, 600),
    zoomsOrPunchIns: typeof e.zoomsOrPunchIns === 'boolean' ? e.zoomsOrPunchIns : undefined,
    textOnScreen: str(e.textOnScreen, 200) || undefined,
    loops: typeof e.loops === 'boolean' ? e.loops : undefined,
    editingNotes: str(e.editingNotes, 400),
    ...(voiceSpeedKind(e.voiceSpeed) ? { voiceSpeed: voiceSpeedKind(e.voiceSpeed) } : {}),
    ...(typeof e.wordsPerMinute === 'number' && e.wordsPerMinute > 0 ? { wordsPerMinute: Math.round(num(e.wordsPerMinute, 0, 600) ?? 0) } : {}),
    ...(Array.isArray(e.speedEffects) ? {
      speedEffects: arr(e.speedEffects).slice(0, 12).map((x) => {
        const o = (x ?? {}) as Record<string, unknown>;
        return { start: ts(o.start), kind: speedEffectKind(o.kind), note: str(o.note, 200) };
      }).filter((x): x is { start: string; kind: SpeedEffectKind; note: string } => !!x.kind),
    } : {}),
  };
}

export const VOICE_SPEEDS = ['none', 'slow', 'normal', 'fast', 'sped up', 'slowed', 'mixed'] as const;
export const SPEED_EFFECTS = ['slow motion', 'fast forward', 'speed ramp', 'freeze frame'] as const;
type SpeedEffectKind = (typeof SPEED_EFFECTS)[number];
export function voiceSpeedKind(v: unknown): (typeof VOICE_SPEEDS)[number] | undefined {
  const t = String(v ?? '').toLowerCase().replace(/[_-]/g, ' ').trim();
  if (!t) return undefined;
  if (/sped|chipmunk|accelerat/.test(t)) return 'sped up';
  if (/slowed|slowed down/.test(t)) return 'slowed';
  return (VOICE_SPEEDS as readonly string[]).includes(t) ? t as (typeof VOICE_SPEEDS)[number] : /fast|rapid|quick/.test(t) ? 'fast' : /slow/.test(t) ? 'slow' : /no (one|body)|silent|none/.test(t) ? 'none' : /mix|var/.test(t) ? 'mixed' : 'normal';
}
export function speedEffectKind(v: unknown): SpeedEffectKind | undefined {
  const t = String(v ?? '').toLowerCase().replace(/[_-]/g, ' ');
  return /slow/.test(t) ? 'slow motion' : /ramp/.test(t) ? 'speed ramp' : /freeze|still/.test(t) ? 'freeze frame' : /fast|speed|time ?lapse|hyper/.test(t) ? 'fast forward' : undefined;
}

/** The exact overlay words: the model's own field, else the longest quoted part of its description (older analyses). */
export function overlayText(text: unknown, description: unknown): string {
  const own = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : '';
  if (own && !/^(none|n\/a|no text)/i.test(own)) return own.slice(0, 200);
  const quoted = [...String(description ?? '').matchAll(/["“']([^"”']{4,160})["”']/g)].map((m) => m[1].trim()).sort((a, b) => b.length - a.length)[0];
  if (quoted) return quoted;
  // A short description with no describing words is the overlay itself ("Average hiding spots...").
  const d = String(description ?? '').replace(/\s+/g, ' ').trim();
  return d && d.length <= 80 && !/\b(text|banner|caption|overlay|headline|screen|subtitles?|avatars?|reads?|reading|shows?|player|camera|gameplay|footage)\b/i.test(d) ? d : '';
}

export function parseAnalysis(raw: unknown): Omit<VideoAnalysis, 'videoId' | 'url' | 'analyzedAt' | 'model' | 'source'> {
  const d = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const h = (d.hook && typeof d.hook === 'object' ? d.hook : {}) as Record<string, unknown>;
  const del = (h.delivery && typeof h.delivery === 'object' ? h.delivery : {}) as Record<string, unknown>;
  const st = (d.structure && typeof d.structure === 'object' ? d.structure : {}) as Record<string, unknown>;
  const speakers = arr(d.speakers).slice(0, 12).map((s, i) => {
    const o = (s ?? {}) as Record<string, unknown>;
    return {
      id: str(o.id, 12) || `S${i + 1}`, label: str(o.label, 80) || `Voice ${i + 1}`, voice: str(o.voice, 200),
      speakingSharePct: num(o.speakingSharePct, 0, 100),
      lines: arr(o.lines).slice(0, 80).map((l) => ({ start: ts((l as Record<string, unknown>)?.start), text: str((l as Record<string, unknown>)?.text, 500) })).filter((l) => l.text),
    };
  });
  const out = {
    summary: str(d.summary, 1000),
    language: str(d.language, 40) || undefined,
    durationSeconds: num(d.durationSeconds, 0, 36_000),
    hook: {
      firstWords: str(h.firstWords, 600),
      delivery: { tone: str(del.tone, 80), pace: str(del.pace, 40), energy: str(del.energy, 40), notes: str(del.notes, 300) || undefined },
      onScreen: str(h.onScreen, 400),
      ...(overlayText(h.onScreenText, h.onScreen) ? { onScreenText: overlayText(h.onScreenText, h.onScreen) } : {}),
      technique: str(h.technique, 120),
      whyItHooks: str(h.whyItHooks, 500),
    },
    speakerCount: speakers.length,
    speakers,
    moments: arr(d.moments).slice(0, 12).map((m) => {
      const o = (m ?? {}) as Record<string, unknown>;
      return { start: ts(o.start), end: ts(o.end) || undefined, type: str(o.type, 30).toLowerCase() || 'moment', description: str(o.description, 400), whyItWorks: str(o.whyItWorks, 400) };
    }).filter((m) => m.description),
    structure: {
      beats: arr(st.beats).slice(0, 20).map((b) => ({ start: ts((b as Record<string, unknown>)?.start), label: str((b as Record<string, unknown>)?.label, 120) })).filter((b) => b.label),
      pacing: str(st.pacing, 200),
      cutsPerMinuteEstimate: num(st.cutsPerMinuteEstimate, 0, 600),
    },
    viralityTriggers: arr(d.viralityTriggers).slice(0, 10).map((t) => {
      const o = (t ?? {}) as Record<string, unknown>;
      return { trigger: str(o.trigger, 80), evidence: str(o.evidence, 400), at: ts(o.at) || undefined };
    }).filter((t) => t.trigger),
    scriptTakeaways: arr(d.scriptTakeaways).map((x) => str(x, 300)).filter(Boolean).slice(0, 6),
    ...(d.editing && typeof d.editing === 'object' ? { editing: parseEditing(d.editing as Record<string, unknown>) } : {}),
  };
  if (!out.summary && !out.hook.whyItHooks && !out.moments.length) throw new AnalysisError('The video analysis came back empty. Try again.', 502);
  return out;
}

// ---------------------------------------------------------------- storage

interface AnalysesFile { version: 1; videos: Record<string, VideoAnalysis>; daily?: { date: string; count: number } }
function file(): string { return path.join(dataDir(), 'video-analyses.json'); }
function load(): AnalysesFile {
  try {
    const p = JSON.parse(fs.readFileSync(file(), 'utf8')) as Partial<AnalysesFile>;
    return { version: 1, videos: p.videos && typeof p.videos === 'object' ? p.videos : {}, ...(p.daily ? { daily: p.daily } : {}) };
  } catch { return { version: 1, videos: {} }; }
}
function save(data: AnalysesFile) {
  const target = file();
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, target);
  mirrorWrite(target);
}
const LOCK_KEY = Symbol.for('weft.videoAnalysis.lock');
function locked<T>(fn: () => T | Promise<T>): Promise<T> {
  const g = globalThis as unknown as Record<symbol, Promise<unknown> | undefined>;
  const prev = g[LOCK_KEY] ?? Promise.resolve();
  const run = prev.then(fn, fn);
  g[LOCK_KEY] = run.catch(() => undefined);
  return run;
}
const INFLIGHT = Symbol.for('weft.videoAnalysis.inflight');
function inflight(): Map<string, Promise<VideoAnalysis>> {
  const g = globalThis as unknown as Record<symbol, Map<string, Promise<VideoAnalysis>> | undefined>;
  return (g[INFLIGHT] ??= new Map());
}

/** Older analyses stored free-text layout / captions / sound: bring them to the fixed kinds on read. */
function normalised(a: VideoAnalysis): VideoAnalysis {
  if (!a.hook.onScreenText) { const t = overlayText('', a.hook.onScreen); if (t) a = { ...a, hook: { ...a.hook, onScreenText: t } }; }
  if (!a.editing) return a;
  return { ...a, editing: { ...a.editing, layout: layoutKind(a.editing.layout), captions: captionKind(a.editing.captions), sound: soundKind(a.editing.sound) } };
}
export function getAnalysis(videoId: string): VideoAnalysis | null {
  const a = load().videos[videoId];
  return a ? normalised(a) : null;
}
export function analysesFor(videoIds: string[]): VideoAnalysis[] {
  const all = load().videos;
  return videoIds.map((id) => all[id]).filter((a): a is VideoAnalysis => !!a).map(normalised);
}

// ---------------------------------------------------------------- running

export const TOO_LONG_MESSAGE = "We don't know that right now: we only analyse videos up to 5 minutes for now.";
/** Longer than we analyse for now. */
export function tooLong(v: Pick<ViralVideo, 'durationSec'>): boolean {
  return typeof v.durationSec === 'number' && v.durationSec > ANALYSIS_LIMITS.maxSeconds;
}

/** The YouTube link Gemini can read (public videos only), or null for other platforms. */
export function youtubeUrlOf(v: Pick<ViralVideo, 'platform' | 'id' | 'url'>): string | null {
  if (v.platform !== 'youtube') return null;
  const id = v.id.replace(/^youtube:/, '');
  return /^[A-Za-z0-9_-]{11}$/.test(id) ? `https://www.youtube.com/watch?v=${id}` : null;
}

const stripFence = (t: string) => t.replace(/^```(?:json)?\s*|\s*```$/g, '');

/** Lowercases Gemini's schema types for OpenAI-style JSON schema (OBJECT -> object). */
function jsonSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(jsonSchema);
  if (!node || typeof node !== 'object') return node;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) out[k] = k === 'type' && typeof v === 'string' ? v.toLowerCase() : jsonSchema(v);
  if (out.type === 'object') out.additionalProperties = false;
  return out;
}

async function timed(f: typeof fetch, url: string, init: RequestInit): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ANALYSIS_LIMITS.timeoutMs);
  try { return await f(url, { ...init, signal: ctrl.signal }); }
  catch (err) { throw new AnalysisError((err as Error).name === 'AbortError' ? 'The video analysis took too long. Try again.' : 'Could not reach the video analysis service.', 504); }
  finally { clearTimeout(timer); }
}
function httpError(status: number, m: string): AnalysisError {
  const msg = status === 404 ? `The analysis model "${m}" was not found; set GEMINI_VIDEO_MODEL.`
    : status === 429 ? 'The video analysis service is busy or the daily limit is reached. Try again later.'
    : status === 400 ? 'The video could not be analysed (it may be private, age-restricted or unavailable).'
    : status === 401 || status === 403 ? 'The video analysis key was refused.' : status === 402 ? 'The video analysis credits have run out.' : `The video analysis service answered ${status}.`;
  return new AnalysisError(msg, status === 429 ? 429 : 502);
}

/** What the model watches: a public YouTube link, or the video file itself (TikTok). */
export type VideoInput = string | { base64: string; mime: string };
const asOpenRouterUrl = (v: VideoInput) => (typeof v === 'string' ? v : `data:${v.mime};base64,${v.base64}`);
const asGeminiPart = (v: VideoInput) => (typeof v === 'string' ? { file_data: { file_uri: v } } : { inline_data: { mime_type: v.mime, data: v.base64 } });

/** Gemini through OpenRouter (OpenAI-style chat; the video goes in as a video_url part). */
async function viaOpenRouter(url: VideoInput, prompt: string, schema: unknown, f: typeof fetch): Promise<{ parsed: unknown; model: string }> {
  const m = process.env.OPENROUTER_VIDEO_MODEL?.trim() || 'google/gemini-3.8-flash';
  const res = await timed(f, 'https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.OPENROUTER_API_KEY!.trim()}`, 'x-title': 'Stan Campaigns' },
    body: JSON.stringify({
      model: m, temperature: 0.2,
      messages: [{ role: 'user', content: [{ type: 'video_url', video_url: { url: asOpenRouterUrl(url) } }, { type: 'text', text: prompt }] }],
      response_format: { type: 'json_schema', json_schema: { name: 'video_analysis', strict: false, schema: jsonSchema(schema) } },
    }),
  });
  if (!res.ok) throw httpError(res.status, m);
  const body = (await res.json()) as { choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }>; error?: { message?: string } };
  const c = body.choices?.[0]?.message?.content;
  const text = typeof c === 'string' ? c : Array.isArray(c) ? c.map((x) => x.text ?? '').join('') : '';
  if (!text) throw new AnalysisError('The video analysis came back empty. Try again.', 502);
  try { return { parsed: JSON.parse(stripFence(text)), model: `openrouter:${m}` }; } catch { throw new AnalysisError('The video analysis came back unreadable. Try again.', 502); }
}

/** Gemini directly (Google AI Studio key). */
async function viaGemini(url: VideoInput, prompt: string, schema: unknown, f: typeof fetch): Promise<{ parsed: unknown; model: string }> {
  const m = model();
  const res = await timed(f, `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY!.trim() },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [asGeminiPart(url), { text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: schema, temperature: 0.2 },
    }),
  });
  if (!res.ok) throw httpError(res.status, m);
  const body = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  const text = body.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  try { return { parsed: JSON.parse(stripFence(text)), model: m }; } catch { throw new AnalysisError('The video analysis came back unreadable. Try again.', 502); }
}

/**
 * Has a Gemini model watch a public YouTube video (or a video file) and answer `prompt` as JSON in `schema`.
 * OpenRouter first when its key is set; the direct Gemini key is the fallback (and the only route without it).
 */
export async function watchVideo(url: VideoInput, prompt: string, schema: unknown, f: typeof fetch = fetch): Promise<{ parsed: unknown; model: string }> {
  const direct = !!process.env.GEMINI_API_KEY?.trim();
  if (process.env.OPENROUTER_API_KEY?.trim()) {
    try { return await viaOpenRouter(url, prompt, schema, f); }
    catch (err) {
      if (!direct) throw err;
      console.warn(`[weft analysis] OpenRouter failed (${(err as Error).message}); using the Gemini key`);
    }
  }
  if (!direct) throw new AnalysisError('Video analysis is not set up on this server yet (GEMINI_API_KEY is missing).', 503);
  return viaGemini(url, prompt, schema, f);
}

/** Largest TikTok file sent to the model inline (Gemini's inline request limit is 20 MB). */
export const MAX_INLINE_VIDEO_BYTES = 18 * 1024 * 1024;

/** Downloads one TikTok through Apify (budget-guarded) and returns it inline for the model. */
async function tiktokFile(url: string, f: typeof fetch, now?: Date): Promise<{ base64: string; mime: string }> {
  const link = await tiktokVideoFile(url, { now });
  if (!link) throw new AnalysisError('Could not get this TikTok video (it may be private or removed, or the TikTok budget is used up).', 502);
  const token = process.env.APIFY_TOKEN?.trim();
  const res = await timed(f, link, { headers: token && new URL(link).hostname === 'api.apify.com' ? { authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new AnalysisError(`Could not download this TikTok video (${res.status}).`, 502);
  const declared = Number(res.headers.get('content-length') ?? 0);
  if (declared > MAX_INLINE_VIDEO_BYTES) throw new AnalysisError('This TikTok video file is too large to analyse.', 422);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_INLINE_VIDEO_BYTES) throw new AnalysisError('This TikTok video file is too large to analyse.', 422);
  if (!buf.length) throw new AnalysisError('The TikTok video file was empty.', 502);
  const mime = (res.headers.get('content-type') ?? '').startsWith('video/') ? res.headers.get('content-type')!.split(';')[0] : 'video/mp4';
  return { base64: buf.toString('base64'), mime };
}

/** Analyses one video (cached; pass force to redo). Throws AnalysisError with a plain message. */
export async function analyzeVideo(video: Pick<ViralVideo, 'platform' | 'id' | 'url' | 'durationSec' | 'sample'>, opts: { force?: boolean; fetch?: typeof fetch; now?: Date } = {}): Promise<VideoAnalysis> {
  if (video.sample) throw new AnalysisError('Sample videos are fictional and cannot be analysed.', 400);
  const yt = youtubeUrlOf(video);
  const tiktok = video.platform === 'tiktok' && /^https:\/\/(www\.)?tiktok\.com\/@[^/]+\/video\/\d+/.test(video.url) ? video.url : null;
  if (!yt && !tiktok) throw new AnalysisError('Only YouTube and TikTok videos can be analysed for now.', 501);
  if (tiktok && !process.env.APIFY_TOKEN?.trim()) throw new AnalysisError('TikTok analysis is not set up on this server yet (APIFY_TOKEN is missing).', 503);
  const url = (yt ?? tiktok)!;
  if (tooLong(video)) throw new AnalysisError(TOO_LONG_MESSAGE, 422);
  if (!opts.force) { const cached = getAnalysis(video.id); if (cached) return cached; }
  if (!geminiConfigured()) throw new AnalysisError('Video analysis is not set up on this server yet (GEMINI_API_KEY is missing).', 503);
  const running = inflight().get(video.id);
  if (running) return running;
  const today = (opts.now ?? new Date()).toISOString().slice(0, 10);
  const used = load().daily;
  if ((used?.date === today ? used.count : 0) >= dailyMax()) throw new AnalysisError("Today's video analysis limit is reached. Try again tomorrow.", 429);
  const job = (async () => {
    // YouTube links are watched directly; a TikTok is downloaded first (Gemini cannot open TikTok links).
    const input: VideoInput = yt ?? await tiktokFile(tiktok!, opts.fetch ?? fetch, opts.now);
    const { parsed, model: m } = await watchVideo(input, ANALYSIS_PROMPT, RESPONSE_SCHEMA, opts.fetch ?? fetch);
    const analysis: VideoAnalysis = {
      videoId: video.id, url, ...parseAnalysis(parsed), analyzedAt: (opts.now ?? new Date()).toISOString(), model: m, source: 'gemini',
    };
    await locked(() => {
      const d = load();
      d.videos[video.id] = analysis;
      d.daily = { date: today, count: (d.daily?.date === today ? d.daily.count : 0) + 1 };
      save(d);
    });
    return analysis;
  })();
  inflight().set(video.id, job);
  try { return await job; } finally { inflight().delete(video.id); }
}

/** Short pattern list from analyses, for campaign scripts: hooks, techniques, triggers and takeaways. */
export function patternsFrom(analyses: VideoAnalysis[]): string[] {
  const out: string[] = [];
  for (const a of analyses.slice(0, 5)) {
    if (a.hook.technique) out.push(`Hook (${a.hook.technique}, ${a.hook.delivery.tone || 'neutral'} delivery): ${a.hook.whyItHooks}`);
    for (const t of a.viralityTriggers.slice(0, 2)) out.push(`Trigger: ${t.trigger}: ${t.evidence}`);
    for (const s of a.scriptTakeaways.slice(0, 2)) out.push(`Reuse: ${s}`);
  }
  return [...new Set(out)].slice(0, 12);
}

/** Tips for a campaign from the analyses of its own trend videos (or its category's top videos). */
export function tipsFrom(campaignId: string, topVideoIds: string[], videos?: Map<string, ViralVideo>): CampaignViralTips {
  const analyses = analysesFor(topVideoIds);
  const hooks = analyses.filter((a) => a.hook.technique).slice(0, 5).map((a) => ({
    technique: a.hook.technique, example: a.hook.firstWords || a.hook.onScreen,
    delivery: [a.hook.delivery.tone, a.hook.delivery.pace && `${a.hook.delivery.pace} pace`, a.hook.delivery.energy && `${a.hook.delivery.energy} energy`].filter(Boolean).join(', '),
    videoId: a.videoId,
  }));
  const triggerMap = new Map<string, { trigger: string; count: number; examples: string[] }>();
  for (const a of analyses) for (const t of a.viralityTriggers) {
    const k = t.trigger.toLowerCase();
    const cur = triggerMap.get(k) ?? { trigger: t.trigger, count: 0, examples: [] };
    cur.count++;
    if (cur.examples.length < 3) cur.examples.push(t.evidence);
    triggerMap.set(k, cur);
  }
  const takeaways = [...new Set(analyses.flatMap((a) => a.scriptTakeaways))].slice(0, 8);
  const status: CampaignViralTips['status'] = !geminiConfigured() && !analyses.length ? 'not_set_up'
    : !analyses.length ? 'none' : analyses.length < Math.min(ANALYSIS_LIMITS.perCampaign, topVideoIds.length) ? 'partial' : 'ready';
  return {
    campaignId, analysed: analyses.length, pending: Math.max(0, Math.min(ANALYSIS_LIMITS.perCampaign, topVideoIds.length) - analyses.length),
    hooks, triggers: [...triggerMap.values()].sort((a, b) => b.count - a.count).slice(0, 6), takeaways, analyses, status,
    templates: videos ? templateStats(analyses, videos) : [],
  };
}

// ---------------------------------------------------------------- editing templates: which edit wins

const mode = (xs: (string | undefined)[]) => {
  const c = new Map<string, number>();
  for (const x of xs) if (x) { const k = x.toLowerCase(); c.set(k, (c.get(k) ?? 0) + 1); }
  return [...c.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
};
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : 0; };

/**
 * Groups analysed videos by editing template and compares their views: "this template averaged X views".
 * Only analyses with an `editing` section count (made after 2026-12-06). Best first by average views per day.
 */
export function templateStats(analyses: VideoAnalysis[], videos: Map<string, Pick<ViralVideo, 'title' | 'url' | 'latestViews' | 'publishedAt' | 'firstSeenAt'>>, now = Date.now()): EditTemplateStats[] {
  const groups = new Map<EditTemplateId, Array<{ a: VideoAnalysis; views: number; perDay: number; title: string; url: string }>>();
  for (const a of analyses) {
    if (!a.editing) continue;
    const v = videos.get(a.videoId);
    const views = v?.latestViews ?? 0;
    const days = Math.max(1, (now - Date.parse(v?.publishedAt ?? v?.firstSeenAt ?? a.analyzedAt)) / 86_400_000);
    const list = groups.get(a.editing.template) ?? groups.set(a.editing.template, []).get(a.editing.template)!;
    list.push({ a, views, perDay: views / days, title: v?.title ?? a.summary.slice(0, 80), url: v?.url ?? a.url });
  }
  const out: EditTemplateStats[] = [];
  for (const [id, list] of groups) {
    const views = list.map((x) => x.views);
    const cuts = list.map((x) => x.a.editing!.cutsPerMinute).filter((n): n is number => typeof n === 'number');
    out.push({
      id, label: EDIT_TEMPLATES[id], videos: list.length,
      confidence: list.length >= 3 ? 'high' : list.length === 2 ? 'medium' : 'low',
      totalViews: views.reduce((s, n) => s + n, 0),
      avgViews: Math.round(views.reduce((s, n) => s + n, 0) / list.length),
      medianViews: Math.round(median(views)),
      avgViewsPerDay: Math.round(list.reduce((s, x) => s + x.perDay, 0) / list.length),
      style: {
        layout: mode(list.map((x) => x.a.editing!.layout)), captions: mode(list.map((x) => x.a.editing!.captions)), sound: mode(list.map((x) => x.a.editing!.sound)),
        ...(cuts.length ? { avgCutsPerMinute: Math.round(cuts.reduce((s, n) => s + n, 0) / cuts.length) } : {}),
        zooms: list.filter((x) => x.a.editing!.zoomsOrPunchIns).length, loops: list.filter((x) => x.a.editing!.loops).length,
      },
      patterns: [...new Set(list.map((x) => x.a.editing!.templateLabel))].slice(0, 4),
      notes: [...new Set(list.map((x) => x.a.editing!.editingNotes).filter(Boolean))].slice(0, 3),
      examples: [...list].sort((x, y) => y.views - x.views).slice(0, 3).map((x) => ({ videoId: x.a.videoId, title: x.title.slice(0, 120), url: x.url, views: x.views })),
    });
  }
  // One lucky video should not top the list: weigh the average by how many videos back it up.
  const weight = (t: EditTemplateStats) => t.avgViewsPerDay * (t.videos / (t.videos + 1));
  return out.filter((t) => t.id !== 'other' || out.length === 1).sort((a, b) => weight(b) - weight(a) || b.avgViews - a.avgViews);
}
