// Creator niche detection (docs/plan/creator-niche.md). Server only.
// Reads posts (connected accounts through Nango, or pasted/uploaded), tags them, aggregates by performance,
// and keeps the profile + corrections per member under <data>/creators/.
import type {
  CampaignCategoryId, CreatorConnections, CreatorPlatform, CreatorPost, NicheCorrection, NicheProfile,
} from '../api-client';
import type { PersonId } from '../types';
import { aiEnabled } from '../ai';
import { StoreError, checkMember, type MemberCheck } from '../store';
import { aggregate } from './aggregate';
import { getNango, integrationId, nangoAvailable, platformForIntegration, verifyWebhook, type ProxyClient } from './nango';
import { readPlatform } from './platforms';
import { CREATOR_PLATFORMS, LIMITS, isNiche, isPlatform, postText, sanitizePost } from './posts';
import { emptyRecord, loadCreator, saveCreator, type CreatorRecord } from './store';
import { correctionSnippet, tagPosts, type StoredCorrection } from './tagger';

export { LIMITS as CREATOR_LIMITS } from './posts';

export class CreatorError extends StoreError {
  constructor(message: string, status = 400) { super(message, status); this.name = 'CreatorError'; }
}

const UNAVAILABLE = 'Connecting accounts is not set up on this server yet. Paste a few of your posts instead.';

/** Uploader + delete token; seed personas pass without a token (demo), like invites. */
export function requireMember(uploader: unknown, token: unknown): MemberCheck {
  const id = typeof uploader === 'string' ? uploader.trim().toLowerCase() : '';
  const m = id ? checkMember(id, typeof token === 'string' ? token.trim() : null) : null;
  if (!m || (!m.isSeed && !m.tokenOk)) throw new CreatorError('Unknown member or wrong token.', 403);
  return m;
}

// ---------- connections ----------

/** Stored connection from the webhook; else asks Nango for this member's connection (missed webhook). */
async function connectionFor(record: CreatorRecord | null, personId: PersonId, platform: CreatorPlatform): Promise<string | null> {
  const stored = record?.connections[platform]?.connectionId;
  if (stored) return stored;
  const nango = getNango();
  if (!nango) return null;
  try {
    const res = await nango.listConnections({ userId: personId, integrationId: integrationId(platform), limit: 5 });
    const hit = res.connections.find((c) => c.provider_config_key === integrationId(platform) && c.errors.length === 0)
      ?? res.connections.find((c) => c.provider_config_key === integrationId(platform));
    return hit?.connection_id ?? null;
  } catch { return null; }
}

export async function getConnections(uploader: unknown, token: unknown): Promise<CreatorConnections> {
  const m = requireMember(uploader, token);
  if (!nangoAvailable()) {
    return { available: false, platforms: CREATOR_PLATFORMS.map((platform) => ({ platform, connected: false, reason: UNAVAILABLE })) };
  }
  const record = loadCreator(m.id);
  const platforms = await Promise.all(CREATOR_PLATFORMS.map(async (platform) => {
    const connected = !!(await connectionFor(record, m.id, platform));
    return { platform, connected };
  }));
  return { available: true, platforms };
}

export async function createConnectSession(body: unknown): Promise<{ connectSessionToken: string }> {
  const b = (body ?? {}) as Record<string, unknown>;
  const m = requireMember(b.uploader, b.token);
  if (!isPlatform(b.platform)) throw new CreatorError('Pick tiktok, youtube or instagram.', 400);
  const nango = getNango();
  if (!nango) throw new CreatorError(UNAVAILABLE, 503);
  try {
    const res = await nango.createConnectSession({
      end_user: { id: m.id, display_name: m.name },
      allowed_integrations: [integrationId(b.platform)],
      tags: { end_user_id: m.id },
    });
    return { connectSessionToken: res.data.token };
  } catch {
    throw new CreatorError('Could not start the login. Please try again.', 502);
  }
}

/** Nango auth webhook: verifies the signature, then records which member connected which platform. */
export function handleWebhook(rawBody: string, headers: Record<string, unknown>): { ok: true; recorded: boolean } {
  if (!nangoAvailable()) throw new CreatorError(UNAVAILABLE, 503);
  if (!verifyWebhook(rawBody, headers)) throw new CreatorError('Invalid signature.', 401);
  let body: Record<string, unknown>;
  try { body = JSON.parse(rawBody) as Record<string, unknown>; } catch { throw new CreatorError('Body must be valid JSON.', 400); }
  if (body.type !== 'auth' || body.success !== true || typeof body.connectionId !== 'string') return { ok: true, recorded: false };
  const platform = platformForIntegration(typeof body.providerConfigKey === 'string' ? body.providerConfigKey : undefined);
  const endUser = (body.endUser ?? {}) as Record<string, unknown>;
  const tags = (body.tags ?? {}) as Record<string, unknown>;
  const rawId = typeof endUser.endUserId === 'string' ? endUser.endUserId : typeof tags.end_user_id === 'string' ? tags.end_user_id : '';
  const member = rawId ? checkMember(rawId.toLowerCase()) : null;
  if (!platform || !member) return { ok: true, recorded: false };
  const record = loadCreator(member.id) ?? emptyRecord(member.id);
  record.connections[platform] = { connectionId: body.connectionId.slice(0, 200), connectedAt: new Date().toISOString() };
  saveCreator(record);
  return { ok: true, recorded: true };
}

// ---------- analyze ----------

function mainOverrideOf(corrections: StoredCorrection[]): { niche: CampaignCategoryId; subNiche?: string } | undefined {
  const c = [...corrections].reverse().find((x) => x.main);
  return c ? { niche: c.niche, ...(c.subNiche ? { subNiche: c.subNiche } : {}) } : undefined;
}

export interface AnalyzeOptions {
  /** Proxy client for tests; defaults to the Nango SDK. */
  client?: ProxyClient;
  useAi?: boolean;
}

export async function analyzeNiche(body: unknown, opts: AnalyzeOptions = {}): Promise<NicheProfile> {
  const b = (body ?? {}) as Record<string, unknown>;
  const m = requireMember(b.uploader, b.token);
  if (b.posts !== undefined && !Array.isArray(b.posts)) throw new CreatorError('"posts" must be a list.', 400);
  if (b.platforms !== undefined && (!Array.isArray(b.platforms) || !b.platforms.every(isPlatform))) {
    throw new CreatorError('"platforms" must list tiktok, youtube or instagram.', 400);
  }
  const pasted = ((b.posts as unknown[] | undefined) ?? []).slice(0, LIMITS.pasted).map((p) => sanitizePost(p)).filter((p): p is CreatorPost => !!p);
  if (Array.isArray(b.posts) && b.posts.length > 0 && pasted.length === 0) {
    throw new CreatorError('Those posts have no captions, titles or hashtags to read.', 400);
  }

  const record = loadCreator(m.id) ?? emptyRecord(m.id);
  const posts: CreatorPost[] = [...pasted];
  const bios: string[] = [];
  const givenBio = typeof b.bio === 'string' ? b.bio.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 500) : '';
  if (givenBio) bios.push(givenBio);
  const interests: string[] = [];
  const wanted = (b.platforms as CreatorPlatform[] | undefined) ?? (pasted.length ? [] : [...CREATOR_PLATFORMS]);
  if (wanted.length) {
    const client: ProxyClient | null = opts.client ?? (getNango() as ProxyClient | null);
    if (!client) {
      if (!pasted.length) throw new CreatorError(UNAVAILABLE, 503);
    } else {
      let connected = 0;
      for (const platform of [...new Set(wanted)]) {
        const connectionId = await connectionFor(record, m.id, platform);
        if (!connectionId) continue;
        connected++;
        try {
          const read = await readPlatform(client, platform, connectionId);
          posts.push(...read.posts);
          if (read.bio) bios.push(read.bio);
          interests.push(...read.interests);
        } catch {
          throw new CreatorError(`Could not read your ${platform} posts. Try reconnecting it.`, 502);
        }
      }
      if (!connected && !pasted.length) throw new CreatorError('Connect an account or paste a few posts first.', 400);
    }
  }
  const unique = [...new Map(posts.map((p) => [p.id, p])).values()];
  if (!unique.length) throw new CreatorError('No posts with captions or titles to read yet.', 400);

  const ctx = { bio: bios.join(' | ').slice(0, 500) || undefined, interests, corrections: record.corrections };
  const { tags, source } = await tagPosts(unique, ctx, opts.useAi ?? aiEnabled());
  const profile = aggregate({ personId: m.id, posts: unique, tags, source, mainOverride: mainOverrideOf(record.corrections), corrected: record.corrections.length > 0 });
  if (!profile) throw new CreatorError('Could not tell a niche from these posts. Add captions or hashtags that say what they are about.', 422);

  record.posts = unique;
  record.tags = tags;
  record.source = source;
  record.bio = ctx.bio;
  record.profile = profile;
  saveCreator(record);
  return profile;
}

// ---------- read + correct ----------

/** Public: the profile only (its examples are the only posts it carries). Null when none or unknown person. */
export function getNicheProfile(person: string | null | undefined): NicheProfile | null {
  const id = person?.trim().toLowerCase();
  if (!id) return null;
  const m = checkMember(id);
  return m ? loadCreator(m.id)?.profile ?? null : null;
}

export function correctNiche(body: unknown): NicheProfile {
  const b = (body ?? {}) as Record<string, unknown>;
  const m = requireMember(b.uploader, b.token);
  const c = (b.correction ?? {}) as NicheCorrection;
  if (!c || typeof c !== 'object') throw new CreatorError('Missing "correction".', 400);
  const record = loadCreator(m.id);
  if (!record?.profile) throw new CreatorError('Analyze your posts first.', 404);
  const sub = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, LIMITS.subNiche) || undefined : undefined);
  const at = new Date().toISOString();

  if (c.main !== undefined) {
    if (!c.main || !isNiche(c.main.niche)) throw new CreatorError('Pick a niche from the list.', 400);
    record.corrections.push({ main: true, niche: c.main.niche, ...(sub(c.main.subNiche) ? { subNiche: sub(c.main.subNiche) } : {}), at });
  } else if (typeof c.postId === 'string') {
    const post = record.posts.find((p) => p.id === c.postId);
    if (!post) throw new CreatorError('That post is not part of your profile.', 404);
    const current = record.tags.find((t) => t.postId === post.id);
    const niche = c.niche ?? current?.niche;
    if (!isNiche(niche)) throw new CreatorError('Pick a niche from the list.', 400);
    const subNiche = sub(c.subNiche) ?? (current && current.niche === niche ? current.subNiche : undefined);
    record.corrections = record.corrections.filter((x) => x.main || x.postId !== post.id);
    record.corrections.push({ postId: post.id, text: correctionSnippet(post, 160) || postText(post).slice(0, 160), niche, ...(subNiche ? { subNiche } : {}), at });
    const tag = { postId: post.id, niche, subNiche: subNiche ?? '', format: current?.format ?? 'other', tone: current?.tone ?? 'informative', confidence: 1 };
    record.tags = [...record.tags.filter((t) => t.postId !== post.id), tag];
  } else {
    throw new CreatorError('Say which post to fix or which niche is your main one.', 400);
  }
  // Keep the latest main override however many per-post fixes follow it.
  const lastMain = [...record.corrections].reverse().find((x) => x.main);
  const perPost = record.corrections.filter((x) => !x.main).slice(-(LIMITS.corrections - 1));
  record.corrections = lastMain ? [lastMain, ...perPost] : perPost;

  const profile = aggregate({
    personId: m.id, posts: record.posts, tags: record.tags, source: record.source ?? record.profile.source,
    mainOverride: mainOverrideOf(record.corrections), corrected: true,
  });
  if (!profile) throw new CreatorError('Could not rebuild your profile.', 500);
  record.profile = profile;
  saveCreator(record);
  return profile;
}
