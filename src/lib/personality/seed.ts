// Demo Big Five profiles for the fictional seed personas, so personality matching shows in the demo.
// Fictional, labelled source 'demo'; real profiles always replace them.
import type { BigFive, PersonalityProfile } from '../api-client';
import { archetypeOf } from './archetype';

const DEMO: Array<[string, string, BigFive]> = [
  ['li:maya-chen-to', 'Maya Chen', { openness: 70, conscientiousness: 82, extraversion: 45, agreeableness: 68, neuroticism: 30 }],
  ['li:priya-nair-design', 'Priya Nair', { openness: 88, conscientiousness: 60, extraversion: 40, agreeableness: 75, neuroticism: 45 }],
  ['li:omar-haddad', 'Omar Haddad', { openness: 50, conscientiousness: 85, extraversion: 62, agreeableness: 52, neuroticism: 35 }],
  ['li:daniel-okafor', 'Daniel Okafor', { openness: 75, conscientiousness: 70, extraversion: 80, agreeableness: 65, neuroticism: 28 }],
  ['li:sofia-rossi-mktg', 'Sofia Rossi', { openness: 72, conscientiousness: 55, extraversion: 85, agreeableness: 78, neuroticism: 40 }],
  ['li:mateo-alvarez-ml', 'Mateo Alvarez', { openness: 85, conscientiousness: 72, extraversion: 35, agreeableness: 60, neuroticism: 38 }],
  ['li:lena-park-films', 'Lena Park', { openness: 90, conscientiousness: 58, extraversion: 66, agreeableness: 80, neuroticism: 42 }],
  ['li:zoe-tremblay-uw', 'Zoe Tremblay', { openness: 68, conscientiousness: 64, extraversion: 58, agreeableness: 70, neuroticism: 55 }],
  // Gaming creators who play clearly different parts on camera (for team-matching demos and tests).
  ['li:noah-brooks-takes', 'Noah Brooks', { openness: 55, conscientiousness: 85, extraversion: 55, agreeableness: 38, neuroticism: 25 }],   // on camera: the skeptic
  ['li:ava-martin-makes', 'Ava Martin', { openness: 93, conscientiousness: 48, extraversion: 60, agreeableness: 68, neuroticism: 40 }],    // on camera: the wildcard
  ['li:jay-patel-live', 'Jay Patel', { openness: 70, conscientiousness: 50, extraversion: 95, agreeableness: 74, neuroticism: 35 }],       // on camera: the hype / host
  ['li:iris-wong-stories', 'Iris Wong', { openness: 62, conscientiousness: 84, extraversion: 15, agreeableness: 78, neuroticism: 18 }],      // on camera: the calm storyteller
];

export const SEED_PERSONALITIES: Record<string, PersonalityProfile> = Object.fromEntries(DEMO.map(([id, name, bigFive]) => {
  const a = archetypeOf(bigFive);
  return [id, {
    personId: id, name, source: 'demo', bigFive, archetype: a.archetype, secondary: a.secondary, summary: a.summary,
    strengths: a.strengths, approximate: false, updatedAt: '2026-12-01T12:00:00.000Z',
  } satisfies PersonalityProfile];
}));
