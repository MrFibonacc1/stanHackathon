# Experience spec: visual + interaction design

Scope: design only, no app code. Stack: Next.js App Router, TypeScript, Tailwind, `react-force-graph-3d`.
API checked 2026-12-05 against the react-force-graph and 3d-force-graph READMEs and npm: `react-force-graph-3d@1.29.3` -> `3d-force-graph@^1.80` -> `three >=0.179 <1` (latest three 0.187), `three-spritetext@1.10`.
Items marked **[verify]** come from memory of library internals, not the README; test them in the first hour.

## 0. Design idea in one line
"Threads in the dark": a near-black ink canvas, people as points of light whose **brightness = closeness to you**, links as thin coloured threads whose **hue = web type**, and one acid-lime thread for the path that connects you to someone. Colour never encodes two things at once.

## 1. Visual language

### Colour tokens (CSS variables in `globals.css`, mapped in Tailwind theme)
| Token | Hex | Use | Contrast on bg |
|---|---|---|---|
| `--bg` | `#07090D` | page + canvas `backgroundColor` | - |
| `--surface` | `#10141B` | panels, cards | - |
| `--surface-2` | `#171C25` | inputs, hover rows, drop zones | - |
| `--border` | `#232A36` | 1px hairlines | - |
| `--text` | `#E8ECF1` | body, headings | ~16:1 |
| `--muted` | `#8B95A5` | secondary text, captions | ~6.5:1 |
| `--faint` | `#55627A` | disabled, tick marks (never body text) | ~3:1 |
| `--accent` | `#D7FF3E` | path, primary button, focus ring, "You" halo | ~17:1 |
| `--accent-ink` | `#0B0E06` | text on accent buttons | - |
| `--danger` | `#FF5D5D` | errors | ~6.5:1 |

Web-layer colours (links, layer chips, legend dots):
| Layer | Token | Hex |
|---|---|---|
| LinkedIn connections | `--l-linkedin` | `#5AA9FF` |
| Instagram followers | `--l-ig-followers` | `#FF6FA3` |
| Instagram following | `--l-ig-following` | `#FF9A4D` |
| Shared school | `--l-school` | `#2DD4BF` |
| Shared company | `--l-company` | `#A78BFA` |
| Shared field / interest | `--l-field` | `#EBCB6B` |

Hop-distance ramp (node fill; a brightness ramp so it survives colour-blindness and bloom):
| Hop | Hex | Note |
|---|---|---|
| You (0) | `#FFFFFF` core + `#D7FF3E` halo ring | only node with the accent |
| 1st | `#F2F5F9` | |
| 2nd | `#9FB0C6` | |
| 3rd | `#5E6E88` | |
| 4+ / unreachable in this layer | `#2E3644` | effectively background texture |
| Dimmed (not relevant to selection) | `#1A2029` | used instead of opacity, see 3.6 |

Rules: accent is used for exactly three things (primary action, path, You). No gradients on surfaces. The only gradient allowed is a radial vignette on the canvas edges (`radial-gradient(transparent 55%, #07090D 100%)`, pointer-events none).

### Typography (`next/font/google`)
- Display: **Instrument Serif** (400, italic available). Hero headline 72/76px desktop, 44/48 mobile; page titles 40/44. Use italic for one emphasised word per headline only.
- UI: **Geist** (400/500/600). Body 15/22, small 13/18, panel section labels 11/16 uppercase, letter-spacing 0.08em, `--muted`.
- Numbers and paths: **Geist Mono** (500). Hop counts, node counts, the path line ("You -> Ali -> Sara"). Tabular figures.

### Shape, spacing, glass
- Radius: 6px inputs/chips, 12px panels/cards, 999px pills. Nothing rounder than 12 on rectangles.
- Spacing scale: 4, 8, 12, 16, 24, 32, 48, 72, 120. Panel padding 16; section gaps 24; page gutters 24 (mobile 16).
- Borders, not shadows: every surface gets `1px solid var(--border)`. One shadow only, on floating panels over the canvas: `0 8px 40px rgba(0,0,0,.5)`.
- Glass: allowed **only** on elements floating over the 3D canvas (explorer panels, top bar, legend, landing nav): `background: rgba(16,20,27,.72); backdrop-filter: blur(14px) saturate(120%)`. Never on the upload page or on content sections. Max 4 blurred elements on screen (blur over a WebGL canvas is costly).
- Icons: lucide-react, 16px, 1.5 stroke. No emoji.

## 2. Page map and layout

Routes: `/` landing, `/upload`, `/web` explorer. Parsed data lives client-side (in memory + IndexedDB/sessionStorage) so the privacy note is true.

### 2.1 Landing `/`
- **Nav** (glass, fixed, 56px): wordmark left (Instrument Serif, 22px), right: "Try demo" text link, "Build your web" accent button.
- **Hero** (100svh): full-bleed ambient 3D web behind, vignette over it. Left-aligned copy block, max-width 620px, vertically centred, left gutter 72px:
  - Eyebrow (mono, 12px, muted): `6 WEBS / 3 DEGREES / 1 YOU`
  - H1: "Everyone you know, and how you *know* them."
  - Sub (17/26, muted): "Upload your LinkedIn and Instagram exports. See your people as a living 3D web, and the exact chain of friends that links you to anyone."
  - Buttons: primary "Build your web" -> `/upload`; ghost "Explore a demo web" -> `/web?demo=1`.
  - Trust line (13px, muted, lock icon): "Your files are read in your browser. Nothing is uploaded."
- **Ambient web**: demo graph trimmed to ~150 nodes / ~300 links, `enablePointerInteraction={false}`, `enableNavigationControls={false}`, `showNavInfo={false}`, slow orbit, bloom on, a looping lime path that re-rolls a random target every 5s. Positioned so the dense centre sits right of the copy (offset camera lookAt by -x). Call `pauseAnimation()` when hero leaves the viewport (IntersectionObserver) or tab is hidden; `resumeAnimation()` on return.
- **3 steps** (3 columns, cards on `--surface`, numbered in mono `01 02 03`): "Drop in your exports" / "Watch your web assemble" / "Find the thread to anyone". Each card has a tiny static SVG illustration (dots + lines), not screenshots.
- **Webs strip**: six layer chips in their colours with a one-line description each; hovering a chip re-colours the ambient web's links (cheap wow, optional).
- **Coming next** (one muted row): "Campaigns: get matched to collaborators through a mutual friend." Labelled "Soon". No fake UI.
- **Footer CTA**: repeat primary button. Footer: privacy line, hackathon credit.
- Responsive: <768px the copy is centred, web sits behind at 60% opacity, node count halved to 80, bloom off. Steps stack.
- States: WebGL unavailable or `prefers-reduced-motion` -> static SVG constellation (pre-rendered, same colours) in place of the canvas.

### 2.2 Upload `/upload`
Centred column, max-width 960px, no canvas, no glass. Header: back link, title "Bring your people" (Instrument Serif 40), sub "Two files. About a minute once you have them."
- **Two drop zones** side by side (stack <768px), each 280px tall, `--surface-2`, 1px dashed `--border`, top border 2px in the layer colour (LinkedIn blue, Instagram pink). Content: icon, "LinkedIn export", accepted files (`Connections.csv` or the full `.zip`), "Drop file or browse". Whole zone is a `<label>` wrapping a file input (keyboard accessible).
  - Zone states: idle / drag-over (border solid layer colour, background tint 8%) / parsing (thin progress bar + "Reading 1,204 rows...") / done (check, filename, counts, "Replace") / error (danger border, plain-language reason, "Try another file").
  - Error copy examples: "This looks like the wrong file. We need Connections.csv from your LinkedIn export." / "Instagram export is HTML. Re-request it with format set to JSON."
- **"How to get your file"** disclosure under each zone (open by default on first visit), numbered steps:
  - LinkedIn: Me > Settings & Privacy > Data privacy > Get a copy of your data > choose "Connections" > Request archive > download from email (about 10 minutes). Note for parser owner: the CSV starts with a few "Notes" preamble lines before the header row.
  - Instagram: Profile > menu > Accounts Center > Your information and permissions > Download your information > Some of your information > "Followers and following" > Format: **JSON** > Download to device. Files used: `followers_1.json`, `following.json`. Can take from minutes to many hours.
  - Because exports are slow, show a line under both: "Waiting on your export? Explore with demo data now."
- **Preview panel** (appears after first successful parse; `--surface`, 12px radius): big mono counters that count up: LinkedIn connections, IG followers, IG following, mutuals (follow both ways), companies found, schools found. Under it a one-line caveat in muted text: "Exports only contain your direct connections. 2nd and 3rd degree come from shared schools, companies and other members' webs."
- **Privacy note** (lock icon, bordered row): "Files are parsed in this browser tab. We keep names and public profile links only. Emails are discarded."
- **Actions** (sticky bottom bar on mobile): primary "Build my web" (disabled until at least one file parsed), ghost "Try with demo data".
- **Build transition**: on click, full-screen `--bg` overlay, mono status lines appear one by one ("Linking 1,204 people", "Finding shared schools", "Measuring distances"), then route to `/web`. Minimum 1.2s so it reads as intentional, hard cap 4s.

### 2.3 Explorer `/web`
Full-bleed canvas (100vw x 100svh) with four floating glass regions. 16px inset from edges.
- **Top bar** (48px, full width minus insets): wordmark; centre: **web-type segmented control** (the six layers as pills with colour dot; active pill has layer-colour underline; one primary layer active at a time = "switchable web"); right: stats in mono ("1,842 people / 6,310 links"), "2D list" toggle, "Recenter" (calls `zoomToFit(800, 80)`), "Upload" link.
- **Left panel** (280px, top 80px, auto height, max 70vh):
  1. Search input ("Find a person", `/` focuses it). Typeahead list of up to 8 results: name, hop badge, headline/company. Enter selects the top result.
  2. "Also show" checkboxes: overlay other layers' links faintly on top of the primary layer (each row: colour dot, name, link count).
  3. Hop depth slider 1-3 (three stops with labels "1st / 2nd / 3rd", default 2). Mono count next to it updates live ("showing 412 people").
  4. Toggles: "Labels", "Auto-rotate", "Glow" (bloom).
- **Right panel** (320px, slides in from right 240ms on selection; hidden otherwise):
  - Header: initials avatar (circle, hop-ramp colour), name (20px 600), headline, external link icon to profile.
  - **Hop headline**: mono, 40px: `2` + "connections away" in the active layer.
  - **Path**: vertical stepper, You at top, each step a row (avatar, name, the link reason in muted text: "LinkedIn connection", "both at Acme", "both at LUMS"). Rows are buttons: click flies to that person. Copy-as-text button gives "You -> Ali -> Sara".
  - **By web**: six rows, colour dot + layer name + hop count in mono ("1", "3", "-" when unreachable). Clicking a row switches the primary layer and keeps the selection.
  - **Shared with you**: chips (school, company, field).
  - Footer (disabled, "Soon" tag): "Invite to a campaign via Ali".
  - Close: X button, Esc, or background click.
- **Bottom legend** (centred pill, 40px): hop ramp as four dots with labels You / 1st / 2nd / 3rd, a divider, then the active layer(s) as coloured line swatches, then the lime "path" swatch when a selection exists. Right of it, tiny muted hint: "drag to rotate / scroll to zoom / click a person".
- **Responsive**: 768-1100px: left panel collapses to an icon rail that opens as a popover; right panel 300px. <768px: top bar keeps wordmark + layer dropdown; left panel becomes a bottom sheet (peek 64px with the search box); selected-person panel becomes a bottom sheet at 55vh; legend hidden behind an "i" button; default to hop depth 1 and bloom off.
- **States**:
  - Loading: canvas area shows the wordmark and a mono line "Laying out 1,842 people..." while warmup ticks run; panels render as skeletons.
  - Empty layer (e.g. no Instagram file): canvas keeps You node alone; centred card "No Instagram data yet" + "Add Instagram export" button + "or view LinkedIn web".
  - No data at all: redirect to `/upload` with a toast.
  - Search no results: "No one called 'x' in this web. Try another web type."
  - Unreachable person in active layer: hop headline shows "Not linked in this web" and suggests the layer with the shortest path.
  - WebGL failure / context lost: automatic switch to the 2D list view with an inline notice.

## 3. 3D web specifics

### 3.1 Loading in Next.js (pitfalls first)
- The library touches `window` at import. Put the graph in a client component (`'use client'`) file that imports `react-force-graph-3d` normally, then load **that wrapper** with `next/dynamic(() => import('./WebCanvas'), { ssr: false })` from another client component. `ssr: false` is not allowed inside Server Components, and refs do not pass through `next/dynamic`, so the `ref` (for `cameraPosition`, `d3Force`, `zoomToFit`, `postProcessingComposer`) must live inside the wrapper; expose what the page needs via `useImperativeHandle` or a small store.
- Import bloom from the same three install: `three/examples/jsm/postprocessing/UnrealBloomPass.js`. Keep a single `three` version in the lockfile (the "Multiple instances of Three.js" warning means broken passes).
- React strict mode re-runs effects in dev on the same graph instance: adding the bloom pass in a bare `useEffect` adds it twice (double glow). Add once behind a ref flag and call `composer.removePass(pass)` in cleanup. Same care for `d3Force` setup and any `setInterval`.
- `width`/`height` default to the **window** size, not the container. Measure the container with a `ResizeObserver` and pass both props; otherwise the canvas overflows and mobile toolbars break it.
- Keep `graphData` referentially stable (`useMemo`); a new object reheats the simulation. When switching layers, reuse the same node objects (they carry `x,y,z`) and swap only `links`, so the web morphs instead of exploding.
- Accessor props (`nodeColor`, `linkColor`, `linkWidth`...) re-digest every object when their identity changes. Keep selection/hover in refs, use stable `useCallback` accessors that read the refs, and trigger a redraw explicitly (`refresh()`, or bump one tiny state value) rather than recreating five closures per hover.
- `rendererConfig` and `controlType` only apply on mount.

### 3.2 Layout and simulation settings
- Pin You at the origin: `fx = fy = fz = 0`.
- Hop shells: add a radial force so distance from centre = hop: `fg.d3Force('radial', forceRadial(n => n.hop * 140).strength(0.9))` (`forceRadial` from `d3-force-3d`); soften charge `fg.d3Force('charge').strength(-40)`; link distance 30-60 via `fg.d3Force('link').distance(...)`. Result: concentric spheres around you, which makes "degrees" legible at a glance. Preferred over `dagMode="radialout"`, which throws on cycles (needs a BFS-tree-only link set plus `onDagError`); keep `dagMode` as a fallback idea only.
- `warmupTicks={60}` (hides the initial explosion; blocks the main thread, so show the loading line), `cooldownTicks={120}`, `cooldownTime={6000}`, `d3AlphaDecay={0.04}`, `d3VelocityDecay={0.35}`. On `onEngineStop` (first time only): `zoomToFit(900, 80)`.
- `enableNodeDrag={false}` (dragging reheats the simulation and fights fly-to), `showNavInfo={false}`, `controlType="orbit"`, `backgroundColor="#07090D"`.

### 3.3 Nodes
- Size: `nodeRelSize={4}` and `nodeVal = clamp(1 + 1.5 * Math.sqrt(degreeInActiveLayer), 1, 14)`; You fixed at 20; hubs at 12 + `sqrt(members)`. Remember `nodeVal` scales sphere **volume**, so differences read as subtle; that is desirable.
- People (1st/2nd/3rd): default library spheres, colour from the hop ramp, `nodeOpacity={0.95}`, `nodeResolution={8}` (drop to 6 above 1,500 nodes). Do not give people custom `nodeThreeObject`s.
- You: custom `nodeThreeObject`: white `MeshBasicMaterial` sphere plus a thin lime torus ring (billboarded or slowly rotating). This is the only node that blooms strongly.
- Hubs (school/company/field): custom `nodeThreeObject`: wireframe octahedron (`OctahedronGeometry` + `MeshBasicMaterial({ wireframe: true })`) in the layer colour. Shape, not just colour, distinguishes them. Return a falsy value from `nodeThreeObject` for everyone else so defaults are used.
- Use `MeshBasicMaterial` for custom objects so they do not depend on scene lighting.

### 3.4 Links
- Default: `linkWidth={0}` so links render as GL lines (cheap), `linkOpacity={0.18}`, `linkColor` = primary layer colour. Overlay layers ("Also show") use their own colour at lower strength.
- Per-link emphasis without touching global opacity: return colours with alpha or pre-darkened hexes from `linkColor` **[verify]** that rgba alpha is honoured per link; if not, mix the colour toward `--bg` in JS.
- Path links: `linkWidth` 1.6 (becomes a cylinder; fine for under 10 links), colour `#D7FF3E`, `linkDirectionalParticles` = 4 for path links and 0 otherwise, `linkDirectionalParticleWidth={2.4}`, `linkDirectionalParticleSpeed={0.012}`, `linkDirectionalParticleColor` lime. Particles travel source -> target, so orient path links from You outward (or build a tiny separate directed link list for the path).
- Layer switch flourish (optional): `emitParticle(link)` on a random 40 links of the new layer for a one-shot shimmer.

### 3.5 Hover, click, camera
- Hover (`onNodeHover(node, prev)`): set cursor to pointer on the container, brighten node one ramp step, show an HTML name tag (see 3.7). No panel change. On large webs skip neighbour highlighting on hover.
- Click (`onNodeClick`): select -> compute BFS path in the active layer (precompute parent pointers from You once per layer, so path lookup is O(hops)) -> open right panel -> highlight path -> fly camera.
- Fly-to: `const d = 90; const r = 1 + d / Math.hypot(node.x, node.y, node.z); fg.cameraPosition({ x: node.x * r, y: node.y * r, z: node.z * r }, node, 1200)`. Guard the You node (hypot = 0): use a fixed `{ x: 0, y: 0, z: 220 }`. For long paths prefer framing the whole path: `zoomToFit(1000, 120, n => pathIds.has(n.id))`.
- `onBackgroundClick`: clear selection, close panel, `zoomToFit(800, 80)`.
- Initial camera: start far (`cameraPosition({ z: 1400 })` right after mount), then on first `onEngineStop` animate in with `zoomToFit(1800, 80)`; You label fades in when it lands.
- Idle auto-rotate: with `controlType="orbit"`, `fg.controls().autoRotate = true; autoRotateSpeed = 0.35` **[verify]** the render loop updates controls each frame; fallback is the library's own "camera auto-orbit" pattern (an interval that advances an angle and calls `cameraPosition`). Stop on pointerdown/wheel/keydown, resume after 8s idle, never rotate while a person is selected.

### 3.6 Dimming
`nodeOpacity` and `linkOpacity` are single global numbers, so dim by **colour**: when a selection exists, nodes outside {path, selected, selected's neighbours} take `#1A2029`, non-path links take `#141922`; path nodes keep ramp colours, selected gets `#FFFFFF`. Dark colours also fall under the bloom threshold, so the path is the only thing glowing. Transition by redrawing once (no per-frame tween needed; the camera move covers it).

### 3.7 Labels
- Sprite text (`three-spritetext`) creates one canvas texture and one draw call per label: cap at ~25. Use sprites only for the top hubs and top-degree 1st connections, attached with `nodeThreeObjectExtend={true}`, font Geist, `textHeight` 4, colour `#E8ECF1`, offset above the node.
- You / selected / hovered / path nodes: HTML labels in an absolutely positioned overlay, positioned with `fg.graph2ScreenCoords(x, y, z)` inside a `requestAnimationFrame` loop (max ~8 elements). Crisp text, real fonts, no texture cost, and they can carry the hop badge.
- Leave `nodeLabel` unset (the built-in tooltip is unstyled) unless short on time; then it is a free hover label.

### 3.8 Bloom
`const bloom = new UnrealBloomPass(); bloom.strength = 0.9; bloom.radius = 0.55; bloom.threshold = 0.2; fg.postProcessingComposer().addPass(bloom);` The library demo uses strength 4 / threshold 0, which washes out anything brighter than dark grey; with our white 1st-degree nodes stay under 1.2. Tune so 3rd-degree nodes do not glow and You clearly does. "Glow" toggle sets `bloom.enabled = false`. Bloom roughly doubles fill cost: cap pixel ratio with `fg.renderer().setPixelRatio(Math.min(devicePixelRatio, 1.5))` and turn bloom off on mobile and when FPS < 30 for 2s.

### 3.9 Level of detail for large webs (target: 3,000 nodes / 10,000 links)
Assume each default node is its own mesh (shared geometry, not GPU-instanced) **[verify]**, so 3,000 nodes is about 3,000 draw calls: workable on a laptop GPU, risky with bloom on a projector machine. Plan:
1. **Hop slider is the LOD control.** Default depth 2. Depth 3 only renders after the user asks.
2. **Render budget 1,500 nodes / 5,000 links.** If a depth exceeds it, keep all 1st degree, then rank the rest by degree and keep the top N; show "showing 1,500 of 3,012 / show all". Filter the arrays (do not use `nodeVisibility`, hidden nodes still simulate).
3. **Collapse into hubs**: a school/company with over 40 members renders as one hub node with a count until clicked, then expands.
4. Above 1,500 nodes: `nodeResolution={6}`, no sprite labels, bloom off by default, links `linkWidth={0}` always, overlay layers disabled.
5. Freeze after layout: once `onEngineStop` fires nothing reheats (no drag, stable `graphData`). Cache positions per layer in memory so switching back is instant.
6. Escape hatch if still slow at demo time: `enablePointerInteraction={false}` and drive selection purely from search. `forceEngine="ngraph"` exists for faster layout but drops `d3Force` customisation; avoid unless desperate.

## 4. Motion and polish, ordered by impact per hour
Do, in this order:
1. Dark canvas + hop-ramp colours + layer-coloured thin links (30 min; this alone makes it look designed).
2. Click -> camera fly-to + dim everything else + lime path with particles (2 h; this is the product moment).
3. Right panel with hop number and path stepper, slide-in (1.5 h).
4. Bloom at restrained settings + You halo node (45 min).
5. Initial fly-in from far + `zoomToFit` on engine stop (20 min).
6. Layer switch that keeps node positions so the web re-threads in place (1 h).
7. Search with typeahead and Enter-to-select (1 h; also the keyboard accessibility path).
8. Landing hero with ambient web (1.5 h, reuses the canvas component).
9. Upload count-up preview + build status lines (1 h).
10. Idle auto-rotate, HTML labels for selected/hovered (1 h).
11. Radial hop shells via `forceRadial` (30 min; high payoff if the layout looks like a hairball).
Skip: custom shaders, per-node avatars/photos as textures, sprite labels on everyone, curved links (`linkCurvature` costs geometry), sound, page-transition libraries, light theme, onboarding tour, draggable nodes, VR/AR builds.
UI motion rules: 160ms for hovers, 240ms for panels, `cubic-bezier(.2,.8,.2,1)`; camera moves 900-1800ms; nothing bounces.

## 5. Four-minute demo script
Pre-flight: demo data preloaded, a real parsed export ready as backup, bloom tested on the projector, browser at 100% zoom, a named target person chosen in advance who is exactly 3 hops away in LinkedIn but 2 via shared school.
| Time | Beat | Say | On screen |
|---|---|---|---|
| 0:00-0:25 | Hook | "You know more people than you think; you just cannot see how." | Landing hero, ambient web rotating, lime path re-rolling |
| 0:25-0:55 | Upload | "Two files you already own. Read in the browser." | `/upload`: drop LinkedIn CSV -> counters count up; privacy note visible; click "Build my web" |
| 0:55-1:25 | Reveal | "This is me, and everyone around me." | Build status lines -> camera flies in from far; You glowing at centre, shells visible; legend visible |
| 1:25-2:10 | Path | "How do I reach Sara? Two people away: me, Ali, Sara." | Type name in search, Enter; fly-to, everything dims, lime particles flow; right panel shows `2` and the path stepper |
| 2:10-2:50 | Switch webs | "Same people, different thread. Through LinkedIn she is three away; through our university, two." | Click "Shared school" in the By-web list; links recolour teal, hub octahedron appears, hop number changes |
| 2:50-3:15 | Depth | "Slide out to third degree." | Hop slider 2 -> 3; count grows; outer shell appears |
| 3:15-3:45 | Business | "Next: brands post a campaign and we match collaborators through a mutual friend, with the intro path built in." | Right panel footer "Invite to a campaign via Ali" (Soon tag); one static slide or the landing "Coming next" row |
| 3:45-4:00 | Close | Name, one-line pitch, "try the demo web". | Web auto-rotating with the path still lit; URL/QR in the corner |
Fallbacks: if WebGL stutters, turn Glow off (one click); if upload fails, "Try with demo data".

## 6. Accessibility basics
- Keyboard: `/` focuses search; arrows move through results; Enter selects (same code path as click, including fly-to and panel); Esc clears selection and returns focus to search. Path rows and By-web rows are real buttons. All panel controls reachable by Tab in visual order; visible 2px `--accent` focus ring with 2px offset.
- The canvas gets `role="img"` and an `aria-label` summarising the web ("Web of 1,842 people around you, LinkedIn connections, depth 2"). Selection changes are announced through an `aria-live="polite"` region: "Sara Khan, 2 connections away: You, Ali Raza, Sara Khan."
- Reduced motion (`prefers-reduced-motion: reduce`): no auto-rotate, no particles (path shown as a solid lime line), camera moves use 0ms, no count-up, landing uses the static SVG, bloom stays (it is not motion).
- 2D list fallback ("2D list" toggle, auto-enabled on WebGL failure): people grouped under headings "1st / 2nd / 3rd" with counts, each row name + headline + hop badge + via-whom ("via Ali Raza"); same search, same right panel. Virtualise if over 500 rows. This is also the screen-reader path to all data.
- Colour: hop distance is never colour-only (number badge in panels, shell position in 3D); layers always have a text label beside the dot. Text tokens meet 4.5:1; `--faint` is for non-text only.
- Touch targets 40px minimum; sliders have labelled stops and arrow-key support.

## 7. Product-name shortlist (availability and trademarks not checked)
1. **Weft**: the thread woven across the loom; you are the thread that ties the cloth together. Short, ownable, pairs with the serif wordmark.
2. **Skein**: a loose bundle of thread waiting to be untangled; matches the "see how you are linked" promise.
3. **Kith**: old word for one's friends and acquaintances ("kith and kin"); warm, about people rather than tech.
4. **Plexus**: an interwoven network of nerves or vessels; evokes the 3D glowing web directly.
5. **Tether**: the line that links you to someone; fits the path feature and the future "intro through a friend" campaigns (note: shares a name with a well-known crypto token).
Recommendation: Weft.
