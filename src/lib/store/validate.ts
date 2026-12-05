// Server-side validation and sanitising of POST /api/upload bodies.
// Rebuilds the payload from a whitelist of fields, so anything else (emails, phone numbers,
// unknown keys) is dropped even if a client sends it.
import { igUsername, liSlugFromUrl } from '../normalize';
import type { IgRef, IgSignals, LiConnectionRow, LiEducationRow, LiPositionRow, LiSignals, ParsedUpload } from '../types';

export const MAX_BODY_BYTES = 8 * 1024 * 1024;
export const LIMITS = {
  connections: 30_000, igRefs: 100_000, positions: 200, education: 50, skills: 500, niches: 30,
  /** Instagram accounts with closeness signals, and the uploader's own topics. Extra entries are dropped, not rejected. */
  igSignals: 5_000, igTopics: 40,
} as const;

export class UploadError extends Error {
  constructor(message: string, public status = 400) { super(message); this.name = 'UploadError'; }
}

/** Invite codes are URL-safe base64 (see src/lib/invites). */
export const INVITE_CODE = /^[A-Za-z0-9_-]{10,64}$/;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const EMAIL = /[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}/gi;
/** Same rule as the browser parser's cleanText: a run of 9+ digits with phone punctuation is a phone number. */
const PHONE = /(?:\+|\b)\d[\d\s().-]{8,}\d\b/g;
const stripPhones = (s: string) => s.replace(PHONE, (m) => (m.replace(/\D/g, '').length >= 9 ? '' : m));

/** Trimmed string without control characters, e-mail addresses or phone numbers; undefined when empty. */
function str(v: unknown, max = 200): string | undefined {
  if (typeof v !== 'string' && typeof v !== 'number') return undefined;
  const s = stripPhones(String(v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(EMAIL, '')).replace(/\s+/g, ' ').trim();
  return s ? s.slice(0, max) : undefined;
}
/** ISO date or date-time; anything else is dropped. */
function date(v: unknown): string | undefined {
  const s = str(v, 40);
  if (!s || !/^\d{4}(-\d{2}(-\d{2}(T[\d:.]+(Z|[+-]\d{2}:?\d{2})?)?)?)?$/.test(s)) return undefined;
  return s;
}
function list(v: unknown, label: string, max: number): unknown[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) throw new UploadError(`${label} must be a list`);
  if (v.length > max) throw new UploadError(`${label} has too many rows (${v.length}, limit ${max})`, 413);
  return v;
}
/** Drops undefined values so stored JSON stays compact. */
function compact<T extends object>(o: T): T {
  for (const k of Object.keys(o) as (keyof T)[]) if (o[k] === undefined) delete o[k];
  return o;
}

/** Largest interaction count kept per connection; anything above is clamped. */
export const MAX_SIGNAL_COUNT = 10_000;
const SIGNAL_COUNTS = ['messagesSent', 'messagesReceived', 'endorsementsReceived', 'endorsementsGiven'] as const;
const SIGNAL_FLAGS = ['recommendationReceived', 'recommendationGiven'] as const;

/**
 * Interaction counts for one connection, rebuilt from a whitelist: non-negative whole numbers (clamped),
 * real booleans, the invitedBy enum and one ISO date. No free-text field survives, so message text,
 * subjects or conversation ids can never be stored even if a client sends them. Undefined when nothing valid is left.
 */
export function sanitizeSignals(v: unknown): LiSignals | undefined {
  if (!isObj(v)) return undefined;
  const out: LiSignals = {};
  for (const k of SIGNAL_COUNTS) {
    const n = v[k];
    if (typeof n === 'number' && Number.isFinite(n) && n >= 0) out[k] = Math.min(MAX_SIGNAL_COUNT, Math.floor(n));
  }
  for (const k of SIGNAL_FLAGS) if (typeof v[k] === 'boolean') out[k] = v[k] as boolean;
  if (v.invitedBy === 'me' || v.invitedBy === 'them') out.invitedBy = v.invitedBy;
  const last = typeof v.lastMessageAt === 'string' ? date(v.lastMessageAt) : undefined;
  if (last && !Number.isNaN(Date.parse(last))) out.lastMessageAt = last;
  return Object.keys(out).length ? out : undefined;
}

const IG_SIGNAL_COUNTS = ['dmSent', 'dmReceived', 'likesGiven', 'commentsGiven', 'storyLikes'] as const;

/** Instagram counts for one account, rebuilt from a whitelist like `sanitizeSignals`. Undefined when nothing valid is left. */
export function sanitizeIgSignal(v: unknown): IgSignals | undefined {
  if (!isObj(v)) return undefined;
  const out: IgSignals = {};
  for (const k of IG_SIGNAL_COUNTS) {
    const n = v[k];
    if (typeof n === 'number' && Number.isFinite(n) && n >= 1) out[k] = Math.min(MAX_SIGNAL_COUNT, Math.floor(n));
  }
  const last = typeof v.lastDmAt === 'string' ? date(v.lastDmAt) : undefined;
  if (last && !Number.isNaN(Date.parse(last))) out.lastDmAt = last;
  return Object.keys(out).length ? out : undefined;
}

/**
 * `instagram.signals`: keys normalized to lowercase usernames (invalid ones, the uploader's own and
 * duplicates dropped), values whitelisted, at most LIMITS.igSignals entries. Undefined when empty.
 */
export function sanitizeIgSignals(v: unknown, own?: string): Record<string, IgSignals> | undefined {
  if (!isObj(v)) return undefined;
  const out: Record<string, IgSignals> = {};
  let n = 0;
  for (const [rawKey, raw] of Object.entries(v)) {
    if (n >= LIMITS.igSignals) break;
    const u = igUsername(rawKey);
    if (!u || u.length > 60 || u === own || Object.prototype.hasOwnProperty.call(out, u)) continue;
    const sig = sanitizeIgSignal(raw);
    if (!sig) continue;
    out[u] = sig;
    n++;
  }
  return n ? out : undefined;
}

/** `instagram.topics`: trimmed strings up to 60 characters, de-duplicated ignoring case, at most LIMITS.igTopics. */
export function sanitizeIgTopics(v: unknown): string[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of v) {
    if (out.length >= LIMITS.igTopics) break;
    if (typeof t !== 'string') continue;
    const s = str(t, 200);
    if (!s || s.length > 60 || /https?:|www\./i.test(s)) continue;
    const k = s.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(s);
  }
  return out.length ? out : undefined;
}

/** Returns a clean ParsedUpload or throws UploadError. */
export function sanitizeUpload(input: unknown): ParsedUpload {
  if (!isObj(input)) throw new UploadError('Body must be a JSON object');
  if (input.version !== 1) throw new UploadError('Unsupported upload version (expected 1)');

  const consent = input.consent;
  if (!isObj(consent) || consent.shareContactsInWeb !== true) {
    throw new UploadError('Consent is required before your web can be built');
  }
  const acceptedRaw = str(consent.acceptedAt, 40);
  const acceptedAt = acceptedRaw && !Number.isNaN(Date.parse(acceptedRaw)) ? new Date(acceptedRaw).toISOString() : new Date().toISOString();

  const up = input.uploader;
  if (!isObj(up)) throw new UploadError('Missing uploader details');
  const linkedin = typeof up.linkedin === 'string' ? liSlugFromUrl(up.linkedin) ?? undefined : undefined;
  const instagram = typeof up.instagram === 'string' ? igUsername(up.instagram) ?? undefined : undefined;
  if (!linkedin && !instagram) {
    throw new UploadError('Add your LinkedIn profile URL or your Instagram handle so your web can join the others');
  }
  if ((linkedin && linkedin.length > 120) || (instagram && instagram.length > 60)) throw new UploadError('Profile handle is too long');
  const name = str(up.name, 120) ?? instagram ?? linkedin!;
  let rowsDroppedHere = 0;

  let li: ParsedUpload['linkedin'];
  if (input.linkedin !== undefined && input.linkedin !== null) {
    if (!isObj(input.linkedin)) throw new UploadError('linkedin must be an object');
    const seen = new Set<string>();
    const connections: LiConnectionRow[] = [];
    for (const r of list(input.linkedin.connections, 'LinkedIn connections', LIMITS.connections)) {
      const slug = isObj(r) && typeof r.slug === 'string' ? liSlugFromUrl(r.slug) : null;
      if (!isObj(r) || !slug || slug.length > 120 || slug === linkedin || seen.has(slug)) { rowsDroppedHere++; continue; }
      seen.add(slug);
      connections.push(compact({
        slug, firstName: str(r.firstName, 80) ?? '', lastName: str(r.lastName, 80) ?? '',
        company: str(r.company, 160), position: str(r.position, 160), connectedOn: date(r.connectedOn),
        signals: sanitizeSignals(r.signals),
      }));
    }
    const positions: LiPositionRow[] = [];
    for (const r of list(input.linkedin.positions, 'Positions', LIMITS.positions)) {
      const company = isObj(r) ? str(r.company, 160) : undefined;
      const title = isObj(r) ? str(r.title, 160) : undefined;
      if (!isObj(r) || (!company && !title)) continue;
      positions.push(compact({ company: company ?? '', title: title ?? '', start: date(r.start), end: date(r.end) }));
    }
    const education: LiEducationRow[] = [];
    for (const r of list(input.linkedin.education, 'Education', LIMITS.education)) {
      const school = isObj(r) ? str(r.school, 160) : undefined;
      if (!isObj(r) || !school) continue;
      education.push(compact({
        school, degree: str(r.degree, 160), fieldOfStudy: str(r.fieldOfStudy, 160), start: date(r.start), end: date(r.end),
      }));
    }
    const skills = [...new Set(list(input.linkedin.skills, 'Skills', LIMITS.skills).map((s) => str(s, 80)).filter((s): s is string => !!s))];
    li = { connections, positions, education, skills };
  }

  let ig: ParsedUpload['instagram'];
  if (input.instagram !== undefined && input.instagram !== null) {
    if (!isObj(input.instagram)) throw new UploadError('instagram must be an object');
    const refs = (v: unknown, label: string): IgRef[] => {
      const seen = new Set<string>();
      const out: IgRef[] = [];
      for (const r of list(v, label, LIMITS.igRefs)) {
        const username = isObj(r) && typeof r.username === 'string' ? igUsername(r.username) : null;
        if (!isObj(r) || !username || username.length > 60 || username === instagram || seen.has(username)) { rowsDroppedHere++; continue; }
        seen.add(username);
        out.push(compact({ username, at: date(r.at) }));
      }
      return out;
    };
    ig = compact({
      followers: refs(input.instagram.followers, 'Instagram followers'),
      following: refs(input.instagram.following, 'Instagram following'),
      signals: sanitizeIgSignals(input.instagram.signals, instagram),
      topics: sanitizeIgTopics(input.instagram.topics),
    });
  }

  if (!li && !ig) throw new UploadError('Nothing to build a web from: add a LinkedIn or Instagram export');
  const rows = (li?.connections.length ?? 0) + (ig?.followers.length ?? 0) + (ig?.following.length ?? 0);
  if (rows === 0) throw new UploadError('No connections, followers or following were found in this upload');

  const niches = [...new Set(list(input.niches, 'Niches', LIMITS.niches).map((s) => str(s, 60)).filter((s): s is string => !!s))];
  const stats = isObj(input.stats) ? input.stats : {};
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);

  // Invite code from a /join/<code> link. A malformed code is dropped, never an error: the upload must not fail over it.
  const inviteCode = typeof input.inviteCode === 'string' && INVITE_CODE.test(input.inviteCode.trim()) ? input.inviteCode.trim() : undefined;

  return compact({
    version: 1 as const,
    inviteCode,
    uploader: compact({ name, linkedin, instagram, headline: str(up.headline, 220), location: str(up.location, 120) }),
    consent: { acceptedAt, shareContactsInWeb: true as const },
    linkedin: li,
    instagram: ig,
    niches: niches.length ? niches : undefined,
    stats: { rowsSeen: Math.max(num(stats.rowsSeen), rows), rowsDropped: num(stats.rowsDropped) + rowsDroppedHere },
  });
}
