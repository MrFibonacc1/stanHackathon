# Design v2 — Stan-family look, light and dark

The founder wants Weft to look like it belongs next to Stan's own products, **Stanley** (app.getstanley.ai, light) and **Stanley Studio** (studio.getstanley.ai, dark): modern, neat, product-designer quality, with both light and dark mode. We match the **design language**, never Stan's brand: no Stanley name, logo, mascot or copy. Our product stays "Weft".

This replaces the visual language of `experience.md` ("threads in the dark", acid lime). Interaction, layout logic and accessibility rules from `experience.md` still apply unless changed here.

## What the reference screens look like
**Stanley (light):** white page; a ~300px left sidebar on white with a hairline right border; a serif wordmark top-left with a small round logo; nav rows = outline icon + label, 15-16px, comfortable 44px rows; the active row is a white rounded rectangle (radius ~12) with a 1px light border and a barely-there shadow. Content area is calm white with lots of air. Primary actions are **solid black pills/rounded rects with white text**. Suggestion buttons are white **full pills** with a 1px light border, icon + label, centred. Chat input is a large rounded (radius ~24) white field with a soft border and a round send button. Small promo card bottom-left: radius ~16, 1px border, icon, bold title, muted text, a mono code line. Account row at the bottom with a hairline above it.

**Stanley Studio (dark):** charcoal, not pure black. A darker sidebar on the left; the main area is an **inset panel** with a large top-left radius (~16-20) and a hairline border, slightly lighter than the sidebar. Sidebar section labels are small muted text ("Home", "Workspaces"); rows have filled white icons; the active row is a lighter grey rounded rectangle. Hero heading is **very large, bold, tight-tracked sans** ("What are we making?"), centred, with a muted subline. The main card is a rounded (~24) surface containing a **dashed dropzone** (radius ~20) with a layered-cards icon, bold label and muted "or click to browse"; a footer row inside the card with a "+" and a muted pill button that becomes solid when ready. One bright **sky-blue** accent for a promo link at the bottom of the sidebar.

## Tokens (CSS variables on `:root`; dark overrides under `[data-theme="dark"]`)
Theme mechanism: `<html data-theme="light|dark">`, default follows `prefers-color-scheme`, user choice stored in `localStorage` key `weft.theme` (`light` | `dark` | `system`). A tiny inline script in `<head>` sets the attribute before paint (no flash). `color-scheme` follows the theme. A toggle (sun / moon / system) lives in the sidebar footer and in the landing nav.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#FFFFFF` | `#161616` | page / sidebar background |
| `--panel` | `#FFFFFF` | `#1E1E1E` | main inset panel (dark: lighter than sidebar) |
| `--surface` | `#FFFFFF` | `#242424` | cards |
| `--surface-2` | `#F6F6F5` | `#2B2B2B` | inputs, hover rows, chips, dropzone fill |
| `--surface-3` | `#EFEFED` | `#333333` | pressed / selected fills |
| `--border` | `#E8E8E6` | `#2E2E2E` | hairlines |
| `--border-strong` | `#D6D6D3` | `#3C3C3C` | dashed dropzones, focused fields |
| `--text` | `#141414` | `#F4F4F4` | body and headings |
| `--muted` | `#6B6B68` | `#A3A3A3` | secondary text |
| `--faint` | `#9C9C98` | `#6E6E6E` | placeholders, captions |
| `--primary` | `#141414` | `#F4F4F4` | primary buttons (solid) |
| `--primary-ink` | `#FFFFFF` | `#141414` | text on primary |
| `--accent` | `#0A84FF` | `#3BB4F6` | links, focus ring, selected path, "you" |
| `--accent-soft` | `#0A84FF14` | `#3BB4F61F` | accent tints |
| `--success` | `#1F9D55` | `#3CCB7F` | |
| `--warning` | `#B7791F` | `#E3B341` | |
| `--danger` | `#D93636` | `#FF6B6B` | |
| `--shadow-sm` | `0 1px 2px rgba(0,0,0,.04), 0 1px 1px rgba(0,0,0,.03)` | `none` | active nav row, cards |
| `--shadow-md` | `0 8px 24px rgba(0,0,0,.06), 0 2px 6px rgba(0,0,0,.04)` | `0 8px 24px rgba(0,0,0,.35)` | popovers, modals |

Web-layer colours (links, chips, legend), tuned per theme for contrast:
| Layer | Light | Dark |
|---|---|---|
| `--l-linkedin` | `#0A66C2` | `#5AA9FF` |
| `--l-ig-followers` | `#D6337A` | `#FF6FA3` |
| `--l-ig-following` | `#D9661F` | `#FF9A4D` |
| `--l-school` | `#0F9488` | `#2DD4BF` |
| `--l-company` | `#6D4FD8` | `#A78BFA` |
| `--l-field` | `#B58900` | `#EBCB6B` |
| `--l-follows` | `#C2410C` | `#FDBA74` |

Hop ramp (node fill) — light theme goes dark-to-light grey on white; dark theme light-to-dark on charcoal:
| | Light | Dark |
|---|---|---|
| `--hop-you` | `--accent` | `--accent` |
| `--hop-1` | `#1C1C1C` | `#F2F2F2` |
| `--hop-2` | `#6E6E6E` | `#A9A9A9` |
| `--hop-3` | `#ADADAD` | `#6A6A6A` |
| `--hop-dim` | `#D9D9D9` | `#3A3A3A` |

Role colours: bridge `--accent`, anchor `--text`, explorer `--l-company`, dormant `--faint`.

Radii: `--r-sm 8px`, `--r-md 12px` (nav rows, inputs, buttons), `--r-lg 16px` (cards), `--r-xl 24px` (hero card, chat input, panel corner), `--r-pill 999px`.
Spacing: 4px base; page gutters 24px desktop / 16px phone.

## Typography
- **Wordmark and occasional display:** a refined serif, `Instrument Serif` (already loaded) for the "Weft" wordmark next to a small round mark. Use serif sparingly (wordmark, landing hero italic accent word at most).
- **UI and headings:** `Geist` sans. Big heroes are **bold (700), tight tracking (-0.035em)**, 48-64px desktop / 34-40px phone, like Studio's "What are we making?". Section titles 20-24px semibold. Body 15px. Captions 13px.
- **Numbers and codes:** `Geist Mono`.

## Components
- **Button:** `primary` solid (`--primary`/`--primary-ink`), radius `--r-md`, 40-44px tall, semibold 15px; `secondary` = `--surface` with 1px `--border`; `ghost`; `pill` variant (radius pill) for suggestion chips. Disabled = `--surface-2` fill with `--faint` text (the Studio "Edit my video" look).
- **Nav row:** 44px, icon 20px + label; idle transparent; hover `--surface-2`; active light = `--surface` + 1px `--border` + `--shadow-sm`, dark = `--surface-3` fill. Right-side meta in muted mono (like "$0 / $58.5K").
- **Card:** `--surface`, 1px `--border`, `--r-lg`, light `--shadow-sm`.
- **Dropzone:** card `--r-xl` with an inner dashed `--border-strong` area `--r-lg`, filled `--surface-2` in dark; layered-squares icon with "+"; bold label; muted "or click to browse"; footer row with "+" and a pill action.
- **Input / chat field:** `--surface`, 1px `--border`, radius `--r-xl` for the chat field, `--r-md` for normal inputs; focus = `--accent` ring 3px at 30%.
- **Chips:** `--surface-2`, radius pill, 13px; selected = `--primary` fill.
- **Promo card** (sidebar bottom): used for "Invite friends to join your web" with a copyable invite link in mono, like Stanley's gift card. Invites matter: the web is better when friends upload.
- **Icons:** one consistent outline set at 1.75px stroke (inline SVG or `lucide-react` — allowed to install), filled variants for dark sidebar active rows optional.

## App shell (all app pages: /explore, /matches, /campaigns, /campaigns/[id], /upload)
- **Desktop:** left sidebar 264px on `--bg`: wordmark + collapse button; nav: Home (`/`), Your web (`/explore`), People to meet (`/matches`), Campaigns (`/campaigns`), Add your data (`/upload`); a muted section label "Views" with Outreach, Companies, Gaps, Coach (deep links into explorer modes via `?mode=`); bottom: promo/invite card, theme toggle, account row ("view as" person switcher with avatar initials). Main area = inset `--panel` with `--r-xl` top-left radius and hairline border in dark, plain in light (Stanley style), scrolls independently.
- **Collapsed sidebar:** 64px icon rail (toggle stored in `localStorage` `weft.sidebar`).
- **Phone (<900px):** sidebar becomes a slide-over drawer from a top bar with the wordmark and a menu button; no horizontal scroll.
- The **explorer** keeps its full-bleed 3D canvas inside the main panel; its floating panels become clean cards using the tokens (no heavy glass; a subtle `backdrop-filter` is fine over the canvas).

## 3D web in both themes
- Background = `--panel`. Light: grey-to-black nodes on white, thin links at 25-35% opacity in layer colours, **no bloom** (bloom looks muddy on white). Dark: current approach with mild bloom.
- Accent path in `--accent` with flowing particles; "you" node accent with a soft halo.
- The canvas reads colours from CSS variables at runtime and re-reads them when the theme changes (listen for the `data-theme` attribute change).

## Landing page (`/`)
Stanley/Studio-style marketing page, not the app shell: slim top nav (wordmark, links, theme toggle, "Try the demo" secondary, "Build your web" primary). Hero: huge bold centred heading, muted subline, the live 3D web as a framed card below or behind (theme-aware), primary + secondary buttons. Then clean sections: how it works (3 cards), what your web answers, People to meet, Campaigns, privacy. Generous whitespace, no gradients-as-decoration, no glow except the 3D web in dark.

## Quality bar
Pixel-tidy alignment, consistent 4px rhythm, hairline borders, restrained colour (black/white + one blue accent + layer colours only where they carry meaning), crisp focus states, no layout shift on theme change, no horizontal scroll at 375px, both themes checked on every page.

## Build split and shared contract (redesign phase)
Three agents work at once; each touches only its own paths. Backend paths (`src/lib/**`, `src/app/api/**`, `scripts/**`, `seed/**`, `sample-data/**`, `public/samples/**`, `src/lib/types.ts`, `src/lib/api-client.ts`) belong to another session: **never edit them**. If the UI needs new data, say so in your final report.

| Agent | Paths |
|---|---|
| foundation | `src/app/globals.css`, `src/app/layout.tsx`, `src/components/ui/**`, `src/components/shell/**`, `src/components/theme/**`, `src/app/page.tsx`, `src/components/landing/**`, `src/app/upload/**`, `src/components/upload/**` |
| explorer | `src/app/explore/**`, `src/components/explorer/**`, `src/components/web3d/**` |
| campaigns | `src/app/campaigns/**`, `src/components/campaigns/**` (later also `src/app/matches/**`, `src/components/matches/**`) |

Shared UI contract (foundation builds it; others code against it from the start):
- Tokens exactly as named in the tables above, in `globals.css`, plus Tailwind v4 theme mappings with the same names (`bg-bg`, `bg-panel`, `bg-surface`, `bg-surface-2`, `text-text`, `text-muted`, `text-faint`, `border-border`, `bg-primary`, `text-primary-ink`, `text-accent`, …).
- `src/components/theme/index.ts`: `ThemeToggle` (client), `useTheme(): { theme: 'light'|'dark'|'system'; resolved: 'light'|'dark'; setTheme }`, and `THEME_STORAGE_KEY = 'weft.theme'`. `resolved` updates when the system theme changes.
- `src/components/shell/index.ts`: `AppShell` (client) with props `{ children: ReactNode; active?: 'web' | 'matches' | 'campaigns' | 'upload' | 'home'; fullBleed?: boolean /* explorer: no padding, no scroll */; title?: string /* phone top bar */ }`. It renders the sidebar, the main inset panel and the phone drawer. The "view as" account row reads/writes identity with `readIdentity`/`writeIdentity` and lists people from `api.uploaders()`; when the viewer changes it dispatches `window` event `weft:viewer` with `detail: { id }` and updates the `viewer` URL param if present. The sidebar's "Views" links go to `/explore?mode=outreach|companies|gaps|coach`.
- `src/components/ui/index.ts` keeps its current export names (Button, ButtonLink, Panel, Chip, ToggleChip, Input, Stepper, Spinner, ProgressBar, cn, icons) restyled to the new language, and adds `Card`, `PillButton`, `IconButton`, `Dropzone`, `Badge`, `Avatar` (initials), `EmptyState`, `SectionLabel`.
- Until foundation lands, other agents may import these names; type errors from missing modules are expected for a while. Re-check before finishing.
