// Typed client for the HTTP API. Shared contract: see docs/plan/build-contract.md.
import type {
  Confidence, NetworkRole, TieCategory,
  FieldId, FilterState, GraphData, HopSummary, HubId, IntroducerRank, ParsedUpload,
  PathResult, Person, PersonId, WebId,
} from './types';

export interface UploadResult { uploaderId: PersonId; deleteToken: string; version: number }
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
  createdAt: string;
  createdBy?: PersonId;
  isSeed?: boolean;
}
export type NewCampaign = Omit<Campaign, 'id' | 'createdAt' | 'isSeed'>;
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
export interface SharedThing { kind: SharedKind; label: string }
export interface PersonMatch {
  person: PersonLite;
  score: number;                  // 0..1
  shared: SharedThing[];          // what you have in common, strongest first
  hop: number | null;             // social distance, null when not reachable socially
  path?: PathResult;              // warmest social path when one exists
  via?: PersonLite;               // best introducer when hop >= 2
  platforms: ('linkedin' | 'instagram')[];   // where this person appears in the data
  reason: string;                 // one plain sentence
}
export interface MatchQuery { kind?: SharedKind; reachableOnly?: boolean; limit?: number }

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

export interface StoredIdentity { uploaderId: PersonId; deleteToken: string; name?: string }

export const IDENTITY_KEY = 'weft.me';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error || `Request failed (${res.status})`);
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
  upload: (payload: ParsedUpload) =>
    request<UploadResult>('/api/upload', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  uploaders: () => request<UploaderSummary[]>('/api/uploaders'),
  graph: (viewer: PersonId | undefined, f: Partial<FilterState> = {}) =>
    request<GraphData>(
      '/api/graph' +
        qs({
          viewer, web: f.web, maxHops: f.maxHops, focus: f.focusId,
          fields: f.fields?.join(','), hub: f.hubId, search: f.search, budget: f.nodeBudget,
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
  campaignScript: (id: string, viewer: PersonId, partner: PersonId) =>
    request<CampaignScript>(`/api/campaigns/${encodeURIComponent(id)}/script`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ viewer, partner }),
    }),
  matches: (viewer: PersonId, q: MatchQuery = {}) =>
    request<PersonMatch[]>('/api/matches' + qs({ viewer, kind: q.kind, reachable: q.reachableOnly ? 1 : undefined, limit: q.limit })),
  /** Streams the network agent's answer. Resolves after the 'done' or 'error' event; rejects only on network/abort. */
  agentStream: (body: AgentRequest, onEvent: (e: AgentEvent) => void, signal?: AbortSignal) => agentStream(body, onEvent, signal),
  deleteMe: (uploader: PersonId, token: string) =>
    request<{ ok: boolean }>('/api/me' + qs({ uploader, token }), { method: 'DELETE' }),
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
