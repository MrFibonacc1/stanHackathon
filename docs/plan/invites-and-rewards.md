# Invites and referral rewards

Problem: the person you want to meet is in your web (a contact of a contact) but not on Weft. The friend who links you can invite them; when they join, that friend earns a referral reward and the person who wanted the intro gets a discount. Amounts are not decided yet: they are config (`REFERRAL_INVITER_USD`, default 5; `REFERRAL_REQUESTER_DISCOUNT_PCT`, default 10) and `RewardTerms.final` is false until `REFERRAL_TERMS_FINAL=true`, so the UI must call them placeholders. **No money moves:** this is a ledger of pending/earned rewards; payouts come later (e.g. Stripe) and need the team's decision.

Flow
1. Maya wants Sara (not on Weft); Priya links them. Maya asks Priya for an intro (existing draft) and can include an invite suggestion.
2. Priya (a member) creates an invite: `POST /api/invites { inviter, inviterToken, target, requestedBy?, note? }` → `Invite` with a code and the link path `/join/<code>`. Pending reward entries are written: referral for the inviter, discount for the requester.
3. Sara opens `/join/<code>` (UI) → `GET /api/invites/<code>` returns `PublicInvite` (names and terms only) → she uploads with `inviteCode` in the payload.
4. On upload, if the code is valid, unexpired and the new uploader's identity matches the invite's target (LinkedIn slug or Instagram handle), the invite becomes `joined` and both entries become `earned`. If the code matches but the identity does not, the upload still succeeds and no reward is paid. Any other open invites for the same person expire (one reward per new member, first invite wins: the one whose code was used, else the oldest).
5. `GET /api/rewards?uploader&token` returns the member's `RewardsSummary`.

Rules: inviter must be a member (uploader) proving it with their delete token; target must be a person in the web who is not a member, and not the inviter; requester (if any) must be a member; one open invite per inviter+target (re-creating returns the existing one); invites expire after 30 days; at most 20 new invites per inviter per day; seed personas can be inviters/requesters in the demo but never targets. Stored in `<WEFT_DATA_DIR or ./data>/invites.json` (git-ignored).
