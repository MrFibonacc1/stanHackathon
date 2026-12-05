# Data formats spec: LinkedIn + Instagram exports (browser-side parsing)

Researched 2026-12-05. Confidence tags: **[V]** verified against a live source this week, **[K]** well-known from many community parsers but not re-verified against a fresh export, **[U]** unverified / best guess. Every parser must be tolerant: match headers and keys case-insensitively, never index by column position, never throw on a missing field.

> **Time-critical [V]:** LinkedIn's help page (answer/a1339364) states that beginning **December 20, 2026** the connections export drops **email address, current company and title**; what remains is name, profile URL and connection date. Exports requested now still have Company/Position. The parser MUST treat `Company`, `Position`, `Email Address` as optional columns, and the graph must still work with name + URL + date only.

---

## 1. LinkedIn "Get a copy of your data"

### 1.1 How the user requests it [V]
Desktop web only (not offered in the mobile app): **Me (avatar, top bar) -> Settings & Privacy -> Data privacy (left rail) -> "How LinkedIn uses your data" -> Get a copy of your data** (the help page also calls it "Download your data"). Direct link: `https://www.linkedin.com/mypreferences/d/download-my-data` [K].

Two choices on that screen:
| Option | What to tick | Wait | Contains |
|---|---|---|---|
| "Want something in particular?" | **Connections** (plus optionally Profile, Invitations, Messages, Recommendations) | Email "within minutes" per help text. Note the same page's table lists Connections under "within 48 hours" [V]; in practice ~10-15 min [K] | Only the ticked files |
| "Download larger data archive..." | n/a | Email within 24 h [V]; often arrives in two parts: a fast partial zip (~10 min) then the full one [K] | Everything |

Download link is valid **72 hours** after the email [V]. Only 1st-degree connections are exported [V]. UI copy for demo: "Tick only Connections, press Request archive, refresh the page after ~10 minutes, then Download archive." For the live demo, have exports pre-downloaded and ship a bundled sample dataset; do not depend on the wait.

### 1.2 Zip layout [K]
- Names: `Basic_LinkedInDataExport_MM-DD-YYYY.zip` (fast/partial) and `Complete_LinkedInDataExport_MM-DD-YYYY.zip` (full). Sometimes downloaded as `.zip.zip`.
- CSVs sit at the **zip root** (no wrapping folder). The full archive adds subfolders (`Jobs/`, `Articles/`, `Verifications/`, `Learning/` ...) which we ignore. macOS users may re-zip a folder, adding one wrapper directory and `__MACOSX/` + `.DS_Store` entries: match on **basename**, skip `__MACOSX/` and dotfiles.
- Encoding UTF-8, usually no BOM (strip one anyway). Line endings may be LF or CRLF. Multi-line quoted fields occur (message bodies, summaries).

### 1.3 Files and headers
Headers below are [K] (stable across years of community parsers) unless marked. Look columns up by normalized name (`trim().toLowerCase()`).

**Connections.csv** (v1: required)
- Starts with a **preamble**, then a blank line, then the header:
  - line 1: `Notes:`
  - line 2: one long quoted sentence beginning `"When exporting your connection data, you may notice that some of the email addresses are missing. ...` (contains URLs and commas)
  - line 3: empty
  - line 4: header
- Header today: `First Name,Last Name,URL,Email Address,Company,Position,Connected On`
- Header after 2026-12-20 [U, inferred from V statement]: likely `First Name,Last Name,URL,Connected On`; the Notes preamble may also disappear or change text.
- Older exports (pre-2021) had no preamble and no `URL` column.
- `URL`: `https://www.linkedin.com/in/<slug>` (no trailing slash usually; slug may be percent-encoded for non-ASCII, may end in a hash like `-1a2b3c45`).
- `Email Address`: empty for the vast majority (only present if the connection allows it) [V]. We drop it regardless.
- `Connected On`: `DD Mon YYYY` e.g. `05 Dec 2024` (English month abbreviations even for non-English UI [K]). Parse manually, not with `new Date(str)`.
- Rows with **all of First Name, Last Name, URL empty** exist (deactivated/hibernated accounts); Company/Position may also be empty. Names may contain emoji, credentials (`"Jane Doe, PhD"` quoted), all-caps.
- Parse strategy: read text -> strip BOM -> scan the first 15 lines for the first line matching `/^"?first name"?\s*,/i` -> slice from there -> `Papa.parse(slice, {header:true, skipEmptyLines:'greedy', transformHeader: h => h.trim()})`. If no such line is found, try parsing from line 0 and check for a `first name` column.

**Profile.csv** (v1: use for the uploader's own node; one data row)
`First Name,Last Name,Maiden Name,Address,Birth Date,Headline,Summary,Industry,Zip Code,Geo Location,Twitter Handles,Websites,Instant Messengers`
- Does **not** contain the uploader's own profile URL. `Summary` can be multi-line. Keep: First/Last Name, Headline, Industry, Geo Location. Drop the rest.

**Positions.csv** (v1: optional enrichment of own node)
`Company Name,Title,Description,Location,Started On,Finished On` : dates are `Mon YYYY` (e.g. `Jan 2022`) or just `YYYY`; empty `Finished On` = current.

**Education.csv** (v1: optional enrichment)
`School Name,Start Date,End Date,Notes,Degree Name,Activities` : dates usually `YYYY` or `Mon YYYY`.

**Skills.csv** (v1: optional) single column `Name`.

**Invitations.csv** (v1.5: nice to have; available in the fast export [V])
`From,To,Sent At,Message,Direction,inviterProfileUrl,inviteeProfileUrl`
- `Direction` is `OUTGOING` or `INCOMING`; `Sent At` like `12/5/24, 3:04 PM`. Covers pending/recent invitations only (roughly last 6 months), not history.
- Useful trick: on an `OUTGOING` row, `inviterProfileUrl` is the **uploader's own profile URL** (the only cheap place to get it besides messages).

**messages.csv** (skip for v1; large, sensitive; slow export)
`CONVERSATION ID,CONVERSATION TITLE,FROM,SENDER PROFILE URL,TO,RECIPIENT PROFILE URLS,DATE,SUBJECT,CONTENT,FOLDER` (newer exports may append `ATTACHMENTS`, `IS MESSAGE DRAFT` [U]). `DATE` = `YYYY-MM-DD HH:MM:SS UTC`. If ever used: only count messages per counterpart URL as edge weight; never store `CONTENT`.

**Others**
| File | Header [K] | Verdict |
|---|---|---|
| `Recommendations_Received.csv` / `Recommendations_Given.csv` | `First Name,Last Name,Company,Job Title,Text,Creation Date,Status` | v2: strong-tie flag by name match (no URL column) |
| `Endorsement_Received_Info.csv` | `Endorsement Date,Skill Name,Endorser First Name,Endorser Last Name,Endorser Public Url,Endorsement Status` | v2: edge weight, has URL |
| `Endorsement_Given_Info.csv` | `Endorsement Date,Skill Name,Endorsee First Name,Endorsee Last Name,Endorsee Public Url,Endorsement Status` | v2 |
| `Company Follows.csv` (note the space) | `Organization,Followed On` | skip |
| `Contacts.csv` / `ImportedContacts.csv`, `Email Addresses.csv`, `PhoneNumbers.csv`, `Registration.csv`, `Logins.csv` | n/a | **never read** (third-party PII) |

**v1 recommendation:** Connections.csv only is sufficient. If present, also read Profile.csv (+ Positions/Education/Skills for own node) and Invitations.csv (own URL only). After Dec 20 the company clustering signal is gone from new exports, so do not make "group by company" the only layout.

---

## 2. Instagram "Download/Export your information" (Accounts Center)

### 2.1 How the user requests it
Labels drift (Meta is renaming "Download your information" -> "Export your information", and "Accounts Center" -> "Meta Account" for some users) [V via third-party guides; Meta's own help page was not machine-readable].
- App: **Profile -> menu (three lines) -> Accounts Center -> Your information and permissions -> Export your information (a.k.a. Download your information) -> Create export -> pick the Instagram profile -> Export to device**.
- Web: `https://accountscenter.instagram.com/info_and_permissions/dyi/` [K].
- Then: **Customize information -> Clear all -> tick "Followers and following" (under Connections)** and, if offered, "Personal information"; **Date range: All time** (the default is often "Last year", which silently truncates the lists); **Format: JSON** (default is HTML); Media quality: Low -> **Start export**. Password re-entry is required.
- Wait: a followers-only JSON export typically arrives in minutes to an hour [K]; guides quote "a few hours" and up to 14 days worst case; full exports with media take much longer. The download link expires after **4 days**. Same demo advice: pre-download, ship sample data.
- If the user picked HTML they get `followers_1.html`, `following.html`. v1: detect and show "Re-export as JSON" (see 3.3 for an optional cheap fallback).

### 2.2 Zip layout
- Name: `instagram-<username>-YYYY-MM-DD-<random>.zip` [K]. **The username in the zip name is a useful fallback for the uploader's identity.** Large exports are split into several zips (`...-1.zip`, `-2.zip`); connections live in one of them.
- Current path [V]: `connections/followers_and_following/`. Older exports [V]: `followers_and_following/` at the zip root. Match by **basename within any directory whose path ends in `followers_and_following/`**; never use a glob that can cross `/` (a real bug in a community tool: `followers_.*` matched every sibling file).
- Files in that folder (present only if non-empty) [V names; K keys]:

| File | Top-level shape | Meaning |
|---|---|---|
| `followers_1.json`, `followers_2.json`, ... (old: `followers.json`) | **bare array** of entries; old `followers.json` = `{"relationships_followers":[...]}` | accounts following the user; split into shards for big accounts, concat all |
| `following.json` (some exports: `following_1.json`, `_2`) | `{"relationships_following":[...]}` | accounts the user follows |
| `close_friends.json` | `{"relationships_close_friends":[...]}` | close friends (strong-tie flag) |
| `pending_follow_requests.json` | `{"relationships_follow_requests_sent":[...]}` | requests the user sent, still pending |
| `recent_follow_requests.json` | `{"relationships_permanent_follow_requests":[...]}` | recent sent requests |
| `follow_requests_you've_received.json` | `{"relationships_follow_requests_received":[...]}` | incoming requests |
| `recently_unfollowed_profiles.json` (old: `..._accounts.json`) | `{"relationships_unfollowed_users":[...]}` | skip |
| `blocked_profiles.json`, `restricted_profiles.json`, `hide_story_from.json`, `removed_suggestions.json` | `{"relationships_blocked_users":[...]}` etc. | **skip, never display** |

### 2.3 Entry shape and known variations
Classic entry [V: `value`/`href`/`timestamp` inside `string_list_data`, empty `title`, empty `media_list_data`]:
```json
{ "title": "", "media_list_data": [], "string_list_data": [ { "href": "https://www.instagram.com/jane.doe", "value": "jane.doe", "timestamp": 1678886400 } ] }
```
Newer variation, reported for `following.json` and some request/blocked files since ~late 2025 [K/U: could not find a citable source this week, but handle it]: username moves to `title`, `value` is absent, and `href` gains `/_u/`:
```json
{ "title": "jane.doe", "string_list_data": [ { "href": "https://www.instagram.com/_u/jane.doe", "timestamp": 1731000000 } ] }
```
Rules:
- Unwrap: if root is an array use it; if root is an object, take the **first property whose key starts with `relationships_`** and whose value is an array (do not hard-code the key); also accept an object that directly has `string_list_data`.
- Username = first non-empty of: `string_list_data[0].value`, `title`, last path segment of `string_list_data[0].href` after removing an optional `_u/` prefix, query string and trailing slash. Then lowercase + validate `/^[a-z0-9._]{1,30}$/`; skip entries that fail.
- `string_list_data` can be missing or `[]` (deleted accounts): skip.
- `timestamp` = Unix **seconds** (follow date); `0` or missing means unknown. Guard: if value > 1e12 treat as ms.
- No display name, bio, or avatar is included for other people: the username is all we get.

### 2.4 Own profile: `personal_information/personal_information/personal_information.json` [K]
```json
{ "profile_user": [ { "title": "", "media_map_data": { "Profile Photo": { "uri": "media/other/123.jpg", "creation_timestamp": 1600000000 } },
  "string_map_data": {
    "Email": { "href": "", "value": "me@example.com", "timestamp": 0 },
    "Phone Number": { "href": "", "value": "+15550100", "timestamp": 0 },
    "Username": { "href": "", "value": "my.handle", "timestamp": 0 },
    "Name": { "href": "", "value": "My Name", "timestamp": 0 },
    "Bio": { "href": "", "value": "hello", "timestamp": 0 },
    "Gender": { "href": "", "value": "female", "timestamp": 0 },
    "Date of birth": { "href": "", "value": "2000-01-01", "timestamp": 0 },
    "Private Account": { "href": "", "value": "False", "timestamp": 0 } } } ] }
```
- Older path: `personal_information/personal_information.json` or `account_information/personal_information.json`.
- **`string_map_data` keys are localized** to the account language (e.g. `Nombre de usuario`) [K]. Fallback order for own username: `string_map_data.Username.value` -> zip filename regex `/^instagram-([a-z0-9._]+)-\d{4}-\d{2}-\d{2}/i` -> ask the user to type it (one text input). This file is absent when the user customized the export to followers only; that is the common case, so the fallback path must be solid.

### 2.5 Encoding quirk (mojibake) [V for Meta exports generally]
Meta JSON exports write UTF-8 bytes as individual `\u00XX` escapes, so after `JSON.parse` "é" appears as `Ã©` and emoji as `ð\u009f...`. Fix per string, post-parse:
```
if every charCode <= 0xFF and some charCode >= 0x80:
  try decoded = new TextDecoder('utf-8', {fatal:true}).decode(Uint8Array.from(s, c => c.charCodeAt(0)))
  on success use decoded, on throw keep s
```
Usernames are ASCII so unaffected; apply to `Name`, `Bio`, and any `title` used as display text. Some newer exports are already correct, which is why the fatal-decode guard matters.

---

## 3. Accepting input and detection

Accept multi-file drop/select: `.zip`, `.csv`, `.json` (and several at once, e.g. two zips or `followers_1.json` + `following.json`). Pipeline: expand zips with JSZip into virtual files `{path, basename, getText()}` (lazy: only call `async('string')` on matching entries; ignore media) -> classify each -> parse -> merge.

### 3.1 Classify by name (first), case-insensitive on basename
| Pattern | Type |
|---|---|
| `connections.csv` (also `Connections (1).csv`, `Connections-2.csv`: use `/^connections[\s\-_(\d)]*\.csv$/i`) | li.connections |
| `profile.csv`, `positions.csv`, `education.csv`, `skills.csv`, `invitations.csv` | li.* |
| `/^followers(_\d+)?\.json$/` | ig.followers |
| `/^following(_\d+)?\.json$/` | ig.following |
| `close_friends.json`, `pending_follow_requests.json`, `recent_follow_requests.json`, `follow_requests_you've_received.json` | ig.* |
| `personal_information.json` | ig.profile |
| zip named `/linkedindataexport/i` or `/^instagram-/i` | source hint only |

### 3.2 Content sniffing (when the name does not match, or to confirm)
Read the first ~4 KB.
- Bytes `PK\x03\x04` -> zip regardless of extension.
- Starts (after BOM/whitespace) with `Notes:` or contains a header line with `first name` + (`connected on` or `url`) -> li.connections. Header has `company name` + `started on` -> positions; `school name` -> education; `headline` + `first name` -> profile; `inviterprofileurl` -> invitations; `conversation id` -> messages (ignore).
- Starts with `[` or `{`: `JSON.parse` the whole file, then: key `relationships_following` -> ig.following; `relationships_followers` -> ig.followers; `relationships_close_friends` -> close friends; `relationships_follow_requests_sent` / `relationships_permanent_follow_requests` -> sent requests; `relationships_follow_requests_received` -> received; `profile_user` -> ig.profile; **root array whose first element has `string_list_data`** -> ig.followers (the only bare-array file). Any other `relationships_*` -> ignore.
- Starts with `<` and contains `instagram.com/` -> IG HTML export -> show the "re-export as JSON" message.
- Otherwise: "unrecognized file" chip, non-fatal.

### 3.3 Optional HTML fallback [U]
IG HTML lists are anchors: collect `a[href*="instagram.com/"]`, take the username from the href (strip `_u/`). Cheap to add with `DOMParser`; only if time permits.

### 3.4 Result reporting
Return per-file `{type, rows, skipped, warnings[]}` so the UI can show "Connections.csv: 1,243 people (12 rows skipped: no name/URL)". An upload with zero recognized files is an error with the request instructions above.

---

## 4. Normalization

### 4.1 Person record (shared)
```
id            "li:<slug>" | "ig:<username>"        stable, deterministic
source        "linkedin" | "instagram"
displayName   LI: "First Last" trimmed, collapsed spaces; IG: "@username"
handle        LI slug | IG username
profileUrl    canonical URL (rebuilt, not copied)
company?      LI Company  (may be absent after 2026-12-20)
title?        LI Position (may be absent after 2026-12-20)
connectedAt?  ISO date (LI Connected On; IG follow timestamp)
relation      LI: "connection"; IG: "mutual" | "follower" | "following"
flags?        closeFriend, requestSent, requestReceived
```
**LinkedIn id:** take `URL` -> `new URL()` in try/catch -> require host ending `linkedin.com` and path `/in/<slug>` -> `decodeURIComponent(slug)` (fall back to raw on error) -> strip trailing `/` -> lowercase -> `li:<slug>`. Canonical URL `https://www.linkedin.com/in/<encodeURIComponent(slug)>`. If URL missing but a name exists: `li:anon:<fnv1a(first|last|connectedOn|company)>` and no profileUrl. If name and URL both missing: skip and count.

**Instagram id:** `ig:<username lowercased>`. Canonical URL `https://www.instagram.com/<username>/`. Relation = set logic: in followers and following -> `mutual`; only one -> that one. `connectedAt` = the earlier of the two timestamps when both exist.

**Cross-source matching:** none in v1. There is no shared key (name vs handle); fuzzy matching will produce embarrassing false merges on stage. Keep two clusters joined only through the uploader node.

### 4.2 Fields to DROP (never put in state, storage, logs, or network)
LinkedIn: `Email Address`; Profile `Address`, `Birth Date`, `Zip Code`, `Maiden Name`, `Twitter Handles`, `Websites`, `Instant Messengers`; all of messages content, Contacts/ImportedContacts, PhoneNumbers, Email Addresses. Instagram: `Email`, `Phone Number`, `Gender`, `Date of birth`, profile photo URI, blocked/restricted/hidden lists. Drop at parse time (do not carry the raw row object forward; build the record from an allow-list).

### 4.3 Uploader ("me") record
```
id           "me"
displayName  LI Profile First+Last  ||  IG Name (mojibake-fixed)  ||  "@igUsername"  ||  "You"
linkedin?    { slug? (from Invitations OUTGOING inviterProfileUrl), headline, industry, location (Geo Location),
               positions[] {company,title,start,end}, education[] {school,degree,start,end}, skills[] }
instagram?   { username, isPrivate? }
counts       { liConnections, igFollowers, igFollowing, igMutuals }
```
Every field optional; a lone Connections.csv yields `{id:"me", displayName:"You"}`.

---

## 5. Test fixtures (fake data)

**Connections.csv** (current format; includes preamble, quoted comma, empty email, emoji, blank row, duplicate)
```csv
Notes:
"When exporting your connection data, you may notice that some of the email addresses are missing. You will only see email addresses for connections who have allowed their connections to see or download their email address using this setting https://www.linkedin.com/psettings/privacy/email. You can learn more here https://www.linkedin.com/help/linkedin/answer/261"

First Name,Last Name,URL,Email Address,Company,Position,Connected On
Priya,Raman,https://www.linkedin.com/in/priya-raman-4b12a9,,Northwind Labs,Senior Data Scientist,05 Dec 2024
Marcus,"O'Neil, PhD",https://www.linkedin.com/in/marcusoneil,marcus@example.com,"Acme, Inc.",VP of Engineering,17 Nov 2023
Zoë 🚀,Müller,https://www.linkedin.com/in/zo%C3%AB-m%C3%BCller-77,,,Founder,01 Jan 2020
,,,,,,02 Feb 2019
Priya,Raman,https://www.linkedin.com/in/Priya-Raman-4b12a9/,,Northwind Labs,Senior Data Scientist,05 Dec 2024
```
**Connections.csv** (expected post-2026-12-20 shape, [U])
```csv
First Name,Last Name,URL,Connected On
Priya,Raman,https://www.linkedin.com/in/priya-raman-4b12a9,05 Dec 2024
```
**Profile.csv**
```csv
First Name,Last Name,Maiden Name,Address,Birth Date,Headline,Summary,Industry,Zip Code,Geo Location,Twitter Handles,Websites,Instant Messengers
Sam,Okafor,,"12 Fake St, Palo Alto",Mar 3,CS student at Example University,"Builder.
Second line of summary.",Computer Software,94301,"Palo Alto, California, United States",[samok],[PORTFOLIO:https://example.com],
```
**Positions.csv / Education.csv / Skills.csv / Invitations.csv**
```csv
Company Name,Title,Description,Location,Started On,Finished On
Northwind Labs,Software Engineering Intern,"Built things, shipped things",San Francisco Bay Area,Jun 2025,Sep 2025
Example University,Teaching Assistant,,Stanford,Jan 2026,
```
```csv
School Name,Start Date,End Date,Notes,Degree Name,Activities
Example University,2023,2027,,BS Computer Science,"Robotics Club, Hack Club"
```
```csv
Name
TypeScript
Graph Theory
```
```csv
From,To,Sent At,Message,Direction,inviterProfileUrl,inviteeProfileUrl
Sam Okafor,Lena Park,"11/20/26, 4:15 PM",,OUTGOING,https://www.linkedin.com/in/sam-okafor,https://www.linkedin.com/in/lenapark
Dev Shah,Sam Okafor,"11/02/26, 9:01 AM","Great meeting you!",INCOMING,https://www.linkedin.com/in/devshah,https://www.linkedin.com/in/sam-okafor
```
**followers_1.json** (bare array, classic entries)
```json
[
  { "title": "", "media_list_data": [], "string_list_data": [ { "href": "https://www.instagram.com/lena.park", "value": "lena.park", "timestamp": 1699900000 } ] },
  { "title": "", "media_list_data": [], "string_list_data": [ { "href": "https://www.instagram.com/dev_shah99", "value": "dev_shah99", "timestamp": 1712345678 } ] },
  { "title": "", "media_list_data": [], "string_list_data": [] }
]
```
**following.json** (wrapper; mixes classic and title-style entries)
```json
{ "relationships_following": [
  { "title": "lena.park", "string_list_data": [ { "href": "https://www.instagram.com/_u/lena.park", "timestamp": 1699800000 } ] },
  { "title": "", "media_list_data": [], "string_list_data": [ { "href": "https://www.instagram.com/natgeo", "value": "natgeo", "timestamp": 1650000000 } ] },
  { "title": "Mixed.Case_User", "string_list_data": [ { "href": "https://www.instagram.com/_u/Mixed.Case_User/", "timestamp": 0 } ] }
] }
```
Expected: lena.park = mutual; dev_shah99 = follower; natgeo, mixed.case_user = following; 1 skipped.

**close_friends.json / pending_follow_requests.json**
```json
{ "relationships_close_friends": [ { "title": "", "string_list_data": [ { "href": "https://www.instagram.com/lena.park", "value": "lena.park", "timestamp": 1701000000 } ] } ] }
```
```json
{ "relationships_follow_requests_sent": [ { "title": "private.person", "string_list_data": [ { "href": "https://www.instagram.com/_u/private.person", "timestamp": 1733000000 } ] } ] }
```
**personal_information.json** (with mojibake: Name decodes to "Sam 🚀 José")
```json
{ "profile_user": [ { "title": "", "media_map_data": {}, "string_map_data": {
  "Email": { "href": "", "value": "sam@example.com", "timestamp": 0 },
  "Phone Number": { "href": "", "value": "+15550100", "timestamp": 0 },
  "Username": { "href": "", "value": "sam.okafor", "timestamp": 0 },
  "Name": { "href": "", "value": "Sam ð\u009f\u009a\u0080 JosÃ©", "timestamp": 0 },
  "Private Account": { "href": "", "value": "False", "timestamp": 0 } } } ] }
```

---

## 6. Edge cases checklist
- **BOM** (`﻿`) at the start of CSV or JSON: strip before sniffing/parsing (JSON.parse throws on it).
- **CRLF / mixed newlines / embedded newlines in quoted fields**: let PapaParse auto-detect; find the header line by scanning raw lines only within the first 15 lines (the preamble has no embedded newlines).
- **Preamble absent, changed wording, or localized**: detection is by header line, never by "skip 3 lines".
- **Header drift**: extra/missing/reordered columns, different casing, trailing spaces; look up by normalized name; missing Company/Position/Email is normal after 2026-12-20.
- **Empty names / empty URL rows**: skip when both are empty, count in `skipped`; name-only rows get an `li:anon:` id.
- **Duplicates**: same slug differing in case or trailing slash; same IG user in followers and following, or repeated across shards; de-dupe by id, keep the earliest `connectedAt`, OR the flags.
- **Emoji, RTL, CJK, accents** in names and companies: keep as-is, NFC-normalize for display; never use the name as an id. LinkedIn notes CSV may mangle some extended scripts [V].
- **Percent-encoded and non-ASCII slugs**; URLs with `http://`, country subdomain (`uk.linkedin.com`), query strings, or `/in/slug/en`: take only the segment after `/in/`.
- **IG usernames** with dots/underscores, uppercase in `title`/`href`, trailing slash, `/_u/` prefix; entries with empty `string_list_data`.
- **Timestamps**: seconds vs ms, `0`, missing; LI dates in `DD Mon YYYY` (two-digit and one-digit days) -> parse by regex + month map; invalid -> `undefined`, never `Invalid Date`.
- **Mojibake** in IG display strings (2.5); do not double-decode already-correct text.
- **Localized keys** in `personal_information.json`; file often absent.
- **Scale**: 30k connections is ~3 MB CSV, parses in well under a second; IG accounts with 100k+ followers give several shards of ~10k entries each. Parsing is not the bottleneck, **rendering is**: cap rendered nodes (e.g. top N by recency or aggregate by company/year) and keep the full list in memory. Use PapaParse `worker: true` or a Web Worker only if the UI janks.
- **Huge zips** (full IG export with media, multi-GB): JSZip loads the whole file into memory and can crash the tab. Guard: if `file.size > ~500 MB`, do not open it; tell the user to upload just the `followers_and_following` JSON files or re-export with only that category. Read only needed entries.
- **Multi-part zips**, **double-zipped** (`.zip.zip`) or re-zipped with a wrapper folder, `__MACOSX/`, `.DS_Store`.
- **Wrong export**: HTML Instagram export; LinkedIn export without Connections (user ticked something else); date range not "All time" (suspiciously small lists: surface counts so the user notices).
- **Wrong file entirely** (random CSV/JSON): unrecognized chip, do not crash.
- **Same file uploaded twice / two different people's exports**: de-dupe by id; v1 assumes a single uploader.
- **Safari/iOS**: file picker may unzip automatically or hand a folder; accept multiple loose files as the equivalent path.

## 7. Sources
- LinkedIn Help, "Download your account data" (linkedin.com/help/linkedin/answer/a1339364): menu path, timing table, 72 h link, Dec 20 2026 change [V]. "Export connections" (answer/a566336): email visibility, 1st-degree only [V]. TechRadar coverage of the Dec 20 change.
- Instagram: securefollow.pages.dev (zip layout, file names), unfollow-site.pages.dev (menu path, classic entry shape), github.com/ignromanov/safe-unfollow issue #302 (two folder layouts, wrapper key, Oct 2026 data), dev.to/connor-ve and a Hugging Face Streamlit parser (bare-array followers vs wrapped following), Stack Overflow threads on Meta export mojibake.
- Not verifiable from the web this week (taken from prior knowledge, parse defensively): exact header strings of Profile/Positions/Education/Skills/Invitations/messages/Endorsements/Recommendations/Company Follows; the `title`-holds-username + `/_u/` variant; exact `relationships_*` keys for close friends and request files; `personal_information.json` shape; post-Dec-20 Connections header; Instagram official wait/expiry numbers.
