// Team size: the campaign's own `teamSize`, or with 'auto' a size of 1-3 read from the brief, the reference
// notes and the titles of the niche's trending videos (duets, two-person skits, challenges, "with a friend").
// Pure functions; the caller loads the videos.
import type { Campaign, ViralVideo } from '../api-client';

export const MAX_TEAM_SIZE = 5;
export const AUTO_MAX = 3;
/** Share of the niche's trending titles that must be multi-person formats before they alone suggest a pair. */
const TREND_SHARE = 0.25;
/** Fewer titles than this say nothing about a niche. */
const TREND_MIN_VIDEOS = 4;

interface Cue { re: RegExp; label: string; people: 2 | 3 }

/** Words that mean "more than one person on camera". Ordered: group cues before pair cues so the larger wins. */
const CUES: Cue[] = [
  { re: /\b(three|3) (of you|people|friends|creators|roommates)\b/i, label: 'three people on camera', people: 3 },
  { re: /\btrio\b/i, label: 'a trio', people: 3 },
  { re: /\b(group|squad|crew)( video| challenge| skit| of friends)?\b/i, label: 'a group format', people: 3 },
  { re: /\bduets?\b|\bstitch(ed)?\b/i, label: 'duets', people: 2 },
  { re: /\b(two|2)[- ](person|people|player)\b/i, label: 'two-person formats', people: 2 },
  { re: /\b(two|2) of (you|us|them)\b/i, label: 'two people on camera', people: 2 },
  { re: /\bwith (a |your |my )?(friend|partner|roommate|bestie|bff|sibling|sister|brother|mom|dad|coworker|classmate)s?\b/i, label: '"with a friend" videos', people: 2 },
  { re: /\b(a|your|my) partner\b|\bpartners?\b/i, label: 'a partner', people: 2 },
  { re: /\bco-?op\b/i, label: 'co-op play', people: 2 },
  { re: /\bvs\.?\b|\bversus\b|\bhead[- ]to[- ]head\b|\brace\b/i, label: 'head-to-head', people: 2 },
  { re: /\bchallenges?\b/i, label: 'challenges', people: 2 },
  { re: /\bskits?\b|\bsketch(es)?\b/i, label: 'skits', people: 2 },
  { re: /\b(both|each) of you\b|\btogether\b/i, label: 'doing it together', people: 2 },
  { re: /\bthe other\b/i, label: 'one person and the other', people: 2 },
];

export interface CueHit { label: string; people: 2 | 3 }

/** Multi-person cues in a text, strongest first (no duplicates). */
export function multiPersonCues(text: string | undefined): CueHit[] {
  if (!text) return [];
  const out: CueHit[] = [];
  for (const c of CUES) if (c.re.test(text) && !out.some((o) => o.label === c.label)) out.push({ label: c.label, people: c.people });
  return out.sort((a, b) => b.people - a.people);
}

export interface TeamSizeDecision {
  size: number;
  auto: boolean;
  /** Set when 'auto' decided: why this size, in plain words. */
  trendReason?: string;
}

const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/**
 * Team size for a campaign. A number is clamped to 1..5; absent means 1. 'auto' decides 1..3:
 * the brief and reference notes ask for it directly (strongest), or the niche's trending titles lean towards
 * multi-person formats (at least a quarter of them), which suggests a pair.
 */
export function decideTeamSize(campaign: Pick<Campaign, 'teamSize' | 'brief' | 'referenceNotes'>, trending: Pick<ViralVideo, 'title' | 'sample'>[] = [], nicheLabel = 'this niche'): TeamSizeDecision {
  const t = campaign.teamSize;
  if (t !== 'auto') {
    const n = typeof t === 'number' && Number.isFinite(t) ? Math.round(t) : 1;
    return { size: Math.min(MAX_TEAM_SIZE, Math.max(1, n)), auto: false };
  }

  const briefCues = multiPersonCues(`${campaign.brief ?? ''}\n${campaign.referenceNotes ?? ''}`);
  const titled = trending.filter((v) => typeof v.title === 'string' && v.title.trim());
  const multi = titled.filter((v) => multiPersonCues(v.title).length > 0);
  const share = titled.length ? multi.length / titled.length : 0;
  const trendLabels = [...new Set(multi.flatMap((v) => multiPersonCues(v.title).map((c) => c.label)))].slice(0, 3);
  const sampleNote = titled.length && titled.every((v) => v.sample) ? ' (sample trend data)' : '';
  const trendLeans = titled.length >= TREND_MIN_VIDEOS && share >= TREND_SHARE;
  const trendPart = titled.length >= TREND_MIN_VIDEOS
    ? `${multi.length} of the top ${titled.length} trending ${nicheLabel} videos${sampleNote} ${multi.length === 1 ? 'is a multi-person format' : 'are multi-person formats'}${trendLabels.length ? ` (${list(trendLabels)})` : ''}`
    : null;

  if (briefCues.length) {
    const size = Math.min(AUTO_MAX, briefCues[0].people);
    const why = `The brief calls for ${list(briefCues.slice(0, 3).map((c) => c.label))}`;
    const trend = trendPart ? (trendLeans ? `, and ${trendPart}` : `; ${trendPart}`) : '';
    return { size, auto: true, trendReason: `Team of ${size}: ${why}${trend}.` };
  }
  if (trendLeans) {
    const size = share >= 0.6 && multi.some((v) => multiPersonCues(v.title).some((c) => c.people === 3)) ? 3 : 2;
    return { size, auto: true, trendReason: `Team of ${size}: ${trendPart}, so a ${size === 2 ? 'pair' : 'group of three'} fits what is spreading.` };
  }
  return {
    size: 1, auto: true,
    trendReason: `Solo: the brief does not call for more than one person${trendPart ? `, and only ${trendPart}` : ', and there is not enough trend data for this niche to suggest a team'}.`,
  };
}
