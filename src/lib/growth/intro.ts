// Intro drafts for growth campaigns: to the partner when the viewer already knows them (hop 1), else to the mutual
// friend with a note they can forward (hop 2). Built only from real path facts and the pair's first idea.
import type { CampaignCategoryId, CollabIdea, PersonLite } from '../api-client';
import { capWords } from '../ai/draft';
import type { PathResult, PathStep } from '../types';
import { categoryDef, firstName } from './match';

const MAX_WORDS = 150;

function year(since?: string): string | null {
  if (!since) return null;
  const t = Date.parse(since);
  return Number.isNaN(t) ? null : String(new Date(t).getUTCFullYear());
}

const roleOf = (p: PersonLite) => (p.position && p.company ? `${p.position} at ${p.company}` : p.position || p.company || '');

/** "We've been connected on LinkedIn since 2024." from the viewer's side of one real step. */
function directLine(step: PathStep | undefined): string {
  if (!step) return '';
  if (step.via === 'li') { const y = year(step.since); return y ? `We've been connected on LinkedIn since ${y}.` : `We're connected on LinkedIn.`; }
  if (step.via === 'ig_mutual') return 'We follow each other on Instagram.';
  if (step.via === 'ig_followed_by') return 'I saw you follow me on Instagram.';
  return '';
}

/** "I saw you and Sam are connected on LinkedIn" from the mutual's step to the partner. */
function mutualLine(step: PathStep | undefined, partner: PersonLite): string {
  const p = firstName(partner.name);
  if (step?.via === 'li') return `I saw you and ${p} are connected on LinkedIn`;
  if (step?.via === 'ig_mutual') return `I saw you and ${p} follow each other on Instagram`;
  return `I saw you know ${p}`;
}

export interface IntroInput {
  viewer: PersonLite & { headline?: string };
  partner: PersonLite;
  mutual?: PersonLite;
  path?: PathResult;
  category: CampaignCategoryId;
  idea?: CollabIdea;
  goal?: string;
  timeframeWeeks?: number;
}

export function buildGrowthIntro(i: IntroInput): string {
  const v = firstName(i.viewer.name), p = firstName(i.partner.name);
  const niche = categoryDef(i.category).label.toLowerCase().replace(' & cooking', '');
  const ideaLine = i.idea ? `One idea: "${i.idea.title}". ${i.idea.hook}` : `I have a few ${niche} video ideas we could make together.`;
  const goal = i.goal?.replace(/[.!?\s]+$/, '');
  const goalLine = goal ? ` My goal right now: ${goal}.` : '';
  if (!i.mutual) {
    const lines = [
      `Hi ${p},`,
      '',
      [directLine(i.path?.steps[0]), `I've been looking for someone to make a collab video with, and you came to mind first.${goalLine}`].filter(Boolean).join(' '),
      '',
      `${ideaLine} We'd each post our own cut, so both our audiences see it.`,
      '',
      `Would you be up for filming something ${i.timeframeWeeks ? `in the next ${i.timeframeWeeks} weeks` : 'in the next couple of weeks'}? No pressure if the timing is off.`,
      '',
      v,
    ];
    return capWords(lines.join('\n'), MAX_WORDS);
  }
  const m = firstName(i.mutual.name);
  const viewerRole = i.viewer.headline || roleOf(i.viewer);
  const partnerRole = roleOf(i.partner);
  const lines = [
    `Hi ${m},`,
    '',
    `${mutualLine(i.path?.steps[1], i.partner)}.${goalLine} I'd love to make a collab video with ${p}${partnerRole ? ` (${partnerRole})` : ''}. Would you be up for introducing us?`,
    '',
    'Here is a note you can forward as is:',
    '',
    `"${p}, meet ${i.viewer.name}${viewerRole ? ` (${viewerRole})` : ''}. ${v} has an idea for a video you two could make together and post on both accounts: ${i.idea ? `"${i.idea.title}"` : `something ${niche}`}. I know you both, so I'll let you take it from here."`,
    '',
    `Thanks, ${m}.`,
    v,
  ];
  return capWords(lines.join('\n'), MAX_WORDS);
}
