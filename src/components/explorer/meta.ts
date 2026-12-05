// Static labels and small helpers for the explorer UI.
import type { Confidence, FieldId, GraphNode, NetworkRole, TieCategory, WebId } from '@/lib/types';
import { LAYER_COLORS, hopColor } from '@/components/web3d/palette';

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

/** The webs offered in the switcher, in display order. */
export const WEB_OPTIONS: WebOption[] = [
  { id: 'all', label: 'All', long: 'all webs combined', cssVar: '--text', hex: '#E8ECF1' },
  { id: 'direct', label: 'LinkedIn', long: 'LinkedIn connections', cssVar: '--l-linkedin', hex: LAYER_COLORS.linkedin },
  { id: 'followers', label: 'Followers', long: 'Instagram followers', cssVar: '--l-ig-followers', hex: LAYER_COLORS.igFollowers },
  { id: 'following', label: 'Following', long: 'Instagram following', cssVar: '--l-ig-following', hex: LAYER_COLORS.igFollowing },
  { id: 'school', label: 'School', long: 'shared schools', cssVar: '--l-school', hex: LAYER_COLORS.school },
  { id: 'company', label: 'Company', long: 'shared companies', cssVar: '--l-company', hex: LAYER_COLORS.company },
  { id: 'field', label: 'Field', long: 'shared fields', cssVar: '--l-field', hex: LAYER_COLORS.field },
];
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
export function hopBadgeStyle(hop: number | null | undefined): { background: string; color: string } {
  if (hop === 0) return { background: 'var(--accent, #D7FF3E)', color: 'var(--accent-ink, #0B0E06)' };
  const bg = hopColor(hop);
  return { background: bg, color: hop !== null && hop !== undefined && hop <= 2 ? '#0B0E13' : '#E8ECF1' };
}
export function roleLine(p: { position?: string; company?: string; headline?: string }): string {
  if (p.position && p.company) return `${p.position} at ${p.company}`;
  return p.position || p.company || p.headline || '';
}
export const plural = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString()} ${n === 1 ? one : many}`;
export const isPersonNode = (n: GraphNode): boolean => n.kind === 'person';

// ---------- closeness signals (all optional in the data)
export type PanelMode = 'web' | 'outreach' | 'companies' | 'gaps';
export const PANEL_MODES: { id: PanelMode; label: string; hint: string }[] = [
  { id: 'web', label: 'Web', hint: 'Search, depth and fields' },
  { id: 'outreach', label: 'Outreach', hint: 'Who to reach next' },
  { id: 'companies', label: 'Companies', hint: 'Who can get you in' },
  { id: 'gaps', label: 'Gaps', hint: 'Where your web is thin' },
];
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
