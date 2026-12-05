# Campaign-specific trends

User request (2026-12-05): search YouTube for trends specific to each campaign, e.g. for an indie multiplayer hide-and-seek game: "hide and seek multiplayer game funny", "prop hunt funny moments", "indie multiplayer game with friends", instead of only the generic niche search ("gaming shorts").

- On campaign create (brand or public post), 2-3 search phrases about the campaign's format and genre, never the brand/product name. Claude writes them with ANTHROPIC_API_KEY; otherwise a fallback finds known genres in the brief (hide and seek, prop hunt, air fryer, skincare...) and adds the category's popular formats (funny moments, with friends, recipe, tutorial...), plus the category search.
- They run once after the response: YouTube search (short videos, English, last 30 days, most viewed, 25 results) + videos.list. Uses 2-3 of the 100 daily searches; keeps 10 searches free for the daily niche discovery; stops when the quota runs out.
- Found videos go into the viral tracker (scored per niche) and are linked to the campaign in `<data>/campaign-trends.json`.
- Used for: auto team size (campaign videos first), the brand's viral features (its campaigns' videos first).
- `GET /api/campaigns/[id]/trends` → queries, source, status, videos. `POST` (brand token) re-runs, at most once a day. Demo campaigns are never searched (GET shows what would be searched).
