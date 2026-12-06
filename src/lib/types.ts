// Shared contract for the whole app. Source: docs/plan/graph-model.md section 1.
// Do not change shapes here without updating docs/plan/build-contract.md.

export type Platform = 'linkedin' | 'instagram';
/** "li:<slug>" or "ig:<username>", always lowercase. */
export type IdentityKey = `li:${string}` | `ig:${string}`;
/** Canonical person id = one of the person's IdentityKeys (li preferred). */
export type PersonId = string;
/** "hub:<kind>:<slug>", e.g. "hub:company:shopify". */
export type HubId = string;

export type FieldId =
  | 'software' | 'data_ai' | 'product' | 'design' | 'marketing' | 'sales'
  | 'finance' | 'founder_exec' | 'creator_media' | 'health'
  | 'education_research' | 'ops_people';
export type Seniority = 'student' | 'ic' | 'manager' | 'director' | 'exec' | 'founder';

export type HubKind = 'company' | 'school' | 'degree' | 'field' | 'interest' | 'follows';  // follows: an account both people follow
export type SocialLayer = 'li' | 'ig';
/** The webs the viewer can switch between. */
export type WebId =
  | 'direct'      // LinkedIn connections (undirected)
  | 'following'   // Instagram, traverse follower -> followee
  | 'followers'   // Instagram, traverse followee -> follower
  | 'school' | 'degree' | 'company' | 'field' | 'interest'  // attribute webs
  | 'follows'     // Instagram accounts two uploaders both follow (shared taste, not a way in)
  | 'all';        // social + attribute combined

export interface Person {
  id: PersonId;
  keys: IdentityKey[];          // every identity merged into this person
  name: string;                 // IG-only people: the username
  isUploader: boolean;
  profileUrl?: string;
  company?: string;             // display string, current
  position?: string;
  headline?: string;            // uploaders only
  location?: string;            // uploaders only
  fields: FieldId[];            // inferred, max 2
  seniority?: Seniority;
  seenBy: PersonId[];           // uploaders whose data mentions this person
  /** A school guessed from the company on their LinkedIn row (not from their own education): never state it as fact. */
  schoolInferred?: string;
}

export interface Hub { id: HubId; kind: HubKind; label: string; size: number }

export interface Membership {
  personId: PersonId;
  hubId: HubId;
  current: boolean;
  source: 'self' | 'contact_row' | 'inferred'; // own profile | Connections.csv row | taxonomy
}

export interface Edge {
  id: string;                   // "li|<a>|<b>" (a<b) or "ig|<from>><to>"
  layer: SocialLayer;
  source: PersonId;             // ig: the follower
  target: PersonId;             // ig: the followee
  directed: boolean;            // li false, ig true
  mutual: boolean;              // ig: reverse edge also exists; li: always true
  since?: string;               // ISO date (li connected-on, ig follow timestamp)
  strength: number;             // 0..1, computed at index build
  attestedBy: PersonId[];       // uploaders whose data contains this edge
  signals?: LiSignals;          // merged from the uploads that attest this edge
  confidence?: Confidence;      // how much real interaction data backs the strength
  tie?: TieCategory;
}

// ---------- parser output (browser -> POST /api/upload) ----------
/** Interaction counts computed in the browser. Never message text. */
export interface LiSignals {
  messagesSent?: number;
  messagesReceived?: number;
  lastMessageAt?: string;          // ISO date
  endorsementsReceived?: number;   // they endorsed the uploader
  endorsementsGiven?: number;      // the uploader endorsed them
  recommendationReceived?: boolean;
  recommendationGiven?: boolean;
  invitedBy?: 'me' | 'them';
}
export type Confidence = 'high' | 'medium' | 'low';
export type TieCategory = 'strong' | 'moderate' | 'weak' | 'dormant';
/** A direct contact's role in the viewer's web. */
export type NetworkRole = 'bridge' | 'anchor' | 'explorer' | 'dormant';

export interface LiConnectionRow {
  slug: string; firstName: string; lastName: string;
  company?: string; position?: string; connectedOn?: string; // ISO date
  signals?: LiSignals;
}
export interface LiPositionRow { company: string; title: string; start?: string; end?: string }
export interface LiEducationRow { school: string; degree?: string; fieldOfStudy?: string; start?: string; end?: string }
export interface IgRef { username: string; at?: string }      // ISO date
/** Instagram interaction counts with one account, computed in the browser. Never message text. */
export interface IgSignals {
  dmSent?: number;               // messages the uploader sent in 1:1 threads with them
  dmReceived?: number;           // messages they sent the uploader
  lastDmAt?: string;             // ISO date
  likesGiven?: number;           // the uploader liked their posts
  commentsGiven?: number;        // the uploader commented on their posts
  storyLikes?: number;           // the uploader liked their stories
}

export interface ParsedUpload {
  version: 1;
  /** Invite code from a /join/<code> link; credits the person who invited this uploader. */
  inviteCode?: string;
  uploader: {
    name: string;
    linkedin?: string;          // own slug; typed by the user, see section 2
    instagram?: string;         // own username
    headline?: string; location?: string;
  };
  consent: { acceptedAt: string; shareContactsInWeb: true };
  linkedin?: {
    connections: LiConnectionRow[];
    positions: LiPositionRow[];
    education: LiEducationRow[];
    skills: string[];
  };
  instagram?: {
    followers: IgRef[]; following: IgRef[];
    /** Keyed by lowercase username. Only accounts with at least one signal. */
    signals?: Record<string, IgSignals>;
    /** The uploader's own interest topics as Instagram inferred them (ads "your topics"). */
    topics?: string[];
  };
  niches?: string[];            // self-picked interest tags
  stats: { rowsSeen: number; rowsDropped: number };
}
export interface Upload {       // as stored
  uploaderId: PersonId; uploadedAt: string; deleteToken: string; data: ParsedUpload;
}

// ---------- server -> client ----------
export interface GraphNode {
  id: string;                   // PersonId | HubId | "cluster:<ownerId>:<web>"
  kind: 'person' | 'hub' | 'cluster';
  label: string;
  hop: number | null;           // distance from viewer in the active web (0 = viewer)
  val: number;                  // render size
  isUploader?: boolean;
  company?: string; position?: string; fields?: FieldId[];
  /** People only: the school guessed from their company ("school inferred from their job"). */
  schoolInferred?: string;
  hubKind?: HubKind; size?: number;          // hubs
  ownerId?: PersonId; hiddenCount?: number;  // clusters: "+4,212 more"
  role?: NetworkRole;           // viewer's direct contacts only
  tie?: TieCategory;            // viewer's direct contacts only
  confidence?: Confidence;      // viewer's direct contacts only
}
export interface GraphLink {
  source: string; target: string;
  layer: SocialLayer | 'attr';
  directed: boolean; mutual: boolean;
  strength: number; since?: string;
  confidence?: Confidence;
}
export interface GraphData {
  viewerId: PersonId; web: WebId; version: number;
  nodes: GraphNode[]; links: GraphLink[];
  stats: { totalPeople: number; reachable: { 1: number; 2: number; 3: number }; truncated: boolean };
  /** Present when a lens was applied: the ranked people, best first. */
  lens?: { id: LensId; label: string; ranked: LensRank[] };
}

export type StepVia = 'li' | 'ig_mutual' | 'ig_follows' | 'ig_followed_by' | 'attr';
export interface PathStep {
  from: PersonId; to: PersonId; via: StepVia;
  hub?: Hub; since?: string; strength: number;
  label: string;                // "connected 2023", "same company: Shopify"
  confidence?: Confidence;
  tie?: TieCategory;
}
export interface PathResult {
  found: boolean; web: WebId;
  hops: number;                 // person-to-person steps
  score: number;                // product of step strengths, 0..1
  people: Pick<Person, 'id' | 'name' | 'company' | 'position' | 'isUploader'>[];
  steps: PathStep[];
  explanation: string;
}
export interface HopSummary {
  personId: PersonId;
  perWeb: Partial<Record<WebId, number | null>>;  // null = unreachable within 4
  social: number | null;                          // min over direct/following/followers
  best: { web: WebId; hops: number } | null;
}
export interface IntroducerRank {
  introducer: PathResult['people'][number];
  score: number; reasons: string[]; path: PathResult;
}
export interface FilterState {
  web: WebId;
  maxHops: 1 | 2 | 3;
  fields?: FieldId[]; hubId?: HubId; search?: string;
  minStrength?: number; uploadersOnly?: boolean;
  focusId?: PersonId;           // always include this person and the path to them
  nodeBudget?: number;          // default 1500
  /** A ranked collection: show only its top people (plus the viewer and the links between them). */
  lens?: LensId;
  lensLimit?: number;           // default 50, max 200
}

/** Ranked collections that shrink the web to the people that matter for one question. */
export type LensId = 'compatible' | 'followed' | 'warmest' | 'bridges' | 'one_intro' | 'on_weft';
export interface LensRank {
  id: PersonId;
  rank: number;                 // 1 = best
  value: number;                // the metric, e.g. a 0..1 score or a follower count
  valueLabel: string;           // "92% compatible", "1,240 followers seen", "ask Priya"
}
