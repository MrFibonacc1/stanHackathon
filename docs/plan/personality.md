# Creator personality

User request (2026-12-05): make the personality step a proper personality test, or link to one on another site and let people import or enter the result. Work out everyone's type, then behind the scenes match people by the best personality fit together with niche and everything else.

## Model: Big Five
The Big Five (openness, conscientiousness, extraversion, agreeableness, neuroticism) is the most studied, replicated personality model; MBTI-style types are popular but less reliable, so they are accepted as an import and mapped onto the Big Five.

## Three ways in (all end as 0-100 trait scores)
1. Built-in test: the Mini-IPIP (Donnellan et al., 2006), 20 items from the public-domain IPIP pool, 4 per trait, 1-5 scale, reverse items 6-10 and 15-20. `GET /api/personality/test`.
2. Import Big Five percentages from another test (bigfive-test.com, Truity): `bigFive: { openness, conscientiousness, extraversion, agreeableness, neuroticism | emotionalStability }`.
3. Import a 16Personalities / MBTI type (`mbti: 'ENFP-T'`), mapped with McCrae & Costa (1989): E/I ~ extraversion, N/S ~ openness, F/T ~ agreeableness, J/P ~ conscientiousness, -A/-T ~ neuroticism. Marked `approximate`.

`POST /api/personality { viewer, token?, answers | bigFive | mbti }` → `PersonalityProfile` with an archetype (The Spark, The Explorer, The Planner, The Connector, The Anchor) and strengths. `GET /api/personality?person[&with=]` → profile or pair fit.

## Matching
Team-composition meta-analyses (Peeters et al. 2006; Bell 2007): teams do better with high agreeableness (the least agreeable member matters most) and high, similar conscientiousness; openness helps creative work; emotional stability helps; extraversion matters less, and it helps when someone brings the energy.
`compatibility` = 0.28 agreeableness (min-weighted) + 0.27 conscientiousness (mean, penalised by spread) + 0.17 openness + 0.13 stability + 0.15 energy (max extraversion, slightly less when everyone is very loud).
Used as a ranking nudge (x0.7 to x1.3; complementary roles such as performer + planner get a bonus, two of the same role a small penalty, x1 without profiles) in growth partner matching (with a reason line when the fit is good) and team selection (whole-team fit). Never a filter. Seed personas have demo profiles.

## Extra demo creators (2026-12-06)
`seed/09-12` are hand-written gaming creators who play different parts on camera (Noah: skeptic, Ava: wildcard, Jay: hype/host, Iris: storyteller), linked to each other and to Lena and Maya on both sides (Maya's and Lena's seed files list them too, so ties are confirmed). `scripts/seed.ts` generates only 01-08: re-running it would drop those reverse links, so re-add them. The forced-structure test covers 01-08 only.

## On-camera parts (2026-12-06)
User: teams are about parts IN the video ("one person says this, one says that, one reacts this way"), not editor/planner jobs (Stan's own tools edit and plan). `src/lib/personality/roles.ts`: host, hype, skeptic, reactor, storyteller, wildcard, each scored from Big Five; a team gets the best distinct parts; parts that play off each other (host + reactor, hype + skeptic, storyteller + reactor...) score higher, and two people who want the same part score lower. `CampaignTeam.members[].videoRole { id, label, why }`; team ideas name each person's part in every beat.
