// Growth campaigns (docs/plan/growth-campaigns.md): a creator starts one, Weft finds the people they are most
// compatible with for a collab and gives each pair 2-3 viral video ideas. Server only.
import type { CampaignCategoryId, CampaignPlatform, GrowthCampaign, GrowthMeet, GrowthSummary, GrowthCampaignRequest, GrowthMatch } from '../api-client';
import { aiEnabled } from '../ai';
import type { GraphIndex } from '../graph';
import { resolveId } from '../graph/traverse';
import { StoreError, checkMember, getStore, type MemberCheck } from '../store';
import { readTeams } from '../teams/store';
import { CAMPAIGN_CATEGORIES } from '../api-client';
import { cityKey } from '../prefs/city';
import { getViralStore, type ViralStore } from '../viral/store';
import { GROWTH_PLATFORMS, emptyHistory, generateIdeas, isGrowthPlatform, loadVideoPool, type IdeaContext, type IdeaHistory, type VideoPool } from './ideas';
import { buildGrowthIntro } from './intro';
import {
  DEFAULT_PARTNER_LIMIT, MAX_PARTNER_LIMIT, type GrowthReach, callName, findGrowthPartners, isCategoryId, knownCategories, personLite, resolveCategory, toMatch,
} from './match';
import { isGrowthId, listAllGrowth, listGrowthByOwner, loadGrowth, newGrowthId, saveGrowth, type StoredGrowth } from './store';

export class GrowthError extends StoreError {
  constructor(message: string, status = 400) { super(message, status); this.name = 'GrowthError'; }
}

export const GROWTH_LIMITS = { goal: 200, location: 80, plan: 600, maxBodyBytes: 8_000, maxFollowerGoal: 100_000_000 } as const;
export const TIMEFRAME_WEEKS = [2, 4, 8, 12] as const;
const DEFAULT_PLATFORMS: CampaignPlatform[] = ['tiktok', 'instagram', 'youtube'];

export interface GrowthDeps {
  viral?: ViralStore;
  /** Defaults to aiEnabled(). */
  useAi?: boolean;
  now?: Date;
}

export interface ValidGrowthRequest {
  viewer: string; token?: string; category?: CampaignCategoryId; goal?: string; platforms: CampaignPlatform[]; partnerLimit: number;
  reach: GrowthReach; timeframeWeeks?: number; followerGoal?: number; meet?: GrowthMeet; location?: string; plan?: string;
}

/** Checks the body shape and limits; membership is checked separately. Throws GrowthError (400). */
export function validateGrowthRequest(body: unknown): ValidGrowthRequest {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new GrowthError('Body must be a JSON object.');
  const b = body as Partial<Record<keyof GrowthCampaignRequest, unknown>>;
  const viewer = typeof b.viewer === 'string' ? b.viewer.trim().toLowerCase() : '';
  if (!viewer || viewer.length > 300) throw new GrowthError('Say who is starting the campaign ("viewer").');
  if (b.token !== undefined && b.token !== null && typeof b.token !== 'string') throw new GrowthError('"token" must be a string.');
  let category: CampaignCategoryId | undefined;
  if (b.category !== undefined && b.category !== null && b.category !== '') {
    if (!isCategoryId(b.category)) throw new GrowthError('Pick a category from the list.');
    category = b.category;
  }
  let goal: string | undefined;
  if (b.goal !== undefined && b.goal !== null) {
    if (typeof b.goal !== 'string') throw new GrowthError('"goal" must be text.');
    const g = b.goal.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (g.length > GROWTH_LIMITS.goal) throw new GrowthError(`The goal is too long (at most ${GROWTH_LIMITS.goal} characters).`);
    goal = g || undefined;
  }
  let platforms = DEFAULT_PLATFORMS;
  if (b.platforms !== undefined && b.platforms !== null) {
    if (!Array.isArray(b.platforms)) throw new GrowthError('"platforms" must be a list.');
    const list = b.platforms.map((p) => (typeof p === 'string' ? p.trim().toLowerCase() : p));
    if (!list.every(isGrowthPlatform)) throw new GrowthError(`Pick platforms from the list (${GROWTH_PLATFORMS.join(', ')}).`);
    platforms = list.length ? [...new Set(list as CampaignPlatform[])] : DEFAULT_PLATFORMS;
  }
  let partnerLimit = DEFAULT_PARTNER_LIMIT;
  if (b.partnerLimit !== undefined && b.partnerLimit !== null) {
    const n = b.partnerLimit;
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > MAX_PARTNER_LIMIT) {
      throw new GrowthError(`"partnerLimit" must be a whole number from 1 to ${MAX_PARTNER_LIMIT}.`);
    }
    partnerLimit = n;
  }
  let reach: GrowthReach = 'any';
  if (b.reach !== undefined && b.reach !== null) {
    if (b.reach !== 'any' && b.reach !== 'new') throw new GrowthError('"reach" must be "any" or "new".');
    reach = b.reach;
  }
  let meet: GrowthMeet | undefined;
  if (b.meet !== undefined && b.meet !== null && b.meet !== '') {
    if (b.meet !== 'online' && b.meet !== 'in_person' && b.meet !== 'either') throw new GrowthError('"meet" must be "online", "in_person" or "either".');
    meet = b.meet;
  }
  const text = (v: unknown, name: string, max: number): string | undefined => {
    if (v === undefined || v === null) return undefined;
    if (typeof v !== 'string') throw new GrowthError(`"${name}" must be text.`);
    const t = v.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (t.length > max) throw new GrowthError(`The ${name} is too long (at most ${max} characters).`);
    return t || undefined;
  };
  const location = text(b.location, 'location', GROWTH_LIMITS.location);
  const plan = text(b.plan, 'plan', GROWTH_LIMITS.plan);
  let timeframeWeeks: number | undefined;
  if (b.timeframeWeeks !== undefined && b.timeframeWeeks !== null) {
    if (!(TIMEFRAME_WEEKS as readonly unknown[]).includes(b.timeframeWeeks)) throw new GrowthError(`"timeframeWeeks" must be one of ${TIMEFRAME_WEEKS.join(', ')}.`);
    timeframeWeeks = b.timeframeWeeks as number;
  }
  let followerGoal: number | undefined;
  if (b.followerGoal !== undefined && b.followerGoal !== null) {
    const n = b.followerGoal;
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > GROWTH_LIMITS.maxFollowerGoal) {
      throw new GrowthError(`"followerGoal" must be a whole number from 1 to ${GROWTH_LIMITS.maxFollowerGoal.toLocaleString('en-US')}.`);
    }
    followerGoal = n;
  }
  return {
    viewer, reach, ...(meet ? { meet } : {}), ...(location ? { location } : {}), ...(plan ? { plan } : {}), ...(timeframeWeeks ? { timeframeWeeks } : {}), ...(followerGoal ? { followerGoal } : {}),
    ...(typeof b.token === 'string' && b.token.trim() ? { token: b.token.trim() } : {}), ...(category ? { category } : {}), ...(goal ? { goal } : {}), platforms, partnerLimit,
  };
}

/** Uploader + delete token; seed personas pass without a token (demo), like invites. */
export function requireGrowthMember(viewer: string, token?: string): MemberCheck {
  const m = checkMember(viewer, token ?? null);
  if (!m || (!m.isSeed && !m.tokenOk)) throw new GrowthError('Unknown member or wrong token.', 403);
  return m;
}

type PairBase = Omit<GrowthMatch, 'ideas' | 'introDraft'>;

/** Ideas and intro for one pair on top of the partner facts in `base`. */
async function withIdeas(
  index: GraphIndex, owner: MemberCheck, base: PairBase, partnerCategory: CampaignCategoryId | undefined,
  campaign: Pick<GrowthCampaign, 'category' | 'platforms' | 'goal' | 'timeframeWeeks' | 'followerGoal'>,
  pool: VideoPool, history: IdeaHistory, useAi: boolean, variety: number,
): Promise<{ match: GrowthMatch; source: 'ai' | 'template'; history: IdeaHistory }> {
  const { category, platforms, goal, timeframeWeeks, followerGoal } = campaign;
  const ctx: IdeaContext = {
    you: callName({ id: owner.id, name: owner.name }), partner: callName(base.partner), category,
    ...(partnerCategory ? { partnerCategory } : {}),
    sharedNiches: base.sharedNiches, platforms, ...(goal ? { goal } : {}),
    ...(timeframeWeeks ? { timeframeWeeks } : {}), ...(followerGoal ? { followerGoal } : {}),
    followersSeen: base.followersSeen?.you ?? 0, variety,
  };
  const res = await generateIdeas(ctx, pool, history, useAi);
  const viewer = index.people.get(owner.id)!;
  const introDraft = buildGrowthIntro({
    viewer: { ...personLite(viewer), headline: viewer.headline }, partner: base.partner, mutual: base.mutual, path: base.path,
    category, idea: res.ideas[0], goal, timeframeWeeks,
  });
  return { match: { ...base, ideas: res.ideas, introDraft }, source: res.source, history: res.history };
}

export async function createGrowthCampaign(body: unknown, deps: GrowthDeps = {}): Promise<GrowthCampaign> {
  const req = validateGrowthRequest(body);
  const owner = requireGrowthMember(req.viewer, req.token);
  const index = await getStore().getIndex();
  const viewer = index.people.get(owner.id);
  if (!viewer) throw new GrowthError('Unknown member or wrong token.', 403);
  const { category } = resolveCategory(index, owner.id, req.category);
  const partners = findGrowthPartners(index, owner.id, category, req.partnerLimit, req.reach);
  const useAi = deps.useAi ?? aiEnabled();
  const pool = partners.length ? await loadVideoPool(deps.viral ?? getViralStore(), deps.now ?? new Date()) : new Map();
  const settings = { category, platforms: req.platforms, goal: req.goal, timeframeWeeks: req.timeframeWeeks, followerGoal: req.followerGoal };
  const built = await Promise.all(partners.map((p, i) => withIdeas(index, owner, toMatch(p), p.partnerCategory, settings, pool, emptyHistory(), useAi, i)));
  const campaign: GrowthCampaign = {
    id: newGrowthId(),
    createdAt: (deps.now ?? new Date()).toISOString(),
    owner: personLite(viewer),
    category,
    ...(req.goal ? { goal: req.goal } : {}),
    reach: req.reach,
    ...(req.meet ? { meet: req.meet } : {}),
    ...(req.location ? { location: req.location } : {}),
    ...(req.plan ? { plan: req.plan } : {}),
    ...(req.timeframeWeeks ? { timeframeWeeks: req.timeframeWeeks } : {}),
    ...(req.followerGoal ? { followerGoal: req.followerGoal } : {}),
    platforms: req.platforms,
    matches: built.map((b) => b.match),
    source: built.some((b) => b.source === 'ai') ? 'ai' : 'template',
  };
  const history: StoredGrowth['history'] = {};
  partners.forEach((p, i) => { history[p.person.id] = built[i].history; });
  saveGrowth({ campaign, history });
  return campaign;
}

/** The viewer's growth campaigns, newest first ([] for an unknown viewer). */
export async function listGrowthCampaigns(viewerRaw: string | null | undefined): Promise<GrowthCampaign[]> {
  const raw = viewerRaw?.trim().toLowerCase();
  if (!raw) return [];
  const index = await getStore().getIndex();
  const id = resolveId(index, raw);
  return id ? listGrowthByOwner(id) : [];
}

export { isGrowthId };

export const GROWTH_DISCOVER_LIMIT = 60;
const GROUP_SPOTS = 4;

/**
 * Everyone's growth campaigns for the Discover tab, newest first. Unpaid: people team up to grow each other.
 * Only the public part: who started it, the niche, goal and platforms, and who is in its group. The owner's
 * matches, paths and message drafts stay private.
 */
export interface GrowthDiscoverQuery {
  category?: string | null;
  platform?: string | null;
  /** Only campaigns whose owner is in the viewer's city or metro area. */
  near?: boolean;
  /** Only campaigns with a free spot. */
  open?: boolean;
  /** Only campaigns whose owner shares a school / a current or past company with the viewer. */
  school?: boolean;
  company?: boolean;
  /** Words to find in the goal, the owner's name or the niche. */
  q?: string | null;
  /** 'online' or 'in_person': campaigns set to that way of working, or to either. */
  meet?: string | null;
}

export async function discoverGrowthCampaigns(viewerRaw?: string | null, query: GrowthDiscoverQuery | string | null = {}): Promise<GrowthSummary[]> {
  const f: GrowthDiscoverQuery = typeof query === 'string' || query === null ? { category: query } : query;
  const index = await getStore().getIndex();
  const viewerId = viewerRaw ? resolveId(index, viewerRaw.trim().toLowerCase()) : undefined;
  const category = isCategoryId(f.category) ? f.category : undefined;
  const platform = isGrowthPlatform(f.platform) ? f.platform : undefined;
  const words = (f.q ?? '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6);
  const myCity = viewerId ? cityKey(index.people.get(viewerId)?.location) : null;
  const hubsOf = (id: string, kind: 'school' | 'company') => new Set((index.personHubs.get(id) ?? []).filter((l) => l.hub.kind === kind).map((l) => l.hub.label));
  const mySchools = viewerId ? hubsOf(viewerId, 'school') : new Set<string>();
  const myCompanies = viewerId ? hubsOf(viewerId, 'company') : new Set<string>();
  const teams = readTeams();
  const out: GrowthSummary[] = [];
  for (const g of listAllGrowth()) {
    if (category && g.category !== category) continue;
    if (platform && !g.platforms.includes(platform)) continue;
    const meet = g.meet ?? 'either';
    if ((f.meet === 'online' || f.meet === 'in_person') && meet !== 'either' && meet !== f.meet) continue;
    const owner = index.people.get(g.owner.id);
    if (!owner) continue; // the owner left
    const label = CAMPAIGN_CATEGORIES.find((c) => c.id === g.category)?.label ?? g.category;
    if (words.length && !words.every((w) => `${g.goal ?? ''} ${g.plan ?? ''} ${g.location ?? ''} ${g.owner.name} ${label}`.toLowerCase().includes(w))) continue;
    const nearYou = !!myCity && g.owner.id !== viewerId && cityKey(g.location ?? owner.location) === myCity;
    const shared: string[] = [];
    if (viewerId && g.owner.id !== viewerId) {
      for (const s of hubsOf(g.owner.id, 'school')) if (mySchools.has(s)) shared.push(s);
      const schools = shared.length;
      for (const c of hubsOf(g.owner.id, 'company')) if (myCompanies.has(c)) shared.push(c);
      if (f.school && !schools) continue;
      if (f.company && shared.length === schools) continue;
    } else if (f.school || f.company) continue;
    if (f.near && !nearYou) continue;
    const group = teams.find((t) => t.campaignId === g.id && t.joined.some((j) => j.person === t.roster[0]));
    const joined = group ? group.joined.map((j) => j.person) : [];
    const openSpots = Math.max(0, GROUP_SPOTS - Math.max(1, group?.roster.length ?? 1));
    if (f.open && openSpots === 0) continue;
    const members = joined.map((id) => index.people.get(id)).filter((p): p is NonNullable<typeof p> => !!p).map(personLite);
    const city = (g.location ?? owner.location)?.split(',')[0].trim();
    out.push({
      id: g.id, createdAt: g.createdAt, owner: g.owner, category: g.category, platforms: g.platforms,
      ...(g.goal ? { goal: g.goal } : {}), ...(g.followerGoal ? { followerGoal: g.followerGoal } : {}),
      members, openSpots, meet, ...(g.plan ? { plan: g.plan } : {}), ...(city ? { city } : {}), nearYou, shared: shared.slice(0, 3),
      mine: !!viewerId && g.owner.id === viewerId,
      joined: !!viewerId && joined.includes(viewerId),
      invited: !!viewerId && !!group && group.roster.includes(viewerId) && !joined.includes(viewerId),
      requested: !!viewerId && !!group?.requests?.some((r) => r.person === viewerId),
    });
    if (out.length >= GROWTH_DISCOVER_LIMIT) break;
  }
  return out;
}

export function getGrowthCampaign(id: string): GrowthCampaign | null {
  return isGrowthId(id) ? loadGrowth(id)?.campaign ?? null : null;
}

/**
 * New ideas for one partner (different videos and formats than before where the tracker allows), replacing that
 * partner's ideas and intro draft. Only the campaign's owner may ask.
 */
export async function regenerateGrowthIdeas(id: string, body: unknown, deps: GrowthDeps = {}): Promise<GrowthMatch> {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const viewer = typeof b.viewer === 'string' ? b.viewer.trim().toLowerCase() : '';
  const partnerRaw = typeof b.partner === 'string' ? b.partner.trim().toLowerCase() : '';
  if (!viewer) throw new GrowthError('Say who is asking ("viewer").');
  if (!partnerRaw) throw new GrowthError('Say which partner ("partner").');
  if (b.token !== undefined && b.token !== null && typeof b.token !== 'string') throw new GrowthError('"token" must be a string.');
  const record = isGrowthId(id) ? loadGrowth(id) : null;
  if (!record) throw new GrowthError('That growth campaign does not exist.', 404);
  const owner = requireGrowthMember(viewer, typeof b.token === 'string' ? b.token.trim() : undefined);
  if (owner.id !== record.campaign.owner.id) throw new GrowthError('Only the person who started this campaign can change it.', 403);

  const index = await getStore().getIndex();
  const partnerId = resolveId(index, partnerRaw) ?? partnerRaw;
  const at = record.campaign.matches.findIndex((m) => m.partner.id === partnerId);
  if (at < 0) throw new GrowthError('That person is not a partner in this campaign.', 404);
  const current = record.campaign.matches[at];
  const person = index.people.get(current.partner.id);
  if (!person || !index.people.get(owner.id)) throw new GrowthError('That partner is no longer in the web.', 410);

  const { category, platforms, goal, timeframeWeeks, followerGoal } = record.campaign;
  const partnerCategory = knownCategories(index, person.id).find((c) => c !== category);
  const pool = await loadVideoPool(deps.viral ?? getViralStore(), deps.now ?? new Date());
  const history = record.history[person.id] ?? {
    ...emptyHistory(), videoIds: current.ideas.flatMap((i) => i.inspirationVideoIds), formats: current.ideas.map((i) => i.format),
    titles: current.ideas.map((i) => i.title), rounds: 1,
  };
  // Partner, path, score and reasons stay as they were: only the ideas and the intro that quotes them change.
  const { ideas: _ideas, introDraft: _intro, ...base } = current;
  void _ideas; void _intro;
  const built = await withIdeas(index, owner, base, partnerCategory, { category, platforms, goal, timeframeWeeks, followerGoal }, pool, history, deps.useAi ?? aiEnabled(), at);
  const match = built.match;
  // Idea generation can take seconds: re-read before writing so a concurrent regeneration for another
  // partner of the same campaign is not overwritten with the stale copy loaded above.
  const latest = loadGrowth(id) ?? record;
  const slot = latest.campaign.matches.findIndex((m) => m.partner.id === current.partner.id);
  if (slot < 0) return match;
  latest.campaign.matches[slot] = match;
  if (built.source === 'ai') latest.campaign.source = 'ai';
  latest.history[person.id] = built.history;
  saveGrowth(latest);
  return match;
}
