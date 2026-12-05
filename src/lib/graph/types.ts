// Internal shapes of the in-memory web index. Nothing here crosses the HTTP boundary.
import type { Confidence, Edge, Hub, HubId, Membership, Person, PersonId, StepVia, TieCategory, WebId } from '../types';

export interface Adj { to: PersonId; edge: Edge }
export interface HubLink { hub: Hub; current: boolean }
export interface HubMember { personId: PersonId; current: boolean }

/**
 * Webs the traversal understands. Two are internal:
 *  - "social": LinkedIn + Instagram in both directions (used for niche closeness).
 *  - "intro":  social + company + school hubs (used for introducer paths, so nobody is
 *              suggested as an introducer merely for sharing a broad field).
 */
export type TraverseWeb = WebId | 'social' | 'intro';

/** One person-to-person hop, always in the real direction of travel. */
export interface Step {
  from: PersonId;
  to: PersonId;
  via: StepVia;
  strength: number;
  since?: string;
  /** Set for attribute hops (person -> hub -> person). */
  hub?: Hub;
  /** Attribute hops only: both people are current members of the hub. */
  bothCurrent?: boolean;
  /** How much real interaction data backs this step (attribute hops are always low). */
  confidence?: Confidence;
  /** Social hops only. */
  tie?: TieCategory;
}

export interface HopMap {
  /** Hop distance from the viewer (viewer = 0), up to MAX_HOPS. Absent = unreachable. */
  dist: Map<PersonId, number>;
  /** The step that first reached each person (a BFS tree). */
  parent: Map<PersonId, Step>;
}

export interface SearchState { cost: number; step: Step | null }
export interface SearchResult {
  origin: PersonId;
  reverse: boolean;
  /** layers[h] = best cost reaching each person in exactly h hops (dominated states pruned). */
  layers: Map<PersonId, SearchState>[];
}

export interface GraphIndex {
  version: number;
  /** Clock used for age-based strengths (ms since epoch). */
  builtAt: number;
  people: Map<PersonId, Person>;
  /** Every known identity key (and stored uploader id) -> canonical person id. */
  alias: Map<string, PersonId>;
  hubs: Map<HubId, Hub>;
  edges: Map<string, Edge>;
  memberships: Membership[];
  liAdj: Map<PersonId, Adj[]>;
  /** igOut[x] = people x follows. */
  igOut: Map<PersonId, Adj[]>;
  /** igIn[x] = people who follow x. */
  igIn: Map<PersonId, Adj[]>;
  personHubs: Map<PersonId, HubLink[]>;
  hubMembers: Map<HubId, HubMember[]>;
  /** Canonical ids of uploaders, in upload order. */
  uploaderIds: PersonId[];
  /** Companies with a single known person. They are not hubs (a hub of one connects nobody) but company search still finds them. */
  soloCompanies: Map<HubId, { label: string; personId: PersonId; current: boolean }>;
  /** Per viewer+web caches. The index is immutable, so these never go stale. */
  cache: { hops: Map<string, HopMap>; searches: Map<string, SearchResult>; profiles: Map<PersonId, unknown> };
}
