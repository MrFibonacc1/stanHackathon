# Build contract v2 — closeness signals, outreach, company search, gaps, AI, campaigns

Read `docs/plan/build-contract.md` first; all its rules still apply (file ownership, no commits, Next.js 16 notes in `AGENTS.md`, do not edit `src/lib/types.ts` or `src/lib/api-client.ts`). This file adds phase 2. The app already works end to end: 115 tests pass, `/`, `/upload`, `/explore` are live. **Do not break what works.** Keep every existing test passing.

## Why
We studied an MIT-licensed open-source tool (navox-labs/network: LinkedIn-only, single-user, 2D, for job seekers). It has features we lack. We are **re-implementing the ideas in our own code** (never copy its source; the hackathon accepts only new work) and making each stronger with what only we have: a shared multi-uploader web, real 2nd/3rd degree paths, Instagram, and intros through a mutual friend. Our audience is creators and solo operators, not only job seekers.

| Their feature | Our version |
|---|---|
| Tie strength from messages, endorsements, recommendations, invitations, with HIGH/MEDIUM/LOW confidence | Same signals, counted in the browser (message text is never kept or sent), feeding edge strength, a `confidence` level and a `tie` category. Makes the "warmest path" real. |
| Network position: bridge / anchor / explorer / dormant | `NetworkRole` on the viewer's direct contacts, computed from our field taxonomy and the real web (a bridge is a contact who opens people or fields the viewer cannot otherwise reach). |
| Gap analysis (bridging vs bonding) | `GapAnalysis`: scores, per-field coverage, and insights that name the people who can close each gap. |
| Company search: who do I know at X | `CompanyReach`: direct contacts **and** people one intro away, each with the friend who can introduce. |
| Outreach queue with openers | `OutreachTarget[]`: direct contacts worth re-activating **and** 2nd-degree people through an introducer. |
| AI draft message + coach (user pastes own key) | Server-side Claude via `ANTHROPIC_API_KEY`; template fallback when no key, so everything works without AI. |
| (none) | **Campaigns**: advertisers post a campaign; we auto-match the viewer with collaborators who fit the niche and are one friend away, and draft the intro and a video script. |

## New shared types (already added)
- `src/lib/types.ts`: `LiSignals`, `Confidence`, `TieCategory`, `NetworkRole`; optional `signals` on `LiConnectionRow` and `Edge`; optional `confidence`/`tie` on `Edge`, `PathStep`; optional `confidence` on `GraphLink`; optional `role`/`tie`/`confidence` on `GraphNode`.
- `src/lib/api-client.ts`: `PersonLite`, `OutreachTarget`, `CompanySummary`, `CompanyReach`, `GapAnalysis`, `DraftRequest`/`DraftResult`, `CoachRequest`/`CoachResult`, `AiStatus`, `Campaign`, `NewCampaign`, `CampaignFit`, `CampaignListItem`, `CampaignMatch`, `CampaignDetail`, `CampaignScript`, and matching `api.*` methods.

## Privacy rule for signals (hard requirement)
Message text, subjects, and conversation ids are read only inside the browser to count messages per connection and are then discarded. Only the numbers in `LiSignals` leave the device. Tests must prove no message text reaches the output.

## File ownership (phase 2)
| Area | Owner | Paths |
|---|---|---|
| Parsers + upload UI | parsers agent | `src/lib/parsers/**`, `sample-data/**`, `public/samples/**`, `src/components/upload/**`, `src/app/upload/**` |
| Web engine | engine agent | `src/lib/taxonomy.ts`, `src/lib/normalize.ts`, `src/lib/graph/**` |
| Store, API, AI, seed | api agent | `src/lib/store/**`, `src/lib/ai/**`, `src/app/api/**` except `src/app/api/campaigns/**`, `scripts/**`, `seed/**` |
| Explorer UI | explorer agent | `src/components/web3d/**`, `src/components/explorer/**`, `src/app/explore/**` |
| Campaigns | campaigns agent | `src/lib/campaigns/**`, `src/app/api/campaigns/**`, `src/app/campaigns/**`, `src/components/campaigns/**`, `src/components/landing/**`, `src/app/page.tsx`, `campaign-seed/**` |

## Module interfaces (phase 2)

### Engine additions — exported from `src/lib/graph/index.ts`
```ts
export function getOutreach(index: GraphIndex, viewerId: PersonId, limit?: number): OutreachTarget[];
export function listCompanies(index: GraphIndex, viewerId: PersonId, search?: string, limit?: number): CompanySummary[];
export function getCompanyReach(index: GraphIndex, viewerId: PersonId, hubId: HubId): CompanyReach;
export function analyzeGaps(index: GraphIndex, viewerId: PersonId): GapAnalysis;
export function getDirectContacts(index: GraphIndex, viewerId: PersonId): { person: Person; strength: number; tie: TieCategory; confidence: Confidence; role: NetworkRole }[];
/** Compact, name-safe summary of the viewer's web for AI prompts (counts, top fields, top introducers, gaps). No emails. */
export function buildCoachContext(index: GraphIndex, viewerId: PersonId): Record<string, unknown>;
```
Existing behaviour changes: `buildIndex` merges `signals` from all attesting uploads onto the li edge and uses them in strength; sets `Edge.confidence` and `Edge.tie`; `getGraphFor` fills `GraphNode.role/tie/confidence` for the viewer's direct contacts and `GraphLink.confidence`; path steps carry `confidence`/`tie`. Rows without signals must score exactly as plausibly as before (confidence `low`), so existing seed assertions about structure still hold.

### Store additions — `src/lib/store/index.ts`
`GraphStore` gains: `getIndex(): Promise<GraphIndex>`, `outreach(viewerId, limit?)`, `companies(viewerId, search?, limit?)`, `companyReach(viewerId, hubId)`, `gaps(viewerId)`, `coachContext(viewerId)`. `validate.ts` must accept and sanitise `signals` (numbers capped, booleans, enum, ISO date; drop anything else).

### AI — `src/lib/ai/index.ts` (server only)
```ts
export function aiEnabled(): boolean;                       // true when ANTHROPIC_API_KEY is set
export function generateText(opts: { system: string; prompt: string; maxTokens?: number; history?: CoachMessage[] }): Promise<string | null>; // null when disabled or on any error; never throws
```
Uses the official Anthropic SDK, model from `WEFT_MODEL` env, default `claude-opus-5-5`. A request timeout of about 20 s. Never log prompts containing contact data.

### HTTP API additions
| Route | Returns |
|---|---|
| `GET /api/outreach?viewer&limit` | `OutreachTarget[]` |
| `GET /api/companies?viewer&search&limit` | `CompanySummary[]` |
| `GET /api/company?viewer&hub` | `CompanyReach` |
| `GET /api/gaps?viewer` | `GapAnalysis` |
| `GET /api/ai` | `AiStatus` |
| `POST /api/draft` (`DraftRequest`) | `DraftResult` (AI when enabled, else a good template; never invents facts beyond the path data) |
| `POST /api/coach` (`CoachRequest`) | `CoachResult` (AI when enabled; else a rule-based answer built from gaps/outreach, plus 3 suggested questions) |
| `GET /api/campaigns?viewer` | `CampaignListItem[]` |
| `POST /api/campaigns` (`NewCampaign`) | `Campaign` |
| `GET /api/campaigns/[id]?viewer` | `CampaignDetail` |
| `POST /api/campaigns/[id]/script` (`{ viewer, partner }`) | `CampaignScript` |

### Campaigns rules
- A match is a **partner** who fits the campaign niche and is **exactly one friend away** from the viewer on a social web (LinkedIn or Instagram), with the **mutual** friend named. Never match strangers with no mutual, and never match direct contacts as "new" partners (those may be listed separately as "people you already know who fit").
- Score = niche fit × strength of viewer–mutual × strength of mutual–partner. Reasons in plain words.
- The intro bonus is paid for collaborations made through a mutual friend; show it in the UI.
- Script: AI via `generateText` when enabled, template otherwise. If the advertiser gave `referenceNotes`, the script follows that structure. We do **not** scrape or analyse videos in this phase and must not pretend to.
- Campaigns persist to `data/campaigns.json`; seed campaigns in `campaign-seed/*.json` (about 5, across niches, fictional brands).

## UI additions
- Explorer: views for **Outreach** (queue), **Companies** (search → who can get you in), **Gaps**, and **Coach** (chat); tie/confidence/role shown on the person panel; role filter and colouring option in the 3D web; the intro modal uses `api.draft` with a "Rewrite with AI" action when `api.aiStatus()` is enabled; a top-bar link to `/campaigns`.
- Upload: accept the extra LinkedIn files, show what signals were found, and say plainly that message text never leaves the device.
- `/campaigns`: list with fit and match count, campaign page with matches (partner, mutual friend, why, intro draft, script), and a "Post a campaign" form. Landing page gets a short campaigns section and nav link.
- README credit line (coordinator will add): ideas adapted from navox-labs/network (MIT).

## Definition of done
Same as v1: no type errors in your files, all tests pass (`npm test`), final report of at most 20 lines.
