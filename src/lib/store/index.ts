// JSON-file GraphStore (docs/plan/graph-model.md section 7).
// Uploads are the source of truth: seed/*.json (read-only ParsedUpload files) plus
// <data dir>/uploads/*.json (stored Upload records). The derived GraphIndex is cached on
// globalThis and rebuilt lazily after any change. All graph logic lives in @/lib/graph.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  CompanyReach, CompanySummary, GapAnalysis, LensInfo, MatchQuery, NicheCloseness, OutreachTarget, PeopleQuery, PeopleResult,
  PersonDetail, PersonMatch, UploadResult, UploaderSummary,
} from '../api-client';
import {
  analyzeGaps, buildCoachContext, buildIndex, expand, findMatches, getCompanyReach, getGraphFor, getHops, getOutreach, getPath, getPerson,
  getShortestPath, listCompanies, listLenses, listPeople, listUploaders, nicheCloseness, rankIntroducers, type GraphIndex,
} from '../graph';
import { creatorsDir, readCreatorNiches } from '../creator/store';
import { uploaderIdFor } from '../normalize';
import type {
  FilterState, GraphData, HopSummary, HubId, IntroducerRank, ParsedUpload, PathResult, Person, PersonId, Upload, WebId,
} from '../types';
import { dataVersion, mirrorRemove, mirrorWrite } from '../data/files';

export { UploadError, sanitizeUpload, MAX_BODY_BYTES, LIMITS } from './validate';

export interface GraphStore {
  /** Saves (or replaces) an uploader's data. Expects an already sanitised payload. Throws StoreError for seed ids. */
  /** `replaceToken`: the current delete token, required to replace an existing (non-seed) upload of the same person. */
  saveUpload(upload: ParsedUpload, replaceToken?: string | null): Promise<UploadResult>;
  /** False when the uploader is unknown, is a seed persona, or the token does not match. */
  deleteUpload(uploaderId: PersonId, deleteToken: string): Promise<boolean>;
  /** Seed personas first (file order), then real uploads, oldest first. */
  listUploaders(): Promise<UploaderSummary[]>;
  /** Canonical uploader id for `viewer`, or the first seed uploader when missing/unknown. Null only when the store is empty. */
  resolveViewer(viewer?: string | null): Promise<PersonId | null>;
  getGraphFor(viewerId: PersonId, filters: FilterState): Promise<GraphData>;
  expand(viewerId: PersonId, nodeId: string, web: WebId, offset?: number, limit?: number): Promise<GraphData>;
  getPath(viewerId: PersonId, targetId: PersonId, web: WebId): Promise<PathResult>;
  getShortestPath(viewerId: PersonId, targetId: PersonId, web: WebId): Promise<PathResult>;
  getHops(viewerId: PersonId, targetId: PersonId): Promise<HopSummary>;
  rankIntroducers(viewerId: PersonId, targetId: PersonId, limit?: number): Promise<IntroducerRank[]>;
  listPeople(viewerId: PersonId, q: PeopleQuery): Promise<PeopleResult>;
  getPerson(id: PersonId): Promise<Person | null>;
  /** Null when the target is not in the web. */
  getPersonDetail(viewerId: PersonId, targetId: PersonId, web: WebId): Promise<PersonDetail | null>;
  niches(viewerId: PersonId): Promise<NicheCloseness[]>;
  /** The current in-memory index (rebuilt lazily after any change). Treat as read-only. */
  getIndex(): Promise<GraphIndex>;
  /** Who to reach next: direct contacts worth re-activating and people one intro away. */
  outreach(viewerId: PersonId, limit?: number): Promise<OutreachTarget[]>;
  companies(viewerId: PersonId, search?: string, limit?: number): Promise<CompanySummary[]>;
  companyReach(viewerId: PersonId, hubId: HubId): Promise<CompanyReach>;
  gaps(viewerId: PersonId): Promise<GapAnalysis>;
  /** Compact, name-safe summary of the viewer's web for AI prompts. */
  coachContext(viewerId: PersonId): Promise<Record<string, unknown>>;
  /** People the viewer should meet, by what they share across LinkedIn and Instagram. */
  matches(viewerId: PersonId, q?: MatchQuery): Promise<PersonMatch[]>;
  /** Every graph lens with how many people it ranks for the viewer. */
  lenses(viewerId: PersonId): Promise<LensInfo[]>;
  version(): Promise<number>;
}

export class StoreError extends Error {
  constructor(message: string, public status = 400) { super(message); this.name = 'StoreError'; }
}

interface Loaded { upload: Upload; isSeed: boolean; file: string }
interface State {
  key: string;            // seedDir|uploadsDir, so a changed env (tests) gets a fresh state
  version: number;
  signature: string | null;
  checkedAt: number;
  loaded: Loaded[] | null;
  index: GraphIndex | null;
  /** dataVersion() seen last (see data/files). */
  dataVersion?: number;
}

const GLOBAL_KEY = Symbol.for('weft.store.state');
const SIGNATURE_TTL_MS = 500;

function dirs() {
  const dataDir = process.env.WEFT_DATA_DIR ? path.resolve(process.env.WEFT_DATA_DIR) : path.join(process.cwd(), 'data');
  const seedDir = process.env.WEFT_SEED_DIR ? path.resolve(process.env.WEFT_SEED_DIR) : path.join(process.cwd(), 'seed');
  return { seedDir, uploadsDir: path.join(dataDir, 'uploads') };
}
function state(): State {
  const g = globalThis as unknown as Record<symbol, State | undefined>;
  const { seedDir, uploadsDir } = dirs();
  const key = `${seedDir}|${uploadsDir}`;
  let s = g[GLOBAL_KEY];
  if (!s || s.key !== key) {
    s = { key, version: (s?.version ?? 0) + 1, signature: null, checkedAt: 0, loaded: null, index: null };
    g[GLOBAL_KEY] = s;
  }
  return s;
}
function jsonFiles(dir: string): string[] {
  try { return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort(); } catch { return []; }
}
/** Cheap fingerprint of both directories; catches writes made by another server process. */
function signatureOf(): string {
  const { seedDir, uploadsDir } = dirs();
  const parts: string[] = [];
  // Creator niche profiles feed interest hubs and campaign fit, so a new profile rebuilds the index too.
  for (const dir of [seedDir, uploadsDir, creatorsDir()]) {
    for (const f of jsonFiles(dir)) {
      try { const st = fs.statSync(path.join(dir, f)); parts.push(`${f}:${st.size}:${st.mtimeMs}`); } catch { /* removed meanwhile */ }
    }
    parts.push('|');
  }
  return parts.join(',');
}
function readJson(file: string): unknown {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (err) {
    console.warn(`[weft store] skipping unreadable file ${file}: ${(err as Error).message}`);
    return null;
  }
}
/** One file per uploader. Long (e.g. non-ASCII) ids get a hash suffix instead of being cut, so two ids never share a file. */
export function fileNameFor(id: PersonId): string {
  const enc = encodeURIComponent(id).replace(/\*/g, '%2A');
  if (enc.length <= 200) return `${enc}.json`;
  return `${enc.slice(0, 160)}~${createHash('sha256').update(id).digest('hex').slice(0, 32)}.json`;
}
function writeAtomic(file: string, contents: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, contents);
  fs.renameSync(tmp, file);
  mirrorWrite(file);
}
function sameToken(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length > 0 && x.length === y.length && timingSafeEqual(x, y);
}

function loadAll(): Loaded[] {
  const { seedDir, uploadsDir } = dirs();
  const out: Loaded[] = [];
  const taken = new Set<PersonId>();
  for (const f of jsonFiles(seedDir)) {
    const file = path.join(seedDir, f);
    const data = readJson(file) as ParsedUpload | null;
    if (!data || data.version !== 1 || !data.uploader) continue;
    try {
      const uploaderId = uploaderIdFor(data.uploader);
      if (taken.has(uploaderId)) continue;
      taken.add(uploaderId);
      out.push({ upload: { uploaderId, uploadedAt: data.consent?.acceptedAt ?? '2026-12-01T00:00:00.000Z', deleteToken: '', data }, isSeed: true, file });
    } catch { /* seed file without an identity: skip */ }
  }
  const real: Loaded[] = [];
  for (const f of jsonFiles(uploadsDir)) {
    const file = path.join(uploadsDir, f);
    const upload = readJson(file) as Upload | null;
    if (!upload || !upload.uploaderId || !upload.data || upload.data.version !== 1) continue;
    if (taken.has(upload.uploaderId)) continue; // a seed persona always wins over a same-id upload
    taken.add(upload.uploaderId);
    real.push({ upload, isSeed: false, file });
  }
  real.sort((a, b) => (a.upload.uploadedAt < b.upload.uploadedAt ? -1 : a.upload.uploadedAt > b.upload.uploadedAt ? 1 : 0));
  return [...out, ...real];
}

/** Reloads from disk when files changed; returns the current state with `loaded` filled in. */
function fresh(force = false): State & { loaded: Loaded[] } {
  const s = state();
  const now = Date.now();
  // A Supabase pull that changed files makes the next read look again, even inside the cache window.
  const dv = dataVersion();
  if (dv !== s.dataVersion) { s.dataVersion = dv; force = true; }
  if (force || s.loaded === null || now - s.checkedAt > SIGNATURE_TTL_MS) {
    const sig = signatureOf();
    s.checkedAt = now;
    if (s.loaded === null || sig !== s.signature) {
      if (s.loaded !== null) s.version += 1;
      s.signature = sig;
      s.loaded = loadAll();
      s.index = null;
    }
  }
  return s as State & { loaded: Loaded[] };
}
function index(): GraphIndex {
  const s = fresh();
  if (!s.index || s.index.version !== s.version) s.index = buildIndex(s.loaded.map((l) => l.upload), s.version, Date.now(), { creatorNiches: readCreatorNiches() });
  return s.index;
}

class JsonFileStore implements GraphStore {
  async saveUpload(data: ParsedUpload, replaceToken?: string | null): Promise<UploadResult> {
    let uploaderId: PersonId;
    try { uploaderId = uploaderIdFor(data.uploader); } catch {
      throw new StoreError('Add your LinkedIn profile URL or your Instagram handle so your web can join the others');
    }
    const s = fresh(true);
    const li = data.uploader.linkedin, ig = data.uploader.instagram;
    const claims = (u: ParsedUpload['uploader']) => (!!li && u.linkedin === li) || (!!ig && u.instagram === ig);
    if (s.loaded.some((l) => l.isSeed && (l.upload.uploaderId === uploaderId || claims(l.upload.data.uploader)))) {
      throw new StoreError('That profile belongs to a demo persona and cannot be replaced', 409);
    }
    // Replacing someone's existing upload needs its current token (from the browser or account that made it),
    // so nobody can take over another member's LinkedIn / Instagram identity by uploading with their handle.
    const existing = s.loaded.filter((l) => !l.isSeed && (l.upload.uploaderId === uploaderId || claims(l.upload.data.uploader)));
    if (existing.some((l) => !replaceToken || !sameToken(l.upload.deleteToken, replaceToken))) {
      throw new StoreError('This LinkedIn or Instagram profile is already on Stan Campaigns. Sign in to the account that added it (or use the same browser) to update it.', 409);
    }
    const { uploadsDir } = dirs();
    const target = path.join(uploadsDir, fileNameFor(uploaderId));
    const upload: Upload = { uploaderId, uploadedAt: new Date().toISOString(), deleteToken: randomBytes(18).toString('base64url'), data };
    writeAtomic(target, JSON.stringify(upload));
    // Re-upload replaces: drop any older file of the same person stored under another id
    // (for example Instagram-only first, LinkedIn + Instagram later).
    for (const l of s.loaded) {
      if (!l.isSeed && l.file !== target && claims(l.upload.data.uploader)) { fs.rmSync(l.file, { force: true }); mirrorRemove(l.file); }
    }
    const after = fresh(true);
    return { uploaderId, deleteToken: upload.deleteToken, version: after.version };
  }

  async deleteUpload(uploaderId: PersonId, deleteToken: string): Promise<boolean> {
    if (!uploaderId || !deleteToken) return false;
    const s = fresh(true);
    const hit = s.loaded.find((l) => l.upload.uploaderId === uploaderId);
    if (!hit || hit.isSeed || !sameToken(hit.upload.deleteToken, deleteToken)) return false;
    fs.rmSync(hit.file, { force: true });
    mirrorRemove(hit.file);
    fresh(true);
    return true;
  }

  async listUploaders(): Promise<UploaderSummary[]> {
    const idx = index();
    const s = fresh();
    const fromEngine = new Map(listUploaders(idx).map((u) => [u.id, u]));
    const out: UploaderSummary[] = [];
    const seen = new Set<PersonId>();
    for (const l of s.loaded) {
      const id = getPerson(idx, l.upload.uploaderId)?.id ?? l.upload.uploaderId;
      if (seen.has(id)) continue;
      seen.add(id);
      const e = fromEngine.get(id);
      const headline = e?.headline ?? l.upload.data.uploader.headline;
      out.push({ id, name: e?.name ?? l.upload.data.uploader.name, ...(headline ? { headline } : {}), isSeed: l.isSeed });
    }
    return out;
  }

  async resolveViewer(viewer?: string | null): Promise<PersonId | null> {
    const idx = index();
    if (viewer) {
      const p = getPerson(idx, viewer.trim().toLowerCase());
      if (p?.isUploader) return p.id;
    }
    const s = fresh();
    const first = s.loaded[0];
    if (!first) return null;
    return getPerson(idx, first.upload.uploaderId)?.id ?? first.upload.uploaderId;
  }

  async getGraphFor(viewerId: PersonId, filters: FilterState) { return getGraphFor(index(), viewerId, filters); }
  async expand(viewerId: PersonId, nodeId: string, web: WebId, offset = 0, limit = 200) {
    return expand(index(), viewerId, nodeId, web, offset, limit);
  }
  async getPath(viewerId: PersonId, targetId: PersonId, web: WebId) { return getPath(index(), viewerId, targetId, web); }
  async getShortestPath(viewerId: PersonId, targetId: PersonId, web: WebId) { return getShortestPath(index(), viewerId, targetId, web); }
  async getHops(viewerId: PersonId, targetId: PersonId) { return getHops(index(), viewerId, targetId); }
  async rankIntroducers(viewerId: PersonId, targetId: PersonId, limit = 5) { return rankIntroducers(index(), viewerId, targetId, limit); }
  async listPeople(viewerId: PersonId, q: PeopleQuery) { return listPeople(index(), viewerId, q); }
  async getPerson(id: PersonId) { return getPerson(index(), id); }

  async getPersonDetail(viewerId: PersonId, targetId: PersonId, web: WebId): Promise<PersonDetail | null> {
    const idx = index();
    const person = getPerson(idx, targetId);
    if (!person) return null;
    const path_ = getPath(idx, viewerId, person.id, web);
    const shortest = getShortestPath(idx, viewerId, person.id, web);
    // Only worth showing when the fewest-hops route goes through different people than the warmest one.
    const route = (r: PathResult) => r.people.map((p) => p.id).join('>');
    const differs = path_.found && shortest.found && route(shortest) !== route(path_);
    return {
      person,
      hops: getHops(idx, viewerId, person.id),
      path: path_,
      ...(differs ? { shortest } : {}),
      introducers: rankIntroducers(idx, viewerId, person.id, 5),
    };
  }

  async niches(viewerId: PersonId) { return nicheCloseness(index(), viewerId); }
  async getIndex() { return index(); }
  async outreach(viewerId: PersonId, limit?: number) { return getOutreach(index(), viewerId, limit); }
  async companies(viewerId: PersonId, search?: string, limit?: number) { return listCompanies(index(), viewerId, search, limit); }
  async companyReach(viewerId: PersonId, hubId: HubId) { return getCompanyReach(index(), viewerId, hubId); }
  async gaps(viewerId: PersonId) { return analyzeGaps(index(), viewerId); }
  async coachContext(viewerId: PersonId) { return buildCoachContext(index(), viewerId); }
  async matches(viewerId: PersonId, q: MatchQuery = {}) { return findMatches(index(), viewerId, q); }
  async lenses(viewerId: PersonId) { return listLenses(index(), viewerId); }
  async version() { return fresh().version; }
}

export interface MemberCheck {
  /** Canonical person id of the uploader. */
  id: PersonId;
  name: string;
  isSeed: boolean;
  /** True only for a real (non-seed) upload whose delete token matches, compared in constant time. */
  tokenOk: boolean;
}
/**
 * Membership and delete-token check without side effects (used by invites and rewards).
 * Null when `id` is not an uploader. A plain function rather than a GraphStore method, so it
 * works even when a running dev server keeps an older store instance on globalThis.
 */
export function checkMember(id: PersonId, token?: string | null): MemberCheck | null {
  if (!id) return null;
  const idx = index();
  const p = getPerson(idx, id);
  if (!p?.isUploader) return null;
  const s = fresh();
  const hit = s.loaded.find((l) => (getPerson(idx, l.upload.uploaderId)?.id ?? l.upload.uploaderId) === p.id);
  if (!hit) return null;
  const tokenOk = !hit.isSeed && !!token && sameToken(hit.upload.deleteToken, token);
  return { id: p.id, name: p.name, isSeed: hit.isSeed, tokenOk };
}

const STORE_KEY = Symbol.for('weft.store.instance');
export function getStore(): GraphStore {
  const g = globalThis as unknown as Record<symbol, GraphStore | undefined>;
  // After a hot reload in `next dev` the cached instance still runs the old module's code; replace it.
  // All state lives in the separate globalThis State, so a new instance loses nothing.
  const cur = g[STORE_KEY];
  if (cur instanceof JsonFileStore) return cur;
  return (g[STORE_KEY] = new JsonFileStore());
}
