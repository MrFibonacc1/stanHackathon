// Colours shared by the 3D canvas and the explorer UI.
// HTML (panels, legend, chips) uses the CSS variables directly so it follows the theme for free.
// three.js cannot read CSS variables, so the canvas reads them at runtime with readPalette() and
// re-reads them when <html data-theme> changes. The hexes below are the design-v2 fallbacks, used
// only when a token is missing.
import type { GraphLink, GraphNode, HubKind, NetworkRole, WebId } from '@/lib/types';

export type ThemeMode = 'light' | 'dark';
export type LayerKey = 'linkedin' | 'igFollowers' | 'igFollowing' | 'school' | 'company' | 'field' | 'follows';

/** CSS variable behind each web layer. */
export const LAYER_VARS: Record<LayerKey, string> = {
  linkedin: '--l-linkedin',
  igFollowers: '--l-ig-followers',
  igFollowing: '--l-ig-following',
  school: '--l-school',
  company: '--l-company',
  field: '--l-field',
  follows: '--l-follows',
};

export const LAYER_LABELS: Record<LayerKey, string> = {
  linkedin: 'LinkedIn',
  igFollowers: 'Followers',
  igFollowing: 'Following',
  school: 'School',
  company: 'Company',
  field: 'Field',
  follows: 'Follows',
};

/** Role colours as CSS, for HTML: bridge = accent, anchor = text, explorer = company violet, dormant = faint. */
export const ROLE_CSS: Record<NetworkRole, string> = {
  bridge: 'var(--accent)',
  anchor: 'var(--text)',
  explorer: 'var(--l-company)',
  dormant: 'var(--faint)',
};

/** Hop ramp as CSS, index 0 = you. */
export const HOP_CSS = ['var(--hop-you, var(--accent))', 'var(--hop-1)', 'var(--hop-2)', 'var(--hop-3)'] as const;

export interface ThemePalette {
  mode: ThemeMode;
  bg: string;
  surface: string;
  text: string;
  muted: string;
  faint: string;
  border: string;
  accent: string;
  /** Index 0 = you, then 1st, 2nd, 3rd degree. */
  hop: [string, string, string, string];
  hopFar: string;
  /** Nodes that fall outside the current focus. */
  dimNode: string;
  dimLink: string;
  layers: Record<LayerKey, string>;
  roles: Record<NetworkRole, string>;
  /** Direct contacts with no role yet, while colouring by role. */
  roleNone: string;
  /** A quiet direct contact: one notch off the 1st-degree colour. */
  dormantHop: string;
  /** Beads flowing along the accent path. */
  pathDot: string;
  /** Loaded-more cluster dots. */
  cluster: string;
}

type Base = Omit<ThemePalette, 'hop' | 'hopFar' | 'roles' | 'roleNone' | 'dormantHop' | 'pathDot' | 'cluster' | 'mode'> & {
  hop1: string; hop2: string; hop3: string;
};

const LIGHT: Base = {
  bg: '#FFFFFF', surface: '#FFFFFF', text: '#141414', muted: '#6B6B68', faint: '#9C9C98', border: '#E8E8E6',
  accent: '#0A84FF', hop1: '#1C1C1C', hop2: '#6E6E6E', hop3: '#ADADAD', dimNode: '#E4E4E2', dimLink: '#E8E8E6',
  layers: { linkedin: '#0A66C2', igFollowers: '#D6337A', igFollowing: '#D9661F', school: '#0F9488', company: '#6D4FD8', field: '#B58900', follows: '#C2410C' },
};
const DARK: Base = {
  bg: '#1E1E1E', surface: '#242424', text: '#F4F4F4', muted: '#A3A3A3', faint: '#6E6E6E', border: '#2E2E2E',
  accent: '#3BB4F6', hop1: '#F2F2F2', hop2: '#A9A9A9', hop3: '#6A6A6A', dimNode: '#3A3A3A', dimLink: '#2E2E2E',
  layers: { linkedin: '#5AA9FF', igFollowers: '#FF6FA3', igFollowing: '#FF9A4D', school: '#2DD4BF', company: '#A78BFA', field: '#EBCB6B', follows: '#FDBA74' },
};

// ---------------------------------------------------------------- colour maths (hex only)

function toRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1, 7), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function toHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((c) => Math.round(Math.max(0, Math.min(255, c))).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}
/** Linear blend of two hexes: t = 0 gives a, 1 gives b. */
export function mix(a: string, b: string, t: number): string {
  const x = toRgb(a), y = toRgb(b);
  return toHex(x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t);
}
function luminance(hex: string): number {
  const [r, g, b] = toRgb(hex);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

/** "#RRGGBB" + alpha -> "rgba(r,g,b,a)". The force-graph honours per-link alpha. */
export function withAlpha(hex: string, alpha: number): string {
  const [r, g, b] = toRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

let probe: CanvasRenderingContext2D | null | undefined;
/** Any CSS colour string -> "#RRGGBB" (alpha dropped), or null if the browser cannot parse it. */
function normalise(value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  if (/^#[0-9a-f]{6}$/i.test(v)) return v.toUpperCase();
  if (/^#[0-9a-f]{8}$/i.test(v)) return v.slice(0, 7).toUpperCase();
  if (/^#[0-9a-f]{3}$/i.test(v)) return `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`.toUpperCase();
  if (probe === undefined) probe = document.createElement('canvas').getContext('2d');
  if (!probe) return null;
  probe.fillStyle = '#000000';
  probe.fillStyle = v;
  const out = String(probe.fillStyle);
  if (out.startsWith('#')) return out.length === 7 ? out.toUpperCase() : null;
  const m = out.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/);
  return m ? toHex(+m[1], +m[2], +m[3]) : null;
}

function build(mode: ThemeMode, b: Base): ThemePalette {
  const hop: ThemePalette['hop'] = [b.accent, b.hop1, b.hop2, b.hop3];
  return {
    mode,
    bg: b.bg, surface: b.surface, text: b.text, muted: b.muted, faint: b.faint, border: b.border, accent: b.accent,
    hop,
    hopFar: mix(b.hop3, b.bg, 0.45),
    dimNode: b.dimNode,
    dimLink: b.dimLink,
    layers: b.layers,
    roles: { bridge: b.accent, anchor: b.text, explorer: b.layers.company, dormant: b.faint },
    roleNone: mix(b.hop1, b.hop2, 0.5),
    dormantHop: mix(b.hop1, b.hop2, 0.55),
    pathDot: mode === 'dark' ? mix(b.accent, '#FFFFFF', 0.6) : mix(b.accent, '#000000', 0.35),
    cluster: b.hop2,
  };
}

export const LIGHT_PALETTE = build('light', LIGHT);
export const DARK_PALETTE = build('dark', DARK);

/** Which theme the page is in: <html data-theme>, else the panel colour, else the OS setting. */
export function currentMode(): ThemeMode {
  const root = document.documentElement;
  const attr = root.getAttribute('data-theme');
  if (attr === 'light' || attr === 'dark') return attr;
  const css = getComputedStyle(root);
  const bg = normalise(css.getPropertyValue('--panel')) ?? normalise(css.getPropertyValue('--bg'));
  if (bg) return luminance(bg) > 0.5 ? 'light' : 'dark';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** Read the design tokens off <html> into plain hexes the canvas can use. */
export function readPalette(): ThemePalette {
  const mode = currentMode();
  const fb = mode === 'dark' ? DARK : LIGHT;
  const css = getComputedStyle(document.documentElement);
  const get = (name: string, fallback: string) => normalise(css.getPropertyValue(name)) ?? fallback;
  const layers = {} as Record<LayerKey, string>;
  for (const k of Object.keys(LAYER_VARS) as LayerKey[]) layers[k] = get(LAYER_VARS[k], fb.layers[k]);
  const base: Base = {
    bg: get('--panel', get('--bg', fb.bg)),
    surface: get('--surface', fb.surface),
    text: get('--text', fb.text),
    muted: get('--muted', fb.muted),
    faint: get('--faint', fb.faint),
    border: get('--border', fb.border),
    accent: get('--accent', fb.accent),
    hop1: get('--hop-1', fb.hop1),
    hop2: get('--hop-2', fb.hop2),
    hop3: get('--hop-3', fb.hop3),
    dimNode: get('--hop-dim', fb.dimNode),
    dimLink: get('--border', fb.dimLink),
    layers,
  };
  // Guard against a half-loaded stylesheet: tokens from the other theme would make the web unreadable.
  const bgLight = luminance(base.bg) > 0.5;
  if (bgLight !== (mode === 'light')) return mode === 'dark' ? DARK_PALETTE : LIGHT_PALETTE;
  return build(mode, base);
}

// ---------------------------------------------------------------- layers

export function hopColor(pal: ThemePalette, hop: number | null | undefined): string {
  if (hop === null || hop === undefined || hop < 0) return pal.hopFar;
  return pal.hop[hop] ?? pal.hopFar;
}

export function hubLayer(kind: HubKind | undefined): LayerKey {
  if (kind === 'school' || kind === 'degree') return 'school';
  if (kind === 'company') return 'company';
  if (kind === 'follows') return 'follows';
  return 'field';
}

/** Which colour layer a link belongs to, given the active web and its end nodes. */
export function linkLayer(
  link: Pick<GraphLink, 'layer' | 'mutual'>,
  web: WebId,
  source: GraphNode | undefined,
  target: GraphNode | undefined,
): LayerKey {
  if (link.layer === 'li') return 'linkedin';
  if (link.layer === 'ig') {
    if (web === 'followers') return 'igFollowers';
    if (web === 'following') return 'igFollowing';
    if (web === 'follows') return 'follows';
    return link.mutual ? 'igFollowers' : 'igFollowing';
  }
  const hub = source?.kind === 'hub' ? source : target?.kind === 'hub' ? target : undefined;
  if (hub) return hubLayer(hub.hubKind);
  if (web === 'school' || web === 'degree') return 'school';
  if (web === 'company') return 'company';
  if (web === 'follows') return 'follows';
  return 'field';
}
