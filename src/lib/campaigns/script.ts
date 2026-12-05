// Two-person video script for a campaign. AI when a generator is supplied and answers with valid JSON,
// otherwise a template built from the brief, the advertiser's reference notes and both people's fields.
// `referenceNotes` is the advertiser's own description; `trendTips` are summaries of our AI's analysis of the
// campaign's trending videos (hooks, triggers, takeaways). This module never watches a video itself.
import type { Campaign, CampaignScript, PersonLite } from '../api-client';
import { FIELD_LABELS } from '../taxonomy';
import type { FieldId } from '../types';

export type ScriptPerson = PersonLite & { fields?: FieldId[]; headline?: string };
export interface ScriptInput {
  campaign: Campaign; viewer: ScriptPerson; partner: ScriptPerson; mutual?: PersonLite | null;
  /** What the campaign's trending videos do (from video analysis): hook styles, triggers, reusable moves. */
  trendTips?: { hookTechnique?: string; hookExample?: string; lines: string[] };
}
export type TextGenerator = (opts: { system: string; prompt: string; maxTokens?: number }) => Promise<string | null>;

const MIN_BEATS = 4;
const MAX_BEATS = 6;

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;
const trimTo = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

function angle(p: ScriptPerson): string {
  const field = p.fields?.[0];
  if (p.position) return p.position.toLowerCase();
  if (field) return `someone who works in ${FIELD_LABELS[field]}`;
  return 'a fresh pair of eyes';
}
function fieldLabel(p: ScriptPerson): string | null {
  const f = p.fields?.[0];
  return f ? FIELD_LABELS[f] : null;
}

/** First sentence of the brief, used as the one thing the video has to say. */
function coreMessage(brief: string): string {
  const first = brief.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+/)[0] ?? brief;
  return trimTo(first.replace(/[.!?]+$/, ''), 160);
}

/** Splits the advertiser's notes into ordered structure steps ("1. ...", lines, or sentences). */
export function referenceSteps(notes: string | undefined): string[] {
  if (!notes) return [];
  const text = notes.replace(/\r\n?/g, '\n').trim();
  let parts = text.split(/\n+|(?:^|\s)(?:\d+[.)]|[-•*])\s+/).map((s) => s.trim()).filter(Boolean);
  if (parts.length < 3) parts = text.split(/(?<=[.!?;])\s+/).map((s) => s.trim()).filter(Boolean);
  return parts.map((s) => s.replace(/[.;]+$/, '')).filter((s) => s.length > 3).slice(0, MAX_BEATS);
}

/** Always returns a complete script: hook, 4 to 6 beats, call to action, and who does what. */
export function templateScript({ campaign, viewer, partner, mutual, trendTips }: ScriptInput): CampaignScript {
  const you = 'You';
  const them = firstName(partner.name);
  const message = coreMessage(campaign.brief);
  const steps = referenceSteps(campaign.referenceNotes);
  const speaker = (i: number) => (i % 2 === 0 ? you : them);

  let beats: string[];
  if (steps.length >= 2) {
    // Follow the structure the advertiser described, alternating who carries each step.
    beats = steps.map((step, i) => `${speaker(i)}: ${step}.`);
    const fillers = [
      `${them}: say what you expected from ${campaign.brand} as ${angle(partner)}, and what actually happened.`,
      `${you}: show ${campaign.brand} on screen for a few seconds, no voiceover.`,
      `Both: one line each on who this is for.`,
    ];
    for (const f of fillers) if (beats.length < MIN_BEATS) beats.push(f);
  } else {
    beats = [
      `${you}: set it up in one line. Who you are (${angle(viewer)}) and the problem you had before ${campaign.brand}.`,
      `${them}: react as ${angle(partner)}. Say what you would have assumed, honestly.`,
      `${you}: show ${campaign.brand} doing the one thing the brief asks for: ${message}.`,
      `${them}: try it on camera, unscripted, and say the first thing you notice.`,
      `Both: disagree on one detail, then land on who this is really for.`,
    ];
  }
  beats = beats.slice(0, MAX_BEATS);

  let hook = steps.length >= 2
    ? `No greeting, no intro. Open straight on beat one, and get ${them} on camera within the first three seconds.`
    : `"${them} had never tried ${campaign.brand}. I gave them ten seconds." Then cut straight to the first reaction.`;
  if (trendTips?.hookTechnique) hook += ` The top videos in this trend open with a ${trendTips.hookTechnique.toLowerCase()}${trendTips.hookExample ? ` (like "${trimTo(trendTips.hookExample, 80)}")` : ''}: use the same move in your own words.`;

  const viaLine = mutual ? ` Mention that ${firstName(mutual.name)} introduced you; it is true and it makes the pairing make sense.` : '';
  const yourField = fieldLabel(viewer), theirField = fieldLabel(partner);
  return {
    hook,
    beats,
    cta: `End on the product and one plain ask: try ${campaign.brand}. Name the campaign ("${trimTo(campaign.title, 80)}") in the caption.${viaLine}`,
    roles: {
      you: `Host and editor. You set up the story${yourField ? ` from the ${yourField} side` : ''}, film the product shots and cut the final video.`,
      partner: `${them} is the second voice${theirField ? ` from ${theirField}` : ''}: the honest reaction, the on-camera try, and one line of their own in the close.`,
    },
    source: 'template',
  };
}

const SYSTEM = [
  'You write short-form video scripts for two people who were introduced by a mutual friend.',
  'Use only the facts given. Do not invent product features, numbers, prices or claims that are not in the brief.',
  'You have not seen any reference video; if reference notes are given, they are the advertiser\'s own words. Follow their structure and never claim to have watched anything.',
  'If trend patterns are given, they summarise what the most viewed videos in this trend do: borrow the hook style, pacing and triggers, never copy their words or jokes.',
  'Reply with one JSON object and nothing else: {"hook": string, "beats": string[4..6], "cta": string, "roles": {"you": string, "partner": string}}.',
  'Each beat is one sentence that starts with who speaks or acts. Plain words, no hashtags, no emoji.',
].join(' ');

function describe(p: ScriptPerson): string {
  const bits = [p.position && p.company ? `${p.position} at ${p.company}` : p.position || p.company, p.headline,
    p.fields?.length ? `fields: ${p.fields.map((f) => FIELD_LABELS[f]).join(', ')}` : null].filter(Boolean);
  return bits.length ? bits.join('; ') : 'no public details';
}

export function buildScriptPrompt({ campaign, viewer, partner, mutual, trendTips }: ScriptInput): string {
  return [
    `Campaign: "${campaign.title}" by ${campaign.brand} (niche: ${FIELD_LABELS[campaign.niche]}).`,
    `Brief: ${campaign.brief}`,
    campaign.referenceNotes ? `Advertiser's notes on the structure they want (follow this order): ${campaign.referenceNotes}` : 'No reference structure was given.',
    `Person A ("you" in the output): ${firstName(viewer.name)}. ${describe(viewer)}.`,
    `Person B (the partner): ${firstName(partner.name)}. ${describe(partner)}.`,
    mutual ? `They were introduced by ${firstName(mutual.name)}.` : '',
    trendTips?.lines.length ? `Trend patterns from the most viewed videos like this (our analysis):\n- ${trendTips.lines.slice(0, 10).join('\n- ')}` : '',
    'Write the script as JSON.',
  ].filter(Boolean).join('\n');
}

const text = (v: unknown, max: number): string => (typeof v === 'string' ? trimTo(v.replace(/\s+/g, ' ').trim(), max) : '');

/** Strict parse of a model reply. Returns null unless every part of the script is present and well formed. */
export function parseScriptJson(raw: string | null | undefined): Omit<CampaignScript, 'source'> | null {
  if (!raw) return null;
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let data: unknown;
  try { data = JSON.parse(raw.slice(start, end + 1)); } catch { return null; }
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  const hook = text(d.hook, 400);
  const cta = text(d.cta, 400);
  const beats = Array.isArray(d.beats) ? d.beats.map((b) => text(b, 400)).filter(Boolean).slice(0, MAX_BEATS) : [];
  const roles = d.roles && typeof d.roles === 'object' ? (d.roles as Record<string, unknown>) : {};
  const you = text(roles.you, 400);
  const partner = text(roles.partner, 400);
  if (!hook || !cta || beats.length < MIN_BEATS || !you || !partner) return null;
  return { hook, beats, cta, roles: { you, partner } };
}

/** AI script when `generate` returns usable JSON; the template in every other case. Never throws. */
export async function generateScript(input: ScriptInput, generate?: TextGenerator | null): Promise<CampaignScript> {
  if (generate) {
    try {
      const reply = await generate({ system: SYSTEM, prompt: buildScriptPrompt(input), maxTokens: 900 });
      const parsed = parseScriptJson(reply);
      if (parsed) return { ...parsed, source: 'ai' };
    } catch {
      /* fall through to the template */
    }
  }
  return templateScript(input);
}
