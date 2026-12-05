# Sample data (FAKE)

Everything in this folder is **made up** for demos and tests. The people, usernames, emails and
profile URLs are fictional; any resemblance to real people is coincidental. Company and school
names are only used as realistic labels.

The sample uploader is a fictional person, **Jordan Avery**:

- LinkedIn profile URL to type on the upload page: `https://www.linkedin.com/in/jordan-avery`
- Instagram handle to type: `jordan.avery`

## Try it

On the upload page, drag in either the two zips or the loose files:

| Drop this | What it is |
|---|---|
| `Basic_LinkedInDataExport_12-05-2026.zip` | LinkedIn export zip (the same CSVs as `linkedin/`) |
| `instagram-jordan.avery-2026-12-05-aB3xK9Qz.zip` | Instagram export zip (the same JSON as `instagram/`) |
| `linkedin/Connections.csv` (+ `Profile.csv`, `Positions.csv`, `Education.csv`, `Skills.csv`, `Invitations.csv`) | loose LinkedIn files, about 120 connections |
| `linkedin/messages.csv`, `Endorsement_Received_Info.csv`, `Endorsement_Given_Info.csv`, `Recommendations_Received.csv`, `Recommendations_Given.csv` | optional closeness signals (also inside the zip): 26 of the 120 connections get signals, 13 messaged (6 both ways), 19 endorsements, 2 recommendations, 4 invitations |
| `instagram/connections/followers_and_following/followers_1.json` and `following.json` | loose Instagram files, 150 followers, 100 following, 35 mutual |

The files copy the quirks of real exports on purpose: the LinkedIn "Notes:" preamble, a few email
addresses (which the parser drops in the browser), a row with no URL, a duplicate row, and both
Instagram entry shapes. `messages.csv` has made-up message text, a group thread, a draft, a sponsored
message and a sender who is not a connection; the parser only counts messages per person and the
text never reaches the upload.

Some of these people also appear in the built-in demo web (for example `maya-chen-to`,
`omar-haddad`, `priya-nair-design`, `daniel-okafor`, `sofia-rossi-mktg` on LinkedIn and
`maya.builds`, `omarhaddad`, `priya.draws`, `sofiarossi.co`, `lena.films` on Instagram), so
Jordan's web joins the existing one.
