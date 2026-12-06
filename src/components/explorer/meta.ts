// Static labels and small helpers for the explorer UI.
import type { Confidence, FieldId, GraphNode, LensId, NetworkRole, TieCategory, WebId } from '@/lib/types';

export const FIELD_LABELS: Record<FieldId, string> = {
  software: 'Software',
  data_ai: 'Data & AI',
  product: 'Product',
  design: 'Design',
  marketing: 'Marketing',
  sales: 'Sales',
  finance: 'Finance',
  founder_exec: 'Founders',
  creator_media: 'Creators',
  health: 'Health',
  education_research: 'Research',
  ops_people: 'Ops & People',
};
export const FIELD_IDS = Object.keys(FIELD_LABELS) as FieldId[];

export interface WebOption { id: WebId; label: string; long: string; cssVar: string; hex: string }

/** The webs offered in the switcher, in display order. "Follows" stays out of "all" (shared taste, not a way in). */
export const WEB_OPTIONS: WebOption[] = [
  { id: 'all', label: 'All', long: 'all webs combined', cssVar: '--text', hex: '#141414' },
  { id: 'direct', label: 'LinkedIn', long: 'LinkedIn connections', cssVar: '--l-linkedin', hex: '#0A66C2' },
  { id: 'followers', label: 'Followers', long: 'Instagram followers', cssVar: '--l-ig-followers', hex: '#D6337A' },
  { id: 'following', label: 'Following', long: 'Instagram following', cssVar: '--l-ig-following', hex: '#D9661F' },
  { id: 'school', label: 'School', long: 'shared schools', cssVar: '--l-school', hex: '#0F9488' },
  { id: 'company', label: 'Company', long: 'shared companies', cssVar: '--l-company', hex: '#6D4FD8' },
  { id: 'field', label: 'Field', long: 'shared fields', cssVar: '--l-field', hex: '#B58900' },
  { id: 'follows', label: 'Follows', long: 'accounts you both follow', cssVar: '--l-follows', hex: '#C2410C' },
];
/** The layers drawn when "all" is on. */
export const ALL_LAYERS = WEB_OPTIONS.filter((w) => w.id !== 'all' && w.id !== 'follows');
export const webOption = (id: WebId): WebOption => WEB_OPTIONS.find((w) => w.id === id) ?? WEB_OPTIONS[0];
export const webColor = (id: WebId): string => {
  const w = webOption(id);
  return `var(${w.cssVar}, ${w.hex})`;
};
export function parseWeb(raw: string | null): WebId {
  return WEB_OPTIONS.some((w) => w.id === raw) ? (raw as WebId) : 'all';
}

export function initials(name: string): string {
  const parts = name.replace(/[^\p{L}\p{N} ._-]/gu, '').split(/[\s._-]+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
export const firstName = (name: string): string => name.trim().split(/\s+/)[0] || name;

export function ordinal(hop: number): string {
  return hop === 1 ? '1st' : hop === 2 ? '2nd' : hop === 3 ? '3rd' : `${hop}th`;
}
/** Hop badge: the accent for you, solid primary for 1st, then quieter fills. Theme-safe in both modes. */
export function hopBadgeStyle(hop: number | null | undefined): { background: string; color: string; boxShadow?: string } {
  if (hop === 0) return { background: 'var(--accent)', color: '#FFFFFF' };
  if (hop === 1) return { background: 'var(--primary, var(--text))', color: 'var(--primary-ink, var(--bg))' };
  if (hop === 2) return { background: 'var(--surface-3, var(--surface-2))', color: 'var(--text)' };
  return { background: 'var(--surface-2)', color: 'var(--muted)', boxShadow: 'inset 0 0 0 1px var(--border)' };
}
/** Avatar fill by distance (same scheme as the hop badge). */
export const avatarStyle = hopBadgeStyle;
export function roleLine(p: { position?: string; company?: string; headline?: string }): string {
  // Some titles already name the company ("Product at Shopify"); do not say it twice.
  if (p.position && p.company) return p.position.toLowerCase().includes(p.company.toLowerCase()) ? p.position : `${p.position} at ${p.company}`;
  return p.position || p.company || p.headline || '';
}
export const plural = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString()} ${n === 1 ? one : many}`;
export const isPersonNode = (n: GraphNode): boolean => n.kind === 'person';

// ---------- closeness signals (all optional in the data)
export type PanelMode = 'web' | 'ask' | 'outreach' | 'companies' | 'gaps' | 'niche';
export const PANEL_MODES: { id: PanelMode; label: string; hint: string }[] = [
  { id: 'web', label: 'Web', hint: 'Search, depth and fields' },
  { id: 'ask', label: 'Ask', hint: 'Describe who you want; we find them' },
  { id: 'outreach', label: 'Outreach', hint: 'Who to reach next' },
  { id: 'gaps', label: 'Gaps', hint: 'Where your web is thin' },
  { id: 'niche', label: 'Niche', hint: 'What your content is about' },
];
/** `?mode=` from the URL: a panel mode, or "coach" (opens the coach over the web view). */
export function parseUrlMode(raw: string | null): PanelMode | 'coach' {
  return raw === 'coach' ? 'coach' : parseMode(raw);
}
export function parseMode(raw: string | null): PanelMode {
  return PANEL_MODES.some((m) => m.id === raw) ? (raw as PanelMode) : 'web';
}

export const ROLE_IDS: NetworkRole[] = ['bridge', 'anchor', 'explorer', 'dormant'];
export const ROLE_LABELS: Record<NetworkRole, string> = { bridge: 'Bridge', anchor: 'Anchor', explorer: 'Explorer', dormant: 'Dormant' };
export const ROLE_HINTS: Record<NetworkRole, string> = {
  bridge: 'Opens people and fields you cannot reach any other way.',
  anchor: 'Part of your close core: you share many of the same people.',
  explorer: 'A lighter tie at the edge of your web, pointing somewhere new.',
  dormant: 'You have not been in touch for a while.',
};
export const TIE_LABELS: Record<TieCategory, string> = { strong: 'Strong tie', moderate: 'Moderate tie', weak: 'Weak tie', dormant: 'Dormant tie' };
export const CONFIDENCE_LABELS: Record<Confidence, string> = { high: 'High', medium: 'Medium', low: 'Low' };
export const CONFIDENCE_HINTS: Record<Confidence, string> = {
  high: 'you have real back-and-forth on record, such as messages or endorsements',
  medium: 'there is some interaction on record',
  low: 'based on the connection alone, with no interaction data yet',
};
export const errText = (e: unknown): string => (e instanceof Error ? e.message : 'Something went wrong.');

// ---------- lenses: ranked collections that shrink the web
export const LENS_IDS: LensId[] = ['compatible', 'followed', 'warmest', 'bridges', 'one_intro', 'on_weft'];
export const LENS_LIMITS = [25, 50, 100] as const;
export type LensLimit = (typeof LENS_LIMITS)[number];
export const DEFAULT_LENS_LIMIT: LensLimit = 50;
export function parseLens(raw: string | null): LensId | null {
  return LENS_IDS.includes(raw as LensId) ? (raw as LensId) : null;
}
export function parseLensLimit(raw: string | null): LensLimit {
  const n = Number(raw);
  return (LENS_LIMITS as readonly number[]).includes(n) ? (n as LensLimit) : DEFAULT_LENS_LIMIT;
}
