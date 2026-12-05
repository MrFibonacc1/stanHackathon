// Colour constants shared by the 3D canvas and the explorer UI.
// three.js cannot read CSS variables, so the hexes from docs/plan/experience.md live here too.
import type { GraphLink, GraphNode, HubKind, NetworkRole, WebId } from '@/lib/types';

export const COLORS = {
  bg: '#07090D',
  surface: '#10141B',
  border: '#232A36',
  text: '#E8ECF1',
  muted: '#8B95A5',
  faint: '#55627A',
  accent: '#D7FF3E',
  dimNode: '#1A2029',
  dimLink: '#141922',
} as const;

/** Node fill by hop distance: a brightness ramp. Index 0 is the viewer. */
export const HOP_RAMP = ['#FFFFFF', '#F2F5F9', '#9FB0C6', '#5E6E88'] as const;
export const HOP_FAR = '#2E3644';

/** Optional node colouring by the contact's role in the viewer's web (the hop ramp stays the default). */
export const ROLE_COLORS: Record<NetworkRole, string> = {
  bridge: '#FFA657',
  anchor: '#7DD3FC',
  explorer: '#E0A3FF',
  dormant: '#566175',
};
/** A direct contact who has gone quiet: one notch dimmer than the 1st-degree white. */
export const DORMANT_HOP = '#AAB5C4';
/** Direct contacts with no role yet, while colouring by role. */
export const ROLE_NONE = '#C3CBD6';

export type LayerKey = 'linkedin' | 'igFollowers' | 'igFollowing' | 'school' | 'company' | 'field';

export const LAYER_COLORS: Record<LayerKey, string> = {
  linkedin: '#5AA9FF',
  igFollowers: '#FF6FA3',
  igFollowing: '#FF9A4D',
  school: '#2DD4BF',
  company: '#A78BFA',
  field: '#EBCB6B',
};

export const LAYER_LABELS: Record<LayerKey, string> = {
  linkedin: 'LinkedIn',
  igFollowers: 'Followers',
  igFollowing: 'Following',
  school: 'School',
  company: 'Company',
  field: 'Field',
};

export function hopColor(hop: number | null | undefined): string {
  if (hop === null || hop === undefined || hop < 0) return HOP_FAR;
  return HOP_RAMP[hop] ?? HOP_FAR;
}

export function hubLayer(kind: HubKind | undefined): LayerKey {
  if (kind === 'school' || kind === 'degree') return 'school';
  if (kind === 'company') return 'company';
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
    return link.mutual ? 'igFollowers' : 'igFollowing';
  }
  const hub = source?.kind === 'hub' ? source : target?.kind === 'hub' ? target : undefined;
  if (hub) return hubLayer(hub.hubKind);
  if (web === 'school' || web === 'degree') return 'school';
  if (web === 'company') return 'company';
  return 'field';
}

/** "#RRGGBB" + alpha -> "rgba(r,g,b,a)". The force-graph honours per-link alpha. */
export function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}
