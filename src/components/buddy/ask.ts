/**
 * Momo's "ask me anything": turns a plain question into an answer plus things Momo can do for you
 * (open a page, point at a button, explain the page, switch the theme, or ask Stan about people).
 * Works without AI, from simple word matching.
 */
export type BuddyAction =
  | { type: 'go'; href: string; label: string }
  | { type: 'point'; sel: string; label: string }
  | { type: 'tour'; which: 'page' | 'app'; label: string }
  | { type: 'theme'; theme: 'light' | 'dark'; label: string }
  | { type: 'ask'; q: string; label: string };

export interface BuddyAnswer { reply: string; actions: BuddyAction[]; doNow: boolean }

interface Intent { words: RegExp; reply: string; actions: BuddyAction[] }

const CREATOR: Intent[] = [
  { words: /\b(dark)\b/, reply: 'Switching to dark mode.', actions: [{ type: 'theme', theme: 'dark', label: 'Dark mode' }] },
  { words: /\b(light)\b/, reply: 'Switching to light mode.', actions: [{ type: 'theme', theme: 'light', label: 'Light mode' }] },
  { words: /\b(team|group|partner|collab\w*|find (a )?match)\b/, reply: 'Open a campaign, then use Your group: invite up to 3 people or press Find match. They join when they accept.', actions: [{ type: 'point', sel: 'section[aria-labelledby="group-title"]', label: 'Show me' }, { type: 'go', href: '/campaigns', label: 'Pick a campaign' }] },
  { words: /\b(join|campaign|brand deal|earn|money)\b/, reply: 'Campaigns has every brand campaign. Open one and press Join campaign.', actions: [{ type: 'go', href: '/campaigns', label: 'Open Campaigns' }] },
  { words: /\b(track|my video|add (a )?video|views)\b/, reply: 'Paste your video link on your dashboard and we track its views.', actions: [{ type: 'go', href: '/home#videos', label: 'Add a video' }] },
  { words: /\b(trend\w*|viral|hook|template|edit style)\b/, reply: 'Trending shows the videos taking off now and the edit styles that win.', actions: [{ type: 'go', href: '/viral', label: 'Open Trending' }] },
  { words: /\b(meet|match(es)?|circle|review)\b/, reply: 'People to meet has your circle, good matches and who you want to meet.', actions: [{ type: 'go', href: '/matches', label: 'Open People to meet' }] },
  { words: /\b(intro(duc\w*)?)\b/, reply: 'Intros shows the intros you sent, got, or need to approve. To find who can introduce you, ask Stan.', actions: [{ type: 'go', href: '/intros', label: 'Open Intros' }] },
  { words: /\b(roadmap|plan|steps to)\b/, reply: 'Roadmap gives you a step-by-step plan to reach someone.', actions: [{ type: 'go', href: '/roadmap', label: 'Open Roadmap' }] },
  { words: /\b(outreach|message|dm|draft)\b/, reply: 'Outreach lists who to message next, with drafts ready.', actions: [{ type: 'go', href: '/outreach', label: 'Open Outreach' }] },
  { words: /\b(invite|referral|refer)\b/, reply: 'Press Invite friends in the sidebar to get your referral link.', actions: [{ type: 'point', sel: '[data-tour="Invite friends"]', label: 'Show me' }] },
  { words: /\b(web|network|who i know|connections?|graph)\b/, reply: 'Your web shows everyone you know and who they know.', actions: [{ type: 'go', href: '/explore', label: 'Open Your web' }] },
  { words: /\b(upload|linkedin|instagram export|import|add (my )?data)\b/, reply: 'Add your LinkedIn or Instagram export to grow your web.', actions: [{ type: 'go', href: '/upload', label: 'Add your data' }] },
  { words: /\b(setting|account|password|sign out|log ?out|delete)\b/, reply: 'That is in Settings.', actions: [{ type: 'go', href: '/settings', label: 'Open Settings' }] },
  { words: /\b(reward|credit|score|trust)\b/, reply: 'Your credit grows with finished campaigns and good reviews. Rewards shows what you earned.', actions: [{ type: 'go', href: '/rewards', label: 'Open Rewards' }] },
];

const BRAND: Intent[] = [
  { words: /\b(dark)\b/, reply: 'Switching to dark mode.', actions: [{ type: 'theme', theme: 'dark', label: 'Dark mode' }] },
  { words: /\b(light)\b/, reply: 'Switching to light mode.', actions: [{ type: 'theme', theme: 'light', label: 'Light mode' }] },
  { words: /\b(new|create|start|launch|post)\b.*\bcampaign\b|\bnew campaign\b/, reply: 'Start a new campaign here. You can paste a Claude answer and we fill the form.', actions: [{ type: 'go', href: '/brand/campaigns/new', label: 'New campaign' }] },
  { words: /\b(creator|team)s?\b/, reply: 'Creators lists who is working on your campaigns.', actions: [{ type: 'go', href: '/brand/creators', label: 'Open Creators' }] },
  { words: /\b(video|views)\b/, reply: 'Videos shows every video made for you, with views.', actions: [{ type: 'go', href: '/brand/videos', label: 'Open Videos' }] },
  { words: /\b(trend\w*|viral)\b/, reply: 'Trending shows what is going viral in your niche.', actions: [{ type: 'go', href: '/brand/trending', label: 'Open Trending' }] },
  { words: /\b(budget|spend|overview|stats)\b/, reply: 'Overview has budget and views across your campaigns.', actions: [{ type: 'go', href: '/brand/dashboard', label: 'Open Overview' }] },
  { words: /\b(campaigns?)\b/, reply: 'Campaigns lists each of yours.', actions: [{ type: 'go', href: '/brand/campaigns', label: 'Open Campaigns' }] },
  { words: /\b(setting|account|sign out|log ?out)\b/, reply: 'That is in Settings.', actions: [{ type: 'go', href: '/brand/settings', label: 'Open Settings' }] },
];

/** "do it", "take me", "open", "switch", "can you…for me" mean act now, not only explain. */
const DO_NOW = /\b(do it|for me|take me|bring me|go to|open|switch|turn on|show me|navigate)\b/;
const PEOPLE = /\b(who|someone|somebody|people|person|founder|designer|engineer|creator at|works? at|went to)\b/;

export function answer(raw: string, brand: boolean): BuddyAnswer {
  const q = raw.toLowerCase().trim();
  if (/\b(this page|explain|what is this|what can i do here)\b/.test(q)) {
    return { reply: 'Here is a quick look at this page.', actions: [{ type: 'tour', which: 'page', label: 'Explain this page' }], doNow: true };
  }
  if (/\b(tour|show me around|everything)\b/.test(q)) {
    return { reply: 'Let me show you around.', actions: [{ type: 'tour', which: 'app', label: 'Tour the app' }], doNow: true };
  }
  const hit = (brand ? BRAND : CREATOR).find((i) => i.words.test(q));
  // People questions ("who can introduce me to a designer at Shopify?") go to Ask Stan, which searches the web of people.
  if (!brand && PEOPLE.test(q) && (!hit || /\bwho\b/.test(q))) {
    return { reply: 'I will ask Stan. It searches your web and finds who can introduce you.', actions: [{ type: 'ask', q: raw.trim(), label: 'Ask Stan' }], doNow: true };
  }
  if (hit) return { reply: hit.reply, actions: hit.actions, doNow: DO_NOW.test(q) || hit.actions[0].type === 'theme' };
  if (!brand) return { reply: 'I am not sure. Stan can answer bigger questions.', actions: [{ type: 'ask', q: raw.trim(), label: 'Ask Stan' }], doNow: false };
  return { reply: 'I am not sure yet. Try "new campaign", "budget" or "videos".', actions: [{ type: 'tour', which: 'app', label: 'Tour the app' }], doNow: false };
}
