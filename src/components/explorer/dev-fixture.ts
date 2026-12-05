// Dev-only data source for /explore?fixture=1. Generates a plausible web (about 400 people over
// 3 hops, a few hubs and one cluster) and answers the same calls as `api` so the whole explorer can
// be exercised before the real API exists. Nothing here is used in normal operation.
import type {
  AiStatus, CoachRequest, CoachResult, CompanyReach, CompanySummary, DraftRequest, DraftResult, GapAnalysis,
  LensInfo, NicheCloseness, OutreachTarget, PeopleQuery, PeopleResult, PersonDetail, PersonLite, UploaderSummary,
} from '@/lib/api-client';
import type {
  Confidence, FieldId, FilterState, GraphData, GraphLink, GraphNode, HopSummary, Hub, HubId, HubKind, IntroducerRank,
  LensId, LensRank, NetworkRole, PathResult, PathStep, Person, PersonId, TieCategory, WebId,
} from '@/lib/types';
import { FIELD_LABELS } from './meta';

export interface ExplorerSource {
  uploaders(): Promise<UploaderSummary[]>;
  graph(viewer: PersonId | undefined, f?: Partial<FilterState>): Promise<GraphData>;
  expand(viewer: PersonId, node: string, web: WebId, offset?: number, limit?: number): Promise<GraphData>;
  person(viewer: PersonId, target: PersonId, web?: WebId): Promise<PersonDetail>;
  people(viewer: PersonId, q?: PeopleQuery): Promise<PeopleResult>;
  niches(viewer: PersonId): Promise<NicheCloseness[]>;
  outreach(viewer: PersonId, limit?: number): Promise<OutreachTarget[]>;
  companies(viewer: PersonId, search?: string, limit?: number): Promise<CompanySummary[]>;
  company(viewer: PersonId, hub: HubId): Promise<CompanyReach>;
  gaps(viewer: PersonId): Promise<GapAnalysis>;
  aiStatus(): Promise<AiStatus>;
  draft(body: DraftRequest): Promise<DraftResult>;
  coach(body: CoachRequest): Promise<CoachResult>;
  lenses(viewer: PersonId): Promise<LensInfo[]>;
}

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = ['Maya', 'Ali', 'Sara', 'Noah', 'Priya', 'Diego', 'Hana', 'Omar', 'Lena', 'Kofi', 'Yuki', 'Ines', 'Tariq', 'Zoe', 'Ravi', 'Amara', 'Jonas', 'Leila', 'Mateo', 'Nia', 'Felix', 'Anika', 'Sami', 'Clara', 'Dev', 'Mina', 'Theo', 'Farah', 'Luca', 'Imani'];
const LAST = ['Okafor', 'Raza', 'Khan', 'Lindqvist', 'Nair', 'Morales', 'Sato', 'Haddad', 'Fischer', 'Mensah', 'Tanaka', 'Silva', 'Aziz', 'Chen', 'Patel', 'Diallo', 'Berg', 'Rahimi', 'Costa', 'Williams', 'Novak', 'Shah', 'Yilmaz', 'Dubois', 'Mehta', 'Park', 'Brandt', 'Siddiqui', 'Romano', 'Abara'];
const COMPANIES = ['Shopify', 'Wealthsimple', 'Cohere', 'RBC', 'Ada', 'Figma', 'Stripe', 'Ubisoft', 'Thinkific', 'Clio'];
const SCHOOLS = ['University of Toronto', 'Waterloo', 'McGill', 'LUMS'];
const ROLES: [string, FieldId][] = [
  ['Software Engineer', 'software'], ['ML Engineer', 'data_ai'], ['Product Manager', 'product'],
  ['Product Designer', 'design'], ['Growth Marketer', 'marketing'], ['Account Executive', 'sales'],
  ['Financial Analyst', 'finance'], ['Founder', 'founder_exec'], ['Content Creator', 'creator_media'],
  ['Data Scientist', 'data_ai'], ['Recruiter', 'ops_people'], ['Researcher', 'education_research'],
];

interface FxPerson { person: Person; hop: number; companyHub?: string; schoolHub?: string; role?: NetworkRole; tie?: TieCategory; confidence?: Confidence }
interface FxEdge { a: string; b: string; layer: 'li' | 'ig'; mutual: boolean; strength: number; since: string }

interface World {
  viewerId: string;
  people: Map<string, FxPerson>;
  edges: FxEdge[];
  hubs: Map<string, Hub>;
  members: Map<string, string[]>; // hubId -> personIds
  hidden: Person[];               // behind the cluster
  clusterOwner: string;
}

let world: World | null = null;

function build(): World {
  const r = rng(20261205);
  const pick = <T,>(arr: T[]): T => arr[Math.floor(r() * arr.length)];
  const people = new Map<string, FxPerson>();
  const edges: FxEdge[] = [];
  const used = new Set<string>();

  const makePerson = (hop: number, forceName?: string, uploader = false): FxPerson => {
    let name = forceName ?? `${pick(FIRST)} ${pick(LAST)}`;
    while (used.has(name)) name = `${pick(FIRST)} ${pick(LAST)}`;
    used.add(name);
    const id = `li:${name.toLowerCase().replace(/[^a-z]+/g, '-')}`;
    const [position, field] = pick(ROLES);
    const company = pick(COMPANIES);
    const fx: FxPerson = {
      hop,
      person: {
        id, keys: [id as `li:${string}`], name, isUploader: uploader, company, position,
        headline: uploader ? `${position} at ${company}` : undefined,
        fields: [field], seenBy: [], profileUrl: `https://www.linkedin.com/in/${id.slice(3)}`,
      },
    };
    people.set(id, fx);
    return fx;
  };
  const link = (a: string, b: string, layer: 'li' | 'ig' = r() < 0.75 ? 'li' : 'ig') => {
    edges.push({
      a, b, layer, mutual: layer === 'li' || r() < 0.5, strength: 0.2 + r() * 0.8,
      since: `${2016 + Math.floor(r() * 10)}-0${1 + Math.floor(r() * 9)}-12`,
    });
  };

  const you = makePerson(0, 'Maya Okafor', true);
  const hop1: FxPerson[] = [];
  const hop2: FxPerson[] = [];
  const hop3: FxPerson[] = [];
  for (let i = 0; i < 58; i++) {
    const p = makePerson(1, i === 0 ? 'Ali Raza' : undefined, i < 3);
    hop1.push(p);
    link(you.person.id, p.person.id);
  }
  // A few 1st-degree people are bridges with many contacts; most have a handful.
  for (let i = 0; i < 150; i++) {
    const parent = r() < 0.6 ? hop1[Math.floor(r() * 9)] : pick(hop1);
    const p = makePerson(2, i === 0 ? 'Sara Khan' : undefined, i === 1);
    hop2.push(p);
    link(parent.person.id, p.person.id);
    if (r() < 0.22) link(pick(hop1).person.id, p.person.id);
  }
  for (let i = 0; i < 190; i++) {
    const parent = r() < 0.55 ? hop2[Math.floor(r() * 16)] : pick(hop2);
    const p = makePerson(3);
    hop3.push(p);
    link(parent.person.id, p.person.id);
    if (r() < 0.12) link(pick(hop2).person.id, p.person.id);
  }
  for (let i = 0; i < 40; i++) link(pick(hop1).person.id, pick(hop1).person.id);

  const hubs = new Map<string, Hub>();
  const members = new Map<string, string[]>();
  const addHub = (kind: HubKind, label: string, ids: string[]) => {
    const id = `hub:${kind}:${label.toLowerCase().replace(/[^a-z]+/g, '-')}`;
    hubs.set(id, { id, kind, label, size: ids.length });
    members.set(id, ids);
    return id;
  };
  const all = [...people.values()];
  for (const c of COMPANIES.slice(0, 3)) {
    const ids = all.filter((p) => p.person.company === c).map((p) => p.person.id);
    const hubId = addHub('company', c, ids);
    for (const id of ids) people.get(id)!.companyHub = hubId;
  }
  for (const s of SCHOOLS.slice(0, 2)) {
    const ids = all.filter(() => r() < 0.07).map((p) => p.person.id);
    if (!ids.includes(you.person.id)) ids.push(you.person.id);
    const hubId = addHub('school', s, ids);
    for (const id of ids) people.get(id)!.schoolHub = hubId;
  }
  addHub('field', 'Design', all.filter((p) => p.person.fields[0] === 'design').map((p) => p.person.id));

  const hidden: Person[] = [];
  for (let i = 0; i < 212; i++) {
    const p = makePerson(3);
    people.delete(p.person.id);
    hidden.push(p.person);
  }
  // Closeness signals for direct contacts. A few are left bare on purpose: every field is optional.
  hop1.forEach((p, i) => {
    if (i % 11 === 10) return;
    const x = r();
    p.role = i < 9 ? 'bridge' : x < 0.4 ? 'anchor' : x < 0.72 ? 'explorer' : 'dormant';
    p.tie = p.role === 'dormant' ? 'dormant' : p.role === 'anchor' ? (r() < 0.6 ? 'strong' : 'moderate') : r() < 0.4 ? 'moderate' : 'weak';
    p.confidence = p.tie === 'strong' ? 'high' : p.tie === 'moderate' ? (r() < 0.5 ? 'high' : 'medium') : r() < 0.3 ? 'medium' : 'low';
    if (i === 0) Object.assign(p, { role: 'bridge', tie: 'strong', confidence: 'high' });
  });
  return { viewerId: you.person.id, people, edges, hubs, members, hidden, clusterOwner: hop2[0].person.id };
}

function getWorld(): World {
  if (!world) world = build();
  return world;
}

function hubKindsFor(web: WebId): HubKind[] {
  if (web === 'school' || web === 'degree') return ['school', 'degree'];
  if (web === 'company') return ['company'];
  if (web === 'field' || web === 'interest') return ['field', 'interest'];
  if (web === 'all') return ['company', 'school', 'degree', 'field', 'interest'];
  return [];
}
function edgeIn(web: WebId, e: FxEdge): boolean {
  if (web === 'all') return true;
  if (web === 'direct') return e.layer === 'li';
  if (web === 'followers' || web === 'following') return e.layer === 'ig';
  return false;
}

interface Traversal {
  hop: Map<string, number>;
  parent: Map<string, { from: string; edge?: FxEdge; hub?: Hub }>;
}

/** BFS from the viewer in one web. Person -> hub -> person counts as one hop. */
function traverse(web: WebId): Traversal {
  const w = getWorld();
  const adj = new Map<string, { to: string; edge?: FxEdge; hub?: Hub }[]>();
  const push = (a: string, b: string, edge?: FxEdge, hub?: Hub) => {
    if (!adj.has(a)) adj.set(a, []);
    adj.get(a)!.push({ to: b, edge, hub });
  };
  for (const e of w.edges) {
    if (!edgeIn(web, e)) continue;
    push(e.a, e.b, e);
    push(e.b, e.a, e);
  }
  const kinds = hubKindsFor(web);
  const hubsOf = new Map<string, Hub[]>();
  for (const [hubId, ids] of w.members) {
    const hub = w.hubs.get(hubId)!;
    if (!kinds.includes(hub.kind)) continue;
    for (const id of ids) {
      if (!hubsOf.has(id)) hubsOf.set(id, []);
      hubsOf.get(id)!.push(hub);
    }
  }
  const hop = new Map<string, number>([[w.viewerId, 0]]);
  const parent: Traversal['parent'] = new Map();
  const usedHubs = new Set<string>();
  const queue = [w.viewerId];
  while (queue.length) {
    const cur = queue.shift()!;
    const h = hop.get(cur)!;
    for (const n of adj.get(cur) ?? []) {
      if (hop.has(n.to)) continue;
      hop.set(n.to, h + 1);
      parent.set(n.to, { from: cur, edge: n.edge });
      queue.push(n.to);
    }
    for (const hub of hubsOf.get(cur) ?? []) {
      if (usedHubs.has(hub.id)) continue;
      usedHubs.add(hub.id);
      for (const m of w.members.get(hub.id) ?? []) {
        if (hop.has(m)) continue;
        hop.set(m, h + 1);
        parent.set(m, { from: cur, hub });
        queue.push(m);
      }
    }
  }
  return { hop, parent };
}

function signalsOf(id: string): Pick<FxPerson, 'role' | 'tie' | 'confidence'> {
  const fx = getWorld().people.get(id);
  return fx ? { role: fx.role, tie: fx.tie, confidence: fx.confidence } : {};
}

function toNode(p: Person, hop: number | null, degree: number): GraphNode {
  return {
    id: p.id, kind: 'person', label: p.name, hop, val: Math.min(14, 1 + 1.5 * Math.sqrt(degree)),
    isUploader: p.isUploader, company: p.company, position: p.position, fields: p.fields,
    ...(hop === 1 ? signalsOf(p.id) : null),
  };
}

const LENS_META: Omit<LensInfo, 'count'>[] = [
  { id: 'compatible', label: 'Most compatible', description: 'People who share the most with you: school, company, field, topics.' },
  { id: 'followed', label: 'Most followed', description: 'Instagram accounts with the most followers we can see.', note: 'LinkedIn exports have no follower counts, so this only counts followers we can see in uploads.' },
  { id: 'warmest', label: 'Warmest ties', description: 'Your direct contacts, closest first.' },
  { id: 'bridges', label: 'Bridges', description: 'Contacts who open the most people you cannot reach otherwise.' },
  { id: 'one_intro', label: 'One intro away', description: 'Second-degree people with the strongest introducer.' },
  { id: 'on_weft', label: 'On Stan Campaigns', description: 'People who uploaded their own data.' },
];

/** Fixture rankings: plausible, deterministic, good enough to exercise the UI. */
function rankFor(lens: LensId): LensRank[] {
  const w = getWorld();
  const t = traverse('all');
  const people = [...w.people.values()].filter((p) => p.person.id !== w.viewerId);
  const hash = (id: string) => [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) / 4294967296;
  let scored: { id: string; value: number; label: string }[] = [];
  if (lens === 'compatible') {
    scored = people.map((p) => {
      const v = 0.35 + hash(p.person.id) * 0.6 - (p.hop - 1) * 0.05;
      return { id: p.person.id, value: v, label: `${Math.round(v * 100)}% compatible` };
    });
  } else if (lens === 'followed') {
    scored = people.filter((p) => w.edges.some((e) => e.layer === 'ig' && (e.a === p.person.id || e.b === p.person.id))).map((p) => {
      const v = Math.round(40 + hash(p.person.id) ** 3 * 4000);
      return { id: p.person.id, value: v, label: `${v.toLocaleString('en-US')} followers seen` };
    });
  } else if (lens === 'warmest') {
    const order: Record<string, number> = { strong: 3, moderate: 2, weak: 1, dormant: 0 };
    scored = people.filter((p) => p.hop === 1).map((p) => ({ id: p.person.id, value: (order[p.tie ?? 'weak'] ?? 0) + hash(p.person.id), label: `${TIE_WORD[p.tie ?? 'weak']}${p.confidence === 'high' ? ' · messaged both ways' : ''}` }));
  } else if (lens === 'bridges') {
    const opens = new Map<string, number>();
    for (const [, par] of t.parent) opens.set(par.from, (opens.get(par.from) ?? 0) + 1);
    scored = people.filter((p) => p.hop === 1 && (opens.get(p.person.id) ?? 0) > 0).map((p) => ({ id: p.person.id, value: opens.get(p.person.id)!, label: `Opens ${opens.get(p.person.id)} new people` }));
  } else if (lens === 'one_intro') {
    scored = people.filter((p) => t.hop.get(p.person.id) === 2).map((p) => {
      const via = w.people.get(t.parent.get(p.person.id)?.from ?? '')?.person.name.split(' ')[0] ?? 'a friend';
      return { id: p.person.id, value: hash(p.person.id), label: `Ask ${via}` };
    });
  } else {
    scored = people.filter((p) => p.person.isUploader).map((p) => ({ id: p.person.id, value: 1, label: 'On Stan Campaigns' }));
  }
  return scored.sort((a, b) => b.value - a.value).map((s, i) => ({ id: s.id, rank: i + 1, value: s.value, valueLabel: s.label }));
}
const TIE_WORD: Record<TieCategory, string> = { strong: 'Strong', moderate: 'Moderate', weak: 'Weak', dormant: 'Dormant' };

function graphFor(f: Partial<FilterState>): GraphData {
  const w = getWorld();
  const web = f.web ?? 'all';
  const maxHops = f.maxHops ?? 2;
  const { hop } = traverse(web);
  const keep = new Set<string>();
  let ranked: LensRank[] | null = null;
  if (f.lens) {
    const limit = Math.min(200, f.lensLimit ?? 50);
    ranked = rankFor(f.lens)
      .filter((r) => hop.has(r.id) && (!f.fields?.length || w.people.get(r.id)!.person.fields.some((x) => f.fields!.includes(x))))
      .slice(0, limit)
      .map((r, i) => ({ ...r, rank: i + 1 }));
    keep.add(w.viewerId);
    const t = traverse(web);
    for (const r of ranked) {
      let cur: string | undefined = r.id;
      while (cur && !keep.has(cur)) {
        keep.add(cur);
        cur = t.parent.get(cur)?.from;
      }
    }
  } else {
    for (const [id, h] of hop) {
      const p = w.people.get(id);
      if (!p) continue;
      if (h > maxHops && id !== f.focusId) continue;
      if (f.fields?.length && h !== 0 && !p.person.fields.some((x) => f.fields!.includes(x)) && id !== f.focusId) continue;
      keep.add(id);
    }
  }
  if (f.focusId) {
    // keep the chain to the focused person
    const t = traverse(web);
    let cur: string | undefined = f.focusId;
    while (cur && t.parent.has(cur)) {
      keep.add(cur);
      cur = t.parent.get(cur)!.from;
    }
  }
  const links: GraphLink[] = [];
  const degree = new Map<string, number>();
  const bump = (id: string) => degree.set(id, (degree.get(id) ?? 0) + 1);
  for (const e of w.edges) {
    if (!edgeIn(web, e) || !keep.has(e.a) || !keep.has(e.b)) continue;
    links.push({ source: e.a, target: e.b, layer: e.layer, directed: e.layer === 'ig', mutual: e.mutual, strength: e.strength, since: e.since });
    bump(e.a); bump(e.b);
  }
  const nodes: GraphNode[] = [];
  const kinds = hubKindsFor(web);
  for (const hub of w.hubs.values()) {
    if (!kinds.includes(hub.kind)) continue;
    const ids = (w.members.get(hub.id) ?? []).filter((id) => keep.has(id));
    if (ids.length < 2) continue;
    const minHop = Math.min(...ids.map((id) => hop.get(id) ?? 9));
    nodes.push({ id: hub.id, kind: 'hub', label: hub.label, hop: minHop, val: 12 + Math.sqrt(hub.size), hubKind: hub.kind, size: hub.size });
    for (const id of ids) {
      links.push({ source: id, target: hub.id, layer: 'attr', directed: false, mutual: true, strength: 0.3 });
      bump(id);
    }
  }
  for (const id of keep) nodes.push(toNode(w.people.get(id)!.person, hop.get(id) ?? null, degree.get(id) ?? 0));
  if (!ranked && keep.has(w.clusterOwner) && maxHops >= 3 && (web === 'all' || web === 'direct')) {
    const owner = w.people.get(w.clusterOwner)!.person;
    const cid = `cluster:${owner.id}:${web}`;
    nodes.push({ id: cid, kind: 'cluster', label: `more contacts of ${owner.name}`, hop: 3, val: 8, ownerId: owner.id, hiddenCount: w.hidden.length });
    links.push({ source: owner.id, target: cid, layer: 'li', directed: false, mutual: true, strength: 0.2 });
  }
  const reach = { 1: 0, 2: 0, 3: 0 };
  for (const [id, h] of hop) if (w.people.has(id) && (h === 1 || h === 2 || h === 3)) reach[h]++;
  const lens = ranked && f.lens ? { id: f.lens, label: LENS_META.find((m) => m.id === f.lens)!.label, ranked } : undefined;
  return { viewerId: w.viewerId, web, version: 1, nodes, links, stats: { totalPeople: w.people.size + w.hidden.length, reachable: reach, truncated: true }, lens };
}

function pathTo(target: string, web: WebId): PathResult {
  const w = getWorld();
  const t = traverse(web);
  const empty: PathResult = { found: false, web, hops: 0, score: 0, people: [], steps: [], explanation: 'Not linked in this web.' };
  if (!t.hop.has(target) || !w.people.has(target)) return empty;
  const chain: string[] = [target];
  const steps: PathStep[] = [];
  let cur = target;
  while (t.parent.has(cur)) {
    const p = t.parent.get(cur)!;
    const hub = p.hub;
    steps.unshift({
      from: p.from, to: cur, via: hub ? 'attr' : p.edge!.layer === 'li' ? 'li' : p.edge!.mutual ? 'ig_mutual' : 'ig_follows',
      hub, since: p.edge?.since, strength: p.edge?.strength ?? 0.3,
      label: hub ? `same ${hub.kind}: ${hub.label}` : p.edge!.layer === 'li' ? `connected ${p.edge!.since.slice(0, 4)}` : p.edge!.mutual ? 'follow each other' : 'follows on Instagram',
      ...(p.from === w.viewerId && !hub
        ? { confidence: signalsOf(cur).confidence, tie: signalsOf(cur).tie }
        : !hub && p.edge!.layer === 'li' ? { confidence: p.edge!.strength > 0.7 ? 'high' as const : p.edge!.strength > 0.4 ? 'medium' as const : 'low' as const } : null),
    });
    chain.unshift(p.from);
    cur = p.from;
  }
  const people = chain.map((id) => {
    const p = w.people.get(id)!.person;
    return { id: p.id, name: p.name, company: p.company, position: p.position, isUploader: p.isUploader };
  });
  return {
    found: true, web, hops: steps.length, score: steps.reduce((s, x) => s * x.strength, 1), people, steps,
    explanation: people.map((p, i) => (i === 0 ? 'You' : p.name)).join(' -> '),
  };
}

const wait = <T,>(value: T, ms = 180): Promise<T> => new Promise((res) => setTimeout(() => res(value), ms));

export const fixtureSource: ExplorerSource = {
  uploaders: () => {
    const w = getWorld();
    const list = [...w.people.values()].filter((p) => p.person.isUploader).map((p) => ({
      id: p.person.id, name: p.person.name, headline: p.person.headline, isSeed: true,
    }));
    return wait(list, 60);
  },
  graph: (_viewer, f = {}) => wait(graphFor(f)),
  expand: (_viewer, node, web, offset = 0, limit = 200) => {
    const w = getWorld();
    const page = Math.min(limit, 60);
    const slice = w.hidden.slice(offset, offset + page);
    const nodes: GraphNode[] = slice.map((p) => toNode(p, 3, 1));
    const links: GraphLink[] = slice.map((p) => ({ source: w.clusterOwner, target: p.id, layer: 'li', directed: false, mutual: true, strength: 0.3 }));
    void node;
    return wait({ viewerId: w.viewerId, web, version: 1, nodes, links, stats: { totalPeople: 0, reachable: { 1: 0, 2: 0, 3: 0 }, truncated: offset + page < w.hidden.length } });
  },
  person: (_viewer, target, web = 'all') => {
    const w = getWorld();
    const fx = w.people.get(target);
    const person: Person = fx?.person ?? w.hidden.find((p) => p.id === target) ?? {
      id: target, keys: [], name: target, isUploader: false, fields: [], seenBy: [],
    };
    const path = pathTo(target, web);
    const perWeb: HopSummary['perWeb'] = {};
    let best: HopSummary['best'] = null;
    for (const wid of ['direct', 'followers', 'following', 'school', 'company', 'field', 'all'] as WebId[]) {
      const p = pathTo(target, wid);
      perWeb[wid] = p.found && p.hops <= 3 ? p.hops : null;
      if (p.found && wid !== 'all' && (!best || p.hops < best.hops)) best = { web: wid, hops: p.hops };
    }
    const introducers: IntroducerRank[] = [];
    if (path.found && path.hops >= 2) {
      introducers.push({ introducer: path.people[1], score: 0.82, reasons: [path.steps[0].label, `knows ${person.name.split(' ')[0]} directly`], path });
      const direct = pathTo(target, 'direct');
      if (direct.found && direct.hops >= 2 && direct.people[1].id !== path.people[1].id) {
        introducers.push({ introducer: direct.people[1], score: 0.55, reasons: [direct.steps[0].label, 'active LinkedIn connection'], path: direct });
      }
    }
    const direct = pathTo(target, 'direct');
    const shortest = direct.found && path.found && direct.people.map((p) => p.id).join() !== path.people.map((p) => p.id).join() && web === 'all' ? direct : undefined;
    const social = [perWeb.direct, perWeb.followers, perWeb.following].filter((x): x is number => typeof x === 'number');
    return wait({ person, hops: { personId: target, perWeb, social: social.length ? Math.min(...social) : null, best }, path, shortest, introducers });
  },
  people: (_viewer, q = {}) => {
    const w = getWorld();
    const s = (q.search ?? '').trim().toLowerCase();
    const t = traverse('all');
    const pool = [...w.people.values()].map((p) => p.person).concat(w.hidden);
    const hits = pool.filter((p) => (!s || p.name.toLowerCase().includes(s) || (p.company ?? '').toLowerCase().includes(s)) && p.id !== w.viewerId);
    const off = q.offset ?? 0;
    return wait({ people: hits.slice(off, off + (q.limit ?? 20)).map((p) => ({ ...p, hop: t.hop.get(p.id) ?? 3 })), total: hits.length }, 90);
  },
  niches: () => {
    const w = getWorld();
    const t = traverse('all');
    const out: NicheCloseness[] = [];
    for (const field of Object.keys(FIELD_LABELS) as FieldId[]) {
      const counts = { 1: 0, 2: 0, 3: 0 };
      const openers = new Map<string, number>();
      for (const p of w.people.values()) {
        if (!p.person.fields.includes(field)) continue;
        const h = t.hop.get(p.person.id);
        if (h === 1 || h === 2 || h === 3) counts[h]++;
        if (h === 2) {
          const via = t.parent.get(p.person.id)?.from;
          if (via) openers.set(via, (openers.get(via) ?? 0) + 1);
        }
      }
      const total = counts[1] + counts[2] + counts[3];
      if (!total) continue;
      out.push({
        field, label: FIELD_LABELS[field], counts,
        closeness: Math.min(1, (counts[1] * 3 + counts[2] * 1.2 + counts[3] * 0.4) / 60),
        doorOpeners: [...openers.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([id, opens]) => ({ id, name: w.people.get(id)!.person.name, opens })),
      });
    }
    return wait(out.sort((a, b) => b.closeness - a.closeness), 120);
  },
  outreach: (_viewer, limit = 12) => {
    const w = getWorld();
    const t = traverse('all');
    const out: OutreachTarget[] = [];
    const direct = [...w.people.values()].filter((p) => p.hop === 1);
    const second = [...w.people.values()].filter((p) => t.hop.get(p.person.id) === 2 && !t.parent.get(p.person.id)?.hub);
    for (let i = 0; i < Math.max(limit, 4); i++) {
      if (i % 3 === 1) {
        const p = direct[(i * 5 + 3) % direct.length];
        const first = p.person.name.split(' ')[0];
        const dormant = p.role === 'dormant';
        out.push({
          person: lite(p.person), hop: 1, score: 0.9 - i * 0.05, role: p.role, tie: p.tie, confidence: p.confidence,
          reasons: dormant
            ? ['You have not spoken in over a year', `Now at ${p.person.company}`, `Opens ${3 + (i % 5)} people in ${FIELD_LABELS[p.person.fields[0]]}`]
            : [`Opens ${4 + (i % 6)} people you cannot reach otherwise`, `Works in ${FIELD_LABELS[p.person.fields[0]]}`],
          opener: dormant
            ? `Hi ${first}, it has been a while. I saw you are at ${p.person.company} now and would love to hear how it is going. Do you have 15 minutes this month?`
            : `Hi ${first}, I have been thinking about what you are building at ${p.person.company}. Could I ask you two quick questions about it?`,
        });
      } else {
        const p = second[(i * 7) % second.length];
        const via = w.people.get(t.parent.get(p.person.id)!.from)!;
        out.push({
          person: lite(p.person), hop: 2, via: lite(via.person), score: 0.95 - i * 0.05,
          tie: via.tie, confidence: i % 4 === 0 ? undefined : via.confidence,
          reasons: [`${via.person.name.split(' ')[0]} knows them directly`, `${p.person.position} in ${FIELD_LABELS[p.person.fields[0]]}, a thin field for you`, 'Joined in the last year'].slice(0, i % 2 ? 3 : 2),
          opener: `Hi ${via.person.name.split(' ')[0]}, would you be open to introducing me to ${p.person.name} at ${p.person.company}? I can send a two-line note you can forward.`,
        });
      }
    }
    return wait(out.sort((a, b) => b.score - a.score).slice(0, limit), 260);
  },
  companies: (_viewer, search, limit = 12) => {
    const s = (search ?? '').trim().toLowerCase();
    const list = companyTable().filter((c) => !s || c.label.toLowerCase().includes(s));
    return wait(list.slice(0, limit), 140);
  },
  company: (_viewer, hub) => {
    const w = getWorld();
    const t = traverse('direct');
    const company = companyTable().find((c) => c.hubId === hub) ?? null;
    if (!company) return wait({ company: null, people: [] });
    const people: CompanyReach['people'] = [];
    for (const p of w.people.values()) {
      if (p.person.company !== company.label) continue;
      const h = t.hop.get(p.person.id);
      if (h !== 1 && h !== 2) continue;
      const via = h === 2 ? w.people.get(t.parent.get(p.person.id)!.from) : undefined;
      const year = t.parent.get(p.person.id)?.edge?.since.slice(0, 4) ?? '2022';
      people.push({
        person: lite(p.person), hop: h, via: via ? lite(via.person) : undefined,
        tie: h === 1 ? p.tie : via?.tie, confidence: h === 1 ? p.confidence : via?.confidence,
        pathLabel: h === 1 ? `connected ${year}` : `${via!.person.name.split(' ')[0]} connected with them in ${year}`,
      });
    }
    return wait({ company, people: people.sort((a, b) => a.hop - b.hop) }, 220);
  },
  gaps: () => {
    const w = getWorld();
    const t = traverse('all');
    const direct = [...w.people.values()].filter((p) => p.hop === 1);
    const count = (role: NetworkRole) => direct.filter((p) => p.role === role).length;
    const conf = (c: Confidence) => direct.filter((p) => p.confidence === c).length;
    const fields: GapAnalysis['fields'] = (Object.keys(FIELD_LABELS) as FieldId[]).map((field) => {
      let d = 0, s2 = 0;
      for (const p of w.people.values()) {
        if (!p.person.fields.includes(field)) continue;
        const h = t.hop.get(p.person.id);
        if (h === 1) d++;
        else if (h === 2) s2++;
      }
      const share = d / Math.max(1, direct.length);
      return { field, label: FIELD_LABELS[field], direct: d, secondDegree: s2, share, status: d >= 6 ? 'strong' as const : d >= 2 ? 'thin' as const : 'missing' as const };
    }).sort((a, b) => b.direct - a.direct);
    const bridges = direct.filter((p) => p.role === 'bridge');
    const dormant = direct.filter((p) => p.role === 'dormant');
    const thin = fields.filter((f) => f.status !== 'strong').slice(-2);
    const thinPeople = [...w.people.values()].filter((p) => t.hop.get(p.person.id) === 2 && thin.some((f) => p.person.fields.includes(f.field))).slice(0, 8);
    return wait<GapAnalysis>({
      bridgingScore: 38, bondingScore: 71,
      totals: { direct: direct.length, bridges: count('bridge'), anchors: count('anchor'), explorers: count('explorer'), dormant: count('dormant') },
      confidence: { high: conf('high'), medium: conf('medium'), low: conf('low') },
      fields,
      insights: [
        { kind: 'strength', title: `${bridges.length} bridges carry most of your reach`, body: `${bridges.slice(0, 2).map((p) => p.person.name).join(' and ')} open the most people you could not reach alone. Keep those ties warm.`, personIds: bridges.map((p) => p.person.id) },
        { kind: 'gap', title: `Thin in ${thin.map((f) => f.label).join(' and ')}`, body: 'You know almost no one here directly, but several people are one intro away.', personIds: thinPeople.map((p) => p.person.id) },
        { kind: 'action', title: `Wake up ${dormant.length} dormant ties`, body: 'These contacts have gone quiet. A short check-in is the cheapest way to widen your web.', personIds: dormant.map((p) => p.person.id) },
        { kind: 'gap', title: 'Most ties rest on the connection alone', body: 'Add your LinkedIn messages export so closeness is measured from real interaction. Message text never leaves your device.' },
      ],
    }, 240);
  },
  aiStatus: () => wait({ enabled: fixtureAi() }, 40),
  lenses: () => {
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('lenses') === '0') {
      return Promise.reject(Object.assign(new Error('Not found'), { status: 404 }));
    }
    return wait(LENS_META.map((m) => ({ ...m, count: rankFor(m.id).length })), 120);
  },
  draft: (body) => {
    const w = getWorld();
    const name = (id?: string) => (id ? w.people.get(id)?.person.name ?? id : '');
    const target = w.people.get(body.target)?.person;
    const tFirst = name(body.target).split(' ')[0];
    const goal = body.goal ? ` I am hoping to ${body.goal.replace(/[.\s]+$/, '')}.` : '';
    const ai = fixtureAi();
    let text: string;
    if (body.kind === 'intro_request' && body.introducer) {
      text = `Hi ${name(body.introducer).split(' ')[0]},\n\n${ai ? 'Quick favour to ask.' : 'Hope you are doing well.'} I would like to meet ${name(body.target)}${target?.company ? ` at ${target.company}` : ''}, and you two are connected.${goal}\n\nWould you be open to introducing us? I can send a two-line note for you to forward.\n\nThanks,\nMaya`;
    } else if (body.kind === 'reconnect') {
      text = `Hi ${tFirst},\n\nIt has been too long. I saw you are ${target?.company ? `at ${target.company}` : 'up to new things'} and wanted to say hello.${goal}\n\nFree for a quick catch-up this month?\n\nMaya`;
    } else {
      text = `Hi ${tFirst},\n\nI have been following your work${target?.company ? ` at ${target.company}` : ''}.${goal}\n\nWould you have 15 minutes in the next two weeks?\n\nThanks,\nMaya`;
    }
    return wait<DraftResult>({ text, source: ai ? 'ai' : 'template' }, ai ? 900 : 300);
  },
  coach: (body) => {
    const w = getWorld();
    const direct = [...w.people.values()].filter((p) => p.hop === 1);
    const bridges = direct.filter((p) => p.role === 'bridge').slice(0, 3).map((p) => p.person.name);
    const dormant = direct.filter((p) => p.role === 'dormant').slice(0, 2).map((p) => p.person.name);
    const q = body.question.toLowerCase();
    let text: string;
    if (q.includes('bridge')) text = `Your strongest bridges are ${bridges.join(', ')}. Each opens a group you have no other way into, so a short update to them goes further than ten cold messages.`;
    else if (q.includes('thin') || q.includes('gap')) text = 'Your web is deep in Software and Product but thin in Finance and Health. Sara Khan is one intro away through Ali Raza and sits right in that gap.';
    else text = `Start with ${dormant[0] ?? bridges[0]}: you were close once and have not spoken in a while, which makes a check-in easy. Then ask ${bridges[0]} for an intro to Sara Khan.`;
    const all = ['Who should I reach out to first?', 'Where is my web thin?', 'Who are my best bridges?', 'How do I ask for an intro without being awkward?'];
    return wait<CoachResult>({ text, source: fixtureAi() ? 'ai' : 'template', suggestions: all.filter((s) => s.toLowerCase() !== q).slice(0, 3) }, 700);
  },
};

/** `?fixture=1&ai=1` pretends the server has an AI key, to exercise both looks. */
function fixtureAi(): boolean {
  return typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('ai') === '1';
}
function lite(p: Person): PersonLite {
  return { id: p.id, name: p.name, company: p.company, position: p.position, isUploader: p.isUploader };
}
function companyTable(): CompanySummary[] {
  const w = getWorld();
  const t = traverse('direct');
  const by = new Map<string, CompanySummary>();
  for (const p of w.people.values()) {
    const h = t.hop.get(p.person.id);
    const label = p.person.company;
    if (!label || (h !== 1 && h !== 2)) continue;
    const hubId = `hub:company:${label.toLowerCase().replace(/[^a-z]+/g, '-')}`;
    const c = by.get(hubId) ?? { hubId, label, direct: 0, reachable: 0 };
    if (h === 1) c.direct++;
    else c.reachable++;
    by.set(hubId, c);
  }
  return [...by.values()].sort((a, b) => b.direct + b.reachable - a.direct - a.reachable);
}
