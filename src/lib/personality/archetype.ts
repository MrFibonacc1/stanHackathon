// Plain-language creator archetypes from Big Five scores.
import type { BigFive } from '../api-client';

type Trait = keyof BigFive;

const ARCHETYPES: Record<Exclude<Trait, 'neuroticism'> | 'stability', { name: string; blurb: string; brings: string }> = {
  extraversion: { name: 'The Spark', blurb: 'Brings the energy on camera and loves meeting people.', brings: 'on-camera energy' },
  openness: { name: 'The Explorer', blurb: 'Full of ideas, loves trying new formats and angles.', brings: 'fresh ideas' },
  conscientiousness: { name: 'The Planner', blurb: 'Organised and reliable: scripts, schedules and deadlines.', brings: 'planning and follow-through' },
  agreeableness: { name: 'The Connector', blurb: 'Warm and easy to work with; keeps the team happy.', brings: 'a warm, easy vibe' },
  stability: { name: 'The Anchor', blurb: 'Calm under pressure; steady when things go sideways.', brings: 'calm under pressure' },
};
type Facet = keyof typeof ARCHETYPES;

function facetScores(b: BigFive): Record<Facet, number> {
  return { extraversion: b.extraversion, openness: b.openness, conscientiousness: b.conscientiousness, agreeableness: b.agreeableness, stability: 100 - b.neuroticism };
}

export function archetypeOf(b: BigFive): { archetype: string; secondary: string; summary: string; strengths: string[] } {
  const ranked = (Object.entries(facetScores(b)) as [Facet, number][]).sort((x, y) => y[1] - x[1]);
  const [first, second] = ranked;
  const a = ARCHETYPES[first[0]], s = ARCHETYPES[second[0]];
  return {
    archetype: a.name, secondary: s.name,
    summary: `${a.blurb} Also ${s.name.replace('The ', '').toLowerCase()}-minded: ${s.blurb.charAt(0).toLowerCase()}${s.blurb.slice(1)}`,
    strengths: [a.brings, s.brings],
  };
}

