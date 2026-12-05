# Two entries (creators and advertisers), business learner, viral features, funded campaigns, team matching

User request (2026-12-05, verbatim intent): two different entries, one for users like influencers and one for advertisers. Advertisers create campaigns. When they create a campaign they also see "viral features" to add to their product, which only works after a learner about their business: they tell us what it does, we learn and research their niche, then find potential viral ideas to make the product better. Advertisers create campaigns for a set amount of money. On the influencer side, depending on whether several people are needed or what the trend suggests, the app matches people automatically with the closest match and splits the campaign evenly, and first-timers get an incentive to take the risk. Then: a credit score for each person, and a deep bug bash on everything built so far.

Backend: the original session. UI: the UI session. Shared types go in `src/lib/api-client.ts` (section "advertisers and teams").

## 1. Two entries
- `AccountRole = 'creator' | 'advertiser'`. Creators are today's members (uploaders, PersonId + delete token).
- Advertisers are a new account type with no network data: `POST /api/advertisers { name, website?, email? not stored }` → `{ advertiserId: 'adv:<random>', token }`; the browser keeps it (UI: `localStorage` key `weft.advertiser`). Token checked in constant time on every advertiser route. A demo seed advertiser ("Lanternfish Games", fictional) exists so the demo works without signing up.
- Landing/upload: the UI offers "I'm a creator" (today's flow) and "I'm a brand" (advertiser onboarding).

## 2. Business learner
- `POST /api/advertisers/[id]/learn { description, website?, audience?, productType?, links?[] }` → `BusinessProfile`: category (a `CAMPAIGN_CATEGORIES` id), sub-niche, audience, value proposition, keywords, competitors/alternatives, research notes with sources, `source: 'ai' | 'keywords'`, `status: 'ready'`.
- With `ANTHROPIC_API_KEY`: Claude with the server web search tool (`web_search_20260209`, limited `max_uses`) researches the business and its niche; output is strict JSON, sources kept as title + URL; nothing invented beyond what the description and sources say. Without a key: keyword inference from the description against the niche keyword lists, no sources, and the profile says research was not run.
- The profile can be edited by the advertiser (`PATCH`), and re-learning keeps their edits.

## 3. Viral features (only after the learner)
- `GET /api/advertisers/[id]/viral-features` → 409 until a `BusinessProfile` exists; then `ViralFeature[]`: product features that make the product more shareable in its niche (e.g. "shareable result card", "duet-able challenge mode", "creator referral link"), each with what it is, why it would spread (grounded in the viral tracker's top videos in the niche, `exampleVideoIds`, sample ones labelled), effort (small/medium/large), and the campaign hook it enables. Claude when a key is set (validated JSON), templates per niche otherwise. Regenerate on request.
- The campaign creation response also returns the top 3 viral features for that campaign's category.

## 4. Campaigns for a set amount of money
- Advertiser campaign create: `POST /api/advertisers/[id]/campaigns` with title, brief, category, platforms, **budget (fixed total USD)**, payout model (`per_1k_views` with `ratePer1k`, or `fixed_per_creator`), `teamSize` (1-5, or `auto` = let the trend decide), deadline. Stored with `advertiserId`, `status: 'active'`, `spent: 0`. Appears on the creator Campaigns board.
- **No money moves**: the budget is a commitment recorded in a ledger; real payments (e.g. Stripe) need the team's decision later. The UI must not say "paid" or take card details.
- Advertiser dashboard data: `GET /api/advertisers/[id]/campaigns` with joined creators/teams and budget remaining.

## 5. Team matching on the creator side
- A campaign needs several creators when `teamSize > 1`, or when `teamSize` is `auto` and the niche's trending videos favour multi-person formats (duets, skits with 2+ people, challenges), detected from the viral tracker (titles/format tags) or the campaign brief.
- `GET /api/campaigns/[id]/team?viewer` → `CampaignTeam`: the viewer plus the closest matches to fill the team, chosen for niche fit, compatibility with each other, and reachability (prefer people the viewer knows or reaches through one friend, so introductions are warm), with a plain reason and the trend reason.
- **Even split**: the campaign's per-team payout is split evenly between members (`split[].sharePct`, `amountUsd` = budget slice ÷ team size).
- **First-timer incentive**: members with no previous campaign get a bonus (config `FIRST_CAMPAIGN_BONUS_USD`, default 25, placeholder, `final: false`) funded by the platform, shown as an incentive to take the risk.
- `POST /api/campaigns/[id]/team/join` records the viewer's acceptance (member token; seed personas allowed in demo).

## 6. Credit score (added by the user: "each person can have a social credit, the better they perform or more campaigns they do. each person can have a credit score")
- Every creator (member) has a **Weft credit score**, 300-850 so it reads like a familiar credit score, plus a band (New, Building, Good, Great, Excellent). Brands get one too, built from paying fairly and on time (once payouts exist; until then from campaigns completed and creators' ratings).
- Inputs, each shown to the person as a factor with its effect (no hidden factors):
  - campaigns completed (more counts more, with diminishing returns),
  - performance: delivered views/engagement versus the campaign's typical result, from the viral tracker or reported stats,
  - reliability: accepted vs completed, on-time delivery,
  - collaboration: ratings from teammates and brands after a campaign (1-5, one per pair per campaign, no self-rating),
  - network contribution: invites that joined, intros made,
  - tenure (light weight).
- **New people start at a neutral 600 ("New")**, never below average for having no history, so first-timers are not shut out (they also get the first-campaign bonus). Scores move gradually (smoothing) and recent activity counts more.
- Uses: shown on profiles and team cards; a small boost in team matching and growth partner ranking; brands can set a minimum score for a campaign (optional). Never used to exclude people from seeing campaigns.
- Records: `CampaignOutcome` (campaign, creator, delivered stats, on time, completed) and `Rating` entries, stored in the JSON store; `GET /api/credit?person` → `CreditScore { score, band, factors[], history[], updatedAt }`; `POST /api/campaigns/[id]/complete` (brand records an outcome) and `POST /api/campaigns/[id]/rate` (participants rate each other). Seed personas get a believable demo history so scores vary.
- Fairness: explainable, capped influence of any single rating, ratings only from people who actually worked together, and a way to see every factor.

## 7. Bug bash
After the features land: a broad, adversarial review of everything (parsers, engine, store, API routes, agent, invites, campaigns, growth, niche, viral tracker, and the UI pages via the browser) looking for crashes, wrong data, broken flows, security issues (tokens, input validation, injection into AI prompts), and demo-breaking problems; fix what is found with tests; report what was fixed and what remains.
