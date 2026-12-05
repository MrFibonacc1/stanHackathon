# Graph lenses and the reach roadmap

Two features. Backend: this session. UI: the UI session. Shared types are in `src/lib/types.ts` (`LensId`, `LensRank`, `FilterState.lens/lensLimit`, `GraphData.stats.lens`) and `src/lib/api-client.ts` (`LensInfo`, `RoadmapRequest`, `Roadmap*`, `api.graph(viewer, { lens })`, `api.lenses`, `api.roadmap`).

## 1. Lenses: ranked collections that shrink the web
The full web is too many people. A lens picks the top N people for one question and the graph shows only them, the viewer, and the real links between them (plus the friends a path needs, so nothing floats unconnected). Switching lens refetches the graph.

| Lens | Ranks | Value label | Honest note |
|---|---|---|---|
| `compatible` | `findMatches` score: shared school, company, field, topics, follows, niches, boosted by reachability | "92% compatible" | |
| `followed` | Instagram followers **we can see** (followers lists in uploads; for an uploader that is their real count) | "1,240 followers seen" | LinkedIn exports have no follower counts; counts for non-uploaders are only who in this web follows them |
| `warmest` | the viewer's direct contacts by tie strength (messages, endorsements, mutual follows, age) | "Strong · messaged both ways" | |
| `bridges` | direct contacts who open the most people the viewer can't otherwise reach | "Opens 41 new people" | |
| `one_intro` | 2nd-degree people by the strength of the best introducer route | "Ask Priya" | |
| `on_weft` | people who uploaded their own data | "On Weft" | |

- `GET /api/graph?...&lens=<id>&lensLimit=<n>` (default 50, max 200) returns the slice plus `stats.lens.ranked` (best first). Unknown lens → 400. `web`, `fields` and `search` still filter before ranking.
- `GET /api/lenses?viewer` returns `LensInfo[]` with counts and notes, so the UI can grey out empty lenses.

## 2. Roadmap: a plan to reach someone out of reach
Input: a person in the web, or a free-text description of someone not in it, an optional goal and a horizon (4, 8 or 12 weeks). Output: `Roadmap` with
- **distance today** (real path or "not reachable yet"),
- a **ladder**: real people in the web, each a step nearer the target (people who know the target, then people who know those people; or, for an outside target, the closest people in the target's field/company),
- **stages** (get closer → build visibility with content → make the ask), each with week-numbered steps naming real people,
- **content ideas** in the target's niche, linked to viral tracker videos (`videoIds`) when the niche matches (sample videos are allowed but the UI labels them).

Rules: only real people, links and videos from the data; never invent shared history or claim the target knows anyone the data doesn't show; the user does every outreach themselves. With `ANTHROPIC_API_KEY` the steps' wording comes from Claude (grounded on the facts above, strict JSON, validated: unknown people or videos dropped); otherwise a solid template. `POST /api/roadmap` → `Roadmap`; 400 without target or targetText; 404 for an unknown target id.
