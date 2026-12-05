# Intro requests and vouches

User request (2026-12-05): with the AI, find someone matching your criteria, show the closest matches, the best connections and the best ways to meet them. Then both sides get a request with an incentive, and the middleman (the connection between you) can step in and approve: "yes, this person is reliable / good to work with". Vouching also improves the person's score.

## Flow
1. Ask Stan (agent) or the person panel returns matches with `via` (best introducer). "Ask for an intro" → `POST /api/intros { viewer, token?, target, introducer?, note? }`.
   - Already directly connected (LinkedIn or mutual follow): no middleman, status `awaiting_target`.
   - Otherwise the best-ranked mutual connection who is a member is the introducer (or the one picked), status `awaiting_introducer`. If none of the mutual connections are members: 409 asking to invite them first.
2. Introducer: `POST /api/intros/[id] { action: 'approve' | 'decline', vouch?, note? }`. Approve moves it to the target; `vouch: true` records a vouch for the requester. If the target is not a member yet, approving sends them the introducer's invite (existing invite + referral flow; `inviteCode`).
3. Target: `accept` or `decline`. Requester can `withdraw` while open.
4. `GET /api/intros?viewer` (token in `x-weft-token`) → `{ outgoing, toApprove, incoming, earned }`.

## Incentives (placeholders, `final: false`, no money moves)
Introducer $10 and target $5 when the target accepts (`INTRO_INTRODUCER_USD`, `INTRO_TARGET_USD`, `INTRO_TERMS_FINAL`).

## Vouches
- `POST /api/vouches { viewer, token?, about, note? }`, `DELETE` to remove, `GET /api/vouches?person` (public).
- Only people with a real two-sided tie (LinkedIn connection or mutual Instagram follow) can vouch; one per pair; never for yourself.
- Credit score: new creator factor "Vouches", up to +30 with diminishing returns. Accepted intros count as "intros made" in the introducer's network contribution.

Records: `<data>/intros.json` (mirrored to Supabase). Members prove identity with their delete token; seed personas may act without one in the demo.
