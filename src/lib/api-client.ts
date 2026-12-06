// Typed client for the HTTP API. Shared contract: see docs/plan/build-contract.md.
import type {
  LensId,
  Confidence, NetworkRole, TieCategory,
  FieldId, FilterState, GraphData, HopSummary, HubId, IntroducerRank, ParsedUpload,
  PathResult, Person, PersonId, WebId,
} from './types';

export interface UploadResult {
  uploaderId: PersonId; deleteToken: string; version: number;
  /** Set when this upload completed an invite. */
  invite?: { inviterName: string; requesterName?: string; welcomeDiscountPct?: number };
}
export interface UploaderSummary { id: PersonId; name: string; headline?: string; isSeed: boolean }
export interface PeopleQuery { search?: string; fields?: FieldId[]; hubId?: HubId; limit?: number; offset?: number }
export interface PeopleResult { people: (Person & { hop: number | null })[]; total: number }
export interface PersonDetail {
  person: Person;
  hops: HopSummary;
  /** Warmest path in the requested web (found: false when unreachable). */
  path: PathResult;
  /** Present only when the fewest-hops path differs from the warmest one. */
  shortest?: PathResult;
  introducers: IntroducerRank[];
}
export interface NicheCloseness {
  field: FieldId;
  label: string;
  /** People in this field at hop 1, 2 and 3 from the viewer. */
  counts: { 1: number; 2: number; 3: number };
  closeness: number;
  /** The viewer's direct contacts who open the most people in this field. */
  doorOpeners: { id: PersonId; name: string; opens: number }[];
}
export type PersonLite = Pick<Person, 'id' | 'name' | 'company' | 'position' | 'isUploader'>;

/** Outreach queue: who to reach next, direct contacts and people one intro away. */
export interface OutreachTarget {
  person: PersonLite;
  hop: number;                    // 1 = direct contact, 2 = through an introducer
  via?: PersonLite;               // the introducer when hop is 2
  score: number;                  // 0..1 priority
  role?: NetworkRole;
  tie?: TieCategory;
  confidence?: Confidence;
  reasons: string[];              // plain-language reasons, max 3
  opener: string;                 // template opener, no AI
}
export interface CompanySummary { hubId: HubId; label: string; direct: number; reachable: number }
export interface CompanyReach {
  company: CompanySummary | null;
  people: { person: PersonLite; hop: number; via?: PersonLite; tie?: TieCategory; confidence?: Confidence; pathLabel: string }[];
}
export interface GapAnalysis {
  /** 0..100. Share of the viewer's reach that crosses into other groups. */
  bridgingScore: number;
  bondingScore: number;
  totals: { direct: number; bridges: number; anchors: number; explorers: number; dormant: number };
  confidence: { high: number; medium: number; low: number };
  fields: { field: FieldId; label: string; direct: number; secondDegree: number; share: number; status: 'strong' | 'thin' | 'missing' }[];
  insights: { kind: 'strength' | 'gap' | 'action'; title: string; body: string; personIds?: PersonId[] }[];
}
export type DraftKind = 'intro_request' | 'direct' | 'reconnect';
export interface DraftRequest { viewer: PersonId; target: PersonId; introducer?: PersonId; kind?: DraftKind; goal?: string }
export interface DraftResult { text: string; source: 'ai' | 'template' }
export interface CoachMessage { role: 'user' | 'assistant'; content: string }
export interface CoachRequest { viewer: PersonId; question: string; history?: CoachMessage[] }
export interface CoachResult { text: string; source: 'ai' | 'template'; suggestions: string[] }
export interface AiStatus { enabled: boolean }

// ---------- campaigns ----------
export interface Campaign {
  id: string;
  title: string;
  brand: string;
  brief: string;
  niche: FieldId;
  reward: string;                 // e.g. "$150 per video"
  introBonus: string;             // e.g. "+$50 when made with someone a friend introduced"
  referenceUrl?: string;          // a video the advertiser wants to echo
  referenceNotes?: string;        // what makes that video work, in the advertiser's words
  /** Cover image (uploaded or AI-generated, stored by us); absent means the UI's gradient art. */
  coverUrl?: string;
  coverSource?: 'upload' | 'ai';
  /** Per-platform rates (brand campaigns). When set, a video earns its own platform's rate. */
  platformRates?: PlatformRate[];
  createdAt: string;
  createdBy?: PersonId;
  isSeed?: boolean;
  /** Discover-page category; one of CAMPAIGN_CATEGORIES ids (same ids as the viral tracker niches). */
  category?: CampaignCategoryId;
  budget?: number;                // total, USD
  spent?: number;                 // USD paid out so far
  ratePer1k?: number;             // USD per 1,000 views
  creatorsJoined?: number;
  platforms?: CampaignPlatform[];
  featured?: boolean;
  /** Set when a brand account created the campaign (seed and member-posted campaigns have none). */
  advertiserId?: string;
  payoutModel?: PayoutModel;
  /** USD each creator (or team) gets with 'fixed_per_creator'. */
  fixedPerCreator?: number;
  /** Creators per team; 'auto' lets trends decide. Absent means 1. */
  teamSize?: number | 'auto';
  deadline?: string;              // ISO date
  status?: CampaignStatus;        // absent means 'active'
  /** Optional minimum Weft credit score to join; never hides the campaign. */
  minCreditScore?: number;
}
export type PayoutModel = 'per_1k_views' | 'fixed_per_creator';
export type CampaignStatus = 'active' | 'paused' | 'completed';
export type CampaignPlatform = 'tiktok' | 'instagram' | 'youtube' | 'x';
/** What a campaign pays per platform: USD per 1,000 views, with an optional minimum (once a creator's video on that
 * platform has views) and maximum (cap per creator on that platform). Estimates only; no money moves. */
export interface PlatformRate { platform: CampaignPlatform; ratePer1k: number; minUsd?: number; maxUsd?: number }
export type CampaignCategoryId =
  | 'comedy' | 'food' | 'beauty' | 'gaming' | 'music' | 'pets' | 'fitness' | 'tech' | 'finance' | 'motivation'
  | 'fashion' | 'travel' | 'education';
/** Discover categories. `field` is the Weft field used for matching people; the first ten match the viral tracker niches. */
export const CAMPAIGN_CATEGORIES: { id: CampaignCategoryId; label: string; field: FieldId }[] = [
  { id: 'gaming', label: 'Gaming', field: 'creator_media' },
  { id: 'food', label: 'Food & Cooking', field: 'creator_media' },
  { id: 'beauty', label: 'Beauty', field: 'creator_media' },
  { id: 'fitness', label: 'Fitness', field: 'health' },
  { id: 'tech', label: 'Tech', field: 'software' },
  { id: 'finance', label: 'Finance', field: 'finance' },
  { id: 'comedy', label: 'Comedy', field: 'creator_media' },
  { id: 'music', label: 'Music', field: 'creator_media' },
  { id: 'pets', label: 'Pets', field: 'creator_media' },
  { id: 'motivation', label: 'Motivation', field: 'education_research' },
  { id: 'fashion', label: 'Fashion', field: 'design' },
  { id: 'travel', label: 'Travel', field: 'creator_media' },
  { id: 'education', label: 'Education', field: 'education_research' },
];
/** "Collab with" suggestion for a discover row: someone one friend away who fits the category. */
export interface CategoryCollab { partner: PersonLite; mutual: PersonLite; score: number; reason: string; path: PathResult }
export type NewCampaign = Omit<Campaign, 'id' | 'createdAt' | 'isSeed' | 'spent' | 'creatorsJoined'>;
export interface CampaignFit { score: number; reasons: string[] }
export interface CampaignListItem { campaign: Campaign; fit: CampaignFit; matchCount: number }
export interface CampaignMatch {
  partner: PersonLite;
  mutual: PersonLite;             // the friend who links viewer and partner
  score: number;                  // 0..1
  reasons: string[];
  path: PathResult;
  introDraft: string;             // message for the mutual friend to send, template
}
export interface CampaignDetail { campaign: Campaign; fit: CampaignFit; matches: CampaignMatch[] }
export interface CampaignScript {
  hook: string;
  beats: string[];
  cta: string;
  roles: { you: string; partner: string };
  source: 'ai' | 'template';
}

// ---------- combined matches (LinkedIn + Instagram) ----------
export type SharedKind = 'school' | 'company' | 'past_company' | 'degree' | 'field' | 'topic' | 'follows' | 'niche';
/** `inferred`: a school tie guessed from where someone works. Say "ties to", never "went to". */
export interface SharedThing { kind: SharedKind; label: string; inferred?: boolean }
export interface PersonMatch {
  person: PersonLite;
  /** Saved match preferences this person meets, e.g. ["Near you", "Carleton University"]. */
  prefHits?: string[];
  score: number;                  // 0..1
  shared: SharedThing[];          // what you have in common, strongest first
  hop: number | null;             // social distance, null when not reachable socially
  path?: PathResult;              // warmest social path when one exists
  via?: PersonLite;               // best introducer when hop >= 2
  platforms: ('linkedin' | 'instagram')[];   // where this person appears in the data
  reason: string;                 // one plain sentence
  location?: string;              // their city when they shared one (members only)
  sameCity?: boolean;             // same city or metro area as the viewer
}
/** mode: 'local' = same city or metro area as the viewer, ranked by fit; 'online' (default) = anyone, ranked by fit and reach. */
export interface MatchQuery { kind?: SharedKind; reachableOnly?: boolean; limit?: number; mode?: 'local' | 'online'; /** Only people who are members of the platform. */ membersOnly?: boolean }

// ---------- your circle, want-to-meet list, review requests (People to meet page) ----------
export interface CircleEntry {
  person: PersonLite;
  verified: true;                 // only real ties: campaigns together or accepted friends on Stan
  reasons: string[];              // "2 campaigns together", "Friends on Stan since Dec 5", "Connected outside Stan too"
  campaignsTogether: number;
  since?: string;
  avgRating?: number;             // their average rating from teammates, 1-5
  vouches: Vouch[];               // reviews about this person
}
export interface MeetList {
  wanted: Array<{ person: PersonLite; status: 'pending' | 'accepted' | 'declined'; at: string; via?: PersonLite }>;
  incoming: Array<{ id: string; from: PersonLite; at: string; note?: string; via?: PersonLite }>;
}
export interface ReviewRequest { id: string; from: PersonLite; about: PersonLite; at: string }

// ---------- network agent (chat with tools over the web of people) ----------
export interface AgentChatMessage { role: 'user' | 'assistant'; content: string }
export interface AgentRequest { viewer: PersonId; messages: AgentChatMessage[] }
export interface AgentPerson {
  person: PersonLite;
  hop: number | null;             // social distance; null when not reachable through friends
  path?: PathResult;              // real engine path, never invented
  via?: PersonLite;               // best introducer when hop >= 2
  why: string;                    // one plain sentence
}
export type AgentEvent =
  | { type: 'tool'; id: string; name: string; label: string; status: 'running' | 'done'; summary?: string }
  | { type: 'delta'; text: string }
  | { type: 'done'; reply: string; people: AgentPerson[]; suggestions: string[]; source: 'ai' | 'basic' }
  | { type: 'error'; message: string };
export const AGENT_MAX_MESSAGES = 12;
export const AGENT_MAX_CHARS = 1000;

// ---------- viral video tracker ----------
export type VideoPlatform = 'youtube' | 'tiktok' | 'instagram';
export type VideoSource = 'yt_search' | 'yt_chart' | 'tt_trends' | 'tt_hashtag' | 'tt_search' | 'ig_top' | 'ig_recent' | 'sample';
export interface ViralNiche {
  id: number;
  name: string;                   // "comedy", "fitness"
  label: string;                  // "Comedy"
  field?: FieldId;                // closest Weft field, links niches to campaigns and people
  youtubeQueries: string[];
  tiktokHashtags: string[];
  instagramHashtags: string[];
}
export interface ViralCreator {
  id: string;                     // "<platform>:<platform_id>"
  platform: VideoPlatform;
  handle?: string;
  displayName?: string;
  followers?: number;
  medianViews?: number;
  updatedAt: string;
}
export interface ViralVideo {
  id: string;                     // "<platform>:<platform_id>"
  platform: VideoPlatform;
  url: string;
  title?: string;
  thumbnailUrl?: string;
  creatorId?: string;
  creator?: Pick<ViralCreator, 'handle' | 'displayName' | 'followers'>;
  nicheId?: number;
  country?: string;               // ISO 3166-1 alpha-2
  isShort?: boolean;
  durationSec?: number;
  publishedAt?: string;
  firstSeenAt: string;
  source: VideoSource;
  latestViews?: number;           // Instagram has none
  latestLikes?: number;
  latestComments?: number;
  latestShares?: number;
  viralScore?: number;            // 0..100, within platform + niche, last 7 days
  velocityPerHour?: number;       // views/hour (likes/hour on Instagram)
  outlierRatio?: number;          // views / creator median (or / followers)
  engagementRate?: number;
  isViral?: boolean;
  nextCheckAt?: string;
  /** True for generated demo data, never real. The UI must label it. */
  sample?: boolean;
}
export interface VideoSnapshot { videoId: string; capturedAt: string; views?: number; likes?: number; comments?: number; shares?: number }
export type ViralSort = 'score' | 'velocity' | 'newest';
export interface ViralFeedQuery {
  platform?: VideoPlatform;
  niche?: string;                 // niche name
  country?: string;
  window?: '24h' | '7d';
  shortsOnly?: boolean;
  viralOnly?: boolean;
  sort?: ViralSort;
  limit?: number;                 // default 30, max 100
  offset?: number;
}
export interface ViralFeed { videos: ViralVideo[]; total: number; sampleData: boolean; updatedAt?: string }
export interface ScoreBreakdown {
  velocityPercentile: number; outlierPercentile: number; engagementPercentile: number;
  weights: { velocity: number; outlier: number; engagement: number };
  cohortSize: number;             // videos in the same platform + niche, last 7 days
}
export interface ViralVideoDetail { video: ViralVideo; snapshots: VideoSnapshot[]; breakdown?: ScoreBreakdown; niche?: ViralNiche }
export interface CollectorRun {
  id: number; platform: VideoPlatform | 'all'; job: string;
  startedAt: string; finishedAt?: string; items: number; costUsd: number; quotaUnits: number;
  status: 'running' | 'ok' | 'skipped' | 'error'; error?: string;
  /** Spend split by platform, for jobs that touch several (e.g. recheck). */
  costByPlatform?: Partial<Record<VideoPlatform, number>>;
}
export interface ViralStatus {
  sampleData: boolean;
  platforms: Record<VideoPlatform, { enabled: boolean; reason?: string }>;
  youtubeQuota: { usedToday: number; limit: number; searchesToday: number; searchLimit: number };
  tiktokBudget: { spentThisMonthUsd: number; budgetUsd: number };
  instagramHashtags: { usedThisWeek: number; limit: number };
  /** Countries to offer in the feed filter: configured collection countries plus any present in stored videos, sorted. */
  countries: string[];
  recentRuns: CollectorRun[];
}

// ---------- graph lenses ----------
export interface LensInfo {
  id: LensId;
  label: string;                  // "Most compatible"
  description: string;            // one line, plain words
  count: number;                  // people this lens can rank for the viewer (0 = nothing to show)
  note?: string;                  // honest caveat, e.g. "LinkedIn has no follower counts"
}

// ---------- roadmap to someone out of reach ----------
export interface RoadmapRequest {
  viewer: PersonId;
  /** A person in the web... */
  target?: PersonId;
  /** ...or a description of someone not in it ("Ali Abdaal, productivity YouTuber"). One of the two is required. */
  targetText?: string;
  goal?: string;                  // "get on their podcast", max 200 chars
  horizonWeeks?: 4 | 8 | 12;      // default 8
}
export type RoadmapStepKind = 'warm_intro' | 'get_closer' | 'content' | 'engage' | 'collab' | 'event' | 'reach_out';
export interface RoadmapStep {
  id: string;
  week: number;                   // 1-based week to do it in
  kind: RoadmapStepKind;
  title: string;                  // short imperative
  detail: string;                 // one or two sentences, only real facts
  people?: PersonLite[];          // real people from the web this step involves
  videoIds?: string[];            // viral tracker videos to use as inspiration
}
export interface RoadmapStage { title: string; weeks: string; goal: string; steps: RoadmapStep[] }
export interface Roadmap {
  target: { person?: PersonLite; label: string; fields: FieldId[]; company?: string; inWeb: boolean };
  /** Where the viewer stands today. */
  distance: { hops: number | null; explanation: string };
  summary: string;
  /** People to get closer to, in order, each one step nearer the target. Real people only. */
  ladder: {
    person: PersonLite; why: string; hop: number | null;
    /** How the viewer's route to this person starts: 'social' = a real connection or follow, 'shared' = only a shared school/company/field. */
    linked: 'social' | 'shared';
    /** What is shared when the first link is 'shared', e.g. "University of Waterloo". */
    shared?: string;
  }[];
  stages: RoadmapStage[];         // usually 3: get closer, build visibility with content, make the ask
  contentIdeas: { title: string; why: string; videoIds?: string[] }[];
  source: 'ai' | 'template';
}

// ---------- invites and referral rewards ----------
/** Reward amounts are placeholders until the team decides (`final: false`); the UI should say so. */
export interface RewardTerms {
  inviterUsd: number;             // paid to whoever invited the new member, once they join
  requesterDiscountPct: number;   // discount for the person who wanted the intro
  joinerDiscountPct: number;      // welcome discount for the person who joins through an invite
  /** Most general-link rewards one member can earn per calendar month. */
  generalMonthlyCap: number;
  currency: 'USD';
  final: boolean;
}
export type InviteStatus = 'sent' | 'joined' | 'expired';
/** 'person': for one non-member in the web. 'general': a member's own reusable link, anyone can join with it. */
export type InviteKind = 'person' | 'general';
export interface Invite {
  id: string;
  code: string;                   // goes in the link: /join/<code>
  createdAt: string;
  expiresAt: string;
  kind?: InviteKind;              // absent means 'person'
  status: InviteStatus;           // a general link stays 'sent' (reusable) until it expires
  joinedAt?: string;
  /** General links: how many people have joined with it. */
  joinedCount?: number;
  inviter: PersonLite;            // a Weft member, usually the mutual friend
  target?: PersonLite;            // someone in the web who is not on Weft yet; absent for a general link
  requestedBy?: PersonLite;       // the member who wanted to meet the target, if not the inviter
  note?: string;                  // short personal note from the inviter, max 280 chars
  reward: RewardTerms;
  /** How the inviter sent the link (recorded by the app when they press a send button), newest last. */
  sends?: { via: InviteChannel; at: string }[];
  lastSentAt?: string;
}
/** Where an invite link was sent: LinkedIn message, text/share sheet, email, or just copied. */
export type InviteChannel = 'linkedin' | 'text' | 'email' | 'share' | 'copy';
export const INVITE_CHANNELS: InviteChannel[] = ['linkedin', 'text', 'email', 'share', 'copy'];
/**
 * GET /api/invites/status: where the viewer stands with inviting one person.
 * member: they are on Stan Match already (nothing to invite). none: not invited by you yet.
 * sent: your invite is open (waiting). joined: they joined with your invite. expired: your last invite ran out.
 */
export interface InviteTargetStatus {
  target: PersonLite;
  status: 'member' | 'none' | 'sent' | 'joined' | 'expired';
  /** Your newest invite for them, if any. */
  invite?: Invite;
  /** Other members with an open invite for the same person. */
  othersInvited: number;
  /** Where to reach them: their LinkedIn profile (to paste the message) and Instagram, when known. */
  contact: { linkedinUrl?: string; instagramUrl?: string };
}
/** What anyone holding the link may see: no ids, tokens or other people's data. */
export interface PublicInvite {
  code: string; status: InviteStatus; expiresAt: string;
  kind?: InviteKind;
  inviterName: string; targetFirstName?: string; requesterName?: string; note?: string;
  reward: RewardTerms;
}
export interface NewInvite {
  inviter: PersonId;
  inviterToken: string;           // the inviter's delete token, proves it is them (no accounts yet)
  /** Omit for the member's general link (one per member; re-requesting returns it). */
  target?: PersonId;
  requestedBy?: PersonId;
  note?: string;
}
export type RewardKind = 'referral' | 'intro_discount' | 'welcome_discount';
export interface RewardEntry {
  id: string; personId: PersonId; inviteId: string; kind: RewardKind;
  amountUsd?: number; discountPct?: number;
  status: 'pending' | 'earned';   // pending until the invitee joins
  createdAt: string; earnedAt?: string;
}
export interface RewardsSummary {
  terms: RewardTerms;
  earnedUsd: number; pendingUsd: number;
  discountPct: number;            // best earned discount, not stacked
  entries: RewardEntry[];
  invitesSent: Invite[];
}

// ---------- intro requests and vouches (docs/plan/intros-and-vouches.md) ----------

/**
 * awaiting_introducer: the mutual connection has to approve first (and may vouch for the requester).
 * awaiting_target: the person you want to meet decides (or, when they are not a member yet, an invite was sent).
 */
export type IntroStatus = 'awaiting_introducer' | 'awaiting_target' | 'accepted' | 'declined' | 'withdrawn';
/** Placeholder amounts until the team decides (`final: false`); no money moves. */
export interface IntroIncentive { introducerUsd: number; targetUsd: number; currency: 'USD'; final: boolean }
export interface IntroRequest {
  id: string;
  createdAt: string;
  updatedAt: string;
  status: IntroStatus;
  requester: PersonLite;
  target: PersonLite;
  /** The mutual connection asked to make the intro; null when you already know the target directly. */
  introducer: PersonLite | null;
  /** Why this introducer: plain sentences from the engine (e.g. "worked with Omar at Shopify"). */
  why: string[];
  /** requester → introducer → … → target, the real warm path. */
  path: PersonLite[];
  note?: string;                  // from the requester, max 280
  introducerNote?: string;        // from the introducer when approving, max 280
  /** The introducer vouched for the requester when approving. */
  vouched: boolean;
  approvedAt?: string;            // when the introducer approved (absent for direct asks)
  acceptedAt?: string;            // when the target accepted
  declinedBy?: PersonId;          // who declined (introducer or target), when status is 'declined'
  declinedAt?: string;
  /** Set when the target was not a member: the invite the introducer sent (/join/<code>). */
  inviteCode?: string;
  incentive: IntroIncentive;
  /** Which side of this request the viewer is on (in GET /api/intros). */
  myRole?: 'requester' | 'introducer' | 'target';
}
export interface IntroInbox {
  outgoing: IntroRequest[];       // I asked
  toApprove: IntroRequest[];      // I am the mutual connection and need to decide
  incoming: IntroRequest[];       // someone wants to meet me
  earned: { pendingUsd: number; earnedUsd: number; final: boolean }; // introducer + target incentives
}
export interface NewIntroRequest {
  viewer: PersonId;
  token?: string;                 // member delete token (seed personas may omit it in the demo)
  target: PersonId;
  /** Pick a specific mutual connection (e.g. AgentPerson.via.id); default: the best ranked one who is a member. */
  introducer?: PersonId;
  note?: string;
}
export type IntroAction = 'approve' | 'decline' | 'accept' | 'withdraw';
export interface IntroResponse {
  viewer: PersonId;
  token?: string;
  action: IntroAction;            // introducer: approve | decline; target: accept | decline; requester: withdraw
  vouch?: boolean;                // introducer only: also vouch for the requester
  note?: string;
}
export interface Vouch {
  id: string;
  from: PersonLite;               // must have a real tie (LinkedIn connection or mutual follow) with `about`
  about: PersonLite;
  note?: string;                  // max 280
  introId?: string;               // set when given while approving an intro
  createdAt: string;
}

// ---------- personality (docs/plan/personality.md) ----------

/** Big Five trait scores, 0-100 (neuroticism high = more easily stressed; 100 - neuroticism = emotional stability). */
export interface BigFive { openness: number; conscientiousness: number; extraversion: number; agreeableness: number; neuroticism: number }
export type PersonalitySource = 'test' | 'import_bigfive' | 'import_mbti' | 'demo';
export interface PersonalityQuestion { id: number; text: string; trait: keyof BigFive; reverse: boolean }
export interface PersonalityTest {
  name: string;                   // "Big Five (Mini-IPIP, 20 questions)"
  intro: string;                  // how to answer
  scale: string[];                // 5 labels, value 1..5
  questions: Array<{ id: number; text: string }>; // "I ..." statements (trait and scoring stay on the server)
  imports: { label: string; url: string; kind: 'bigfive' | 'mbti' }[];  // other tests people can take and bring back
}
export interface PersonalityProfile {
  personId: PersonId;
  name?: string;
  source: PersonalitySource;
  bigFive: BigFive;
  mbti?: string;                  // when imported from a 16Personalities / MBTI type
  archetype: string;              // e.g. "The Spark"
  secondary: string;              // second strongest, e.g. "The Planner"
  summary: string;
  strengths: string[];            // what they bring to a collab
  /** True for MBTI imports: Big Five values are estimated from the type. */
  approximate: boolean;
  updatedAt: string;
}
/** How well two people's personalities fit for a collab (0..1) and one plain sentence why. */
export interface PersonalityFit { score: number; reason: string }
export interface SavePersonality {
  viewer: PersonId;
  token?: string;                 // member delete token (seed personas may omit it in the demo)
  /** Exactly one of: */
  answers?: Record<string, 1 | 2 | 3 | 4 | 5>;   // our 20-question test, keyed by question id
  bigFive?: Partial<BigFive> & { emotionalStability?: number }; // 0-100 from another Big Five test
  mbti?: string;                  // "ENFP" or "ENFP-T"
}

// ---------- creator home dashboard ----------

export type DashboardNotificationKind =
  | 'intro_to_approve' | 'intro_incoming' | 'intro_update' | 'vouch' | 'rating' | 'team_invite' | 'team_update' | 'campaign_result';
export interface DashboardNotification {
  id: string;
  kind: DashboardNotificationKind;
  text: string;                   // one plain sentence
  at: string;
  actionable: boolean;            // needs the person to do something (approve, accept, join)
  href: string;                   // where to go
}
export interface DashboardCampaign {
  campaignId: string;
  title: string;
  brand?: string;
  category?: CampaignCategoryId;
  status: 'invited' | 'in_progress' | 'completed';
  teamSize: number;
  joined: boolean;
  views: number | null;           // delivered views once the brand records results
  /** My share of the payout (even split), or null when it depends on views not known yet. Placeholder; no money moves. */
  payoutUsd: number | null;
  bonusUsd: number;               // first-campaign bonus, placeholder
  payoutModel: 'per_1k_views' | 'fixed_per_creator';
  deadline?: string;
  /** Fictional demo history of a seed persona (label it as demo). */
  demo?: boolean;
  /** 'tracked' when views come from the creator's tracked video (live), not results the brand recorded. */
  viewsSource?: 'tracked';
}
export interface CreatorDashboard {
  person: PersonLite;
  stats: {
    viewsTotal: number; likesTotal: number; campaignsCompleted: number; activeCampaigns: number;
    introsMade: number; vouchesReceived: number; growthCampaigns: number;
  };
  /** Views per completed campaign over time (for a small chart). */
  viewsByCampaign: { campaignId: string; views: number; at: string }[];
  /** All amounts are placeholders until payouts exist (`final: false`); never say "paid". */
  earnings: {
    earnedUsd: number; expectedUsd: number;
    breakdown: {
      campaignsEarnedUsd: number; campaignsExpectedUsd: number;
      introsEarnedUsd: number; introsPendingUsd: number;
      referralsEarnedUsd: number; referralsPendingUsd: number;
    };
    final: boolean;
  };
  credit: { score: number; band: CreditBand; history: { at: string; score: number }[]; topFactors: CreditFactor[] };
  intros: { waitingOnYou: number; outgoingOpen: number; recent: IntroRequest[] };
  campaigns: DashboardCampaign[];
  /** Videos the creator added for view tracking (live YouTube views). */
  tracked: { count: number; views: number; verified: number; top: TrackedVideo[] };
  personality: { archetype: string; secondary: string; approximate: boolean } | null;
  notifications: DashboardNotification[];   // newest first, max 30
  unread: number;                 // actionable notifications
}

// ---------- view tracking and connected channels (docs/plan/view-tracking.md) ----------

export type TrackedPlatform = 'youtube' | 'tiktok' | 'instagram';
/** A video a creator added for view tracking (YouTube live today; others later). */
export interface TrackedVideo {
  id: string;
  platform: TrackedPlatform;
  videoId: string;
  url: string;
  campaignId?: string;            // set when added for a campaign: views feed the payout estimate
  title?: string;
  thumbnailUrl?: string;
  channelId?: string;
  channelTitle?: string;
  publishedAt?: string;
  views?: number; likes?: number; comments?: number;
  /** True when the video's channel is the creator's connected channel (proves it is theirs). */
  verified: boolean;
  status: 'tracking' | 'removed';
  error?: string;
  addedAt: string;
  lastCheckedAt?: string;
  nextCheckAt?: string;
  snapshots: { at: string; views: number | null; likes: number | null; comments: number | null }[];
  /** Fictional demo video (demo brand's campaigns): label it "Demo" and don't link out. */
  demo?: boolean;
}
/** A channel proven with read-only sign-in ("Connect YouTube"). No tokens are stored. */
export interface ConnectedChannel {
  platform: 'youtube';
  channelId: string;
  title: string;
  handle?: string;
  avatarUrl?: string;
  subscribers?: number;
  connectedAt: string;
}
export interface TrackingPlatformInfo { platform: TrackedPlatform; live: boolean; note: string }

/** A filled-in new-campaign form from a pasted answer about the product (nothing is saved). */
export interface CampaignDraft {
  title: string;                  // max 120
  brief: string;                  // max 1500: what to make, the hook, what to avoid
  category: CampaignCategoryId;
  platforms?: CampaignPlatform[];
  referenceNotes?: string;
  suggestedRatePer1k?: number;    // only when the text gives a budget idea
  deadline?: string | null;       // YYYY-MM-DD, only when the text names a future date
  brand?: string;                 // brand or product name, when the text names it
  website?: string;               // https link, when the text has one
  source: 'ai' | 'keywords';
}

export type CoverStyle = 'photo' | 'illustration' | '3d' | 'minimal' | 'bold';

// ---------- brand analytics (left-nav brand pages) ----------

export interface BrandCreatorStats {
  person: PersonLite;
  creditScore: number;
  archetype: string | null;       // personality type when known
  campaigns: number;
  videos: number;
  views: number;
}
export interface BrandCampaignStats {
  campaign: Campaign;
  status: CampaignStatus | 'ended'; // 'ended' once the deadline passed
  teams: number;
  creators: Array<{ person: PersonLite; creditScore: number; archetype: string | null; videos: number; views: number; completed: boolean }>;
  /** Creators' tracked videos for this campaign (live YouTube views), most viewed first. */
  videos: Array<Omit<TrackedVideo, never> & { creator: PersonLite }>;
  views: number; likes: number; comments: number;   // recorded results, else live tracked numbers
  engagementRate: number | null;  // (likes + comments) / views
  viewsSeries: { date: string; views: number }[];   // daily total, for a line chart
  budgetUsd: number | null;
  allocatedUsd: number;
  remainingUsd: number | null;
  estimatedSpendUsd: number;      // per-views: views x rate (capped at budget); fixed: promised to teams
  costPer1kViews: number | null;
}
export interface BrandAnalytics {
  advertiserId: string;
  totals: {
    campaigns: number; activeCampaigns: number; creators: number; videos: number;
    views: number; likes: number; comments: number; budgetUsd: number; estimatedSpendUsd: number;
  };
  viewsSeries: { date: string; views: number }[];
  campaigns: BrandCampaignStats[];
  creators: BrandCreatorStats[];  // everyone on any of the brand's campaigns, most views first
  topVideos: Array<TrackedVideo & { creator: PersonLite }>;
  /** Money numbers are estimates; no money moves. */
  final: boolean;
}

/** What kind of video it is (how creators filmed it). */
export type VideoKind = 'gameplay' | 'funny_moments' | 'reaction' | 'challenge' | 'tutorial' | 'review' | 'skit' | 'showcase' | 'story' | 'other';
/** What counts as an on-topic example for a campaign (written once per campaign). */
export interface MatchSpec {
  subject: string;                // what an on-topic video shows
  productType: string;            // e.g. "hide-and-seek video game"
  include: string[];
  exclude: string[];              // look-alikes that are NOT on-topic (real-life hide and seek, kids cartoons...)
  kinds: VideoKind[];
  source: 'ai' | 'keywords';
}
/** How well one video matches the campaign: 3 = the product itself, 2 = the same kind of product, 1 = theme only, 0 = unrelated. Only 2+ are shown. */
export interface VideoMatch { grade: 0 | 1 | 2 | 3; kind: VideoKind; product: boolean; by: 'ai' | 'keywords'; query: string; watched?: boolean; /** One line on what the video shows, from watching it. */ reason?: string }

// ---------- campaign-specific trends ----------

/** The YouTube searches made for one campaign (its format and genre) and the videos they found. */
export interface CampaignTrends {
  campaignId: string;
  queries: string[];              // 2-3 phrases, e.g. "hide and seek multiplayer game funny"
  source: 'ai' | 'keywords';      // Claude wrote them, or the keyword fallback
  /** not_run: never searched (shows what would be searched); skipped: no YouTube key; pending: running now. */
  status: 'not_run' | 'pending' | 'done' | 'skipped' | 'error';
  reason?: string;
  perQuery: { query: string; videoIds: string[] }[];
  videos: ViralVideo[];           // top 12 on-topic viral videos, best first
  /** What counts as on-topic for this campaign, and each shown video's match. */
  matchSpec?: MatchSpec;
  matches?: Record<string, VideoMatch>;
  /** How the search narrowed down: found by YouTube → English shorts → 100K+ views → on-topic. */
  funnel?: { found: number; english: number; viral: number; onTopic: number; /** Watched and confirmed (these are the ones shown). */ confirmed?: number };
  searchesUsed?: number;
  ranAt?: string;
  updatedAt?: string;
  /** How many of the campaign's trend videos each platform has (for the platform filter). */
  platformCounts?: { youtube: number; tiktok: number };
  /** Set when the response was filtered with ?platform=. */
  platform?: 'youtube' | 'tiktok';
  /** The TikTok search for the same phrases (US and CA). */
  tiktok?: { status: 'ok' | 'skipped' | 'error'; found: number; costUsd: number; ranAt?: string; reason?: string };
}

// ---------- viral video analysis (why it went viral) ----------

export type EditTemplateId = 'ranking' | 'versus' | 'expectation' | 'pov' | 'challenge' | 'reaction' | 'compilation' | 'story' | 'tutorial' | 'before_after' | 'one_take' | 'other';
/** One editing template and how the analysed videos that use it performed. */
export interface EditTemplateStats {
  id: EditTemplateId;
  label: string;                  // e.g. "This vs that (normal vs pro, $1 vs $1M)"
  videos: number;
  /** How much to trust the numbers: low = 1 video, medium = 2, high = 3 or more. */
  confidence?: 'low' | 'medium' | 'high';
  totalViews: number;
  avgViews: number;
  medianViews: number;
  avgViewsPerDay: number;         // how fast they took off
  /** What these videos have in common (most frequent values). */
  style: { layout?: string; captions?: string; sound?: string; avgCutsPerMinute?: number; zooms?: number; loops?: number };
  patterns: string[];             // their own short names, e.g. "Normal players vs the pro"
  notes: string[];                // what about the edit makes them work
  examples: { videoId: string; title: string; url: string; views: number }[];
}

/** Our AI's reading of one public video (Gemini watches and listens from the YouTube link; nothing is downloaded). */
export interface VideoAnalysis {
  videoId: string;                // ViralVideo id, e.g. "youtube:abc123def45"
  url: string;
  summary: string;
  language?: string;
  durationSeconds?: number;
  /** The first 10 seconds: what was said, how, what was on screen, and why it stops the scroll. */
  hook: {
    firstWords: string;           // verbatim 0:00-0:10 ('' when nobody speaks)
    delivery: { tone: string; pace: string; energy: string; notes?: string };
    onScreen: string;
    /** The exact words of the text overlay in the first 10 seconds, when there is one. */
    onScreenText?: string;
    technique: string;            // e.g. "question", "mid-action start", "POV"
    whyItHooks: string;
  };
  speakerCount: number;           // distinct voices across the whole video
  speakers: Array<{ id: string; label: string; voice: string; speakingSharePct?: number; lines: { start: string; text: string }[] }>;
  moments: Array<{ start: string; end?: string; type: string; description: string; whyItWorks: string }>;  // MM:SS
  structure: { beats: { start: string; label: string }[]; pacing: string; cutsPerMinuteEstimate?: number };
  viralityTriggers: Array<{ trigger: string; evidence: string; at?: string }>;
  scriptTakeaways: string[];      // what a campaign video could reuse
  /** How it is edited (analyses made after 2026-12-06 have it). */
  editing?: {
    template: EditTemplateId;     // the closest common template
    templateLabel: string;        // this exact pattern, e.g. "Normal players vs the pro"
    layout: string; captions: string; sound: string;
    cutsPerMinute?: number; zoomsOrPunchIns?: boolean; textOnScreen?: string; loops?: boolean;
    editingNotes: string;
    /** How fast the talking is: none, slow, normal, fast, sped up (in the edit), slowed (in the edit), mixed. */
    voiceSpeed?: 'none' | 'slow' | 'normal' | 'fast' | 'sped up' | 'slowed' | 'mixed';
    wordsPerMinute?: number;
    /** Parts where the picture speed was changed in the edit. Empty = normal speed throughout. */
    speedEffects?: Array<{ start: string; kind: 'slow motion' | 'fast forward' | 'speed ramp' | 'freeze frame'; note: string }>;
  };
  analyzedAt: string;
  model: string;
  source: 'gemini';
}
/** Tips for a campaign, distilled from the analyses of its trending videos. */
export interface CampaignViralTips {
  campaignId: string;
  analysed: number;               // videos analysed so far
  pending: number;                // top videos not analysed yet
  hooks: Array<{ technique: string; example: string; delivery: string; videoId: string }>;
  triggers: Array<{ trigger: string; count: number; examples: string[] }>;
  takeaways: string[];
  analyses: VideoAnalysis[];
  /** Editing templates of the analysed videos, best performing first ("this template got these views"). */
  templates?: EditTemplateStats[];
  status: 'ready' | 'partial' | 'none' | 'not_set_up';
}

// ---------- campaign video ideas ----------

export interface CampaignIdea {
  id: string;
  title: string;
  hook: string;                   // first line or first shot
  beats: string[];                // 4-6 steps; team ideas name the teammates
  why: string;                    // why it should spread
  format?: string;                // e.g. "A vs B", "POV skit"
  basedOn?: { videoId: string; title: string; url: string }[];  // trending videos it borrows from
}
export interface CampaignIdeas {
  campaignId: string;
  mode: 'solo' | 'team';
  ideas: CampaignIdea[];
  source: 'ai' | 'template';
  picked?: string;                // chosen idea id
}

// ---------- campaign virality playbook (one call for the tabbed campaign page) ----------

export interface PlaybookVideo {
  video: ViralVideo;
  match: VideoMatch | null;       // how well it fits the campaign (only grade 2+ are listed)
  viewsPerDay: number;
  /** Views divided by the channel's subscribers (e.g. 42 = 42 times its subscriber count): how far it outgrew the channel. */
  timesSubscribers?: number;
  analysis: VideoAnalysis | null; // present once the video has been watched
}
/** One hook style and the videos that open with it. */
export interface HookGroup {
  technique: string;              // e.g. "Question", "Mid-action start"
  count: number;
  avgViews: number;
  examples: Array<{ videoId: string; title: string; url: string; views: number; firstWords: string; delivery: string; onScreen: string; onScreenText?: string; why: string }>;
}
export interface CampaignPlaybook {
  campaignId: string;
  /** not_run: never searched; searching: in progress; ready: videos found; empty: searched, nothing matched. */
  status: 'not_run' | 'searching' | 'ready' | 'empty' | 'skipped';
  reason?: string;
  search: { queries: string[]; matchSpec?: MatchSpec; funnel?: { found: number; english: number; viral: number; onTopic: number; /** Watched and confirmed. */ confirmed?: number; /** The top ones shown on the page (at most 24). */ shown?: number }; ranAt?: string; minViews: number };
  videos: PlaybookVideo[];        // on-topic, English, 100K+ views; the product's own videos first, then views per day
  /** Counts by kind of video (gameplay, reaction, funny moments...) for filter chips. */
  kinds: Array<{ kind: VideoKind; count: number; avgViews: number }>;
  hooks: HookGroup[];             // best performing first
  templates: EditTemplateStats[]; // best performing first
  triggers: Array<{ trigger: string; count: number; examples: string[] }>;
  takeaways: string[];
  /** What the analysed videos have in common, in plain sentences with numbers ("5 of 6 open with a question"). */
  common: string[];
  /** Speed trends across the analysed videos (only those analysed with speed detection, `of`). */
  speed?: {
    of: number;
    voice: Array<{ kind: string; count: number; avgViews: number }>;
    avgWordsPerMinute: number | null;
    effects: Array<{ kind: string; videos: number; avgViews: number; examples: Array<{ videoId: string; title: string; at: string; note: string }> }>;
    normalSpeed: number;          // videos with no speed effect at all
  };
  stats: { videos: number; analysed: number; medianViews: number; totalViews: number; medianLengthSec: number | null; avgCutsPerMinute: number | null; avgVoices: number | null; /** e.g. 4 of 12 analysed videos have someone talking. */ talking?: { count: number; of: number } };
}

// ---------- creator niche detection (connected accounts) ----------
export type CreatorPlatform = 'tiktok' | 'youtube' | 'instagram';
export interface CreatorPost {
  id: string;                     // "<platform>:<platform_id>"
  platform: CreatorPlatform;
  url?: string;
  title?: string;
  caption?: string;
  hashtags: string[];             // lowercase, no '#'
  coverUrl?: string;
  publishedAt?: string;
  views?: number; likes?: number; comments?: number; shares?: number;
}
export type ContentFormat = 'skit' | 'tutorial' | 'vlog' | 'review' | 'talking_head' | 'montage' | 'challenge' | 'interview' | 'other';
export type ContentTone = 'funny' | 'informative' | 'inspiring' | 'calm' | 'dramatic' | 'edgy' | 'wholesome';
export interface PostTag {
  postId: string;
  niche: CampaignCategoryId;      // fixed list: CAMPAIGN_CATEGORIES ids
  subNiche: string;               // short free text, e.g. "student life skits"
  format: ContentFormat;
  tone: ContentTone;
  confidence: number;             // 0..1
}
export interface NicheShare {
  niche: CampaignCategoryId;
  label: string;
  subNiche?: string;              // most common sub-niche within this niche
  share: number;                  // 0..1, performance-weighted
  examples: CreatorPost[];        // up to 3, best-performing first
}
export interface NicheProfile {
  personId: PersonId;
  platforms: CreatorPlatform[];
  main: NicheShare;
  secondary: NicheShare[];        // other niches over 15%
  formats: { format: ContentFormat; share: number }[];
  tones: { tone: ContentTone; share: number }[];
  postsAnalyzed: number;
  /** "Comedy → student life skits (72%), Toronto lifestyle (18%)" */
  summary: string;
  source: 'ai' | 'keywords';
  corrected: boolean;             // the user adjusted it
  updatedAt: string;
}
export interface CreatorConnections {
  /** False when the server has no NANGO_SECRET_KEY: connect buttons should explain, and paste/upload still works. */
  available: boolean;
  platforms: { platform: CreatorPlatform; connected: boolean; reason?: string }[];
}
export interface NicheCorrection {
  /** Fix one post's tag... */
  postId?: string;
  niche?: CampaignCategoryId;
  subNiche?: string;
  /** ...or set the main niche outright. */
  main?: { niche: CampaignCategoryId; subNiche?: string };
}

// ---------- growth campaigns (creator-to-creator collabs, no brand) ----------
export type GrowthMeet = 'online' | 'in_person' | 'either';
export interface GrowthCampaignRequest {
  viewer: PersonId;
  token?: string;                 // member delete token (seed personas may omit it in the demo)
  /** Defaults to the viewer's detected main niche, else their strongest field. */
  category?: CampaignCategoryId;
  goal?: string;                  // "grow on TikTok", max 200 chars
  platforms?: CampaignPlatform[];
  partnerLimit?: number;          // default 6, max 12
  /** 'new' = only people one friend away (not ones you already know). Default 'any'. */
  reach?: 'any' | 'new';
  /** How people will work together: online, in person, or either (default). */
  meet?: GrowthMeet;
  /** Where it happens, e.g. "Toronto". Defaults to the owner's own city. Max 80 chars. */
  location?: string;
  /** The plan in the owner's words: what you will make and how often. Max 600 chars. */
  plan?: string;
  timeframeWeeks?: 2 | 4 | 8 | 12;
  /** Follower goal for the campaign, e.g. 10000. Shapes the ideas' ambition; not a promise. */
  followerGoal?: number;
}
export interface CollabIdea {
  id: string;
  title: string;
  hook: string;                   // the first line / first 2 seconds
  format: ContentFormat;
  roles: { you: string; partner: string };
  whyItWorks: string;             // grounded in the trending videos and both creators' niches
  platform?: CampaignPlatform;
  inspirationVideoIds: string[];  // viral tracker videos it is modelled on (may be sample data)
}
export interface GrowthMatch {
  partner: PersonLite;
  /** Saved match preferences this partner meets. */
  prefHits?: string[];
  hop: number | null;             // 1 = you already know them
  mutual?: PersonLite;            // the friend who can introduce you, when hop is 2
  path?: PathResult;
  score: number;                  // 0..1
  reasons: string[];              // plain words, max 3
  sharedNiches: CampaignCategoryId[];
  /** Instagram followers seen in the data for the partner and the viewer (see the 'followed' lens note). */
  followersSeen?: { partner: number; you: number };
  /** Why the two audiences help each other, e.g. "Similar audience size, different but related niches". */
  audienceFit: string;
  /** Personality fit when both have a profile (Big Five, research-weighted). */
  personalityFit?: PersonalityFit;
  ideas: CollabIdea[];            // 2-3 per partner
  introDraft: string;             // message to the partner, or to the mutual friend when hop is 2
}
export interface GrowthCampaign {
  id: string;
  createdAt: string;
  owner: PersonLite;
  category: CampaignCategoryId;
  goal?: string;
  reach?: 'any' | 'new';
  /** Absent means 'either'. */
  meet?: GrowthMeet;
  location?: string;
  plan?: string;
  timeframeWeeks?: number;
  followerGoal?: number;
  platforms: CampaignPlatform[];
  matches: GrowthMatch[];
  source: 'ai' | 'template';
}

/** Filters for the personal growth campaigns list. All optional; they combine (every chosen filter must hold). */
export interface GrowthDiscoverFilter { category?: CampaignCategoryId; platform?: CampaignPlatform; near?: boolean; open?: boolean; school?: boolean; company?: boolean; q?: string; /** 'online' or 'in_person': campaigns set to that or to 'either'. */ meet?: 'online' | 'in_person' }
/** A growth campaign as shown to everyone on Discover (unpaid: people team up to grow each other). No private matches. */
export interface GrowthSummary {
  id: string; createdAt: string; owner: PersonLite; category: CampaignCategoryId; platforms: CampaignPlatform[];
  goal?: string; followerGoal?: number;
  /** People who have joined its group (the owner first once they form one). */
  members: PersonLite[];
  openSpots: number;              // of 4
  meet: GrowthMeet;
  plan?: string;
  /** The campaign's location (set by the owner, else the owner's city), and whether it is the viewer's city or metro area. */
  city?: string; nearYou: boolean;
  /** Schools and companies the viewer shares with the owner. */
  shared: string[];
  mine: boolean; joined: boolean; invited: boolean;
  /** The viewer asked to join and is waiting for the owner's answer. */
  requested: boolean;
}

// ---------- advertisers and teams ----------
export type AccountRole = 'creator' | 'advertiser';
export interface Advertiser {
  id: string;                     // "adv:<random>"
  name: string;
  website?: string;
  createdAt: string;
  isSeed?: boolean;
  hasProfile: boolean;            // the business learner has run
}
export interface NewAdvertiser { name: string; website?: string }
export interface AdvertiserSession { advertiserId: string; token: string; name: string }
export const ADVERTISER_KEY = 'weft.advertiser';

export interface LearnRequest {
  description: string;            // what the business does, max 2000 chars
  website?: string;
  audience?: string;
  productType?: string;           // "mobile game", "skincare", "budgeting app"
  links?: string[];               // max 5
}
export interface BusinessProfile {
  advertiserId: string;
  name: string;
  category: CampaignCategoryId;
  subNiche: string;
  audience: string;
  valueProp: string;
  keywords: string[];
  alternatives: string[];         // competitors / alternatives named by the brand or found in sources
  researchNotes: string[];
  sources: { title: string; url: string }[];
  source: 'ai' | 'keywords';
  researched: boolean;            // false when web research did not run (no key)
  editedFields?: string[];        // fields the brand changed by hand (kept on re-learn)
  updatedAt: string;
}
export type FeatureEffort = 'small' | 'medium' | 'large';
export interface ViralFeature {
  id: string;
  title: string;                  // "Shareable result card"
  what: string;
  whyItSpreads: string;           // grounded in trending videos in the niche
  campaignHook: string;           // the content angle it enables
  effort: FeatureEffort;
  exampleVideoIds: string[];      // viral tracker ids (may be sample data)
}
export interface NewAdvertiserCampaign {
  /** Brand or product this campaign is for (2-80 chars); default: the account name. */
  brand?: string;
  website?: string;
  title: string;
  brief: string;
  category: CampaignCategoryId;
  platforms: CampaignPlatform[];
  budget: number;                 // fixed total USD, recorded only: no money moves
  payoutModel: PayoutModel;
  ratePer1k?: number;             // with 'per_1k_views'
  fixedPerCreator?: number;       // with 'fixed_per_creator'
  teamSize?: number | 'auto';
  deadline?: string;
  minCreditScore?: number;
  referenceNotes?: string;
  referenceUrl?: string;
  /** From api.uploadCampaignCover; omit to get an automatic AI cover. */
  coverUrl?: string;
  coverSource?: 'upload' | 'ai';
  /** Per-platform rate, min and max (enabled platforms only). 0 < rate <= 1000; 0 <= min <= max <= budget. */
  platformRates?: PlatformRate[];
}
export interface AdvertiserCampaignSummary {
  campaign: Campaign;
  committedUsd: number;           // budget recorded
  allocatedUsd: number;           // promised to joined creators/teams
  remainingUsd: number;
  creatorsJoined: number;
  teams: CampaignTeam[];
}
export interface AdvertiserDashboard {
  advertiser: Advertiser;
  profile: BusinessProfile | null;
  campaigns: AdvertiserCampaignSummary[];
  credit: CreditScore;
}

export interface TeamSplit { person: PersonLite; sharePct: number; amountUsd: number }
export interface CampaignTeam {
  campaignId: string;
  size: number;
  members: (PersonLite & {
    creditScore?: number; joined: boolean; firstCampaign: boolean;
    /** Their part ON CAMERA in this team (from personality), e.g. { id: 'skeptic', label: 'The skeptic', why: '...' }. Absent when solo. */
    videoRole?: VideoRole;
  })[];
  split: TeamSplit[];             // even split of the team's payout
  firstTimerBonus: { person: PersonLite; amountUsd: number }[];
  bonusTerms: { amountUsd: number; final: boolean };
  reason: string;                 // why these people
  trendReason?: string;           // why this team size, when 'auto'
  payoutNote: string;             // e.g. "$400 for the team, $133.33 each" or "$2.00 per 1,000 views, split 3 ways"
  /** Solo (just the viewer) or a matched team: saved once joined, else what this view shows. */
  mode: 'solo' | 'team';
}

// ---------- campaign groups (invite up to 3 people; a group is the campaign team once people accept) ----------
/** A credit score (300-850) as a reliability level from 0 to 1000. */
export function reliabilityLevel(creditScore: number): number {
  return Math.max(0, Math.min(1000, Math.round(((creditScore - 300) / 550) * 1000)));
}
/** The colour for a reliability level: red at 0, through amber, to green at 1000. */
export function reliabilityColor(level: number): string {
  const hue = Math.round((Math.max(0, Math.min(1000, level)) / 1000) * 130);
  return `hsl(${hue} 80% 50%)`;
}
export interface GroupMember {
  person: PersonLite;
  /** Reliability level, 0 (red) to 1000 (green), from the credit score. Colour it with reliabilityColor(). */
  level: number;
  creditScore: number;
  status: 'leader' | 'joined' | 'invited';
  invitedAt?: string;
  videoRole?: VideoRole;
  /** Personality fit with the viewer, 0-100, and one line on why. */
  fit?: { score: number; reason: string };
  /** Invited people only: the group's compatibility score if they join. */
  compatibilityIfAdded?: number;
}
export interface GroupCompatibility {
  score: number;                  // 0-100
  label: 'Great fit' | 'Good fit' | 'Mixed' | 'Early';   // Early = only the leader so far
  parts: Array<{ key: 'personality' | 'roles' | 'niche' | 'reach' | 'credit'; label: string; score: number; note: string }>;
  summary: string;                // one plain sentence
}
export interface GroupInvite { groupId: string; from: PersonLite; campaignId: string; invitedAt: string }
/** What the question asked for, as understood by Claude (or by keywords when AI is off). */
export interface WebSearchParsed { roles: string[]; companies: string[]; schools: string[]; places: string[]; niches: CampaignCategoryId[]; onPlatform?: boolean }
export interface WebSearchPerson {
  person: PersonLite; onPlatform: boolean;
  score: number;                  // 0..1
  why: string;                    // only facts from the web: role, company, school, city, niche
  hop: number | null;             // social distance; null when no friend links you
  via?: PersonLite;               // the first friend on the way
  prefHits?: string[];
}
export interface WebSearchResult {
  query: string; parsed: WebSearchParsed; people: WebSearchPerson[];
  /** The same people as a web: the viewer, each person and the friends on the way. */
  graph: GraphData;
  source: 'ai' | 'keywords';
  /** True when nobody met every part of the question, so people who meet some of it are shown. */
  partial: boolean;
}
// ---------- your monster (saved to the account) ----------
export type MonsterHorns = 'classic' | 'antenna' | 'bunny' | 'none';
export type MonsterEyes = 'round' | 'sleepy' | 'star';
export type MonsterPattern = 'spots' | 'stripes' | 'none';
export type MonsterSlot = 'hat' | 'face' | 'neck';
export type MonsterAccessoryId = 'cap' | 'beanie' | 'headphones' | 'party' | 'crown' | 'glasses' | 'shades' | 'monocle' | 'bowtie' | 'scarf' | 'medal';
export interface MonsterLook { color: string; horns: MonsterHorns; eyes: MonsterEyes; pattern: MonsterPattern; wear: Partial<Record<MonsterSlot, MonsterAccessoryId>> }
/** Accessories and the level each unlocks at (the server checks these on save). */
export const MONSTER_ACCESSORIES: { id: MonsterAccessoryId; slot: MonsterSlot; label: string; level: number }[] = [
  { id: 'cap', slot: 'hat', label: 'Cap', level: 1 },
  { id: 'beanie', slot: 'hat', label: 'Beanie', level: 1 },
  { id: 'glasses', slot: 'face', label: 'Glasses', level: 1 },
  { id: 'bowtie', slot: 'neck', label: 'Bow tie', level: 1 },
  { id: 'headphones', slot: 'hat', label: 'Headphones', level: 2 },
  { id: 'scarf', slot: 'neck', label: 'Scarf', level: 2 },
  { id: 'shades', slot: 'face', label: 'Shades', level: 3 },
  { id: 'party', slot: 'hat', label: 'Party hat', level: 3 },
  { id: 'monocle', slot: 'face', label: 'Monocle', level: 4 },
  { id: 'medal', slot: 'neck', label: 'Medal', level: 4 },
  { id: 'crown', slot: 'hat', label: 'Crown', level: 5 },
];
/** Monster levels by credit score. */
export const MONSTER_LEVELS = [{ level: 1, from: 0 }, { level: 2, from: 600 }, { level: 3, from: 660 }, { level: 4, from: 720 }, { level: 5, from: 780 }] as const;

export interface GroupJoinRequest { id: string; person: PersonLite; at: string; note?: string; level?: number; fit?: { score: number; reason: string } }
export interface CampaignGroup {
  campaignId: string;
  groupId: string | null;         // null: the viewer has no group for this campaign yet
  leaderId: PersonId | null;
  maxSize: number;                // 4: the leader plus 3
  members: GroupMember[];         // leader first, then joined, then invited
  invitesForMe: GroupInvite[];    // invites waiting for the viewer on this campaign
  /** People asking to join (growth campaigns). Shown to the leader only; empty for everyone else. */
  requests: GroupJoinRequest[];
  /** The viewer's own request, while it waits for the leader's answer. */
  myRequest?: { id: string; at: string };
  /** Older names for the same data: joinRequests = requests (leader only), myRequestAt = myRequest.at. */
  joinRequests?: GroupJoinRequest[];
  myRequestAt?: string;
  /** Over the leader and joined members (pending invites excluded). Absent when there is no group. */
  compatibility?: GroupCompatibility;
}
/** Who a member would rather be matched with. strict: only show people who match at least one turned-on preference; otherwise matches are boosted. */
export interface MatchPrefs {
  near?: boolean;
  sameSchool?: boolean; schools?: string[];       // empty = all of the member's own schools
  sameCompany?: boolean; companies?: string[];    // current and past; empty = all of their own
  niches?: CampaignCategoryId[];
  strict?: boolean;
}
export interface MatchPrefsOptions { schools: string[]; companies: string[]; city?: string }
export interface MatchPrefsResult { prefs: MatchPrefs; options: MatchPrefsOptions }

export interface GroupSuggestion { person: PersonLite; score: number; reason: string; /** Saved match preferences this person meets, e.g. ["Near you"]. */ prefHits?: string[]; /** Reliability level 0-1000, as on GroupMember. */ level?: number; videoRole?: VideoRole; creditScore?: number; /** "Direct contact" | "Through Maya" */ reach?: string }

export type VideoRoleId = 'host' | 'hype' | 'skeptic' | 'reactor' | 'storyteller' | 'wildcard';
export interface VideoRole { id: VideoRoleId; label: string; why: string }

export type CreditBand = 'New' | 'Building' | 'Good' | 'Great' | 'Excellent';
export interface CreditFactor {
  key: 'campaigns' | 'performance' | 'reliability' | 'ratings' | 'network' | 'tenure' | 'payments' | 'vouches' | 'feedback';
  label: string;
  effect: number;                 // points this factor adds (+) or takes away (-) from the 600 start
  detail: string;                 // plain words, e.g. "3 campaigns completed"
}
export interface CreditScore {
  subject: string;                // PersonId or advertiser id
  kind: 'creator' | 'advertiser';
  score: number;                  // 300..850
  band: CreditBand;
  factors: CreditFactor[];
  history: { at: string; score: number }[];
  updatedAt: string;
}
export interface CampaignOutcome {
  id: string;
  campaignId: string;
  creator: PersonId;
  completed: boolean;
  onTime?: boolean;
  views?: number; likes?: number; comments?: number;
  recordedAt: string;
}
export interface Rating {
  id: string;
  campaignId: string;
  from: string;                   // PersonId or advertiser id
  to: string;
  stars: 1 | 2 | 3 | 4 | 5;
  note?: string;                  // max 280
  tags?: RatingTag[];
  createdAt: string;
  /** Only in the reply to api.rate: credit points the rater just earned for leaving this review (0 once capped). */
  feedbackBonus?: number;
}
export const RATING_TAGS = ['on_time', 'great_on_camera', 'good_ideas', 'easy_to_work_with', 'hard_to_reach', 'missed_deadline'] as const;
export type RatingTag = (typeof RATING_TAGS)[number];
/** Reviews a member received. Anonymous: never who wrote them. Notes are held back until there are 2 or more reviews. */
export interface MyFeedback {
  count: number;
  avgStars: number | null;
  notes: Array<{ stars: 1 | 2 | 3 | 4 | 5; note: string; campaignTitle: string; at: string }>;   // at = day only (YYYY-MM-DD), random order
  hidden: number;                 // notes held back until there are 2+ reviews
  tags: Array<{ tag: RatingTag; count: number }>;
}

export interface StoredIdentity { uploaderId: PersonId; deleteToken: string; name?: string }

// ---------- accounts and onboarding (docs/plan/accounts-and-supabase.md) ----------

export type AccountRoleChoice = 'creator' | 'advertiser';

/** Answers kept while onboarding; every field optional, the UI decides the steps. */
export interface OnboardingData {
  step?: string;                  // where the person left off, e.g. 'profile', 'upload', 'niche', 'company', 'learn', 'campaign'
  name?: string;                  // max 80
  city?: string;                  // max 80
  handles?: { instagram?: string; tiktok?: string; youtube?: string; linkedin?: string }; // each max 80
  niche?: string;                 // a CAMPAIGN_CATEGORIES id or free text, max 80
  goals?: string[];               // max 10 × 80
  company?: { name?: string; website?: string; size?: string; description?: string }; // name/website/size max 120, description max 2000
  businessBrief?: string;         // brand: pasted brief, max 12,000
  [key: string]: unknown;         // other answers (whole object max 48 KB)
}

export interface Account {
  userId: string;
  email: string | null;
  name: string | null;
  role: AccountRoleChoice | null;  // null until chosen at /onboarding
  onboarded: boolean;
  onboarding: OnboardingData;
  /** Creator: the linked uploader and its token (store as `weft.me` StoredIdentity). */
  member: StoredIdentity | null;
  /** Brand: the linked brand account (store as `weft.advertiser` AdvertiserSession). */
  advertiser: AdvertiserSession | null;
  /** Channels proven with read-only sign-in (YouTube today). */
  connections?: { youtube?: ConnectedChannel };
  /** Where the UI should send this person next. */
  next: '/onboarding' | '/onboarding/creator' | '/onboarding/brand' | '/home' | '/explore' | '/brand/dashboard';
}

export const IDENTITY_KEY = 'weft.me';

/** Thrown by every `api.*` call on a non-2xx reply; `status` is the HTTP status (e.g. 404). */
export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); this.name = 'ApiError'; }
}

/** Sends a brand token in a header so it stays out of URLs and logs. */
function tokenHeader(token?: string): RequestInit | undefined {
  return token ? { headers: { 'x-weft-token': token } } : undefined;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError((body as { error?: string }).error || `Request failed (${res.status})`, res.status);
  return body as T;
}

function qs(params: Record<string, string | number | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export const api = {
  /** Everything for the campaign's virality tabs in one call: videos, hooks, templates, common patterns. */
  campaignPlaybook: (campaignId: string) => request<CampaignPlaybook>(`/api/campaigns/${encodeURIComponent(campaignId)}/playbook`),
  /** Which editing templates win in a niche (all analysed videos), best first. */
  viralTemplates: (niche?: string) => request<{ niche: string | null; analysed: number; templates: EditTemplateStats[] }>(`/api/viral/templates${qs({ niche })}`),
  // campaign video ideas (reads stored trends only; no YouTube quota)
  campaignIdeas: (campaignId: string, viewer: PersonId, mode: 'solo' | 'team', refresh = false) =>
    request<CampaignIdeas>(`/api/campaigns/${encodeURIComponent(campaignId)}/ideas` + qs({ viewer, mode, refresh: refresh ? 1 : undefined })),
  pickCampaignIdea: (campaignId: string, body: { viewer: PersonId; token?: string; mode: 'solo' | 'team'; ideaId: string }) =>
    request<CampaignIdeas>(`/api/campaigns/${encodeURIComponent(campaignId)}/ideas/pick`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  /** Brand: turn a pasted answer about the product (<= 12,000 chars) into the new-campaign form. Saves nothing. */
  draftCampaign: (advertiserId: string, token: string, body: { text: string }) =>
    request<CampaignDraft>(`/api/advertisers/${encodeURIComponent(advertiserId)}/campaigns/draft`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-weft-token': token }, body: JSON.stringify(body) }),
  // viral video analysis
  /** tooLong + message ("We don't know that right now…") for videos over 5 minutes, which are not analysed for now. */
  videoAnalysis: (videoId: string) => request<{ analysis: VideoAnalysis | null; configured: boolean; tooLong?: boolean; message?: string }>(`/api/viral/videos/${encodeURIComponent(videoId)}/analysis`),
  /** Runs the analysis (about 20-60 s, cached after). 503 when not set up. */
  analyzeVideo: (videoId: string) => request<VideoAnalysis>(`/api/viral/videos/${encodeURIComponent(videoId)}/analysis`, { method: 'POST' }),
  campaignViralTips: (campaignId: string) => request<CampaignViralTips>(`/api/campaigns/${encodeURIComponent(campaignId)}/viral-tips`),
  // campaign-specific trends
  /** platform: only that platform's best videos (videos stays the best 12 across both without it). */
  campaignTrends: (campaignId: string, platform?: 'youtube' | 'tiktok') => request<CampaignTrends>(`/api/campaigns/${encodeURIComponent(campaignId)}/trends${platform ? `?platform=${platform}` : ''}`),
  /** Brand: re-run the campaign's searches (at most once a day; uses 2-3 of the daily YouTube searches). */
  refreshCampaignTrends: (campaignId: string, advertiserId: string, token: string) =>
    request<CampaignTrends>(`/api/campaigns/${encodeURIComponent(campaignId)}/trends`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-weft-token': token }, body: JSON.stringify({ advertiserId }) }),
  // campaign cover images (multipart upload or AI generation; returns a URL to put in coverUrl)
  /** Upload a JPG/PNG/WebP (max 5 MB). Prove who you are: a brand (advertiserId + token) or a member (viewer + token). */
  uploadCampaignCover: (file: File | Blob, who: { advertiserId?: string; viewer?: PersonId; token?: string }) => {
    const form = new FormData();
    form.append('file', file);
    if (who.advertiserId) form.append('advertiserId', who.advertiserId);
    if (who.viewer) form.append('viewer', who.viewer);
    return request<{ url: string; source: 'upload' }>('/api/covers', { method: 'POST', body: form, ...(who.token ? { headers: { 'x-weft-token': who.token } } : {}) });
  },
  /** 503 when no image key is set on the server (say "AI images aren't set up yet"). Takes ~10-30 s. */
  generateCampaignCover: (body: { title: string; brief?: string; category?: string; brand?: string; style?: CoverStyle; advertiserId?: string; viewer?: PersonId; token?: string }) =>
    request<{ url: string; source: 'ai'; prompt: string }>('/api/covers/generate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  coverStatus: () => request<{ upload: boolean; ai: boolean; styles: CoverStyle[] }>('/api/covers'),
  /** Brand: set or clear (null) a campaign's cover after it exists. */
  setCampaignCover: (advertiserId: string, token: string, campaignId: string, cover: { coverUrl: string | null; coverSource?: 'upload' | 'ai' }) =>
    request<Campaign>(`/api/advertisers/${encodeURIComponent(advertiserId)}/campaigns/${encodeURIComponent(campaignId)}`, { method: 'PATCH', headers: { 'content-type': 'application/json', 'x-weft-token': token }, body: JSON.stringify(cover) }),
  // brand pages (token in a header)
  brandAnalytics: (advertiserId: string, token?: string) =>
    request<BrandAnalytics>(`/api/advertisers/${encodeURIComponent(advertiserId)}/analytics`, token ? { headers: { 'x-weft-token': token } } : undefined),
  updateBrand: (advertiserId: string, token: string, body: { name?: string; website?: string | null }) =>
    request<Advertiser>(`/api/advertisers/${encodeURIComponent(advertiserId)}`, { method: 'PATCH', headers: { 'content-type': 'application/json', 'x-weft-token': token }, body: JSON.stringify(body) }),
  deleteBrand: (advertiserId: string, token: string) =>
    request<{ deleted: boolean }>(`/api/advertisers/${encodeURIComponent(advertiserId)}`, { method: 'DELETE', headers: { 'x-weft-token': token } }),
  // view tracking (member token in a header for GET)
  trackedVideos: (viewer: PersonId, token?: string) =>
    request<{ videos: TrackedVideo[]; platforms: TrackingPlatformInfo[] }>(`/api/tracking${qs({ viewer })}`, token ? { headers: { 'x-weft-token': token } } : undefined),
  trackVideo: (body: { viewer: PersonId; token?: string; url: string; campaignId?: string }) =>
    request<TrackedVideo>('/api/tracking', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  untrackVideo: (body: { viewer: PersonId; token?: string; id: string }) =>
    request<{ removed: boolean }>('/api/tracking', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  refreshTracked: (body: { viewer: PersonId; token?: string }) =>
    request<{ refreshed: number; videos: TrackedVideo[] }>('/api/tracking/refresh', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  /** Signed-in account: start "Connect YouTube" by navigating the browser to this URL (not fetch). */
  connectYoutubeUrl: (next = '/home') => `/api/connect/youtube/start${qs({ next })}`,
  disconnectYoutube: () => request<Account>('/api/connect/youtube', { method: 'DELETE' }),
  // creator home dashboard (token in a header)
  dashboard: (viewer: PersonId, token?: string) =>
    request<CreatorDashboard>(`/api/dashboard${qs({ viewer })}`, token ? { headers: { 'x-weft-token': token } } : undefined),
  // personality
  personalityTest: () => request<PersonalityTest>('/api/personality/test'),
  personality: (person: PersonId) => request<{ profile: PersonalityProfile | null }>(`/api/personality${qs({ person })}`),
  personalityFit: (a: PersonId, b: PersonId) => request<{ fit: PersonalityFit | null }>(`/api/personality${qs({ person: a, with: b })}`),
  savePersonality: (body: SavePersonality) =>
    request<PersonalityProfile>('/api/personality', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  // intro requests and vouches
  intros: (viewer: PersonId, token?: string) =>
    request<IntroInbox>(`/api/intros${qs({ viewer })}`, token ? { headers: { 'x-weft-token': token } } : undefined),
  requestIntro: (body: NewIntroRequest) =>
    request<IntroRequest>('/api/intros', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  respondIntro: (id: string, body: IntroResponse) =>
    request<IntroRequest>(`/api/intros/${encodeURIComponent(id)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  vouches: (person: PersonId) => request<{ about: Vouch[]; given: Vouch[] }>(`/api/vouches${qs({ person })}`),
  vouch: (body: { viewer: PersonId; token?: string; about: PersonId; note?: string }) =>
    request<Vouch>('/api/vouches', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  unvouch: (body: { viewer: PersonId; token?: string; about: PersonId }) =>
    request<{ removed: boolean }>('/api/vouches', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  // accounts (signed-in user; 401 when signed out)
  account: () => request<Account>('/api/account'),
  setAccountRole: (role: AccountRoleChoice) =>
    request<Account>('/api/account/role', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ role }) }),
  saveOnboarding: (body: { data?: OnboardingData; done?: boolean }) =>
    request<Account>('/api/account/onboarding', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  linkMember: (identity: StoredIdentity) =>
    request<Account>('/api/account/member', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ personId: identity.uploaderId, token: identity.deleteToken }) }),
  /** Starts onboarding over: clears role and answers, unlinks upload and brand (nothing deleted). Clear weft.me / weft.advertiser too. */
  resetAccount: () => request<Account>('/api/account/reset', { method: 'POST' }),
  createAccountBrand: (body: { name: string; website?: string }) =>
    request<Account>('/api/account/advertiser', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  /** `replaceToken`: your current delete token (weft.me / account.member) when re-uploading; required to replace an existing upload (409 otherwise). */
  upload: (payload: ParsedUpload, replaceToken?: string) =>
    request<UploadResult>('/api/upload', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(replaceToken ? { 'x-weft-token': replaceToken } : {}) },
      body: JSON.stringify(payload),
    }),
  uploaders: () => request<UploaderSummary[]>('/api/uploaders'),
  graph: (viewer: PersonId | undefined, f: Partial<FilterState> = {}) =>
    request<GraphData>(
      '/api/graph' +
        qs({
          viewer, web: f.web, maxHops: f.maxHops, focus: f.focusId,
          fields: f.fields?.join(','), hub: f.hubId, search: f.search, budget: f.nodeBudget,
          lens: f.lens, lensLimit: f.lensLimit,
        }),
    ),
  expand: (viewer: PersonId, node: string, web: WebId, offset = 0, limit = 200) =>
    request<GraphData>('/api/expand' + qs({ viewer, node, web, offset, limit })),
  person: (viewer: PersonId, target: PersonId, web: WebId = 'all') =>
    request<PersonDetail>('/api/person' + qs({ viewer, target, web })),
  people: (viewer: PersonId, q: PeopleQuery = {}) =>
    request<PeopleResult>(
      '/api/people' +
        qs({ viewer, search: q.search, fields: q.fields?.join(','), hub: q.hubId, limit: q.limit, offset: q.offset }),
    ),
  niches: (viewer: PersonId) => request<NicheCloseness[]>('/api/niches' + qs({ viewer })),
  outreach: (viewer: PersonId, limit = 12) =>
    request<OutreachTarget[]>('/api/outreach' + qs({ viewer, limit })),
  companies: (viewer: PersonId, search?: string, limit = 12) =>
    request<CompanySummary[]>('/api/companies' + qs({ viewer, search, limit })),
  company: (viewer: PersonId, hub: HubId) =>
    request<CompanyReach>('/api/company' + qs({ viewer, hub })),
  gaps: (viewer: PersonId) => request<GapAnalysis>('/api/gaps' + qs({ viewer })),
  aiStatus: () => request<AiStatus>('/api/ai'),
  draft: (body: DraftRequest) =>
    request<DraftResult>('/api/draft', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  coach: (body: CoachRequest) =>
    request<CoachResult>('/api/coach', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  campaigns: (viewer: PersonId) => request<CampaignListItem[]>('/api/campaigns' + qs({ viewer })),
  campaign: (id: string, viewer: PersonId) =>
    request<CampaignDetail>(`/api/campaigns/${encodeURIComponent(id)}` + qs({ viewer })),
  createCampaign: (body: NewCampaign) =>
    request<Campaign>('/api/campaigns', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  campaignCollabs: (viewer: PersonId, category: CampaignCategoryId, limit = 6) =>
    request<CategoryCollab[]>('/api/campaigns/collabs' + qs({ viewer, category, limit })),
  campaignScript: (id: string, viewer: PersonId, partner: PersonId) =>
    request<CampaignScript>(`/api/campaigns/${encodeURIComponent(id)}/script`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ viewer, partner }),
    }),
  matches: (viewer: PersonId, q: MatchQuery = {}) =>
    request<PersonMatch[]>('/api/matches' + qs({ viewer, kind: q.kind, reachable: q.reachableOnly ? 1 : undefined, limit: q.limit, mode: q.mode })),
  // circle, want to meet, review requests
  circle: (viewer: PersonId, token?: string) => request<{ people: CircleEntry[] }>('/api/circle' + qs({ viewer }), tokenHeader(token)),
  /** Ask in plain words ("designers at Shopify in Toronto"): people in your web who fit, members or not, plus a web of them. */
  webSearch: (viewer: PersonId, body: { q: string; token?: string; limit?: number }) =>
    request<WebSearchResult>('/api/web-search', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ viewer, ...body }) }),
  /** The members you fit best (personality, niche, shared things, reach, your saved preferences). */
  closestMatches: (viewer: PersonId, limit = 12) => request<PersonMatch[]>('/api/matches' + qs({ viewer, limit, members: 1 })),
  /** Anyone's saved monster (public); null when they never saved one. */
  monster: (person: PersonId) => request<{ look: MonsterLook | null }>('/api/monster' + qs({ person })),
  saveMonster: (body: { viewer: PersonId; token?: string; look: MonsterLook }) => request<{ look: MonsterLook }>('/api/monster', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  matchPrefs: (viewer: PersonId, token?: string) => request<MatchPrefsResult>('/api/match-prefs' + qs({ viewer }), tokenHeader(token)),
  saveMatchPrefs: (body: { viewer: PersonId; token?: string; prefs: MatchPrefs }) => request<MatchPrefsResult>('/api/match-prefs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  meetList: (viewer: PersonId, token?: string) => request<MeetList>('/api/circle/meet' + qs({ viewer }), tokenHeader(token)),
  /** Adds someone to your want-to-meet list and asks them. They become a friend only once they accept. */
  wantToMeet: (body: { viewer: PersonId; token?: string; target: PersonId; note?: string }) => request<MeetList>('/api/circle/meet', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  respondMeet: (body: { viewer: PersonId; token?: string; id: string; accept: boolean }) => request<MeetList>('/api/circle/meet/respond', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  removeMeet: (body: { viewer: PersonId; token?: string; target: PersonId }) => request<MeetList>('/api/circle/meet', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  /** Asks the mutual friend what they think of someone; they answer with api.vouch (with a note). */
  requestReview: (body: { viewer: PersonId; token?: string; introducer: PersonId; about: PersonId }) => request<ReviewRequest>('/api/vouches/requests', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  reviewRequests: (viewer: PersonId, token?: string) => request<{ incoming: ReviewRequest[] }>('/api/vouches/requests' + qs({ viewer }), tokenHeader(token)),
  /** Streams the network agent's answer. Resolves after the 'done' or 'error' event; rejects only on network/abort. */
  agentStream: (body: AgentRequest, onEvent: (e: AgentEvent) => void, signal?: AbortSignal) => agentStream(body, onEvent, signal),
  viralFeed: (q: ViralFeedQuery = {}) =>
    request<ViralFeed>('/api/viral' + qs({
      platform: q.platform, niche: q.niche, country: q.country, window: q.window,
      shorts: q.shortsOnly ? 1 : undefined, viral: q.viralOnly ? 1 : undefined, sort: q.sort, limit: q.limit, offset: q.offset,
    })),
  viralVideo: (id: string) => request<ViralVideoDetail>(`/api/viral/videos/${encodeURIComponent(id)}`),
  viralNiches: () => request<(ViralNiche & { top: ViralVideo[] })[]>('/api/viral/niches'),
  viralStatus: () => request<ViralStatus>('/api/viral/status'),
  lenses: (viewer: PersonId) => request<LensInfo[]>('/api/lenses' + qs({ viewer })),
  roadmap: (body: RoadmapRequest) =>
    request<Roadmap>('/api/roadmap', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  rewardTerms: () => request<RewardTerms>('/api/invites/terms'),
  createInvite: (body: NewInvite) =>
    request<Invite>('/api/invites', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  invite: (code: string) => request<PublicInvite>(`/api/invites/${encodeURIComponent(code)}`),
  /** Where the viewer stands with inviting `target` (member already, not invited, waiting, joined, expired). */
  inviteStatus: (inviter: PersonId, token: string, target: PersonId) =>
    request<InviteTargetStatus>('/api/invites/status' + qs({ inviter, target }), tokenHeader(token)),
  /** Records that the inviter sent the link (call when a send button is pressed). Returns the updated invite. */
  markInviteSent: (code: string, body: { inviter: PersonId; inviterToken: string; via: InviteChannel }) =>
    request<Invite>(`/api/invites/${encodeURIComponent(code)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  rewards: (uploader: PersonId, token: string) => request<RewardsSummary>('/api/rewards' + qs({ uploader }), tokenHeader(token)),
  creatorConnections: (uploader: PersonId, token: string) =>
    request<CreatorConnections>('/api/creator/connections' + qs({ uploader, token })),
  /** Starts the official login popup flow (Nango). Returns the session token the Nango frontend SDK needs. */
  creatorConnectSession: (uploader: PersonId, token: string, platform: CreatorPlatform) =>
    request<{ connectSessionToken: string }>('/api/creator/connect-session', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ uploader, token, platform }),
    }),
  /** Reads posts from connected accounts (or uses `posts` pasted/uploaded by the user), tags them and saves the profile. */
  analyzeNiche: (uploader: PersonId, token: string, opts: { platforms?: CreatorPlatform[]; posts?: CreatorPost[]; bio?: string } = {}) =>
    request<NicheProfile>('/api/creator/analyze', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ uploader, token, ...opts }),
    }),
  nicheProfile: (person: PersonId) => request<NicheProfile | null>('/api/creator/niche' + qs({ person })),
  correctNiche: (uploader: PersonId, token: string, correction: NicheCorrection) =>
    request<NicheProfile>('/api/creator/niche/correct', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ uploader, token, correction }),
    }),
  createGrowthCampaign: (body: GrowthCampaignRequest) =>
    request<GrowthCampaign>('/api/growth', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  growthCampaigns: (viewer: PersonId) => request<GrowthCampaign[]>('/api/growth' + qs({ viewer })),
  /** Everyone's growth campaigns for the Discover tab, newest first. */
  discoverGrowth: (viewer?: PersonId, filter: GrowthDiscoverFilter = {}) => request<GrowthSummary[]>('/api/growth/discover' + qs({
    viewer, category: filter.category, platform: filter.platform, q: filter.q, meet: filter.meet,
    near: filter.near ? 1 : undefined, open: filter.open ? 1 : undefined, school: filter.school ? 1 : undefined, company: filter.company ? 1 : undefined,
  })),
  growthCampaign: (id: string) => request<GrowthCampaign>(`/api/growth/${encodeURIComponent(id)}`),
  /** New ideas for one partner in a growth campaign (replaces that partner's ideas). */
  growthIdeas: (id: string, viewer: PersonId, partner: PersonId, token?: string) =>
    request<GrowthMatch>(`/api/growth/${encodeURIComponent(id)}/ideas`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ viewer, partner, token }),
    }),
  // advertisers
  createAdvertiser: (body: NewAdvertiser) =>
    request<AdvertiserSession & { advertiser: Advertiser }>('/api/advertisers', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  advertisers: () => request<Advertiser[]>('/api/advertisers'),
  advertiserDashboard: (id: string, token?: string) =>
    request<AdvertiserDashboard>(`/api/advertisers/${encodeURIComponent(id)}`, tokenHeader(token)),
  learnBusiness: (id: string, token: string | undefined, body: LearnRequest) =>
    request<BusinessProfile>(`/api/advertisers/${encodeURIComponent(id)}/learn`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, token }) }),
  updateBusinessProfile: (id: string, token: string | undefined, patch: Partial<Pick<BusinessProfile, 'category' | 'subNiche' | 'audience' | 'valueProp' | 'keywords' | 'alternatives'>>) =>
    request<BusinessProfile>(`/api/advertisers/${encodeURIComponent(id)}/learn`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...patch, token }) }),
  /** 409 until the business learner has run. */
  viralFeatures: (id: string, token?: string, regenerate = false) =>
    request<ViralFeature[]>(`/api/advertisers/${encodeURIComponent(id)}/viral-features` + qs({ regenerate: regenerate ? 1 : undefined }), tokenHeader(token)),
  createAdvertiserCampaign: (id: string, token: string | undefined, body: NewAdvertiserCampaign) =>
    request<{ campaign: Campaign; viralFeatures: ViralFeature[] }>(`/api/advertisers/${encodeURIComponent(id)}/campaigns`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, token }) }),
  // teams
  /** `mode` previews a solo plan or a matched team before joining; once joined, the saved mode comes back. */
  campaignTeam: (campaignId: string, viewer: PersonId, mode?: 'solo' | 'team') =>
    request<CampaignTeam>(`/api/campaigns/${encodeURIComponent(campaignId)}/team` + qs({ viewer, mode })),
  /** `mode`: 'solo' = just you; 'team' = matched teammates (at least 2). Omit for the campaign's own team size. */
  joinCampaignTeam: (campaignId: string, viewer: PersonId, token?: string, mode?: 'solo' | 'team') =>
    request<CampaignTeam>(`/api/campaigns/${encodeURIComponent(campaignId)}/team/join`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ viewer, ...(token ? { token } : {}), ...(mode ? { mode } : {}) }) }),
  // groups
  campaignGroup: (campaignId: string, viewer: PersonId) =>
    request<CampaignGroup>(`/api/campaigns/${encodeURIComponent(campaignId)}/group` + qs({ viewer })),
  /** Forms the group with the viewer as leader when there is none. 409 when full, already in a group, or inviting yourself. */
  inviteToGroup: (campaignId: string, body: { viewer: PersonId; token?: string; invitee: PersonId }) =>
    request<CampaignGroup>(`/api/campaigns/${encodeURIComponent(campaignId)}/group/invite`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  respondToGroup: (campaignId: string, body: { viewer: PersonId; token?: string; groupId: string; accept: boolean }) =>
    request<CampaignGroup>(`/api/campaigns/${encodeURIComponent(campaignId)}/group/respond`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  /** One call for all four actions (same as requestToJoin / answerJoinRequest / cancelJoinRequest). */
  groupRequest: (campaignId: string, body: { viewer: PersonId; token?: string; action: 'ask' | 'cancel' | 'accept' | 'decline'; personId?: PersonId; requestId?: string; note?: string }) =>
    request<CampaignGroup>(`/api/campaigns/${encodeURIComponent(campaignId)}/group/request`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  /** Growth campaigns: ask to join the group (the owner's, formed on the first ask). The leader answers. */
  requestToJoin: (campaignId: string, body: { viewer: PersonId; token?: string; note?: string }) =>
    request<CampaignGroup>(`/api/campaigns/${encodeURIComponent(campaignId)}/group/request`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, action: 'ask' }) }),
  /** The leader accepts (they join at once) or declines a request. */
  answerJoinRequest: (campaignId: string, body: { viewer: PersonId; token?: string; requestId: string; accept: boolean }) =>
    request<CampaignGroup>(`/api/campaigns/${encodeURIComponent(campaignId)}/group/request`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ viewer: body.viewer, token: body.token, requestId: body.requestId, action: body.accept ? 'accept' : 'decline' }) }),
  cancelJoinRequest: (campaignId: string, body: { viewer: PersonId; token?: string; requestId?: string }) =>
    request<CampaignGroup>(`/api/campaigns/${encodeURIComponent(campaignId)}/group/request`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, action: 'cancel' }) }),
  /** The leader cancels an invite or removes a member; a member leaves (personId = themselves). */
  removeFromGroup: (campaignId: string, body: { viewer: PersonId; token?: string; personId: PersonId }) =>
    request<CampaignGroup>(`/api/campaigns/${encodeURIComponent(campaignId)}/group/remove`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  /** "Find match": best people to invite, by personality fit, on-camera parts and reach. */
  groupSuggestions: (campaignId: string, viewer: PersonId, limit = 6) =>
    request<{ suggestions: GroupSuggestion[] }>(`/api/campaigns/${encodeURIComponent(campaignId)}/group/suggest` + qs({ viewer, limit })),
  // credit
  credit: (subject: string) => request<CreditScore>('/api/credit' + qs({ subject })),
  completeCampaign: (campaignId: string, advertiserId: string, token: string | undefined, outcome: Omit<CampaignOutcome, 'id' | 'campaignId' | 'recordedAt'>) =>
    request<CampaignOutcome>(`/api/campaigns/${encodeURIComponent(campaignId)}/complete`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ advertiserId, token, ...outcome }) }),
  /** Reviews you received, without names. */
  myFeedback: (viewer: PersonId, token?: string) => request<MyFeedback>('/api/credit/feedback' + qs({ viewer }), tokenHeader(token)),
  /** Optional and anonymous to the person rated. The reply carries `feedbackBonus`: credit the rater earned for it. */
  rate: (campaignId: string, body: { from: string; token?: string; to: string; stars: 1 | 2 | 3 | 4 | 5; note?: string; tags?: RatingTag[] }) =>
    request<Rating>(`/api/campaigns/${encodeURIComponent(campaignId)}/rate`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  /** True only for the site owner's account (checked with their token): they alone may "view the web as" others. */
  canSwitchViewer: (uploader: PersonId, token: string) =>
    request<{ canSwitchViewer: boolean }>('/api/me' + qs({ uploader }), { headers: { 'x-weft-token': token } }),
  deleteMe: (uploader: PersonId, token: string) =>
    request<{ ok: boolean }>('/api/me' + qs({ uploader }), { method: 'DELETE', headers: { 'x-weft-token': token } }),
};

export function readIdentity(): StoredIdentity | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(IDENTITY_KEY);
    return raw ? (JSON.parse(raw) as StoredIdentity) : null;
  } catch {
    return null;
  }
}
export function writeIdentity(id: StoredIdentity | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (id) window.localStorage.setItem(IDENTITY_KEY, JSON.stringify(id));
    else window.localStorage.removeItem(IDENTITY_KEY);
  } catch {
    /* storage unavailable */
  }
}

/** POSTs to /api/agent and parses the text/event-stream reply ("data: <json>\n\n" per event). */
async function agentStream(body: AgentRequest, onEvent: (e: AgentEvent) => void, signal?: AbortSignal): Promise<void> {
  const res = await fetch('/api/agent', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'text/event-stream' },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    const err = await res.json().catch(() => ({}));
    onEvent({ type: 'error', message: (err as { error?: string }).error || `Request failed (${res.status})` });
    return;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finished = false;
  const flush = (chunk: string) => {
    const data = chunk.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trimStart()).join('\n');
    if (!data) return;
    try {
      const event = JSON.parse(data) as AgentEvent;
      if (event.type === 'done' || event.type === 'error') finished = true;
      onEvent(event);
    } catch {
      /* ignore a malformed event */
    }
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let cut: number;
    while ((cut = buffer.indexOf('\n\n')) >= 0) {
      flush(buffer.slice(0, cut));
      buffer = buffer.slice(cut + 2);
    }
  }
  buffer += decoder.decode();
  if (buffer.trim()) flush(buffer);
  if (!finished) onEvent({ type: 'error', message: 'The answer was cut off. Please try again.' });
}
