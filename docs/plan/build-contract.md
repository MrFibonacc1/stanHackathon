# Build contract (read this first)

Product working name: **Weft**. A person uploads their LinkedIn and Instagram data exports; we build a 3D web of who they can reach and through whom.

Hackathon deadline: Sunday Dec 6, 5:00pm ET. Judging: works live 35%, theme fit 30%, keeps going 20%, simplicity/design 15%. **A small thing that works beats a big thing that half-works.**

## Read before coding
- `docs/plan/graph-model.md` — data model, algorithms, seed plan.
- `docs/plan/data-formats.md` — LinkedIn / Instagram export file formats.
- `docs/plan/experience.md` — visual design, pages, 3D behaviour, design tokens.
- `src/lib/types.ts` — shared types. **Do not edit**; if a shape is wrong, say so in your final report.
- `src/lib/api-client.ts` — typed client for the HTTP API. **Do not edit.**
- `AGENTS.md` — this is Next.js 16; APIs differ from older versions. Check `node_modules/next/dist/docs/` before using a Next API (route handlers, dynamic params, fonts, `dynamic()`).

## Stack
Next.js 16 App Router, React 19, TypeScript, Tailwind v4 (CSS-first, tokens in `src/app/globals.css`), `react-force-graph-3d` + `three`, `jszip`, `papaparse`, `vitest`. Use npm. Do not add dependencies unless truly needed; if you add one, install with `npm i <pkg>` and list it in your report.

## Decisions that override the plan docs where they disagree
- Render budget default: **1,500 nodes / 5,000 links** (`FilterState.nodeBudget` default 1500).
- Seed data lives in `seed/*.json` (committed). Real uploads go to `data/uploads/*.json` (git-ignored). The store loads both.
- Viewer identity: no auth. The browser keeps `{ uploaderId, deleteToken }` in `localStorage` under key `weft.me`. The explorer also has a "view as" switcher listing all uploaders.
- The uploader types their own LinkedIn profile URL and Instagram handle on the upload page (needed so different uploaders' webs join).
- Emails, phone numbers and messages are dropped in the browser at parse time. The server never receives raw export files.
- No LLM calls anywhere in this phase.

## File ownership (only touch your own area)
| Area | Owner | Paths |
|---|---|---|
| Parsers | parsers agent | `src/lib/parsers/**`, `sample-data/**` |
| Web engine | engine agent | `src/lib/taxonomy.ts`, `src/lib/normalize.ts`, `src/lib/graph/**` |
| Storage, API, seed | api agent | `src/lib/store/**`, `src/app/api/**`, `scripts/**`, `seed/**` |
| 3D explorer | explorer agent | `src/components/web3d/**`, `src/components/explorer/**`, `src/app/explore/**` |
| Site shell, landing, upload | site agent | `src/app/layout.tsx`, `src/app/globals.css`, `src/app/page.tsx`, `src/app/upload/**`, `src/components/ui/**`, `src/components/landing/**`, `src/components/upload/**` |

Never run `git commit`, never start a long-running dev server on port 3000 (the coordinator does that); for checks use `npx tsc --noEmit`, `npm test`, `npm run lint`. Other agents are writing files at the same time, so type errors in files you do not own are expected — report them, do not fix them.

## Module interfaces

### Parsers — `src/lib/parsers/index.ts` (browser-safe, no Node APIs)
```ts
export interface DetectedFile { name: string; source: 'linkedin' | 'instagram' | 'unknown'; kind: string; rows: number }
export interface ParseSummary {
  files: DetectedFile[];
  linkedin?: { connections: number; positions: number; education: number; skills: number };
  instagram?: { followers: number; following: number; mutual: number };
  warnings: string[];
  /** Best guesses read from the files, to prefill the form. */
  guess: { name?: string; instagram?: string; headline?: string; location?: string };
}
export interface UploaderInput { name: string; linkedin?: string; instagram?: string; headline?: string; location?: string; niches?: string[] }
/** Accepts zips and/or loose files from either platform, in any mix. */
export function parseFiles(files: File[], onProgress?: (pct: number, label: string) => void):
  Promise<{ partial: Pick<ParsedUpload, 'linkedin' | 'instagram' | 'stats'>; summary: ParseSummary }>;
/** Combines parsed data with what the user typed into the final payload. Normalizes the slug/handle. */
export function finalizeUpload(partial: Pick<ParsedUpload, 'linkedin' | 'instagram' | 'stats'>, uploader: UploaderInput): ParsedUpload;
```
Pure text-level functions (`parseLinkedInConnectionsCsv(text)`, `parseInstagramFollowersJson(text)`, …) must be exported too so they can be unit-tested in Node.

### Normalizers — `src/lib/normalize.ts`
```ts
export function liSlugFromUrl(urlOrSlug: string): string | null;   // "https://www.linkedin.com/in/Ali-K/" -> "ali-k"
export function igUsername(raw: string): string | null;             // "@Ali.K" or a profile URL -> "ali.k"
export function liKey(slug: string): IdentityKey;                   // "li:ali-k"
export function igKey(username: string): IdentityKey;               // "ig:ali.k"
export function uploaderIdFor(u: ParsedUpload['uploader']): PersonId; // li key if present, else ig key; throws if neither
export function hubSlug(kind: HubKind, label: string): HubId | null; // null for junk labels
```
The parsers agent needs `liSlugFromUrl` / `igUsername` too: it must implement its own small private copies inside `src/lib/parsers/` with the same behaviour (so the two agents do not block each other). The coordinator will de-duplicate later.

### Web engine — `src/lib/graph/index.ts` (pure, no I/O, runs in Node)
```ts
export interface GraphIndex { version: number; /* internal maps */ }
export function buildIndex(uploads: Upload[], version: number): GraphIndex;
export function getGraphFor(index: GraphIndex, viewerId: PersonId, filters: FilterState): GraphData;
export function expand(index: GraphIndex, viewerId: PersonId, nodeId: string, web: WebId, offset?: number, limit?: number): GraphData;
export function getPath(index: GraphIndex, viewerId: PersonId, targetId: PersonId, web: WebId): PathResult;          // warmest
export function getShortestPath(index: GraphIndex, viewerId: PersonId, targetId: PersonId, web: WebId): PathResult; // fewest hops
export function getHops(index: GraphIndex, viewerId: PersonId, targetId: PersonId): HopSummary;
export function rankIntroducers(index: GraphIndex, viewerId: PersonId, targetId: PersonId, limit?: number): IntroducerRank[];
export function listPeople(index: GraphIndex, viewerId: PersonId, q: PeopleQuery): { people: (Person & { hop: number | null })[]; total: number };
export function listUploaders(index: GraphIndex): UploaderSummary[];
export function getPerson(index: GraphIndex, id: PersonId): Person | null;
export function nicheCloseness(index: GraphIndex, viewerId: PersonId): NicheCloseness[];
```
`PeopleQuery`, `UploaderSummary`, `NicheCloseness` are in `src/lib/api-client.ts` (type-only import is fine).
All functions must resolve aliases (an `ig:` key of a merged uploader resolves to their canonical id) and must never throw on an unknown id: return an empty graph / `found: false`.

### Store — `src/lib/store/index.ts`
```ts
export function getStore(): GraphStore; // singleton; JSON-file implementation; caches the GraphIndex on globalThis
```
`GraphStore` follows `graph-model.md` section 7, implemented by calling the web-engine functions above.

### HTTP API (all JSON; errors are `{ error: string }` with a 4xx/5xx status)
| Route | Returns |
|---|---|
| `POST /api/upload` (body: `ParsedUpload`) | `UploadResult` |
| `GET /api/uploaders` | `UploaderSummary[]` |
| `GET /api/graph?viewer&web&maxHops&focus&fields&hub&search&budget` | `GraphData` |
| `GET /api/expand?viewer&node&web&offset&limit` | `GraphData` |
| `GET /api/person?viewer&target&web` | `PersonDetail` |
| `GET /api/people?viewer&search&fields&limit&offset` | `PeopleResult` |
| `GET /api/niches?viewer` | `NicheCloseness[]` |
| `DELETE /api/me?uploader&token` | `{ ok: boolean }` |

Query conventions: `fields` is comma-separated `FieldId`s; ids are URL-encoded (`li:ali-k` → `li%3Aali-k`). If `viewer` is missing or unknown, `/api/graph` falls back to the first seed uploader.

## UI routes
- `/` landing. Primary button → `/upload`. Secondary → `/explore?demo=1`.
- `/upload` two drop zones, form, preview counts, consent tick, submit → stores `weft.me` → redirects to `/explore`.
- `/explore` the 3D web explorer. Reads `weft.me`; with `?demo=1` or no identity it uses the first uploader from `/api/uploaders`. Supports `?viewer=<id>&focus=<id>`.

## Definition of done for every agent
1. `npx tsc --noEmit` shows no errors in files you own.
2. Tests you wrote pass (`npm test`).
3. Final report (max 20 lines): what you built, exported names, anything stubbed, anything in another area that you need changed.
