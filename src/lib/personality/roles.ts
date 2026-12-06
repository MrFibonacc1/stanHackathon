// On-camera roles: the part each person plays IN the video (not behind it: editing and planning are done by
// Stan's own tools). A good team has complementary parts: someone sets it up, someone reacts, someone pushes
// back. Each person's likely parts come from their Big Five scores (all 0-100):
//  host        sets it up and talks to camera          extraversion + emotional stability
//  hype        brings the energy on the big moments    very high extraversion + openness
//  skeptic     pushes back ("prove it")                lower agreeableness + conscientiousness
//  reactor     the honest, visible reaction            agreeableness + feeling things strongly
//  storyteller the personal angle, calm and warm       openness + agreeableness, lower extraversion
//  wildcard    the unpredictable comic beat            openness + extraversion, lower conscientiousness
import type { BigFive } from '../api-client';

export type VideoRoleId = 'host' | 'hype' | 'skeptic' | 'reactor' | 'storyteller' | 'wildcard';
export const VIDEO_ROLES: Record<VideoRoleId, { label: string; does: string }> = {
  host: { label: 'The presenter', does: 'sets it up and talks to camera' },
  hype: { label: 'The hype', does: 'brings the energy on the big moments' },
  skeptic: { label: 'The skeptic', does: 'pushes back so the payoff lands' },
  reactor: { label: 'The reactor', does: 'gives the honest reaction viewers relate to' },
  storyteller: { label: 'The storyteller', does: 'adds the personal angle' },
  wildcard: { label: 'The wildcard', does: 'brings the unexpected comic beat' },
};
const ROLE_IDS = Object.keys(VIDEO_ROLES) as VideoRoleId[];

/** How well someone fits each on-camera part, 0..1. */
export function roleFit(b: BigFive): Record<VideoRoleId, number> {
  const E = b.extraversion / 100, A = b.agreeableness / 100, C = b.conscientiousness / 100, O = b.openness / 100, N = b.neuroticism / 100;
  const c = (x: number) => Math.max(0, Math.min(1, x));
  return {
    host: c(0.6 * E + 0.25 * (1 - N) + 0.15 * C),
    hype: c(0.75 * E + 0.25 * O - 0.1 * (1 - E)),
    skeptic: c(0.6 * (1 - A) + 0.3 * C + 0.1 * (1 - N)),
    reactor: c(0.45 * A + 0.35 * N + 0.2 * E),
    storyteller: c(0.45 * O + 0.3 * A + 0.25 * (1 - E)),
    wildcard: c(0.5 * O + 0.35 * E + 0.15 * (1 - C)),
  };
}

/** Someone's parts, best first. */
export function rolesFor(b: BigFive): VideoRoleId[] {
  const f = roleFit(b);
  return [...ROLE_IDS].sort((x, y) => f[y] - f[x]);
}

/** Pairs of parts that play off each other on camera. */
const PLAYS_OFF: Array<[VideoRoleId, VideoRoleId]> = [
  ['host', 'reactor'], ['host', 'skeptic'], ['hype', 'skeptic'], ['hype', 'reactor'], ['storyteller', 'reactor'],
  ['wildcard', 'host'], ['wildcard', 'skeptic'], ['storyteller', 'skeptic'], ['host', 'storyteller'],
];
const playsOff = (a: VideoRoleId, b: VideoRoleId) => PLAYS_OFF.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

/** Best distinct part per member (brute force; teams are 2-5 people). */
export function assignRoles(members: BigFive[]): { roles: VideoRoleId[]; suitability: number } {
  const fits = members.map(roleFit);
  let best: VideoRoleId[] = [], bestScore = -1;
  const pick = (i: number, used: Set<VideoRoleId>, acc: VideoRoleId[], score: number) => {
    if (i === members.length) {
      let pairs = 0, good = 0;
      for (let a = 0; a < acc.length; a++) for (let b = a + 1; b < acc.length; b++) { pairs++; if (playsOff(acc[a], acc[b])) good++; }
      const total = score / members.length + (pairs ? 0.1 * good / pairs : 0);
      if (total > bestScore) { bestScore = total; best = [...acc]; }
      return;
    }
    for (const r of ROLE_IDS) {
      if (used.has(r)) continue;
      used.add(r); acc.push(r);
      pick(i + 1, used, acc, score + fits[i][r]);
      used.delete(r); acc.pop();
    }
  };
  pick(0, new Set(), [], 0);
  const suitability = best.reduce((s, r, i) => s + fits[i][r], 0) / Math.max(1, best.length);
  return { roles: best, suitability };
}

/**
 * Team fit from on-camera parts: everyone gets a part they suit, and the parts play off each other.
 * Two people who would both want the same part (two hosts) fit less, because one has to take a weaker part.
 */
export function videoRoleBonus(members: BigFive[]): number {
  if (members.length < 2) return 0;
  const { roles, suitability } = assignRoles(members);
  let pairs = 0, good = 0;
  for (let a = 0; a < roles.length; a++) for (let b = a + 1; b < roles.length; b++) { pairs++; if (playsOff(roles[a], roles[b])) good++; }
  // Clash: several members whose best part is the same.
  const tops = members.map((m) => rolesFor(m)[0]);
  const clash = tops.length - new Set(tops).size;
  return 0.3 * (suitability - 0.55) + 0.12 * (good / pairs) - 0.06 * (clash / Math.max(1, members.length - 1));
}
