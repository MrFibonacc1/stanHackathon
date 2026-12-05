/**
 * Deterministic demo-seed generator. Run: `npx tsx scripts/seed.ts`
 * Writes eight ParsedUpload files to seed/ (see docs/plan/graph-model.md section 9),
 * then re-reads them and asserts the forced structure with plain set logic.
 * Exits non-zero if any assertion fails.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { IgRef, IgSignals, LiConnectionRow, LiEducationRow, LiPositionRow, LiSignals, ParsedUpload } from '../src/lib/types';

const SEED = 20261206;
const OUT_DIR = process.env.WEFT_SEED_DIR || path.join(__dirname, '..', 'seed');
const ACCEPTED_AT = '2026-12-01T15:00:00.000Z';
const TODAY = Date.UTC(2026, 11, 5);

// ---------------------------------------------------------------- PRNG
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
interface Rng {
  next(): number; int(lo: number, hi: number): number; pick<T>(a: readonly T[]): T;
  shuffle<T>(a: readonly T[]): T[]; sample<T>(a: readonly T[], n: number): T[];
  weighted<T>(a: readonly (readonly [T, number])[]): T; date(fromY: number, toMs: number): string;
}
function makeRng(seed: number): Rng {
  const next = mulberry32(seed);
  const int = (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1));
  const shuffle = <T,>(a: readonly T[]) => {
    const b = a.slice();
    for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
    return b;
  };
  return {
    next, int, shuffle,
    pick: (a) => a[Math.floor(next() * a.length)],
    sample: (a, n) => shuffle(a).slice(0, Math.max(0, Math.min(n, a.length))),
    weighted: (a) => {
      const total = a.reduce((s, [, w]) => s + w, 0);
      let r = next() * total;
      for (const [v, w] of a) { r -= w; if (r < 0) return v; }
      return a[a.length - 1][0];
    },
    date: (fromY, toMs) => {
      const from = Date.UTC(fromY, 0, 1);
      return new Date(from + Math.floor(next() * (toMs - from))).toISOString().slice(0, 10);
    },
  };
}

// ---------------------------------------------------------------- name lists
const FIRST = (
  'Aaliyah Aditi Ahmed Aiden Akira Alejandro Alice Amara Amir Ananya Andre Anika Antoine Arjun Aisha Ben Bianca ' +
  'Camila Carlos Chiara Chloe Chidi Connor Daniela Darius David Deepa Diego Dmitri Elena Elif Emeka Emma Ethan Fatima ' +
  'Farah Felix Gabriel Grace Hamza Hannah Hassan Hiro Imani Ines Isabel Ivan Jamal Jasmine Javier Jia Jin Jonah Julia ' +
  'Kai Kareem Katarina Kavya Keisha Kenji Kofi Kwame Laila Leila Liam Lina Lucas Lucia Malik Marco Mariam Mateus Mei ' +
  'Mia Michael Minh Mira Nadia Naveen Neha Nia Nikhil Noah Noor Olivia Omari Paolo Rachel Rahul Ravi Rohan Rosa ' +
  'Sahar Samir Sanjay Sara Sean Seo-yeon Simone Tariq Thandi Thomas Valentina Vikram Wei Xavier Yara Yusuf Zainab Zara'
).split(' ');
const LAST = (
  'Abdi Adeyemi Agarwal Ahmed Ali Andersson Asante Bailey Banerjee Baptiste Bianchi Bouchard Brown Campbell Castillo ' +
  'Chaudhry Cheng Cho Clarke Cohen Costa Da-Silva Das Diaz Dubois Eze Farouk Fernandez Fraser Gagnon Garcia Ghosh ' +
  'Gill Goldberg Gupta Hakimi Hernandez Ho Hossain Huang Hussain Ibrahim Iyer Jackson James Kapoor Kaur Khan Kim ' +
  'Kowalski Kumar Lam Lavoie Leblanc Lee Li Lin Liu Lopez MacDonald Mahmoud Malik Martin Mbeki Mehta Mensah Morales ' +
  'Morin Nakamura Nguyen Novak Nowak Obi Okonkwo Osei Pandey Patel Pereira Petrov Pham Popov Rahman Ramos Reid Roy ' +
  'Sandhu Santos Shah Sharma Siddiqui Silva Singh Smith Suzuki Takahashi Tan Thompson Tran Tremblay Varga Wang ' +
  'Williams Wong Wright Wu Yamamoto Yang Yilmaz Zhang Zhou'
).split(' ');

// ---------------------------------------------------------------- communities
type CommunityId = 'uoft' | 'waterloo' | 'fintech' | 'ecommerce' | 'creator';
type Group = 'general' | 'r5' | 'r8';
type W<T> = readonly (readonly [T, number])[];

const COMPANIES: Record<CommunityId, W<string>> = {
  uoft: [['University of Toronto', 36], ['Vector Institute', 14], ['University Health Network', 12], ['SickKids', 9],
    ['Mount Sinai Hospital', 7], ['MaRS Discovery District', 8], ['Sunnybrook Health Sciences Centre', 7], ['Unity Health Toronto', 7]],
  waterloo: [['Google', 16], ['Cohere', 15], ['Faire', 13], ['ApplyBoard', 10], ['OpenText', 10],
    ['University of Waterloo', 12], ['Vidyard', 8], ['D2L', 8], ['Amazon', 8]],
  fintech: [['Wealthsimple', 36], ['RBC', 14], ['TD', 10], ['Scotiabank', 8], ['BMO', 7], ['CIBC', 6],
    ['KOHO', 7], ['Borrowell', 5], ['Manulife', 4], ['Questrade', 3]],
  ecommerce: [['Shopify', 70], ['Lightspeed Commerce', 9], ['SSENSE', 6], ['Ritual', 5], ['Clearco', 5], ['Knix', 5]],
  creator: [['CBC', 16], ['Bell Media', 11], ['Blue Ant Media', 8], ['Corus Entertainment', 9], ['Cossette', 11],
    ['Zulu Alpha Kilo', 8], ['Publicis Toronto', 8], ['Sid Lee', 8], ['Hot Docs', 5], ['Freelance', 12], ['TIFF', 4]],
};
const TITLES: Record<CommunityId, readonly string[]> = {
  uoft: ['PhD Candidate', 'Postdoctoral Researcher', 'Assistant Professor', 'Research Scientist', 'Machine Learning Researcher',
    'Registered Nurse', 'Resident Physician', 'Clinical Research Coordinator', 'Lecturer', 'Teaching Assistant',
    'Data Scientist', 'Program Manager', 'Pharmacist', 'Research Associate', 'Biotech Research Lead'],
  waterloo: ['Software Engineer', 'Senior Software Engineer', 'Machine Learning Engineer', 'Site Reliability Engineer',
    'Android Developer', 'iOS Developer', 'Product Manager', 'Data Engineer', 'Engineering Manager', 'Backend Developer',
    'Staff Software Engineer', 'Technical Program Manager', 'Data Scientist', 'DevOps Engineer', 'UX Designer'],
  fintech: ['Investment Banking Analyst', 'Financial Analyst', 'Senior Accountant', 'Portfolio Manager', 'Wealth Advisor',
    'Risk Analyst', 'Software Engineer', 'Product Manager', 'Product Designer', 'Compliance Manager', 'VP Finance',
    'Data Analyst', 'Quantitative Analyst', 'Equity Research Associate', 'Commercial Banking Manager', 'Director of Finance'],
  ecommerce: ['Software Engineer', 'Senior Software Engineer', 'Staff Developer', 'Product Manager', 'Product Designer',
    'UX Researcher', 'Data Scientist', 'Engineering Manager', 'Merchant Success Manager', 'Backend Developer',
    'Frontend Developer', 'Director of Engineering', 'Senior Product Designer', 'Account Executive', 'Partnerships Manager',
    'Recruiter', 'Operations Manager'],
  creator: ['Filmmaker', 'Video Editor', 'Producer', 'Photographer', 'Content Creator', 'Journalist', 'Podcast Producer',
    'Cinematographer', 'Motion Designer', 'Art Director', 'Documentary Producer', 'Writer', 'Videographer'],
};
const MARKETING_TITLES = ['Marketing Manager', 'Brand Strategist', 'Social Media Manager', 'Copywriter', 'Account Director',
  'Content Strategist', 'Growth Marketing Manager', 'PR Manager', 'Communications Lead', 'SEO Specialist', 'Creative Director',
  'Community Manager', 'Head of Brand Marketing', 'Influencer Marketing Lead', 'VP Marketing'];
const STUDENT_TITLES = ['Computer Science Student', 'Software Engineering Intern', 'Undergraduate Research Assistant',
  'Teaching Assistant', 'Data Science Intern', 'Software Developer Co-op', 'Engineering Student', 'Product Management Intern'];

/** group -> community -> head count. Total 600. */
const POOL_PLAN: Record<Group, Partial<Record<CommunityId, number>>> = {
  general: { uoft: 70, waterloo: 80, fintech: 85, ecommerce: 95, creator: 70 },
  r5: { creator: 65, fintech: 25, ecommerce: 15 },  // only U5 (and a few U3 / U8) may connect to these
  r8: { waterloo: 60, uoft: 35 },                   // only U8 may connect to these
};
const STARTUP = 'Pocketwise'; // the 3-member company: Daniel + two pool people
const BIG_COMPANY = 'Shopify';

interface PoolPerson {
  first: string; last: string; slug: string; ig?: string;
  community: CommunityId; group: Group; company: string; position: string;
}

// ---------------------------------------------------------------- personas
interface Persona {
  key: string; file: string; first: string; last: string; slug: string; ig?: string;
  headline: string; company: string; position: string;
  positions: LiPositionRow[]; education: LiEducationRow[]; skills: string[]; niches: string[];
  own?: CommunityId; adj?: CommunityId; n: number;
  igFollowing?: number; igFollowers?: number;
}
const LOCATION = 'Toronto, Ontario, Canada';
const PERSONAS: Persona[] = [
  {
    key: 'U1', file: '01-maya-chen', first: 'Maya', last: 'Chen', slug: 'maya-chen-to', ig: 'maya.builds',
    headline: 'Senior Software Engineer at Shopify · building checkout infrastructure',
    company: 'Shopify', position: 'Senior Software Engineer',
    positions: [
      { company: 'Shopify', title: 'Senior Software Engineer', start: '2022-03' },
      { company: 'Shopify', title: 'Software Engineer', start: '2019-08', end: '2022-03' },
      { company: 'Faire', title: 'Software Engineering Intern', start: '2018-05', end: '2018-08' },
    ],
    education: [{ school: 'University of Waterloo', degree: 'Bachelor of Computer Science', fieldOfStudy: 'Computer Science', start: '2014', end: '2019' }],
    skills: ['Ruby on Rails', 'TypeScript', 'React', 'GraphQL', 'Distributed Systems', 'Kubernetes', 'System Design', 'Mentoring'],
    niches: ['Developer tools', 'E-commerce', 'Open source', 'Climbing'],
    own: 'ecommerce', adj: 'waterloo', n: 118, igFollowing: 140, igFollowers: 185,
  },
  {
    key: 'U2', file: '02-priya-nair', first: 'Priya', last: 'Nair', slug: 'priya-nair-design', ig: 'priya.draws',
    headline: 'Staff Product Designer at Wealthsimple · illustration on the side',
    company: 'Wealthsimple', position: 'Staff Product Designer',
    positions: [
      { company: 'Wealthsimple', title: 'Staff Product Designer', start: '2023-01' },
      { company: 'Shopify', title: 'Product Designer', start: '2019-06', end: '2022-12' },
      { company: 'Cossette', title: 'Junior Designer', start: '2017-05', end: '2019-05' },
    ],
    education: [{ school: 'OCAD University', degree: 'Bachelor of Design', fieldOfStudy: 'Graphic Design', start: '2013', end: '2017' }],
    skills: ['Product Design', 'Figma', 'Design Systems', 'Illustration', 'User Research', 'Prototyping', 'Brand Identity'],
    niches: ['Design systems', 'Illustration', 'Fintech', 'Ceramics'],
    own: 'fintech', adj: 'ecommerce', n: 104, igFollowing: 170, igFollowers: 320,
  },
  {
    key: 'U3', file: '03-omar-haddad', first: 'Omar', last: 'Haddad', slug: 'omar-haddad', ig: 'omarhaddad',
    headline: 'Investment Banking Associate at RBC Capital Markets · technology coverage',
    company: 'RBC', position: 'Investment Banking Associate',
    positions: [
      { company: 'RBC', title: 'Investment Banking Associate', start: '2022-07' },
      { company: 'RBC', title: 'Investment Banking Analyst', start: '2019-07', end: '2022-07' },
      { company: 'Scotiabank', title: 'Summer Analyst', start: '2018-05', end: '2018-08' },
    ],
    education: [{ school: 'University of Toronto', degree: 'Bachelor of Commerce', fieldOfStudy: 'Finance and Economics', start: '2015', end: '2019' }],
    skills: ['Financial Modeling', 'Valuation', 'Mergers & Acquisitions', 'Capital Markets', 'Excel', 'Due Diligence', 'CFA Level II'],
    niches: ['Fintech', 'Venture capital', 'Capital markets', 'Squash'],
    own: 'fintech', adj: 'uoft', n: 108, igFollowing: 82, igFollowers: 96,
  },
  {
    key: 'U4', file: '04-daniel-okafor', first: 'Daniel', last: 'Okafor', slug: 'daniel-okafor',
    headline: `Founder & CEO at ${STARTUP} · budgeting for newcomers to Canada`,
    company: STARTUP, position: 'Founder & CEO',
    positions: [
      { company: STARTUP, title: 'Founder & CEO', start: '2024-02' },
      { company: 'KOHO', title: 'Senior Product Manager', start: '2020-09', end: '2024-01' },
      { company: 'Google', title: 'Associate Product Manager', start: '2018-08', end: '2020-08' },
    ],
    education: [{ school: 'University of Waterloo', degree: 'Bachelor of Applied Science', fieldOfStudy: 'Systems Design Engineering', start: '2013', end: '2018' }],
    skills: ['Entrepreneurship', 'Product Strategy', 'Fundraising', 'Go-to-market', 'Team Building', 'Payments', 'Public Speaking'],
    niches: ['Startups', 'Fintech', 'Venture capital', 'Newcomer communities'],
    own: 'waterloo', adj: 'fintech', n: 138,
  },
  {
    key: 'U5', file: '05-sofia-rossi', first: 'Sofia', last: 'Rossi', slug: 'sofia-rossi-mktg', ig: 'sofiarossi.co',
    headline: 'Brand Marketing Lead at Cossette · creator partnerships and social',
    company: 'Cossette', position: 'Brand Marketing Lead',
    positions: [
      { company: 'Cossette', title: 'Brand Marketing Lead', start: '2023-04' },
      { company: 'Knix', title: 'Social Media Manager', start: '2020-02', end: '2023-03' },
      { company: 'Bell Media', title: 'Marketing Coordinator', start: '2018-06', end: '2020-01' },
    ],
    education: [{ school: 'Toronto Metropolitan University', degree: 'Bachelor of Commerce', fieldOfStudy: 'Marketing Management', start: '2014', end: '2018' }],
    skills: ['Brand Strategy', 'Influencer Marketing', 'Social Media Marketing', 'Copywriting', 'Campaign Management', 'Content Strategy'],
    niches: ['Creator economy', 'Brand marketing', 'Fashion', 'Food'],
    n: 96, igFollowing: 190, igFollowers: 380,
  },
  {
    key: 'U6', file: '06-mateo-alvarez', first: 'Mateo', last: 'Alvarez', slug: 'mateo-alvarez-ml', ig: 'mateo.alvz',
    headline: 'Machine Learning Researcher at Vector Institute · NLP and retrieval',
    company: 'Vector Institute', position: 'Machine Learning Researcher',
    positions: [
      { company: 'Vector Institute', title: 'Machine Learning Researcher', start: '2023-09' },
      { company: 'Cohere', title: 'Data Scientist', start: '2021-05', end: '2023-08' },
      { company: 'University of Toronto', title: 'Graduate Research Assistant', start: '2019-09', end: '2021-04' },
    ],
    education: [
      { school: 'University of Toronto', degree: 'Master of Science', fieldOfStudy: 'Computer Science', start: '2019', end: '2021' },
      { school: 'University of British Columbia', degree: 'Bachelor of Science', fieldOfStudy: 'Statistics', start: '2015', end: '2019' },
    ],
    skills: ['Machine Learning', 'Natural Language Processing', 'PyTorch', 'Python', 'Deep Learning', 'Statistics', 'Data Analysis'],
    niches: ['Artificial intelligence', 'Open source', 'Research', 'Cycling'],
    own: 'uoft', adj: 'waterloo', n: 94, igFollowing: 70, igFollowers: 62,
  },
  {
    key: 'U7', file: '07-lena-park', first: 'Lena', last: 'Park', slug: 'lena-park-films', ig: 'lena.films',
    headline: 'Filmmaker and content creator · short docs about Toronto food and neighbourhoods',
    company: 'Lena Park Films', position: 'Filmmaker & Content Creator',
    positions: [
      { company: 'Lena Park Films', title: 'Filmmaker & Content Creator', start: '2021-01' },
      { company: 'CBC', title: 'Associate Producer', start: '2018-09', end: '2020-12' },
    ],
    education: [{ school: 'Toronto Metropolitan University', degree: 'Bachelor of Fine Arts', fieldOfStudy: 'Film Studies', start: '2014', end: '2018' }],
    skills: ['Documentary Filmmaking', 'Video Editing', 'Cinematography', 'Storytelling', 'Adobe Premiere Pro', 'Brand Partnerships'],
    niches: ['Creator economy', 'Film', 'Food', 'Photography'],
    own: 'creator', adj: 'ecommerce', n: 86, igFollowing: 150, igFollowers: 400,
  },
  {
    key: 'U8', file: '08-zoe-tremblay', first: 'Zoe', last: 'Tremblay', slug: 'zoe-tremblay-uw', ig: 'zoe.tremblay',
    headline: 'Computer Science student at the University of Waterloo · seeking summer 2027 internships',
    company: 'University of Waterloo', position: 'Computer Science Student',
    positions: [
      { company: 'University of Waterloo', title: 'Undergraduate Teaching Assistant', start: '2026-01' },
      { company: 'ApplyBoard', title: 'Software Developer Intern', start: '2025-05', end: '2025-08' },
    ],
    education: [{ school: 'University of Waterloo', degree: 'Bachelor of Computer Science', fieldOfStudy: 'Computer Science', start: '2023', end: '2027' }],
    skills: ['Python', 'Java', 'React', 'Data Structures', 'Algorithms', 'Git'],
    niches: ['Hackathons', 'Developer tools', 'Artificial intelligence', 'Ultimate frisbee'],
    n: 84, igFollowing: 60, igFollowers: 50,
  },
];
/** LinkedIn links between uploaders (undirected). Deliberately absent: U1–U3, U1–U5, anything with U8, U5 with anyone but U3. */
const LI_LINKS: [string, string, string][] = [
  ['U1', 'U2', '2025-03-14'], ['U1', 'U6', '2019-10-02'], ['U2', 'U4', '2021-06-21'], ['U2', 'U7', '2018-02-09'],
  ['U3', 'U5', '2023-11-05'], ['U3', 'U6', '2020-01-17'], ['U4', 'U6', '2022-08-30'],
];
/** Instagram follows between uploaders: [follower, followee]. */
const IG_FOLLOWS: [string, string][] = [
  ['U1', 'U7'], ['U7', 'U1'],   // mutual
  ['U2', 'U7'], ['U5', 'U7'],   // one-way: Lena does not follow back
  ['U1', 'U2'], ['U2', 'U1'],   // mutual
  ['U3', 'U5'], ['U5', 'U3'],   // mutual
  ['U6', 'U1'],                 // one-way
];
/**
 * Interaction signals on the LinkedIn links between uploaders, written from the first persona's side
 * (the other side gets the mirror image). U1–U2 is the clearly strong, well-evidenced tie. U4–U6 has none.
 */
const LINK_SIGNALS: Record<string, LiSignals> = {
  'U1|U2': { messagesSent: 46, messagesReceived: 41, lastMessageAt: '2026-11-28', endorsementsReceived: 3, endorsementsGiven: 2,
    recommendationReceived: true, recommendationGiven: true, invitedBy: 'me' },
  'U1|U6': { messagesSent: 6, messagesReceived: 5, lastMessageAt: '2024-06-11', invitedBy: 'them' },
  'U2|U4': { messagesSent: 14, messagesReceived: 17, lastMessageAt: '2026-10-02', endorsementsGiven: 1, invitedBy: 'them' },
  'U2|U7': { messagesSent: 22, messagesReceived: 19, lastMessageAt: '2026-11-15', endorsementsReceived: 2, recommendationGiven: true, invitedBy: 'me' },
  'U3|U5': { messagesSent: 31, messagesReceived: 28, lastMessageAt: '2026-11-20', endorsementsReceived: 1, endorsementsGiven: 1, invitedBy: 'me' },
  'U3|U6': { messagesSent: 4, messagesReceived: 3, lastMessageAt: '2025-02-08' },
};
/** Priya knows the "warm target" well: this is what makes the two-hop route through her the warmest one. */
const WARM_TARGET_SIGNALS: LiSignals = { messagesSent: 27, messagesReceived: 24, lastMessageAt: '2026-11-22', endorsementsGiven: 2, invitedBy: 'them' };
const SIGNAL_KEYS = ['messagesSent', 'messagesReceived', 'lastMessageAt', 'endorsementsReceived', 'endorsementsGiven',
  'recommendationReceived', 'recommendationGiven', 'invitedBy'];
/** The same tie seen from the other person's side. */
function mirrorSignals(s: LiSignals): LiSignals {
  const out: LiSignals = {};
  if (s.messagesReceived !== undefined) out.messagesSent = s.messagesReceived;
  if (s.messagesSent !== undefined) out.messagesReceived = s.messagesSent;
  if (s.lastMessageAt) out.lastMessageAt = s.lastMessageAt;
  if (s.endorsementsGiven !== undefined) out.endorsementsReceived = s.endorsementsGiven;
  if (s.endorsementsReceived !== undefined) out.endorsementsGiven = s.endorsementsReceived;
  if (s.recommendationGiven !== undefined) out.recommendationReceived = s.recommendationGiven;
  if (s.recommendationReceived !== undefined) out.recommendationGiven = s.recommendationReceived;
  if (s.invitedBy) out.invitedBy = s.invitedBy === 'me' ? 'them' : 'me';
  return out;
}
const DAY = 864e5;

/**
 * Instagram DMs between uploaders, from the first persona's side (the other side gets the mirror).
 * Maya and Lena talk a lot; the others less. Only between accounts that follow each other at least one way.
 */
const IG_DMS: Record<string, IgSignals> = {
  'U1|U7': { dmSent: 38, dmReceived: 41, lastDmAt: '2026-12-01', likesGiven: 12, commentsGiven: 3, storyLikes: 9 },
  'U1|U2': { dmSent: 9, dmReceived: 7, lastDmAt: '2026-10-19', likesGiven: 5 },
  'U3|U5': { dmSent: 4, dmReceived: 6, lastDmAt: '2026-08-02', storyLikes: 2 },
};
/** Toronto creator / brand accounts several uploaders follow, so `follows` hubs appear. Never U8 (kept off the Instagram graph). */
const SHARED_FOLLOWS: [string, string[]][] = [
  ['blogto', ['U1', 'U2', 'U3', 'U5', 'U7']],
  ['tiff_net', ['U2', 'U5', 'U6', 'U7']],
  ['designto', ['U1', 'U2', 'U7']],
  ['curiocity.toronto', ['U3', 'U5', 'U6']],
];
/** Each Instagram uploader's own interest topics, as Instagram's "other categories used to reach you" would list them. */
const IG_TOPICS: Record<string, string[]> = {
  U1: ['Technology', 'Rock climbing', 'Coffee', 'Startups', 'Toronto events'],
  U2: ['Design', 'Illustration', 'Ceramics', 'Personal finance', 'Toronto events'],
  U3: ['Investing', 'Squash', 'Startups', 'Restaurants'],
  U5: ['Fashion', 'Food', 'Marketing', 'Restaurants', 'Film'],
  U6: ['Artificial intelligence', 'Cycling', 'Technology', 'Science'],
  U7: ['Film', 'Photography', 'Food', 'Design', 'Toronto events'],
  U8: ['Video games', 'Technology', 'Frisbee', 'Anime'],
};
const IG_SIGNAL_KEYS = ['dmSent', 'dmReceived', 'lastDmAt', 'likesGiven', 'commentsGiven', 'storyLikes'];
function mirrorIg(s: IgSignals): IgSignals {
  const out: IgSignals = {};
  if (s.dmReceived !== undefined) out.dmSent = s.dmReceived;
  if (s.dmSent !== undefined) out.dmReceived = s.dmSent;
  if (s.lastDmAt) out.lastDmAt = s.lastDmAt;
  return out;
}

const BRANDS = ['blogto', 'torontolife', 'narcity', 'tiff_net', 'raptors', 'bluejays', 'cbc', 'shopify', 'wealthsimple',
  'agotoronto', 'romtoronto', 'hotdocs', 'uoft', 'uofwaterloo', 'torontomet', 'thestar', 'curiocity.toronto', 'stlawrencemarket',
  'evergreenbrickworks', 'torontofc', 'collisionconf', 'marsdd', 'designto', 'thepowerplantto'];

// ---------------------------------------------------------------- generation
const ascii = (s: string) => s.normalize('NFKD').replace(/[^\x00-\x7f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const hex = (rng: Rng, n: number) => Array.from({ length: n }, () => '0123456789abcdef'[rng.int(0, 15)]).join('');

function generate(): Map<string, ParsedUpload> {
  const rng = makeRng(SEED);
  const usedNames = new Set(PERSONAS.map((p) => `${p.first} ${p.last}`));
  const usedSlugs = new Set(PERSONAS.map((p) => p.slug));
  const usedIg = new Set<string>([...PERSONAS.flatMap((p) => (p.ig ? [p.ig] : [])), ...BRANDS]);

  const makeIg = (first: string, last: string): string => {
    const f = ascii(first).replace(/-/g, ''); const l = ascii(last).replace(/-/g, '');
    for (;;) {
      const u = rng.pick([
        `${f}.${l}`, `${f}${l}`, `${f}_${l}`, `${f}.${l[0]}`, `${f}${l}${rng.int(10, 99)}`, `the.${f}`, `${l}.${f}`,
        `${f}_${rng.int(1, 99)}`, `${f}${l[0]}.to`, `its${f}${l}`,
      ]);
      if (!usedIg.has(u)) { usedIg.add(u); return u; }
    }
  };

  // --- pool of 600
  const pool: PoolPerson[] = [];
  for (const group of ['general', 'r5', 'r8'] as Group[]) {
    for (const [community, count] of Object.entries(POOL_PLAN[group]) as [CommunityId, number][]) {
      for (let i = 0; i < count; i++) {
        let first: string, last: string;
        do { first = rng.pick(FIRST); last = rng.pick(LAST); } while (usedNames.has(`${first} ${last}`));
        usedNames.add(`${first} ${last}`);
        let slug = `${ascii(first)}-${ascii(last)}`;
        const r = rng.next();
        if (r < 0.35) slug += `-${hex(rng, 8)}`;
        else if (r < 0.5) slug += `-${rng.pick(['to', 'dev', 'ca', 'yyz', '1', '2', 'phd', 'cpa'])}`;
        while (usedSlugs.has(slug)) slug += rng.int(2, 9);
        usedSlugs.add(slug);
        let company = rng.weighted(COMPANIES[community]);
        let position = rng.pick(TITLES[community]);
        if (group === 'r5') position = rng.pick(MARKETING_TITLES);
        if (group === 'r8') {
          position = rng.pick(STUDENT_TITLES);
          if (rng.next() < 0.6) company = community === 'uoft' ? 'University of Toronto' : 'University of Waterloo';
        }
        const igRate = group === 'r8' ? 1 : 0.6;
        const ig = rng.next() < igRate ? makeIg(first, last) : undefined;
        pool.push({ first, last, slug, ig, community, group, company, position });
      }
    }
  }
  const bySlug = new Map(pool.map((p) => [p.slug, p]));
  const general = pool.filter((p) => p.group === 'general');
  const r5 = pool.filter((p) => p.group === 'r5');
  const r8 = pool.filter((p) => p.group === 'r8');
  const persona = (key: string) => PERSONAS.find((p) => p.key === key)!;

  // --- forced individuals
  const wl = general.filter((p) => p.community === 'waterloo');
  const startupStaff = wl.slice(0, 2);
  startupStaff[0].company = STARTUP; startupStaff[0].position = 'Founding Engineer';
  startupStaff[1].company = STARTUP; startupStaff[1].position = 'Head of Product';
  // Shortest != warmest target: a Shopify colleague Maya is not connected to, but Priya knows well.
  const warmTarget = general.filter((p) => p.community === 'ecommerce' && p.company === BIG_COMPANY)[0];
  warmTarget.position = 'Senior Product Designer';
  // U1–U3 bridges
  const fin = general.filter((p) => p.community === 'fintech');
  const bridges13 = rng.sample(fin, 8);

  // --- LinkedIn connections: uploader key -> (slug -> connectedOn)
  const conns = new Map<string, Map<string, string>>(PERSONAS.map((p) => [p.key, new Map()]));
  const add = (key: string, slug: string, date?: string) => {
    const m = conns.get(key)!;
    if (!m.has(slug)) m.set(slug, date ?? rng.date(2016, TODAY));
  };
  for (const key of ['U1', 'U2', 'U3', 'U4', 'U6', 'U7']) {
    const p = persona(key);
    const banned = new Set<string>(key === 'U1' ? [warmTarget.slug] : []);
    const ok = (x: PoolPerson) => !banned.has(x.slug);
    const nOwn = Math.round(p.n * 0.6), nAdj = Math.round(p.n * 0.25);
    const own = rng.sample(general.filter((x) => x.community === p.own && ok(x)), nOwn);
    const adj = rng.sample(general.filter((x) => x.community === p.adj && ok(x)), nAdj);
    const taken = new Set([...own, ...adj].map((x) => x.slug));
    const rest = rng.sample(general.filter((x) => !taken.has(x.slug) && ok(x)), p.n - own.length - adj.length);
    for (const x of [...own, ...adj, ...rest]) add(key, x.slug);
  }
  for (const b of bridges13) { add('U1', b.slug); add('U3', b.slug); }
  add('U2', warmTarget.slug, '2026-09-18');
  conns.get('U2')!.set(warmTarget.slug, '2026-09-18');
  for (const s of startupStaff) add('U4', s.slug, '2024-02-12');
  // U5: only the reserved marketing crowd (+ U3 below). U3 shares a few of them; U8 shares a disjoint few.
  const u5Picks = rng.sample(r5, persona('U5').n);
  for (const x of u5Picks) add('U5', x.slug);
  const u5Shuffled = rng.shuffle(u5Picks);
  for (const x of u5Shuffled.slice(0, 8)) add('U3', x.slug);
  for (const x of u5Shuffled.slice(8, 14)) add('U8', x.slug);
  for (const x of rng.sample(r8, persona('U8').n)) add('U8', x.slug);
  for (const [a, b, date] of LI_LINKS) { add(a, persona(b).slug, date); add(b, persona(a).slug, date); }

  // --- interaction signals (counts only). A separate generator, so the links above never change.
  // About one connection in five carries some signal; recent ties far more often than old ones,
  // which leaves every uploader with plenty of old, silent contacts.
  const srng = makeRng(SEED + 7);
  const signals = new Map<string, Map<string, LiSignals>>(PERSONAS.map((p) => [p.key, new Map()]));
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const lastMessage = (connectedOn: string, earliest: number, latest: number) => {
    const start = Date.parse(connectedOn);
    const to = start >= latest ? TODAY : latest; // never before the connection itself
    const from = Math.max(start, Math.min(earliest, to));
    return day(from + Math.floor(srng.next() * (to - from)));
  };
  const some = (n: number) => (n > 0 ? n : undefined);
  const trim = (o: LiSignals): LiSignals => JSON.parse(JSON.stringify(o));
  const uploaderSlugs = new Set(PERSONAS.map((p) => p.slug));
  for (const p of PERSONAS) {
    for (const [slug, connectedOn] of conns.get(p.key)!) {
      if (uploaderSlugs.has(slug)) continue; // uploader-to-uploader ties are set by hand below
      const years = (TODAY - Date.parse(connectedOn)) / (365.25 * DAY);
      const roll = srng.next(), tier = srng.next();
      if (roll >= (years > 6 ? 0.08 : years > 3 ? 0.22 : 0.4)) continue;
      const invitedBy = srng.pick(['me', 'them'] as const);
      let sig: LiSignals;
      if (tier < 0.25) { // close: regular two-way messages, often endorsements, now and then a recommendation
        sig = {
          messagesSent: srng.int(12, 60), messagesReceived: srng.int(10, 55),
          lastMessageAt: lastMessage(connectedOn, TODAY - 120 * DAY, TODAY),
          endorsementsReceived: some(srng.int(0, 3)), endorsementsGiven: some(srng.int(0, 2)),
          recommendationReceived: srng.next() < 0.12 ? true : undefined, recommendationGiven: srng.next() < 0.1 ? true : undefined,
          invitedBy,
        };
      } else if (tier < 0.65) { // warm: a short exchange some time ago
        sig = {
          messagesSent: srng.int(1, 8), messagesReceived: some(srng.int(0, 6)),
          lastMessageAt: lastMessage(connectedOn, TODAY - 900 * DAY, TODAY - 30 * DAY),
          endorsementsReceived: srng.next() < 0.3 ? srng.int(1, 2) : undefined,
          invitedBy: srng.next() < 0.5 ? invitedBy : undefined,
        };
      } else { // light: a single trace
        const kind = srng.int(0, 3);
        sig = kind === 0 ? { endorsementsReceived: srng.int(1, 2) }
          : kind === 1 ? { endorsementsGiven: 1 }
          : kind === 2 ? { invitedBy }
          : { messagesSent: 1, lastMessageAt: lastMessage(connectedOn, Date.parse(connectedOn), TODAY - 30 * DAY) };
      }
      signals.get(p.key)!.set(slug, trim(sig));
    }
  }
  for (const [pair, sig] of Object.entries(LINK_SIGNALS)) {
    const [a, b] = pair.split('|');
    signals.get(a)!.set(persona(b).slug, sig);
    signals.get(b)!.set(persona(a).slug, mirrorSignals(sig));
  }
  signals.get('U2')!.set(warmTarget.slug, WARM_TARGET_SIGNALS);

  // --- Instagram
  const fans: string[] = [];
  for (let i = 0; i < 320; i++) fans.push(makeIg(rng.pick(FIRST), rng.pick(LAST)));
  const handles = (list: PoolPerson[]) => list.flatMap((p) => (p.ig ? [p.ig] : []));
  const generalHandles = handles(general), r5Handles = handles(r5), r8Handles = handles(r8);
  const following = new Map<string, Map<string, string>>(); // key -> username -> date
  const followers = new Map<string, Map<string, string>>();
  for (const p of PERSONAS) if (p.ig) { following.set(p.key, new Map()); followers.set(p.key, new Map()); }
  for (const [a, b] of IG_FOLLOWS) {
    const at = rng.date(2019, TODAY);
    following.get(a)!.set(persona(b).ig!, at);
    followers.get(b)!.set(persona(a).ig!, at);
  }
  for (const p of PERSONAS) {
    if (!p.ig) continue;
    const fol = following.get(p.key)!, fers = followers.get(p.key)!;
    const base = p.key === 'U8' ? r8Handles : p.key === 'U5' ? [...r5Handles, ...generalHandles] : generalHandles;
    const contactHandles = [...conns.get(p.key)!.keys()].flatMap((s) => (bySlug.get(s)?.ig ? [bySlug.get(s)!.ig!] : []))
      .filter((h) => base.includes(h));
    const wantFollowing = p.igFollowing!, wantFollowers = p.igFollowers!;
    const brands = p.key === 'U8' ? [] : rng.sample(BRANDS, rng.int(8, 14));
    const people: string[] = [];
    const seen = new Set<string>([...fol.keys()]);
    const take = (src: string[], n: number) => {
      for (const h of rng.shuffle(src)) { if (n <= 0) break; if (!seen.has(h)) { seen.add(h); people.push(h); n--; } }
    };
    const nPeople = wantFollowing - fol.size - brands.length;
    take(contactHandles, Math.round(nPeople * 0.5));
    take(base, nPeople - people.length);
    for (const h of [...people, ...brands]) fol.set(h, rng.date(2018, TODAY));
    // mutuals: ~35% of following also follow back
    const nMutualTarget = Math.round(fol.size * 0.35);
    const alreadyMutual = [...fol.keys()].filter((h) => fers.has(h)).length;
    for (const h of rng.sample(people, nMutualTarget - alreadyMutual)) fers.set(h, rng.date(2018, TODAY));
    const extraSrc = (p.key === 'U8' ? base : [...base, ...fans]).filter((h) => !fol.has(h) && !fers.has(h));
    for (const h of rng.sample(extraSrc, wantFollowers - fers.size)) fers.set(h, rng.date(2018, TODAY));
  }

  // --- shared Toronto follows (a separate generator, so everything above is unchanged)
  const frng = makeRng(SEED + 11);
  for (const [account, keys] of SHARED_FOLLOWS) {
    for (const k of keys) if (!following.get(k)!.has(account)) following.get(k)!.set(account, frng.date(2018, TODAY));
  }

  // --- Instagram closeness signals (counts only), again from their own generator.
  const irng = makeRng(SEED + 13);
  const igSignals = new Map<string, Map<string, IgSignals>>();
  const uploaderIg = new Set(PERSONAS.flatMap((p) => (p.ig ? [p.ig] : [])));
  const brandSet = new Set(BRANDS);
  const igDay = (from: number, to: number) => day(from + Math.floor(irng.next() * (to - from)));
  for (const p of PERSONAS) {
    if (!p.ig) continue;
    const m = new Map<string, IgSignals>();
    igSignals.set(p.key, m);
    const fol = following.get(p.key)!, fers = followers.get(p.key)!;
    const known = [...new Set([...fol.keys(), ...fers.keys()])].filter((h) => !uploaderIg.has(h)).sort();
    for (const h of irng.sample(known, irng.int(14, 22))) {
      const tier = irng.next();
      let sig: IgSignals;
      if (brandSet.has(h)) sig = { likesGiven: irng.int(2, 14), storyLikes: some(irng.int(0, 3)) };
      else if (tier < 0.25 && fol.has(h) && fers.has(h)) { // close: two-way DMs
        sig = { dmSent: irng.int(6, 40), dmReceived: irng.int(5, 38), lastDmAt: igDay(TODAY - 90 * DAY, TODAY),
          likesGiven: some(irng.int(0, 12)), commentsGiven: some(irng.int(0, 4)), storyLikes: some(irng.int(0, 8)) };
      } else if (tier < 0.45) { // a short exchange one way
        sig = irng.next() < 0.5
          ? { dmSent: irng.int(1, 4), lastDmAt: igDay(TODAY - 700 * DAY, TODAY - 20 * DAY) }
          : { dmReceived: irng.int(1, 3), lastDmAt: igDay(TODAY - 700 * DAY, TODAY - 20 * DAY), likesGiven: some(irng.int(0, 3)) };
      } else if (tier < 0.65) sig = { commentsGiven: irng.int(1, 5), likesGiven: irng.int(1, 9) };
      else sig = irng.next() < 0.5 ? { likesGiven: irng.int(1, 8) } : { storyLikes: irng.int(1, 6) };
      m.set(h, JSON.parse(JSON.stringify(sig)));
    }
  }
  for (const [pair, sig] of Object.entries(IG_DMS)) {
    const [a, b] = pair.split('|');
    igSignals.get(a)!.set(persona(b).ig!, sig);
    igSignals.get(b)!.set(persona(a).ig!, mirrorIg(sig));
  }

  // --- assemble uploads
  const uploaderBySlug = new Map(PERSONAS.map((p) => [p.slug, p]));
  const byDateDesc = <T extends { d?: string }>(a: T, b: T) => (a.d! < b.d! ? 1 : a.d! > b.d! ? -1 : 0);
  const out = new Map<string, ParsedUpload>();
  for (const p of PERSONAS) {
    const connections: LiConnectionRow[] = [...conns.get(p.key)!.entries()]
      .map(([slug, d]) => ({ slug, d }))
      .sort((a, b) => byDateDesc(a, b) || (a.slug < b.slug ? -1 : 1))
      .map(({ slug, d }) => {
        const who = uploaderBySlug.get(slug) ?? bySlug.get(slug)!;
        const sig = signals.get(p.key)!.get(slug);
        return { slug, firstName: who.first, lastName: who.last, company: who.company, position: who.position, connectedOn: d, ...(sig ? { signals: sig } : {}) };
      });
    const refs = (m: Map<string, string>): IgRef[] =>
      [...m.entries()].map(([username, at]) => ({ username, at }))
        .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : a.username < b.username ? -1 : 1));
    const igSig = p.ig ? Object.fromEntries([...igSignals.get(p.key)!.entries()].sort(([a], [b]) => (a < b ? -1 : 1))) : {};
    const instagram = p.ig ? {
      followers: refs(followers.get(p.key)!), following: refs(following.get(p.key)!),
      signals: igSig, topics: IG_TOPICS[p.key] ?? [],
    } : undefined;
    const rowsSeen = connections.length + p.positions.length + p.education.length + p.skills.length +
      (instagram ? instagram.followers.length + instagram.following.length : 0);
    const upload: ParsedUpload = {
      version: 1,
      uploader: { name: `${p.first} ${p.last}`, linkedin: p.slug, ...(p.ig ? { instagram: p.ig } : {}), headline: p.headline, location: LOCATION },
      consent: { acceptedAt: ACCEPTED_AT, shareContactsInWeb: true },
      linkedin: { connections, positions: p.positions, education: p.education, skills: p.skills },
      ...(instagram ? { instagram } : {}),
      niches: p.niches,
      stats: { rowsSeen, rowsDropped: 0 },
    };
    out.set(p.file, upload);
  }
  return out;
}

// ---------------------------------------------------------------- assertions (plain set logic on the written files)
export interface SeedCheck { ok: boolean; failures: string[]; facts: Record<string, string | number> }

export function checkSeed(uploads: ParsedUpload[]): SeedCheck {
  const failures: string[] = [];
  const facts: Record<string, string | number> = {};
  const must = (cond: boolean, msg: string) => { if (!cond) failures.push(msg); };
  const bySlug = new Map(uploads.map((u) => [u.uploader.linkedin!, u]));
  const U = (slug: string) => bySlug.get(slug)!;
  const ids = { U1: 'maya-chen-to', U2: 'priya-nair-design', U3: 'omar-haddad', U4: 'daniel-okafor', U5: 'sofia-rossi-mktg', U7: 'lena-park-films' };
  must(uploads.length === 8, `expected 8 uploads, got ${uploads.length}`);
  for (const s of Object.values(ids)) must(bySlug.has(s), `missing uploader ${s}`);
  if (failures.length) return { ok: false, failures, facts };
  const others = uploads.filter((u) => !Object.values(ids).includes(u.uploader.linkedin!));
  const u8 = others.find((u) => u.linkedin!.positions.some((p) => /student|intern|teaching assistant/i.test(p.title)) && /student/i.test(u.uploader.headline ?? ''))!;
  must(!!u8, 'no student persona (U8) found');
  const u1 = U(ids.U1), u2 = U(ids.U2), u3 = U(ids.U3), u5 = U(ids.U5), u7 = U(ids.U7);
  const conn = (u: ParsedUpload) => new Set(u.linkedin!.connections.map((c) => c.slug));
  const inter = <T,>(a: Set<T>, b: Set<T>) => [...a].filter((x) => b.has(x));

  // LinkedIn adjacency over everything
  const adj = new Map<string, Set<string>>();
  const link = (a: string, b: string) => {
    if (!adj.has(a)) adj.set(a, new Set()); if (!adj.has(b)) adj.set(b, new Set());
    adj.get(a)!.add(b); adj.get(b)!.add(a);
  };
  for (const u of uploads) for (const c of u.linkedin!.connections) link(u.uploader.linkedin!, c.slug);
  const bfs = (graph: Map<string, Set<string>>, from: string, removed?: string) => {
    const dist = new Map<string, number>([[from, 0]]);
    const q = [from];
    while (q.length) {
      const x = q.shift()!;
      for (const y of graph.get(x) ?? []) if (y !== removed && !dist.has(y)) { dist.set(y, dist.get(x)! + 1); q.push(y); }
    }
    return dist;
  };

  // general shape
  const allSlugs = new Set<string>();
  for (const u of uploads) {
    const name = u.uploader.name;
    const li = u.linkedin!;
    must(u.version === 1 && u.consent.shareContactsInWeb === true, `${name}: bad version/consent`);
    must(li.connections.length >= 80 && li.connections.length <= 150, `${name}: ${li.connections.length} connections (want 80-150)`);
    must(conn(u).size === li.connections.length, `${name}: duplicate connection slugs`);
    must(!conn(u).has(u.uploader.linkedin!), `${name}: connected to self`);
    must(li.positions.length > 0 && li.education.length > 0 && li.skills.length > 0 && (u.niches?.length ?? 0) > 0, `${name}: missing positions/education/skills/niches`);
    for (const c of li.connections) {
      allSlugs.add(c.slug);
      must(c.slug === c.slug.toLowerCase() && /^[a-z0-9-]+$/.test(c.slug), `${name}: bad slug ${c.slug}`);
      must(!!c.connectedOn && c.connectedOn >= '2016-01-01' && c.connectedOn <= '2026-12-31', `${name}: bad connectedOn for ${c.slug}`);
      const other = bySlug.get(c.slug);
      if (other) must(conn(other).has(u.uploader.linkedin!), `${name} lists ${c.slug} but not the reverse`);
    }
    if (u.instagram) {
      const fol = new Set(u.instagram.following.map((r) => r.username)), fers = new Set(u.instagram.followers.map((r) => r.username));
      const ratio = inter(fol, fers).length / fol.size;
      must(fol.size >= 60 && fol.size <= 200, `${name}: follows ${fol.size} (want 60-200)`);
      must(fers.size >= 50 && fers.size <= 400, `${name}: ${fers.size} followers (want 50-400)`);
      must(ratio >= 0.25 && ratio <= 0.45, `${name}: mutual ratio ${ratio.toFixed(2)} (want about 0.35)`);
      must(!fol.has(u.uploader.instagram!) && !fers.has(u.uploader.instagram!), `${name}: follows self`);
    }
  }
  for (const u of uploads) allSlugs.delete(u.uploader.linkedin!);
  facts.poolPeopleSeen = allSlugs.size;
  must(allSlugs.size >= 500 && allSlugs.size <= 700, `pool of ${allSlugs.size} people seen (want about 600)`);

  // Instagram consistency between uploaders
  const byIg = new Map(uploads.filter((u) => u.uploader.instagram).map((u) => [u.uploader.instagram!, u]));
  const follows = (a: ParsedUpload, b: ParsedUpload) => a.instagram!.following.some((r) => r.username === b.uploader.instagram);
  const followedBy = (a: ParsedUpload, b: ParsedUpload) => a.instagram!.followers.some((r) => r.username === b.uploader.instagram);
  for (const a of byIg.values()) for (const b of byIg.values()) {
    if (a !== b) must(follows(a, b) === followedBy(b, a), `Instagram mismatch: ${a.uploader.name} -> ${b.uploader.name}`);
  }

  // 1. U1–U2 directly connected
  must(conn(u1).has(ids.U2) && conn(u2).has(ids.U1), 'U1–U2 must be directly connected');
  // 2. U1–U3 not connected, >= 5 shared contacts
  const shared13 = inter(conn(u1), conn(u3));
  facts.sharedU1U3 = shared13.length;
  must(!conn(u1).has(ids.U3) && !conn(u3).has(ids.U1), 'U1–U3 must not be directly connected');
  must(shared13.length >= 5, `U1–U3 share ${shared13.length} contacts (want >= 5)`);
  // 3. U5 reachable from U1 only through U3, at 3rd degree
  const d1 = bfs(adj, ids.U1);
  facts.hopsU1U5 = d1.get(ids.U5) ?? -1;
  must(d1.get(ids.U3) === 2, `U3 should be 2 hops from U1, got ${d1.get(ids.U3)}`);
  must(d1.get(ids.U5) === 3, `U5 should be 3 hops from U1, got ${d1.get(ids.U5)}`);
  must(conn(u5).has(ids.U3), 'U5 must be connected to U3');
  must(!bfs(adj, ids.U1, ids.U3).has(ids.U5), 'U5 must be unreachable from U1 once U3 is removed');
  // 4. U8 attribute-only: no social path within 4 hops, shared school and degree
  if (u8) {
    const s8 = u8.uploader.linkedin!;
    const dLi = d1.get(s8);
    facts.u8 = `${u8.uploader.name} (li:${s8})`;
    facts.hopsU1U8LinkedIn = dLi ?? 'unreachable';
    must(!conn(u1).has(s8) && !conn(u8).has(ids.U1), 'U8 must not be connected to U1');
    must(dLi === undefined || dLi > 4, `U8 is ${dLi} LinkedIn hops from U1 (want unreachable or > 4)`);
    const ig = new Map<string, Set<string>>(); // undirected Instagram graph
    for (const u of uploads) if (u.instagram) {
      const me = u.uploader.instagram!;
      for (const r of [...u.instagram.followers, ...u.instagram.following]) {
        if (!ig.has(me)) ig.set(me, new Set()); if (!ig.has(r.username)) ig.set(r.username, new Set());
        ig.get(me)!.add(r.username); ig.get(r.username)!.add(me);
      }
    }
    const dIg = bfs(ig, u1.uploader.instagram!).get(u8.uploader.instagram ?? '');
    must(dIg === undefined, `U8 is reachable from U1 on Instagram (${dIg} hops)`);
    const edu1 = u1.linkedin!.education, edu8 = u8.linkedin!.education;
    must(edu1.some((a) => edu8.some((b) => a.school === b.school)), 'U8 must share a school with U1');
    must(edu1.some((a) => edu8.some((b) => !!a.fieldOfStudy && a.fieldOfStudy === b.fieldOfStudy)), 'U8 must share a degree with U1');
  }
  // 5. Instagram mutual vs one-way
  must(follows(u2, u7) && followedBy(u7, u2) && !follows(u7, u2) && !followedBy(u2, u7), 'U2 -> U7 must be a one-way follow');
  must(follows(u5, u7) && followedBy(u7, u5) && !follows(u7, u5) && !followedBy(u5, u7), 'U5 -> U7 must be a one-way follow');
  must(follows(u1, u7) && follows(u7, u1) && followedBy(u1, u7) && followedBy(u7, u1), 'U1 <-> U7 must be mutual');
  // 7. company hubs: one with 40+ members, one with exactly 3
  const companyOf = new Map<string, string>();
  for (const u of uploads) for (const c of u.linkedin!.connections) if (c.company) companyOf.set(c.slug, c.company);
  for (const u of uploads) {
    const cur = u.linkedin!.positions.find((p) => !p.end);
    if (cur) companyOf.set(u.uploader.linkedin!, cur.company);
  }
  const members = new Map<string, Set<string>>();
  for (const [slug, company] of companyOf) {
    if (!members.has(company)) members.set(company, new Set());
    members.get(company)!.add(slug);
  }
  const sizes = [...members.entries()].map(([c, m]) => [c, m.size] as const).sort((a, b) => b[1] - a[1]);
  facts.largestCompany = `${sizes[0][0]} (${sizes[0][1]})`;
  const three = sizes.filter(([, n]) => n === 3).map(([c]) => c);
  facts.threeMemberCompanies = three.join(', ');
  must(sizes[0][1] >= 40, `largest company has ${sizes[0][1]} members (want 40+)`);
  must(three.length >= 1, 'no company with exactly 3 members');
  // 6. shortest != warmest: someone Maya shares a 40+ company with (1 weak attribute hop)
  //    but only knows through Priya (2 strong LinkedIn hops). Strengths per graph-model.md section 3.
  const myCompany = companyOf.get(ids.U1)!;
  const hubSize = members.get(myCompany)!.size;
  const candidates = [...members.get(myCompany)!].filter((s) => s !== ids.U1 && !conn(u1).has(s) && conn(u2).has(s));
  const li = (date: string, bonus: number) =>
    Math.min(0.95, 0.45 + 0.25 * Math.exp(-((TODAY - Date.parse(date)) / (365.25 * 864e5)) / 6) + bonus);
  const cost = (s: number) => 0.35 - Math.log(s);
  const on = (u: ParsedUpload, slug: string) => u.linkedin!.connections.find((c) => c.slug === slug)!;
  let warmCase = '';
  for (const t of conn(u1).has(ids.U2) ? candidates : []) {
    const shortest = cost(0.35 / (1 + Math.log10(hubSize)));
    const sameCo = companyOf.get(t) === companyOf.get(ids.U2) ? 0.1 : 0;
    const warm = cost(li(on(u1, ids.U2).connectedOn!, 0.05)) + cost(li(on(u2, t).connectedOn!, sameCo));
    if (warm < shortest) { warmCase = `${on(u2, t).firstName} ${on(u2, t).lastName} (li:${t}): 1 hop via ${myCompany} costs ${shortest.toFixed(2)}, 2 hops via Priya cost ${warm.toFixed(2)}`; break; }
  }
  facts.shortestVsWarmest = warmCase;
  must(hubSize >= 40 && warmCase !== '', 'no shortest != warmest case (shared 40+ company vs. two LinkedIn hops through U2)');

  // 8. interaction signals: counts only, about a fifth of rows, U1–U2 clearly strong, Maya keeps old silent contacts
  let rows = 0, withSignals = 0, twoWay = 0, recommended = 0;
  for (const u of uploads) for (const c of u.linkedin!.connections) {
    rows++;
    const s = c.signals;
    if (!s) continue;
    withSignals++;
    if ((s.messagesSent ?? 0) > 0 && (s.messagesReceived ?? 0) > 0) twoWay++;
    if (s.recommendationGiven || s.recommendationReceived) recommended++;
    const where = `${u.uploader.name} -> ${c.slug}`;
    must(Object.keys(s).length > 0 && Object.keys(s).every((k) => SIGNAL_KEYS.includes(k)), `${where}: unexpected signal field`);
    for (const k of ['messagesSent', 'messagesReceived', 'endorsementsReceived', 'endorsementsGiven'] as const) {
      must(s[k] === undefined || (Number.isInteger(s[k]) && s[k]! >= 0 && s[k]! <= 500), `${where}: bad ${k}`);
    }
    must(s.invitedBy === undefined || s.invitedBy === 'me' || s.invitedBy === 'them', `${where}: bad invitedBy`);
    must(s.lastMessageAt === undefined || (/^\d{4}-\d{2}-\d{2}$/.test(s.lastMessageAt) && s.lastMessageAt >= c.connectedOn! && s.lastMessageAt <= '2026-12-05'),
      `${where}: lastMessageAt ${s.lastMessageAt} outside ${c.connectedOn}..today`);
    const other = bySlug.get(c.slug);
    if (other) {
      const back = on(other, u.uploader.linkedin!)?.signals;
      must(!!back && back.messagesSent === s.messagesReceived && back.messagesReceived === s.messagesSent && back.lastMessageAt === s.lastMessageAt,
        `${where}: signals do not mirror the other side`);
    }
  }
  const share = rows ? withSignals / rows : 0;
  facts.signalShare = `${(share * 100).toFixed(1)}% of ${rows} rows (${twoWay} two-way, ${recommended} with a recommendation)`;
  must(share >= 0.14 && share <= 0.27, `${(share * 100).toFixed(1)}% of rows carry signals (want about 20%)`);
  must(twoWay >= 20 && recommended >= 3, `too few rich ties (${twoWay} two-way, ${recommended} recommended)`);
  const mp = on(u1, ids.U2)?.signals, pm = on(u2, ids.U1)?.signals;
  must(!!mp && !!pm && mp.messagesSent! >= 20 && mp.messagesReceived! >= 20 && (mp.lastMessageAt ?? '') >= '2026-10-01' &&
    !!mp.recommendationGiven && !!mp.recommendationReceived && (mp.endorsementsReceived ?? 0) > 0,
    'U1–U2 must be a strong, well-evidenced tie (two-way messages, recent, endorsements, recommendations)');
  const silentOld = u1.linkedin!.connections.filter((c) => !c.signals && (c.connectedOn ?? '9') < '2021-01-01').length;
  facts.mayaOldSilentContacts = silentOld;
  must(silentOld >= 10, `Maya has ${silentOld} old signal-free contacts (want >= 10)`);

  // 9. Instagram closeness: counts only, on accounts in the lists; Maya–Lena two-way DMs; shared follows make hubs
  let igWith = 0;
  const followCount = new Map<string, number>();
  for (const u of uploads) {
    if (!u.instagram) continue;
    const name = u.uploader.name;
    const listed = new Set([...u.instagram.followers, ...u.instagram.following].map((r) => r.username));
    for (const r of u.instagram.following) followCount.set(r.username, (followCount.get(r.username) ?? 0) + 1);
    const sigs = u.instagram.signals ?? {};
    must(Object.keys(sigs).length >= 10, `${name}: only ${Object.keys(sigs).length} Instagram accounts with signals`);
    must((u.instagram.topics ?? []).length >= 3, `${name}: no Instagram topics`);
    for (const [h, s] of Object.entries(sigs)) {
      igWith++;
      const where = `${name} -> @${h}`;
      must(listed.has(h) && h !== u.uploader.instagram, `${where}: signal on an account outside the lists`);
      must(Object.keys(s).length > 0 && Object.keys(s).every((k) => IG_SIGNAL_KEYS.includes(k)), `${where}: unexpected Instagram signal field`);
      for (const k of ['dmSent', 'dmReceived', 'likesGiven', 'commentsGiven', 'storyLikes'] as const) {
        must(s[k] === undefined || (Number.isInteger(s[k]) && s[k]! > 0 && s[k]! <= 500), `${where}: bad ${k}`);
      }
      must(s.lastDmAt === undefined || (/^\d{4}-\d{2}-\d{2}$/.test(s.lastDmAt) && s.lastDmAt <= '2026-12-05'), `${where}: bad lastDmAt`);
      must(!(s.dmSent || s.dmReceived) || !!s.lastDmAt, `${where}: DMs without a date`);
      const other = byIg.get(h);
      if (other && (s.dmSent || s.dmReceived)) {
        const back = other.instagram?.signals?.[u.uploader.instagram!];
        must(!!back && back.dmSent === s.dmReceived && back.dmReceived === s.dmSent && back.lastDmAt === s.lastDmAt,
          `${where}: Instagram DMs do not mirror the other side`);
      }
    }
  }
  facts.igAccountsWithSignals = igWith;
  const ml = u1.instagram?.signals?.[u7.uploader.instagram!];
  must(!!ml && (ml.dmSent ?? 0) >= 20 && (ml.dmReceived ?? 0) >= 20, 'U1–U7 (Maya–Lena) must have two-way Instagram DMs');
  const hubs = [...followCount.entries()].filter(([h, n]) => n >= 3 && !byIg.has(h)).map(([h]) => h).sort();
  facts.sharedFollows = hubs.slice(0, 8).join(', ');
  must(hubs.length >= 3 && hubs.includes('blogto'), `only ${hubs.length} accounts followed by 3+ uploaders (want >= 3, incl. blogto)`);

  return { ok: failures.length === 0, failures, facts };
}

// ---------------------------------------------------------------- main
function main() {
  const a = generate(), b = generate();
  const ser = (m: Map<string, ParsedUpload>) => JSON.stringify([...m.entries()]);
  if (ser(a) !== ser(b)) { console.error('seed: generator is not deterministic'); process.exit(1); }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const f of fs.readdirSync(OUT_DIR)) if (f.endsWith('.json')) fs.unlinkSync(path.join(OUT_DIR, f));
  for (const [file, upload] of a) fs.writeFileSync(path.join(OUT_DIR, `${file}.json`), JSON.stringify(upload, null, 1) + '\n');

  const written = fs.readdirSync(OUT_DIR).filter((f) => f.endsWith('.json')).sort()
    .map((f) => JSON.parse(fs.readFileSync(path.join(OUT_DIR, f), 'utf8')) as ParsedUpload);
  const res = checkSeed(written);
  for (const u of written) {
    console.log(`  ${u.uploader.name.padEnd(16)} li:${(u.uploader.linkedin ?? '').padEnd(20)} ${String(u.linkedin!.connections.length).padStart(3)} connections` +
      (u.instagram ? `, follows ${u.instagram.following.length}, ${u.instagram.followers.length} followers` : ''));
  }
  for (const [k, v] of Object.entries(res.facts)) console.log(`  ${k}: ${v}`);
  if (!res.ok) {
    console.error(`seed: ${res.failures.length} assertion(s) FAILED`);
    for (const f of res.failures) console.error(`  - ${f}`);
    process.exit(1);
  }
  console.log(`seed: wrote ${written.length} files to ${path.relative(process.cwd(), OUT_DIR) || OUT_DIR}; all structure assertions passed`);
}

if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) main();
