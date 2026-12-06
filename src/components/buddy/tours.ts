/**
 * Momo's tours. Each step points at the first visible element matching `sel` (a CSS selector).
 * Steps whose element is not on the page are skipped, so a tour never points at nothing.
 * `nav: true` marks sidebar items (on phones they live in the menu, so they are kept and say "open the menu").
 */
export interface TourStep { sel: string; title: string; text: string; nav?: boolean }
export interface Tour { id: string; name: string; steps: TourStep[] }

const nav = (label: string, title: string, text: string): TourStep => ({ sel: `[data-tour="${label}"]`, title, text, nav: true });

export const CREATOR_APP: Tour = {
  id: 'creator-app',
  name: 'the whole app',
  steps: [
    nav('Dashboard', 'Dashboard', 'Your home: what needs you today, your campaigns and how your videos are doing.'),
    nav('Campaigns', 'Campaigns', 'Brand campaigns you can join, solo or with a team. Earnings are estimates until paid out.'),
    nav('Trending', 'Trending', 'Short videos taking off right now, and the edit styles that win.'),
    nav('Your web', 'Your web', 'Everyone you know and who they know. Tap a person for the warmest way to reach them.'),
    nav('Ask Stan', 'Ask Stan', 'Ask anything, like "who can introduce me to a coffee brand?"'),
    nav('People to meet', 'People to meet', 'Your verified circle, people you would click with, and who you want to meet.'),
    nav('Intros', 'Intros', 'Intro requests you sent, received or need to approve.'),
    nav('Roadmap', 'Roadmap', 'Pick someone you want to reach and get a step-by-step plan.'),
    nav('Outreach', 'Outreach', 'Who to message next, with drafts ready to send.'),
    nav('Invite friends', 'Invite friends', 'Get your referral link. Friends who join grow your web and earn you rewards.'),
    nav('Settings', 'Settings', 'Your account, theme, rewards, your data, and me.'),
  ],
};

export const BRAND_APP: Tour = {
  id: 'brand-app',
  name: 'the whole app',
  steps: [
    nav('New campaign', 'New campaign', 'Start a campaign for any brand or product. Paste a Claude answer and we fill the form.'),
    nav('Overview', 'Overview', 'Budget, views and your brand credit score across every campaign.'),
    nav('Campaigns', 'Campaigns', 'Each of your campaigns, plus what other brands are running.'),
    nav('Creators', 'Creators', 'The creators and teams working on your campaigns.'),
    nav('Videos', 'Videos', 'Every video made for you, with views as they come in.'),
    nav('Trending', 'Trending', 'What is going viral in your niche right now.'),
    nav('Settings', 'Settings', 'Your account, theme and sign out.'),
  ],
};

/** Page tours, matched by path (first match wins). Only the main features, a few short steps each. */
export const PAGE_TOURS: { match: RegExp; tour: Tour }[] = [
  {
    match: /^\/campaigns\/[^/]+$|^\/brand\/campaigns\/[^/]+\/view$/,
    tour: { id: 'campaign', name: 'this campaign', steps: [
      { sel: 'section[aria-labelledby="group-title"]', title: 'Your group', text: 'Invite up to 3 people or press Find match. They join when they accept.' },
      { sel: '#tab-videos', title: 'Viral videos', text: 'Real viral videos for this campaign. Tap one for its breakdown.' },
      { sel: '#tab-templates', title: 'Templates', text: 'The edit styles that get the most views, with a recipe to copy.' },
      { sel: '[data-tour="join-campaign"]', title: 'Join', text: 'Join solo or with your group.' },
    ] },
  },
  {
    match: /^\/campaigns$/,
    tour: { id: 'campaigns', name: 'Campaigns', steps: [
      { sel: '[aria-label="Kind of campaign"]', title: 'Two kinds', text: 'Brand campaigns pay. Personal growth is creators teaming up to grow.' },
      { sel: '[aria-label="Featured campaigns"]', title: 'Featured', text: 'The biggest brand campaigns. Tap one to open it.' },
    ] },
  },
  {
    match: /^\/home$/,
    tour: { id: 'home', name: 'your dashboard', steps: [
      { sel: '#waiting', title: 'Waiting on you', text: 'Invites and requests that need your answer.' },
      { sel: '#videos', title: 'Your videos', text: 'Add a video link and we track its views.' },
    ] },
  },
  {
    match: /^\/viral$/,
    tour: { id: 'viral', name: 'Trending', steps: [
      { sel: '[data-tour="trending-filters"]', title: 'Filters', text: 'Pick a platform, niche or country.' },
      { sel: 'section[aria-labelledby="top-templates"]', title: 'Top templates', text: 'The edit styles winning in this niche.' },
      { sel: '[aria-label="Trending videos"]', title: 'Videos', text: 'Tap any video to see why it went viral.' },
    ] },
  },
  {
    match: /^\/matches$/,
    tour: { id: 'matches', name: 'People to meet', steps: [
      { sel: '[aria-label="People"]', title: 'Your lists', text: 'Your circle, matches, who you want to meet, and reviews to give.' },
      { sel: '[aria-label="Where to match"]', title: 'Online or near me', text: 'Match with anyone, or people in your city.' },
      { sel: 'section[aria-label="Your matches"] li', title: 'A match', text: 'Press Want to meet. They are added when they accept.' },
    ] },
  },
  {
    match: /^\/intros$/,
    tour: { id: 'intros', name: 'Intros', steps: [
      { sel: '[aria-label="Status"]', title: 'Your intros', text: 'Where each intro stands.' },
    ] },
  },
  {
    match: /^\/roadmap$/,
    tour: { id: 'roadmap', name: 'Roadmap', steps: [
      { sel: '[aria-label="Roadmap setup"]', title: 'Pick a target', text: 'Choose who to reach and get the steps.' },
    ] },
  },
  {
    match: /^\/brand\/dashboard$/,
    tour: { id: 'brand-overview', name: 'Overview', steps: [
      { sel: 'section[aria-labelledby="views-h"]', title: 'Views', text: 'Daily views across your campaigns.' },
      { sel: 'section[aria-labelledby="campaigns-h"]', title: 'Campaigns', text: 'Budget and views for each. Tap one for details.' },
    ] },
  },
  {
    match: /^\/brand\/campaigns$/,
    tour: { id: 'brand-campaigns', name: 'Campaigns', steps: [
      { sel: 'section[aria-labelledby="others-h"]', title: 'Other campaigns', text: 'What other brands are running.' },
    ] },
  },
  {
    match: /^\/brand\/campaigns\/new$/,
    tour: { id: 'brand-new', name: 'New campaign', steps: [
      { sel: 'button[aria-expanded]', title: 'Fill from Claude', text: 'Paste Claude’s answer and we fill the form.' },
      { sel: 'form', title: 'The form', text: 'Check the brand, brief and rates, then create.' },
    ] },
  },
  {
    match: /^\/brand\/trending$/,
    tour: { id: 'brand-trending', name: 'Trending', steps: [
      { sel: '[aria-label="Trending videos"]', title: 'Videos', text: 'Tap any video to see why it went viral.' },
    ] },
  },
];

export function pageTourFor(pathname: string): Tour | null {
  return PAGE_TOURS.find((t) => t.match.test(pathname))?.tour ?? null;
}
