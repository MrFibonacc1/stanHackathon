# Graph model and algorithms

## 0. Principles

- **Uploads are the source of truth; the graph is derived.** Store each normalized `ParsedUpload` verbatim and rebuild the in-memory index from all uploads. That makes delete-my-data, re-upload and scoring changes trivial, and the Postgres swap mechanical.
- **Every social edge touches at least one uploader**, so the graph is a union of stars. A non-uploader seen by only one uploader is a leaf; one seen by two or more is a bridge. Only bridges and uploaders create 2nd/3rd-degree paths, which is the lever for the rendering budget.
- **Two kinds of link, never conflated.** "Knows" links (LinkedIn connection, Instagram follow) are stored edges. "Shares" links (school, company, field) are hub memberships, never person-to-person edges.
- **The viewer must be an uploader** (or a seed persona via a "view as" switcher). No auth in v1: uploader id plus a delete token in localStorage.

## 1. Types (`src/lib/types.ts`)

```ts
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

export type HubKind = 'company' | 'school' | 'degree' | 'field' | 'interest';
export type SocialLayer = 'li' | 'ig';
/** The webs the viewer can switch between. */
export type WebId =
  | 'direct'      // LinkedIn connections (undirected)
  | 'following'   // Instagram, traverse follower -> followee
  | 'followers'   // Instagram, traverse followee -> follower
  | 'school' | 'degree' | 'company' | 'field' | 'interest'  // attribute webs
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
}

// ---------- parser output (browser -> POST /api/upload) ----------
export interface LiConnectionRow {
  slug: string; firstName: string; lastName: string;
  company?: string; position?: string; connectedOn?: string; // ISO date
}
export interface LiPositionRow { company: string; title: string; start?: string; end?: string }
export interface LiEducationRow { school: string; degree?: string; fieldOfStudy?: string; start?: string; end?: string }
export interface IgRef { username: string; at?: string }      // ISO date

export interface ParsedUpload {
  version: 1;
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
  instagram?: { followers: IgRef[]; following: IgRef[] };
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
  hubKind?: HubKind; size?: number;          // hubs
  ownerId?: PersonId; hiddenCount?: number;  // clusters: "+4,212 more"
}
export interface GraphLink {
  source: string; target: string;
  layer: SocialLayer | 'attr';
  directed: boolean; mutual: boolean;
  strength: number; since?: string;
}
export interface GraphData {
  viewerId: PersonId; web: WebId; version: number;
  nodes: GraphNode[]; links: GraphLink[];
  stats: { totalPeople: number; reachable: { 1: number; 2: number; 3: number }; truncated: boolean };
}

export type StepVia = 'li' | 'ig_mutual' | 'ig_follows' | 'ig_followed_by' | 'attr';
export interface PathStep {
  from: PersonId; to: PersonId; via: StepVia;
  hub?: Hub; since?: string; strength: number;
  label: string;                // "connected 2023", "same company: Shopify"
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
  perWeb: Partial<Record<WebId, number | null>>;  // null = unreachable within 3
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
  nodeBudget?: number;          // default 2500
}
```

## 2. Identity resolution

- **LinkedIn key**: take the `URL` column; lowercase, URL-decode, strip query and trailing slash, take the segment after `/in/`; result `li:<slug>`. Drop rows with no URL (deactivated accounts).
- **Instagram key**: lowercase the username, strip `@` and trailing dots; result `ig:<username>`.
- **Uploader's own ids must be typed in the upload form.** To my knowledge the LinkedIn export's `Profile.csv` does not contain the user's own profile URL; verify against a real export. Without the slug, uploader A never merges with the "A" row in B's connections and every 2nd-degree path silently disappears. Validate by format only.
- **Merging across uploaders** is automatic: same key means same person. Attribute conflicts resolve as self-uploaded data first, then the row with the most recent `connectedOn`. `seenBy` accumulates.
- **Canonical id**: union-find over keys at index build. The only unions in v1 are an uploader's own `li` and `ig` keys. Canonical id is the `li` key if present, else `ig`. Keep `alias: Map<IdentityKey, PersonId>` so old links still resolve.
- **Everyone else: never auto-link LinkedIn to Instagram.** They stay as two separate nodes. A wrong merge fabricates paths, and that is the worst possible bug for this product.
  - Optional post-v1: a "possible same person" hint when the normalized name matches the username tokens and both are seen by the same two or more uploaders. Display only; it never merges and never affects paths.
  - The real fix happens naturally: when that person uploads, they claim both accounts and the nodes merge on the next rebuild.

## 3. Edge layers (v1)

Exactly two stored layers; everything else is a view.

| Layer | Stored as | Direction | Webs it serves |
|---|---|---|---|
| `li` | one edge per unordered pair | undirected | `direct` |
| `ig` | one edge per (follower, followee) | directed | `following` (out), `followers` (in) |
| attribute | `Membership` person-to-hub | bipartite | `school`, `degree`, `company`, `field`, `interest` |

An uploader's `followers` list becomes edges `follower -> uploader`; `following` becomes `uploader -> followee`. `mutual` is true when both directions exist.

**Strength (0..1), computed once at index build:**

- `li`: `0.45 + 0.25 * exp(-yearsSinceConnected / 6)`, then `+0.05` if attested by both endpoints' uploads, `+0.10` if they share a current company hub, `+0.10` if they share a school hub, `+0.10` if the same two people are also Instagram-mutual (only knowable for uploader pairs). Cap at 0.95.
- `ig`, evaluated in the direction of travel from X to Y:

  | Case | Strength | Reading |
  |---|---|---|
  | mutual | 0.60 | they know each other |
  | Y follows X only | 0.35 | Y pays attention to X, so X can reach Y |
  | X follows Y only | 0.15 | X is a fan; weak for introductions |

  Add `+0.05` if the follow is under one year old.
- Attribute hop: `base[kind] * 1 / (1 + log10(hubSize))`.

  | Kind | Base |
  |---|---|
  | company (current) | 0.35 |
  | school | 0.30 |
  | degree | 0.15 |
  | interest | 0.12 |
  | field | 0.08 |

  A 500-person company therefore gives about 0.09 and a 6-person startup about 0.20.

## 4. Attribute webs without edge explosion

**Decision: hub nodes, stored as memberships; affinity is computed on demand and never materialized.**

- Storage is O(people): 500 people at Shopify is 500 memberships, not 125k edges.
- Rendering matches: in an attribute web, hubs are real nodes with spokes, so 500 people cost 500 links. The picture is honest: a cluster around "Shopify".
- BFS and Dijkstra treat a hub as a virtual node with two half-steps (person to hub to person counts as one hop). Each hub is visited once, so traversal stays linear.
- Pure computed affinity was rejected as the primary model: it needs a top-k cutoff per person, is arbitrary to render, and is harder to explain. It survives as the strength formula above.
- Hubs with one member are dropped. Hubs over 300 members remain traversable but render as a single large node with only the top-N members by relevance attached.

**What data actually exists (be honest in the UI):**

| Attribute | Uploaders | LinkedIn contacts | Instagram-only people |
|---|---|---|---|
| company | Positions.csv | Connections.csv row | none |
| field, seniority | inferred from title | inferred from title | none |
| school, degree | Education.csv | none | none |
| interest | Skills.csv + self-picked niches | none | none |

So the school, degree and interest webs link uploaders only in v1; company and field webs cover all LinkedIn contacts. "Role" is folded into `field` + `seniority` rather than a sixth hub kind. `degree` uses the normalized field of study.

**Hub normalization:**

- Lowercase, strip punctuation, strip suffixes (`inc, ltd, llc, corp, co, limited, canada, group, the`), collapse whitespace, slugify.
- Small alias map, e.g. `royal bank of canada -> rbc`, `u of t / uoft -> university-of-toronto`, `toronto metropolitan / ryerson -> tmu`.
- Discard junk companies: `self-employed, freelance, stealth, confidential, n/a, student`.

**Field inference (no LLM), `inferFields(position, company)`:**

- Lowercase and tokenize. Match multi-word phrases first, then whole tokens (so `ai`, `pm`, `vc`, `hr`, `ui` never match inside other words).
- A title hit scores 2, a company-keyword hit scores 1. Keep the top 2 fields with score of at least 2.
- Seniority comes from a separate list: `founder|co-founder|owner` gives founder; `ceo|cto|cfo|chief|vp|president` gives exec; `director|head of` gives director; `manager|lead` gives manager; `intern|student|candidate` gives student; otherwise ic.

| FieldId | Title keywords | Company keywords |
|---|---|---|
| software | software, engineer, developer, swe, frontend, backend, full stack, devops, sre, mobile, ios, android, qa, architect | labs, software, technologies |
| data_ai | data, machine learning, ml, ai, analytics, data scientist, nlp, deep learning, bi, quantitative | ai, analytics |
| product | product manager, product owner, pm, product lead, program manager, technical program | (none) |
| design | designer, ux, ui, design, creative director, art director, illustrator, graphic, motion | studio, design |
| marketing | marketing, growth, seo, brand, social media, content strategist, communications, pr, community, copywriter | agency, media |
| sales | sales, account executive, business development, bdr, sdr, partnerships, customer success, account manager | (none) |
| finance | finance, investment, banker, banking, accountant, accounting, cpa, cfa, venture, vc, private equity, wealth, trader, audit, analyst (with a finance company) | bank, capital, financial, rbc, td, bmo, cibc, scotiabank, ventures |
| founder_exec | founder, co-founder, cofounder, ceo, entrepreneur, owner, managing partner | (none) |
| creator_media | creator, influencer, youtuber, photographer, videographer, filmmaker, editor, journalist, podcast, producer, writer, streamer | productions, films, records |
| health | nurse, physician, doctor, md, medical, clinical, pharmacist, dentist, healthcare, biotech, therapist | hospital, health, clinic, pharma |
| education_research | teacher, professor, lecturer, teaching assistant, tutor, phd, postdoc, researcher, instructor | university, college, school, institute |
| ops_people | operations, hr, recruiter, talent, people, supply chain, logistics, project manager, consultant, strategy, chief of staff | consulting, staffing |

Add `legal` and `hardware` on Monday. Keep the table in `src/lib/taxonomy.ts` as plain data.

## 5. Algorithms

**In-memory index** (`src/lib/graph/index.ts`), built from all uploads and cached on `globalThis` with a `version` counter:

- `people: Map<PersonId, Person>`, `alias`, `hubs: Map<HubId, Hub>`
- `liAdj`, `igOut`, `igIn`: `Map<PersonId, {to, edge}[]>`
- `personHubs: Map<PersonId, HubId[]>`, `hubMembers: Map<HubId, PersonId[]>`

**`neighbours(web, id)`:**

- `direct` uses `liAdj`; `following` uses `igOut`; `followers` uses `igIn`.
- An attribute web uses hubs of that kind, then their members.
- `all` is the union of everything.

**Per-web hop distance:** plain BFS from the viewer to depth 3, with hubs as half-steps. It runs on the full graph, never the trimmed one sent to the client. Cache `dist[viewerId][web]` per version; `HopSummary` is then a set of map lookups. About 250k nodes per BFS is milliseconds.

**Warmest path, `getPath(viewer, target, web)`:**

- Dijkstra with step cost `0.35 - ln(strength)` and a hard limit of 4 hops (search state is `(node, hopsUsed)`).
- The 0.35 per-hop cost means a shorter path wins unless the longer one is clearly warmer. Example: two 0.9 hops cost 0.91 and beat one 0.15 hop at 2.25, which is the intended "ask Ali rather than cold-DM" behaviour.
- `score` is the product of strengths. Web `all` may mix layers.
- Also return the fewest-hops BFS path when it differs, as "shortest" versus "warmest".

**Explanation:** join step labels built from templates.

| Via | Label |
|---|---|
| `li` | "connected 2023" |
| `ig_mutual` | "you follow each other" |
| `ig_followed_by` | "Sara follows Ali" |
| `ig_follows` | "Ali follows Sara" |
| `attr` | "same company: Shopify" |

Result: `You → Ali (connected 2023) → Sara (same company: Shopify)`. Add a one-line verdict from the weakest step, e.g. "Weakest link: Ali and Sara share an employer but aren't connected."

**Multi-layer combined distance:** report three numbers, never one blended figure.

- `social` = minimum over direct, following and followers.
- `perWeb` for each attribute web.
- `best` = minimum over everything.

UI copy: "2 away on LinkedIn · 1 away by school · not reachable on Instagram".

**Best introducers, `rankIntroducers(viewer, target)`:**

- Run a hop-limited (2) Dijkstra from the target.
- Candidates are the viewer's 1st-degree social neighbours that it reached.
- `score = s(viewer, c) * pathScore(c → target) * (1 + 0.25 * sharedFields(c, target)) * (c.isUploader ? 1.1 : 1)`
- Return the top 5 with reasons, e.g. "connected to you since 2021", "works with Sara at Shopify", "both in Design".

**Closeness per niche:**

- During the `all` BFS keep `firstHop[node]`, the viewer's neighbour the path leaves through.
- For field `f`: `closeness = Σ w(hop)` over people in `f`, with weights 1, 0.4 and 0.15 for hops 1, 2 and 3.
- "Door-openers" for `f` are the first hops with the most people in `f` behind them.
- This is the campaign-matching primitive for later: `match(a, b) = nicheOverlap(a, b) * bestIntroducerScore(a, b)`. It needs no new data, only an `interest` hub per niche.

## 6. Scale and rendering budget

Full data stays on the server. The client receives a viewer-centred slice of at most 2,500 nodes and 6,000 links.

**`getGraphFor` selection order, stopping at the budget:**

1. The viewer, plus `focusId` and every node on the path to it.
2. All uploaders within `maxHops`.
3. Bridges: people adjacent to two or more already-selected nodes. They carry the 2nd/3rd-degree structure.
4. Attribute webs only: the top 40 hubs by members within reach.
5. 1st-degree leaves by relevance, capped at 600. Relevance is `strength + 0.5 * sharesFieldWithViewer + 0.3 * matchesFilter`.
6. 2nd-degree people by number of mutuals, then 3rd-degree, capped at 150 per parent.
7. Everything dropped collapses into one cluster node per parent, e.g. "+4,212 more followers of Ali".

**Other server rules:**

- Links are only those between selected nodes, at most one per pair and layer.
- Set `stats.truncated` when anything was dropped.
- `expand(viewerId, nodeId, web, offset, limit = 200)` returns the next page of a node's neighbours, sorted by relevance. Clicking a cluster or a person calls it.
- Search via `listPeople` covers everyone; selecting a result sets `focusId`, so the person and their path always appear even if they were trimmed.

**Client rules:**

- Merge expansions into the existing `graphData`, keeping node object identity so positions do not reset.
- Load `react-force-graph-3d` with `dynamic(..., { ssr: false })`.
- No per-node three.js objects or always-on text labels: labels on hover, and on uploaders plus path nodes only.
- Arrows only on Instagram links; particles only on the highlighted path.
- Set `warmupTicks` to about 40 and `cooldownTicks` to about 120. Colour by hop, size by `val` (uploader > bridge > leaf).

**Upload size:** 5k connections plus 20k followers is about 1.5 MB of compact JSON, under typical serverless body limits. Gzip in the browser if needed.

## 7. Storage

```ts
export interface GraphStore {
  saveUpload(upload: ParsedUpload): Promise<{ uploaderId: PersonId; deleteToken: string; version: number }>;
  deleteUpload(uploaderId: PersonId, deleteToken: string): Promise<boolean>;
  listUploaders(): Promise<Pick<Person, 'id' | 'name' | 'headline'>[]>;
  getGraphFor(viewerId: PersonId, filters: FilterState): Promise<GraphData>;
  expand(viewerId: PersonId, nodeId: string, web: WebId, offset?: number, limit?: number): Promise<GraphData>;
  getPath(viewerId: PersonId, targetId: PersonId, web: WebId): Promise<PathResult>;
  getHops(viewerId: PersonId, targetId: PersonId): Promise<HopSummary>;
  rankIntroducers(viewerId: PersonId, targetId: PersonId, limit?: number): Promise<IntroducerRank[]>;
  listPeople(viewerId: PersonId, q: { search?: string; fields?: FieldId[]; hubId?: HubId; limit?: number; offset?: number }):
    Promise<{ people: (Person & { hop: number | null })[]; total: number }>;
}
```

- **`JsonFileStore` (demo):** one file per uploader at `data/uploads/<encoded id>.json`, with seeds in `data/seed/`. Writes are atomic (temp file, then rename). After a save or delete, bump `version` and rebuild the index lazily on the next read. Re-upload by the same uploader replaces the file.
- All algorithms live in pure functions over the index (`src/lib/graph/*`), so the store is a thin loader.
- **Hosting caveat:** a serverless filesystem is ephemeral or read-only. For the live demo, run `next start` on one machine or a single persistent container; otherwise uploads vanish between requests.
- **Postgres later:** tables `uploads(jsonb)`, `people`, `identity_keys`, `edges`, `hubs`, `memberships`. The interface is unchanged; BFS can stay in memory at first.
- **Routes:**
  - `POST /api/upload`
  - `GET /api/graph`
  - `GET /api/expand`
  - `GET /api/path`
  - `GET /api/introducers`
  - `GET /api/people`
  - `DELETE /api/me`

## 8. Privacy stance

1. Parsing happens in the browser. Emails, phone numbers, birth dates, addresses and messages are dropped before anything leaves the device; the server never sees the raw export.
2. Uploading requires an explicit consent tick: "my contact list will be used to build a shared web visible to other members".
3. Non-uploaders appear only as nodes with fields already public on their profile (name, company, title, profile URL or username). No inferred LinkedIn-to-Instagram linking.
4. Delete-my-data removes the uploader's file and rebuilds; people and edges attested only by them disappear automatically.
5. No scraping, no messaging on anyone's behalf, no export of other people's lists. The viewer sees a capped slice, never a downloadable dump.

## 9. Demo seed data

A generator script (`scripts/seed.ts`) with a fixed-seed PRNG writes eight `ParsedUpload` files to `data/seed/`. They load through the same `saveUpload` pipeline, so the seed also tests the real path.

- **Pool:** about 600 fictional people from name lists, each with a LinkedIn slug and about 60% with an Instagram username. Each is assigned to one of 5 communities (two universities, a fintech, an e-commerce company, a creator scene) with a matching company and title, so the taxonomy yields varied fields.
- **Uploaders** (Toronto; all carry Education, Positions, Skills and niches):

  | Persona | Role in the demo |
  |---|---|
  | U1 | default viewer, software |
  | U2 | design |
  | U3 | finance |
  | U4 | founder |
  | U5 | marketing |
  | U6 | data and AI |
  | U7 | creator with about 400 Instagram followers |
  | U8 | student |

- **Connection rule:** 80 to 150 per uploader, drawn 60% from their own community, 25% from one adjacent community, 15% random. `connectedOn` is spread over 2016 to 2026.
- **Forced structure, asserted by the generator (it fails loudly if violated):**
  - U1–U2 are directly connected.
  - U1–U3 are not connected but share at least 5 mutual contacts (2nd degree through bridges).
  - U5 is reachable from U1 only through U3 (3rd degree).
  - U8 has no LinkedIn link to U1 but shares a school and degree (attribute-only reach).
  - U7 is followed by U2 and U5 and follows U1 back (shows mutual versus one-way Instagram).
  - At least one target has two competing paths where shortest and warmest differ.
  - At least one company hub has 40+ members and one has 3, to show hub damping.
- **Instagram rule:** each uploader follows 60 to 200 people and has 50 to 400 followers, about 35% mutual.
- **Total:** about 700 nodes, comfortably under budget. A "view as" dropdown lists the eight personas.

## 10. Why this is more than a connector app

1. **Best-introducer ranking.** Pick any person and get the top 3 people to ask, each with reasons such as "Ali: connected since 2021, works with her at Shopify, both in Design". It answers who should make the intro, not merely that a path exists.
2. **Warmest-path explanations.** Every path is a sentence with its weakest link called out, and shortest versus warmest shown side by side. The same target gives a different answer per web (LinkedIn, Instagram, school).
3. **Closeness per niche.** "You are 1 hop from 12 people in Fintech and 2 hops from 140; Sara opens 41 of them." It ranks your own contacts as door-openers into a field and is the direct basis for later campaign matching (niche overlap times mutual-friend closeness).

## Suggested build order

1. `types.ts`, `taxonomy.ts`, normalizers.
2. Seed generator and `JsonFileStore` index build.
3. BFS and `getGraphFor`, then render.
4. `getPath` with explanations.
5. Introducers and niche closeness.
6. Real parsers and the upload form.
7. `expand` and clusters. On an 8-seed demo this is only needed for the real-upload case, so it goes last.

## Summary

- Uploads are the source of truth; the graph is a derived in-memory index rebuilt on change.
- Ids are `li:<slug>` and `ig:<username>`. Only an uploader's own two accounts are merged; everyone else stays separate until they upload.
- The uploader must type their own LinkedIn URL and Instagram handle, or cross-uploader paths silently fail. Verify this against a real export.
- Two stored edge layers (`li` undirected, `ig` directed with a mutual flag); the followers and following webs are the same edges traversed in opposite directions.
- Attribute webs use hub nodes stored as memberships, so cost is linear; strength is damped by hub size.
- School, degree and interest webs only link uploaders in v1, because contact rows carry only company and title.
- Field inference is a 12-field keyword table, title-weighted, no LLM.
- Hops are per-web BFS on the full graph; warmest path is Dijkstra with cost `0.35 - ln(strength)`, capped at 4 hops.
- The client gets at most 2,500 nodes: uploaders and bridges first, leaves by relevance, the rest collapsed into expandable clusters.
- `JsonFileStore` needs a persistent host for the live demo; serverless filesystems will lose uploads.
- The seed is 8 Toronto personas over a 600-person pool, with asserted 2nd/3rd-degree, attribute-only and Instagram cases.

### Critical Files for Implementation
None of these exist yet; all are to be created.
- /Users/huzaifa/Desktop/hackathons/stanhackathon/src/lib/types.ts
- /Users/huzaifa/Desktop/hackathons/stanhackathon/src/lib/taxonomy.ts
- /Users/huzaifa/Desktop/hackathons/stanhackathon/src/lib/graph/index.ts
- /Users/huzaifa/Desktop/hackathons/stanhackathon/src/lib/store/json-file-store.ts
- /Users/huzaifa/Desktop/hackathons/stanhackathon/scripts/seed.ts