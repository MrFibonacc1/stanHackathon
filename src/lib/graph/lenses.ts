// Lenses: ranked collections that shrink the web to the people that matter for one question.
// Spec: docs/plan/lenses-and-roadmap.md section 1. Every ranking reads real data only:
//   compatible  findMatches score (shared things, boosted by reach through friends)
//   followed    Instagram followers seen in the uploads (in-degree on follow edges)
//   warmest     the viewer's direct contacts by tie strength
//   bridges     direct contacts who are the only way to some 2nd-degree people
//   one_intro   2nd-degree people by the strength of the best introducer route
//   on_weft     people who uploaded their own data
// `web`, `fields`, `search` (and hub / uploadersOnly) filter before ranking, and a ranked person must be
// reachable from the viewer in the active web, so the lens graph can always draw their path.
import type { LensInfo } from '../api-client';
import type { FilterState, LensId, LensRank, PersonId, WebId } from '../types';
import type { GraphIndex, Step } from './types';
import { findMatches } from './match';
import { searchFrom, traceSteps, warmestLayer } from './path';
import { viewerProfile } from './profile';
import { makeMatcher } from './select';
import { hopMap, isWebId, resolveId } from './traverse';

export const LENS_IDS: LensId[] = ['compatible', 'followed', 'warmest', 'bridges', 'one_intro', 'on_weft'];
export const DEFAULT_LENS_LIMIT = 50;
export const MAX_LENS_LIMIT = 200;

export function isLensId(value: unknown): value is LensId {
  return typeof value === 'string' && (LENS_IDS as string[]).includes(value);
}

export const LENS_META: Record<LensId, { label: string; description: string; note?: string }> = {
  compatible: {
    label: 'Most compatible',
    description: 'People who share your school, company, field, topics or follows, boosted when a friend can introduce you.',
  },
  followed: {
    label: 'Most followed',
    description: 'Instagram accounts with the most followers we can see in the uploaded data.',
    note: 'LinkedIn exports have no follower counts. For people who have not uploaded, this only counts followers who are in this web.',
  },
  warmest: {
    label: 'Warmest ties',
    description: 'Your direct contacts, strongest first: messages, endorsements, mutual follows and how long you have known them.',
  },
  bridges: {
    label: 'Bridges',
    description: 'Direct contacts who are your only way to people you could not otherwise reach.',
  },
  one_intro: {
    label: 'One intro away',
    description: 'People a direct contact of yours knows, ranked by how strong that introduction route is.',
  },
  on_weft: {
    label: 'On Stan Campaigns',
    description: 'People who uploaded their own data, so their links are known from both sides.',
  },
};

const numberFormat = new Intl.NumberFormat('en-US');

function firstName(name: string): string {
  return name.split(/\s+/)[0] || name;
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function year(since: string | undefined): string | null {
  if (!since) return null;
  const t = Date.parse(since);
  return Number.isNaN(t) ? null : String(new Date(t).getUTCFullYear());
}

/** "messaged both ways", "endorsed you", "connected 2021"... from the strongest step's own data. */
export function tieDetail(index: GraphIndex, viewerId: PersonId, step: Step): string {
  const other = step.to === viewerId ? step.from : step.to;
  if (step.via === 'li') {
    const [x, y] = viewerId < other ? [viewerId, other] : [other, viewerId];
    const s = index.edges.get(`li|${x}|${y}`)?.signals;
    if (s) {
      if ((s.messagesSent ?? 0) > 0 && (s.messagesReceived ?? 0) > 0) return 'messaged both ways';
      if ((s.messagesSent ?? 0) > 0 || (s.messagesReceived ?? 0) > 0) return 'messaged';
      if (s.recommendationGiven || s.recommendationReceived) return 'recommendation';
      if ((s.endorsementsGiven ?? 0) > 0 || (s.endorsementsReceived ?? 0) > 0) return 'endorsements';
    }
    const y2 = year(step.since);
    return y2 ? `connected ${y2}` : 'connected on LinkedIn';
  }
  // Counts are kept from the uploader's own side: "given" means the viewer gave only in the viewer's own view.
  const own = index.igSignals.get(`${viewerId}>${other}`);
  const sig = own ?? index.igSignals.get(`${other}>${viewerId}`);
  if (sig) {
    if ((sig.dmSent ?? 0) > 0 && (sig.dmReceived ?? 0) > 0) return 'DMs both ways';
    if ((sig.dmSent ?? 0) > 0 || (sig.dmReceived ?? 0) > 0) return 'DMs';
    if ((sig.commentsGiven ?? 0) > 0) return own ? 'you comment on their posts' : 'comments on your posts';
    if ((sig.likesGiven ?? 0) > 0 || (sig.storyLikes ?? 0) > 0) return own ? 'you like their posts' : 'likes your posts';
  }
  if (step.via === 'ig_mutual') return 'follow each other';
  if (step.via === 'ig_followed_by') return 'follows you';
  return 'you follow them';
}

/** Distinct Instagram followers of a person seen anywhere in the uploads. */
export function followersSeen(index: GraphIndex, id: PersonId): number {
  const list = index.igIn.get(id);
  if (!list) return 0;
  return new Set(list.map((a) => a.to)).size;
}

type LensFilters = Partial<Pick<FilterState, 'web' | 'fields' | 'search' | 'hubId' | 'uploadersOnly'>>;

interface Scored { id: PersonId; value: number; valueLabel: string; tiebreak?: number }

function byName(index: GraphIndex) {
  const name = (id: PersonId) => index.people.get(id)?.name ?? id;
  return (a: Scored, b: Scored) =>
    b.value - a.value || (b.tiebreak ?? 0) - (a.tiebreak ?? 0) || name(a.id).localeCompare(name(b.id)) || (a.id < b.id ? -1 : 1);
}

/**
 * Everyone this lens ranks for the viewer, best first, after the filters and the active web's reachability.
 * Returns [] for an unknown viewer or lens.
 */
export function rankLens(index: GraphIndex, viewerRaw: PersonId, lens: LensId, filters: LensFilters = {}): LensRank[] {
  const viewerId = resolveId(index, viewerRaw);
  if (!viewerId || !isLensId(lens)) return [];
  const f = filters ?? {};
  const web: WebId = isWebId(f.web) ? f.web : 'all';
  const dist = hopMap(index, viewerId, web).dist;
  const matches = makeMatcher(index, f);
  const keep = (id: PersonId): boolean => {
    if (id === viewerId) return false;
    const d = dist.get(id);
    if (d === undefined || d < 1) return false;
    const p = index.people.get(id);
    return !!p && matches(p);
  };

  const out: Scored[] = [];
  switch (lens) {
    case 'compatible': {
      for (const m of findMatches(index, viewerId, { limit: Number.MAX_SAFE_INTEGER }, { maxLimit: Number.MAX_SAFE_INTEGER, keep, scoresOnly: true })) {
        out.push({ id: m.person.id, value: m.score, valueLabel: `${Math.round(m.score * 100)}% compatible` });
      }
      break;
    }
    case 'followed': {
      for (const id of index.igIn.keys()) {
        if (!keep(id)) continue;
        const n = followersSeen(index, id);
        if (n > 0) out.push({ id, value: n, valueLabel: `${numberFormat.format(n)} follower${n === 1 ? '' : 's'} seen` });
      }
      break;
    }
    case 'warmest': {
      const profile = viewerProfile(index, viewerId);
      for (const c of profile?.contacts ?? []) {
        if (!keep(c.person.id)) continue;
        out.push({ id: c.person.id, value: c.strength, valueLabel: `${capitalize(c.tie)} · ${tieDetail(index, viewerId, c.step)}` });
      }
      break;
    }
    case 'bridges': {
      const profile = viewerProfile(index, viewerId);
      for (const c of profile?.contacts ?? []) {
        if (c.exclusiveReach < 1 || !keep(c.person.id)) continue;
        out.push({
          id: c.person.id, value: c.exclusiveReach, tiebreak: c.bridgeScore,
          valueLabel: `Opens ${numberFormat.format(c.exclusiveReach)} new ${c.exclusiveReach === 1 ? 'person' : 'people'}`,
        });
      }
      break;
    }
    case 'one_intro': {
      const profile = viewerProfile(index, viewerId);
      // On a single-platform web the lens graph draws the warmest path in that web, so the introducer named in
      // the label must be the one on that path (and it must be one intro long there too).
      const search = web === 'direct' || web === 'following' || web === 'followers' ? searchFrom(index, viewerId, web) : null;
      for (const sd of profile?.second.values() ?? []) {
        if (!keep(sd.person.id)) continue;
        let viaId = sd.via;
        let value = sd.score;
        if (search) {
          const steps = warmestLayer(search, sd.person.id) === 2 ? traceSteps(search, sd.person.id, 2) : [];
          if (steps.length !== 2) continue;
          viaId = steps[0].to;
          value = steps[0].strength * steps[1].strength;
        }
        const via = index.people.get(viaId);
        out.push({ id: sd.person.id, value, tiebreak: sd.mutuals, valueLabel: `Ask ${firstName(via?.name ?? viaId)}` });
      }
      break;
    }
    case 'on_weft': {
      // Nearest first: an uploader one hop away is more useful than one four hops away.
      for (const id of index.uploaderIds) {
        if (!keep(id)) continue;
        const d = dist.get(id) as number;
        out.push({ id, value: 1 / d, valueLabel: 'On Stan Campaigns' });
      }
      break;
    }
  }
  if (lens !== 'compatible') out.sort(byName(index)); // findMatches is already ranked
  return out.map((s, i) => ({ id: s.id, rank: i + 1, value: s.value, valueLabel: s.valueLabel }));
}

/** Every lens with how many people it can rank for the viewer in the full web (0 = nothing to show). */
export function listLenses(index: GraphIndex, viewerRaw: PersonId): LensInfo[] {
  const viewerId = resolveId(index, viewerRaw);
  return LENS_IDS.map((id) => {
    const meta = LENS_META[id];
    const info: LensInfo = { id, label: meta.label, description: meta.description, count: viewerId ? rankLens(index, viewerId, id, { web: 'all' }).length : 0 };
    if (meta.note) info.note = meta.note;
    return info;
  });
}

export function lensLimit(raw: unknown): number {
  const n = Math.floor(Number(raw));
  return Number.isFinite(n) && n > 0 ? Math.min(MAX_LENS_LIMIT, n) : DEFAULT_LENS_LIMIT;
}

