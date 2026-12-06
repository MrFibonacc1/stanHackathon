# Viral video analysis ("why did it go viral?")

User request (2026-12-05): analyze the viral videos we collect: the first 10 seconds (what was said, in what manner, how), every voice over the whole video and what each says, the key/funny moments, and what triggered the virality; then give those tips to creators and brands. Research: reports/Viral video analysis tools.md.

- Gemini watches and listens from the public YouTube link (Google fetches it; we never download, which YouTube's terms forbid). One call per video, strict JSON: hook (first words verbatim, delivery tone/pace/energy, on-screen, technique, why it hooks), speakers (count, label, voice, share, lines with MM:SS), moments, structure/pacing, virality triggers, script takeaways. Cached per video in `<data>/video-analyses.json`.
- Only videos up to 5 minutes for now; longer ones answer "We don't know that right now".
- Needs `GEMINI_API_KEY` (aistudio.google.com); model `GEMINI_VIDEO_MODEL` (default gemini-flash-latest); `VIDEO_ANALYSIS_DAILY_MAX` (default 100). About 1 cent per Short.
- Automatic: after a new campaign's trend searches, its top 3 videos are analysed. On demand: `POST /api/viral/videos/[id]/analysis` (tracker videos only). `GET` returns the cached result.
- `GET /api/campaigns/[id]/viral-tips`: hooks, top triggers and takeaways from the campaign's analysed videos (or its category's top videos).
- Campaign scripts use them: the hook follows the top videos' hook style; the AI script prompt gets the patterns (borrow structure, never copy words).
- TikTok/Instagram: no allowed way to fetch other people's videos; trends mostly reappear on YouTube Shorts. Creator uploads could be analysed later via the Gemini File API.

## Editing templates (2026-12-06)
User: understand trends in editing style: "this template got these views". Each analysis now has `editing` { template (ranking, versus, expectation, pov, challenge, reaction, compilation, story, tutorial, before_after, one_take, other), templateLabel, layout, captions, sound, cutsPerMinute, zoomsOrPunchIns, textOnScreen, loops, editingNotes } from the same Gemini call. `templateStats` groups analysed videos by template: videos, total / average / median views, average views per day, common style, examples; best first. In `CampaignViralTips.templates` and `GET /api/viral/templates?niche=`. Campaign ideas put the best template first with its real average views. A campaign's top 6 trend videos are analysed (was 3). Analyses made before this have no `editing` and are skipped in template stats until re-analysed.

## Speed (2026-12-06)

Each analysis now records `editing.voiceSpeed` (none, slow, normal, fast, sped up, slowed, mixed), `editing.wordsPerMinute`, and `editing.speedEffects` (slow motion, fast forward, speed ramp, freeze frame, each with a time and a note). The playbook adds `speed`: how many videos use each, their average views, and examples. Analyses made before this are redone once on the campaign's next refresh.
