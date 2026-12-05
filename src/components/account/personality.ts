/** A short, optional creator personality quiz. Four styles; the result helps pair people who complement each other. */

export type Style = 'entertainer' | 'educator' | 'storyteller' | 'builder';

export interface Question { id: string; text: string; options: { label: string; style: Style }[] }

export const QUESTIONS: Question[] = [
  { id: 'hook', text: 'Your favourite way to open a video', options: [
    { label: 'A joke or a bold reaction', style: 'entertainer' },
    { label: 'A surprising fact', style: 'educator' },
    { label: '"So this happened…"', style: 'storyteller' },
    { label: 'Showing the finished thing first', style: 'builder' },
  ] },
  { id: 'shoot', text: 'On shoot day you are the one who…', options: [
    { label: 'Keeps the energy up', style: 'entertainer' },
    { label: 'Checks the facts and the script', style: 'educator' },
    { label: 'Finds the emotional moment', style: 'storyteller' },
    { label: 'Sets up the lights and the plan', style: 'builder' },
  ] },
  { id: 'comment', text: 'The comment that makes your day', options: [
    { label: '"I can\'t stop laughing"', style: 'entertainer' },
    { label: '"I learned something"', style: 'educator' },
    { label: '"This is so me"', style: 'storyteller' },
    { label: '"How did you make this?"', style: 'builder' },
  ] },
  { id: 'plan', text: 'How you plan content', options: [
    { label: 'I wing it and film what feels fun', style: 'entertainer' },
    { label: 'Research first, then outline', style: 'educator' },
    { label: 'I start from something I lived', style: 'storyteller' },
    { label: 'A calendar and a system', style: 'builder' },
  ] },
  { id: 'collab', text: 'Your ideal collaborator', options: [
    { label: 'Someone who can match my energy', style: 'entertainer' },
    { label: 'An expert I can learn from', style: 'educator' },
    { label: 'Someone with a different life story', style: 'storyteller' },
    { label: 'Someone who ships on time', style: 'builder' },
  ] },
  { id: 'camera', text: 'On camera you are…', options: [
    { label: 'Loud and quick', style: 'entertainer' },
    { label: 'Calm and clear', style: 'educator' },
    { label: 'Honest and personal', style: 'storyteller' },
    { label: 'Happier behind it', style: 'builder' },
  ] },
];

export const STYLES: Record<Style, { name: string; line: string; pairs: Style }> = {
  entertainer: { name: 'The Entertainer', line: 'You bring the energy and the laughs. People stay for you.', pairs: 'builder' },
  educator: { name: 'The Educator', line: 'You make hard things simple. People save your videos.', pairs: 'storyteller' },
  storyteller: { name: 'The Storyteller', line: 'You turn real moments into videos people feel.', pairs: 'educator' },
  builder: { name: 'The Builder', line: 'You plan, shoot and ship. Every team needs you.', pairs: 'entertainer' },
};

export interface PersonalityResult { style: Style; name: string; scores: Record<Style, number>; pairsWith: Style; answers: Record<string, Style> }

export function score(answers: Record<string, Style>): PersonalityResult {
  const scores: Record<Style, number> = { entertainer: 0, educator: 0, storyteller: 0, builder: 0 };
  for (const s of Object.values(answers)) scores[s] += 1;
  const style = (Object.keys(scores) as Style[]).reduce((a, b) => (scores[b] > scores[a] ? b : a));
  return { style, name: STYLES[style].name, scores, pairsWith: STYLES[style].pairs, answers };
}
