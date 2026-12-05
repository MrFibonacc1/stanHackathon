# Growth campaigns

A creator (no brand) starts a "growth campaign" from the Campaigns section. Weft finds the people they are most compatible with for a collab and gives each pair 2-3 viral video ideas they can make together so both grow.

- **Category**: chosen, else the creator's detected main niche (creator niche detection), else their strongest field mapped to a `CAMPAIGN_CATEGORIES` id.
- **Partners**: scored on compatibility (shared/related niches from detected niche profiles, fields, interests, topics, accounts both follow: reuse `findMatches` and the campaign niche fit) × reachability (already know them: good; one friend away: good, with the mutual named; further or unreachable: excluded) × audience fit (Instagram followers seen of similar size count more, so neither side only gives). Never the viewer; every pair and path real.
- **Ideas**: built from the viral tracker's top videos in the pair's shared or adjacent niches (`inspirationVideoIds`), each with a hook, format, who does what, and why it works. With `ANTHROPIC_API_KEY`, Claude writes them from those facts (strict JSON, validated: unknown video ids dropped); otherwise templates per format. Never claim a video is real when it is sample data (the UI labels it).
- **Intro**: a template message to the partner (hop 1) or to the mutual friend (hop 2), using real path facts.
- `POST /api/growth` creates and stores the campaign (`<data>/growth.json`); `GET /api/growth?viewer` lists the viewer's; `GET /api/growth/[id]`; `POST /api/growth/[id]/ideas` regenerates one partner's ideas. Member check like invites (seed personas allowed without a token in the demo).
