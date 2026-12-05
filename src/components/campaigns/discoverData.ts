import {
  CAMPAIGN_CATEGORIES, type Campaign, type CampaignCategoryId, type CampaignListItem,
} from '@/lib/api-client';
import { FIELD_LABELS } from '@/lib/taxonomy';
import type { FieldId } from '@/lib/types';

/** A discover row key: a campaign category, or a FieldId when no category fits. */
export type GroupKey = CampaignCategoryId | FieldId;

const CATEGORY_BY_ID = new Map(CAMPAIGN_CATEGORIES.map((c) => [c.id, c]));

export function isCategoryId(v: string): v is CampaignCategoryId {
  return CATEGORY_BY_ID.has(v as CampaignCategoryId);
}

/** First category whose field is this niche (used for `?post=1&niche=` and old campaigns). */
export function categoryForField(field: FieldId): CampaignCategoryId | undefined {
  return CAMPAIGN_CATEGORIES.find((c) => c.field === field)?.id;
}

/**
 * The row a campaign belongs to: its category, else the only category for its niche,
 * else the niche itself (several categories share `creator_media`, so guessing one would mislabel it).
 */
/** The fields a cover or row key needs. */
export type CampaignLook = Pick<Campaign, 'id' | 'brand' | 'niche' | 'category'> & Partial<Pick<Campaign, 'coverUrl'>>;

export function groupOf(c: CampaignLook): GroupKey {
  if (c.category && isCategoryId(c.category)) return c.category;
  const matches = CAMPAIGN_CATEGORIES.filter((k) => k.field === c.niche);
  return matches.length === 1 ? matches[0].id : c.niche;
}

export function groupLabel(key: GroupKey): string {
  return CATEGORY_BY_ID.get(key as CampaignCategoryId)?.label ?? FIELD_LABELS[key as FieldId] ?? key;
}

export interface Group {
  key: GroupKey;
  label: string;
  items: CampaignListItem[];
  /** Sum of budget minus spent, when any campaign in the row has a budget. */
  left: number | null;
  people: number;
}

/** Rows ordered by size, then by how many people one friend away they open. */
export function groupCampaigns(items: CampaignListItem[]): Group[] {
  const map = new Map<GroupKey, CampaignListItem[]>();
  for (const it of items) {
    const k = groupOf(it.campaign);
    const list = map.get(k);
    if (list) list.push(it); else map.set(k, [it]);
  }
  const groups: Group[] = [...map.entries()].map(([key, list]) => {
    const withBudget = list.filter((i) => typeof i.campaign.budget === 'number');
    return {
      key,
      label: groupLabel(key),
      items: list,
      left: withBudget.length ? withBudget.reduce((s, i) => s + Math.max(0, (i.campaign.budget ?? 0) - (i.campaign.spent ?? 0)), 0) : null,
      people: list.reduce((s, i) => s + i.matchCount, 0),
    };
  });
  return groups.sort((a, b) => b.items.length - a.items.length || b.people - a.people);
}

/** Featured campaigns for the hero; the first three when none are flagged. */
export function featuredOf(items: CampaignListItem[]): CampaignListItem[] {
  const flagged = items.filter((i) => i.campaign.featured);
  return flagged.length ? flagged.slice(0, 5) : items.slice(0, 3);
}

/* ---------- formatting ---------- */

export function money(n: number): string {
  if (!Number.isFinite(n)) return '–';
  const a = Math.abs(n);
  if (a >= 1_000_000) return `$${trim(n / 1_000_000)}M`;
  if (a >= 1_000) return `$${trim(n / 1_000)}K`;
  return `$${Math.round(n)}`;
}
const trim = (v: number) => (Math.round(v * 10) / 10).toString();

export function rate(n: number): string {
  return `$${n % 1 === 0 ? n.toFixed(0) : n.toFixed(2)} / 1K`;
}

/** "5h", "3d", "2w", "4mo". */
export function age(iso: string, now: number): string | null {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  const h = Math.max(0, (now - t) / 3_600_000);
  if (h < 1) return 'now';
  if (h < 24) return `${Math.round(h)}h`;
  const d = h / 24;
  if (d < 7) return `${Math.round(d)}d`;
  if (d < 60) return `${Math.round(d / 7)}w`;
  return `${Math.round(d / 30)}mo`;
}

export function spentShare(c: Campaign): number | null {
  if (typeof c.budget !== 'number' || c.budget <= 0) return null;
  return Math.max(0, Math.min(1, (c.spent ?? 0) / c.budget));
}

/** Small stable hash for picking a palette entry per brand. */
export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/* ---------- search ---------- */

const STOP = new Set(['show', 'me', 'campaign', 'campaigns', 'the', 'for', 'in', 'a', 'an', 'some', 'find', 'all', 'about', 'with']);
export function queryTokens(q: string): string[] {
  return q.toLowerCase().split(/[^a-z0-9&]+/).filter((t) => t && !STOP.has(t));
}
export function itemMatches(tokens: string[], it: CampaignListItem, label: string): boolean {
  if (tokens.length === 0) return true;
  const c = it.campaign;
  const hay = `${label} ${c.brand} ${c.title} ${c.brief} ${FIELD_LABELS[c.niche] ?? ''}`.toLowerCase();
  return tokens.every((t) => hay.includes(t));
}
