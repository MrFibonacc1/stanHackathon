/**
 * Momo's tours. Each step points at the first visible element matching `sel` (a CSS selector).
 * Steps whose element is not on the page are skipped, so a tour never points at nothing.
 * `nav: true` marks sidebar items (on phones they live in the menu, so they are kept and say "open the menu").
 */
export interface TourStep { sel: string; title: string; text: string; nav?: boolean }
export interface Tour { id: string; name: string; steps: TourStep[] }

const nav = (label: string, title: string, text: string): TourStep => ({ sel: `[data-tour="${label}"]`, title, text, nav: true });
const H1 = 'main h1, h1';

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

/** Page tours, matched by path (first match wins). */
export const PAGE_TOURS: { match: RegExp; tour: Tour }[] = [
  {
    match: /^\/campaigns\/[^/]+$|^\/brand\/campaigns\/[^/]+\/view$/,
    tour: { id: 'campaign', name: 'this campaign', steps: [
      { sel: 'main header', title: 'The campaign', text: 'Who it is for and what they want, with the date it started.' },
      { sel: '[data-tour="join-campaign"]', title: 'Join', text: 'Join solo or with a team. You can pick on the Campaign tab.' },
      { sel: 'section[aria-labelledby="group-title"]', title: 'Your group', text: 'Up to 4 people. Invite people or press Find match; they join when they accept. The ring shows how well you fit.' },
      { sel: '[aria-label="Campaign sections"]', title: 'Tabs', text: 'Everything for this campaign, one tab at a time.' },
      { sel: '#tab-videos', title: 'Viral videos', text: 'Real videos about this game with 100K+ views. Tap one for a breakdown of the hook, voices and edit.' },
      { sel: '#tab-hooks', title: 'Viral hooks', text: 'The openings that worked best. Copy one for your video.' },
      { sel: '#tab-templates', title: 'Viral templates', text: 'Edit styles ranked by views, with a recipe you can copy.' },
      { sel: '#tab-works', title: 'What works', text: 'What the viral videos have in common: length, pace, talking, speed.' },
      { sel: '#join', title: 'Your team and ideas', text: 'After you join: your teammates, the split, video ideas to pick from and where to add your video.' },
    ] },
  },
  {
    match: /^\/campaigns$/,
    tour: { id: 'campaigns', name: 'Campaigns', steps: [
      { sel: H1, title: 'Campaigns', text: 'Brand campaigns open to you right now.' },
      { sel: '[aria-label="Featured campaigns"]', title: 'Featured', text: 'Swipe through the biggest campaigns. Tap one to see the details.' },
      { sel: '#collab-intro', title: 'Grow with a collab', text: 'No brand needed: team up with someone one friend away to grow both your audiences.' },
      { sel: '#row-easiest', title: 'Rows', text: 'Campaigns grouped for you, easiest to start first.' },
    ] },
  },
  {
    match: /^\/home$/,
    tour: { id: 'home', name: 'your dashboard', steps: [
      { sel: H1, title: 'Your dashboard', text: 'Everything that matters today, on one page.' },
      { sel: '#waiting', title: 'Waiting on you', text: 'Invites, intros and teams that need an answer from you.' },
      { sel: '[aria-label="Views per campaign"]', title: 'Your campaigns', text: 'How each campaign is doing, by views.' },
      { sel: '#videos', title: 'Your videos', text: 'Add a video link and we track its views for you.' },
    ] },
  },
  {
    match: /^\/viral$/,
    tour: { id: 'viral', name: 'Trending', steps: [
      { sel: H1, title: 'Trending', text: 'Short videos growing fastest right now.' },
      { sel: 'section[aria-labelledby="top-templates"]', title: 'Top edit templates', text: 'Which edit style gets the most views in this niche.' },
      { sel: '[aria-label="Trending videos"]', title: 'The videos', text: 'Tap any video to see how it grew and why it went viral.' },
    ] },
  },
  {
    match: /^\/matches$/,
    tour: { id: 'matches', name: 'People to meet', steps: [
      { sel: '[aria-label="People"]', title: 'Four lists', text: 'Your verified circle, matches for you, who you want to meet, and reviews friends asked you for.' },
      { sel: '[aria-label="Where to match"]', title: 'Online or near me', text: 'Match with anyone, or only people in your city.' },
      { sel: '[aria-label="Filter by what you share"]', title: 'Filters', text: 'Narrow it to people from your school, company or niche.' },
      { sel: 'section[aria-label="Your matches"] li', title: 'A match', text: 'Want to meet adds them once they accept. You can also ask the friend in the middle for a review.' },
    ] },
  },
  {
    match: /^\/intros$/,
    tour: { id: 'intros', name: 'Intros', steps: [
      { sel: H1, title: 'Intros', text: 'Every intro you asked for, were asked for, or need to approve.' },
      { sel: '[aria-label="Status"]', title: 'Status', text: 'Where each intro stands.' },
      { sel: '[aria-label="Intro rewards"]', title: 'Rewards', text: 'Intros that lead to a campaign earn rewards.' },
    ] },
  },
  {
    match: /^\/roadmap$/,
    tour: { id: 'roadmap', name: 'Roadmap', steps: [
      { sel: H1, title: 'Roadmap', text: 'A plan to reach someone you do not know yet.' },
      { sel: '[aria-label="Roadmap setup"]', title: 'Pick a target', text: 'Choose who you want to reach; we build the steps.' },
      { sel: '[aria-label="Ladder to your target"]', title: 'The ladder', text: 'Each step gets you one person closer.' },
    ] },
  },
  {
    match: /^\/brand\/dashboard$/,
    tour: { id: 'brand-overview', name: 'Overview', steps: [
      { sel: H1, title: 'Overview', text: 'All your campaigns at a glance.' },
      { sel: 'section[aria-labelledby="views-h"]', title: 'Views over time', text: 'Daily views across every campaign’s tracked videos.' },
      { sel: 'section[aria-labelledby="campaigns-h"]', title: 'Your campaigns', text: 'Budget and views for each one. Tap a campaign for the details.' },
      { sel: 'section[aria-labelledby="top-h"]', title: 'Top videos', text: 'The best performing videos made for you.' },
      { sel: 'section[aria-labelledby="credit-h"]', title: 'Brand credit', text: 'What shapes your score with creators.' },
    ] },
  },
  {
    match: /^\/brand\/campaigns$/,
    tour: { id: 'brand-campaigns', name: 'Campaigns', steps: [
      { sel: H1, title: 'Your campaigns', text: 'Every campaign you run, with views and spend.' },
      { sel: 'section[aria-labelledby="others-h"]', title: 'Other campaigns', text: 'What other brands are running on Stan Campaigns.' },
    ] },
  },
  {
    match: /^\/brand\/campaigns\/new$/,
    tour: { id: 'brand-new', name: 'New campaign', steps: [
      { sel: H1, title: 'New campaign', text: 'Each campaign stands on its own, for any brand or product.' },
      { sel: 'button[aria-expanded]', title: 'Fill it in from Claude', text: 'Copy the prompt into Claude, paste the answer back, and we fill the form.' },
      { sel: 'form', title: 'The form', text: 'Brand, brief, rates per platform and budget. Press Create campaign when it looks right.' },
    ] },
  },
  {
    match: /^\/brand\/trending$/,
    tour: { id: 'brand-trending', name: 'Trending', steps: [
      { sel: H1, title: 'Trending', text: 'What is going viral in your niche right now.' },
      { sel: '[aria-label="Trending videos"]', title: 'The videos', text: 'Tap any video to see how it grew and why it went viral.' },
    ] },
  },
];

export function pageTourFor(pathname: string): Tour | null {
  return PAGE_TOURS.find((t) => t.match.test(pathname))?.tour ?? null;
}
