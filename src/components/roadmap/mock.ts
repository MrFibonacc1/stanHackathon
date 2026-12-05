// Dev-only stand-in for POST /api/roadmap, used with `?mock=1` while the route is not live.
// Built from real seed people and sample Trending videos so links still resolve.
import type { PersonLite, Roadmap, RoadmapRequest } from '@/lib/api-client';

const PRIYA: PersonLite = { id: 'li:priya-nair-design', name: 'Priya Nair', position: 'Staff Product Designer', company: 'Wealthsimple', isUploader: false };
const VALENTINA: PersonLite = { id: 'li:valentina-brown-9ad9eaca', name: 'Valentina Brown', position: 'Senior Product Designer', company: 'Shopify', isUploader: false };
const OMAR: PersonLite = { id: 'li:omar-haddad', name: 'Omar Haddad', position: 'Investment Banking Associate', company: 'RBC', isUploader: false };

export const mockEnabled = (sp: URLSearchParams) => process.env.NODE_ENV !== 'production' && sp.get('mock') === '1';

export function mockRoadmap(req: RoadmapRequest, targetPerson?: PersonLite): Promise<Roadmap> {
  const weeks = req.horizonWeeks ?? 8;
  const third = Math.max(1, Math.round(weeks / 3));
  const inWeb = !!targetPerson;
  const label = targetPerson?.name ?? (req.targetText?.trim() || 'Your target');
  const short = label.split(',')[0].trim();
  const goal = req.goal?.trim();

  const roadmap: Roadmap = {
    target: { person: targetPerson, label, fields: ['design', 'creator_media'], company: targetPerson?.company, inWeb },
    distance: inWeb
      ? { hops: 2, explanation: `You reach ${short} through Priya Nair, who worked with them at a design meetup.` }
      : { hops: null, explanation: `${short} is not in your web yet. The closest people are designers and creators two steps from you.` },
    summary: `Start with Priya, who already knows the design crowd around ${short}. Spend the middle weeks posting short videos in their niche so your name is familiar, then ask for ${goal ? goal.toLowerCase() : 'a short call'} with a warm intro.`,
    ladder: ([
      { person: PRIYA, why: 'Your friend. Works in design and knows people who know the target.', hop: 1 },
      { person: VALENTINA, why: `Two steps away. Works in the same niche as ${short} and is closest to them in your web.`, hop: 2 },
      ...(inWeb ? [] : [{ person: OMAR, why: 'Two steps away. Moves in the finance and creator circles the target talks to.', hop: 2 }]),
    ] as Roadmap['ladder']).filter((l) => l.person.id !== targetPerson?.id),
    stages: [
      {
        title: 'Get closer', weeks: `Weeks 1-${third}`, goal: 'Warm up the people one step nearer the target.',
        steps: [
          { id: 's1', week: 1, kind: 'warm_intro', title: 'Catch up with Priya', detail: `Tell Priya you want to meet ${short} and ask what they care about right now.`, people: [PRIYA] },
          { id: 's2', week: Math.min(weeks, 2), kind: 'get_closer', title: 'Ask Priya to introduce you to Valentina', detail: 'Valentina is the closest person to the target in your web.', people: [PRIYA, VALENTINA] },
        ],
      },
      {
        title: 'Build visibility with content', weeks: `Weeks ${third + 1}-${third * 2}`, goal: `Post in ${short}'s niche so your name is familiar before you ask.`,
        steps: [
          { id: 's3', week: third + 1, kind: 'content', title: 'Post a short breakdown video', detail: 'Use the hook pattern from these trending tech videos.', videoIds: ['youtube:sample-tech-youtube-01', 'tiktok:sample-tech-tiktok-01'] },
          { id: 's4', week: third * 2, kind: 'engage', title: `Comment thoughtfully on ${short}'s posts`, detail: 'Two or three useful comments a week, no pitching.' },
        ],
      },
      {
        title: 'Make the ask', weeks: `Weeks ${third * 2 + 1}-${weeks}`, goal: 'Turn the warm path into one clear request.',
        steps: [
          { id: 's5', week: weeks, kind: 'reach_out', title: `Ask Valentina for an intro to ${short}`, detail: `Share your best video and ask for ${goal ? goal.toLowerCase() : 'a 15 minute call'}.`, people: [VALENTINA] },
        ],
      },
    ],
    contentIdeas: [
      { title: '"What I learned rebuilding our onboarding in a week"', why: 'Short build stories are trending in tech this week.', videoIds: ['youtube:sample-tech-youtube-03'] },
      { title: `React to one of ${short}'s ideas with your own take`, why: 'Gives them a reason to notice you without asking for anything.', videoIds: ['instagram:sample-tech-instagram-06'] },
      { title: 'A 30 second tip from your day job', why: 'Practical tips travel far in this niche.' },
    ],
    source: 'template',
  };
  return new Promise((resolve) => setTimeout(() => resolve(roadmap), 1600));
}
