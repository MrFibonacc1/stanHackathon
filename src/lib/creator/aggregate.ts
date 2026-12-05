// Combines post tags into a niche profile, weighted by each post's performance.
// Weight = rank-normalised performance within its platform (views, else likes + comments): the best post
// weighs 1, the weakest 0.5, so best posts count more without silencing the rest. Shares sum to 1.
import type {
  CampaignCategoryId, ContentFormat, ContentTone, CreatorPlatform, CreatorPost, NicheProfile, NicheShare, PostTag,
} from '../api-client';
import type { PersonId } from '../types';
import { nicheLabel } from './posts';

/** Any niche other than the main one above this share is secondary. */
export const SECONDARY_MIN_SHARE = 0.15;
export const MAX_EXAMPLES = 3;

export function performance(p: CreatorPost): number {
  if (typeof p.views === 'number') return p.views;
  return (p.likes ?? 0) + (p.comments ?? 0);
}
const hasStats = (p: CreatorPost) => [p.views, p.likes, p.comments].some((n) => typeof n === 'number');

/** Rank-normalised weights in [0.5, 1], ranked within each platform; ties share the average rank. */
export function postWeights(posts: CreatorPost[]): Map<string, number> {
  const weights = new Map<string, number>();
  const byPlatform = new Map<CreatorPlatform, CreatorPost[]>();
  for (const p of posts) {
    const list = byPlatform.get(p.platform) ?? [];
    list.push(p);
    byPlatform.set(p.platform, list);
  }
  for (const list of byPlatform.values()) {
    if (list.length === 1 || !list.some(hasStats)) {
      for (const p of list) weights.set(p.id, 1);
      continue;
    }
    const sorted = [...list].sort((a, b) => performance(a) - performance(b));
    let i = 0;
    while (i < sorted.length) {
      let j = i;
      while (j + 1 < sorted.length && performance(sorted[j + 1]) === performance(sorted[i])) j++;
      const rank = (i + j) / 2;
      const w = 0.5 + 0.5 * (rank / (sorted.length - 1));
      for (let k = i; k <= j; k++) weights.set(sorted[k].id, w);
      i = j + 1;
    }
  }
  return weights;
}

const round = (n: number) => Math.round(n * 1000) / 1000;
const pct = (n: number) => Math.round(n * 100);

function shareList<T extends string>(entries: [T, number][], total: number): { key: T; share: number }[] {
  const sums = new Map<T, number>();
  for (const [k, w] of entries) sums.set(k, (sums.get(k) ?? 0) + w);
  return [...sums].map(([key, w]) => ({ key, share: round(w / total) })).sort((a, b) => b.share - a.share || (a.key < b.key ? -1 : 1));
}

/** "Comedy → student life skits (72%), Toronto lifestyle (18%)" */
export function summaryFor(main: NicheShare, secondary: NicheShare[]): string {
  const head = main.share > 0
    ? `${main.label} → ${main.subNiche || main.label.toLowerCase()} (${pct(main.share)}%)`
    : `${main.label} → ${main.subNiche || main.label.toLowerCase()}`;
  return [head, ...secondary.map((s) => `${s.subNiche || s.label} (${pct(s.share)}%)`)].join(', ');
}

export interface AggregateInput {
  personId: PersonId;
  posts: CreatorPost[];
  tags: PostTag[];
  source: 'ai' | 'keywords';
  /** Main niche the member set themself; it wins over the computed one. */
  mainOverride?: { niche: CampaignCategoryId; subNiche?: string };
  corrected?: boolean;
  now?: Date;
}

/** Null when no post carries a tag. */
export function aggregate(input: AggregateInput): NicheProfile | null {
  const postById = new Map(input.posts.map((p) => [p.id, p]));
  const tags = input.tags.filter((t) => postById.has(t.postId));
  if (tags.length === 0) return null;
  const tagged = tags.map((t) => postById.get(t.postId)!);
  const weights = postWeights(tagged);
  const w = (t: PostTag) => weights.get(t.postId) ?? 1;
  const total = tags.reduce((s, t) => s + w(t), 0);

  const byNiche = new Map<CampaignCategoryId, PostTag[]>();
  for (const t of tags) {
    const list = byNiche.get(t.niche) ?? [];
    list.push(t);
    byNiche.set(t.niche, list);
  }
  const shareOf = (niche: CampaignCategoryId): NicheShare => {
    const list = byNiche.get(niche) ?? [];
    const subVotes = new Map<string, { label: string; weight: number }>();
    for (const t of list) {
      const key = t.subNiche.trim().toLowerCase();
      if (!key) continue;
      const v = subVotes.get(key) ?? { label: t.subNiche.trim(), weight: 0 };
      v.weight += w(t);
      subVotes.set(key, v);
    }
    const sub = [...subVotes.values()].sort((a, b) => b.weight - a.weight || a.label.localeCompare(b.label))[0]?.label;
    const examples = list
      .map((t) => postById.get(t.postId)!)
      .sort((a, b) => performance(b) - performance(a) || (weights.get(b.id) ?? 0) - (weights.get(a.id) ?? 0) || (a.id < b.id ? -1 : 1))
      .slice(0, MAX_EXAMPLES);
    const share = list.reduce((s, t) => s + w(t), 0) / total;
    return { niche, label: nicheLabel(niche), ...(sub ? { subNiche: sub } : {}), share: round(share), examples };
  };

  const ranked = [...byNiche.keys()]
    .map(shareOf)
    .sort((a, b) => b.share - a.share || (byNiche.get(b.niche)!.length - byNiche.get(a.niche)!.length) || (a.niche < b.niche ? -1 : 1));
  let main = ranked[0];
  let rest = ranked.slice(1);
  const override = input.mainOverride;
  if (override) {
    const hit = ranked.find((s) => s.niche === override.niche) ?? shareOf(override.niche);
    main = { ...hit, ...(override.subNiche ? { subNiche: override.subNiche } : {}) };
    rest = ranked.filter((s) => s.niche !== override.niche);
  }
  const secondary = rest.filter((s) => s.share > SECONDARY_MIN_SHARE);

  const formats = shareList<ContentFormat>(tags.map((t) => [t.format, w(t)]), total).map(({ key, share }) => ({ format: key, share }));
  const tones = shareList<ContentTone>(tags.map((t) => [t.tone, w(t)]), total).map(({ key, share }) => ({ tone: key, share }));
  const platforms = [...new Set(input.posts.map((p) => p.platform))];

  return {
    personId: input.personId,
    platforms,
    main,
    secondary,
    formats,
    tones,
    postsAnalyzed: input.posts.length,
    summary: summaryFor(main, secondary),
    source: input.source,
    corrected: !!(input.corrected || override),
    updatedAt: (input.now ?? new Date()).toISOString(),
  };
}
