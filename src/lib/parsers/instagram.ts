import type { IgRef } from '../types';
import { cleanText, igUsername, stripBom } from './normalize';

/**
 * Meta exports write UTF-8 bytes as individual \u00XX escapes, so "é" arrives as "Ã©".
 * Re-decodes such strings; already-correct text is returned unchanged.
 */
export function fixMojibake(s: string): string {
  if (typeof s !== 'string' || !s) return s;
  let high = false;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c > 0xff) return s;
    if (c >= 0x80) high = true;
  }
  if (!high) return s;
  try {
    const bytes = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return s;
  }
}

/** Unix seconds (or ms) -> "YYYY-MM-DD". 0 / missing / nonsense -> undefined. */
export function igTimestampToIso(ts: unknown): string | undefined {
  let n = typeof ts === 'string' ? Number(ts) : typeof ts === 'number' ? ts : NaN;
  if (!Number.isFinite(n) || n <= 0) return undefined;
  if (n > 1e12) n = n / 1000;
  const d = new Date(n * 1000);
  const y = d.getUTCFullYear();
  if (Number.isNaN(d.getTime()) || y < 2010 || y > 2100) return undefined;
  return d.toISOString().slice(0, 10);
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(stripBom(text ?? '').trim());
  } catch {
    return undefined;
  }
}

/** Finds the entry array: bare array, first `relationships_*` array, or a single entry object. */
function unwrapEntries(root: unknown, preferKey?: string): unknown[] | null {
  if (Array.isArray(root)) return root;
  if (root && typeof root === 'object') {
    const obj = root as Record<string, unknown>;
    if (preferKey && Array.isArray(obj[preferKey])) return obj[preferKey] as unknown[];
    for (const k of Object.keys(obj)) {
      if (k.startsWith('relationships_') && Array.isArray(obj[k])) return obj[k] as unknown[];
    }
    if (Array.isArray(obj.string_list_data)) return [obj];
  }
  return null;
}

function entryToRef(entry: unknown): IgRef | null {
  if (!entry || typeof entry !== 'object') return null;
  const e = entry as { title?: unknown; string_list_data?: unknown };
  const sld = Array.isArray(e.string_list_data) ? e.string_list_data[0] : undefined;
  // Some entries carry the username only in `title`, with an empty string_list_data.
  const item = (sld && typeof sld === 'object' ? sld : {}) as { value?: unknown; href?: unknown; timestamp?: unknown };
  const username =
    (typeof item.value === 'string' ? igUsername(item.value) : null) ??
    (typeof e.title === 'string' ? igUsername(e.title) : null) ??
    (typeof item.href === 'string' ? igUsername(item.href) : null);
  if (!username) return null;
  const at = igTimestampToIso(item.timestamp);
  return at ? { username, at } : { username };
}

/** De-dupes by username, keeping the earliest date. */
export function mergeIgRefs(...lists: IgRef[][]): IgRef[] {
  const map = new Map<string, IgRef>();
  for (const list of lists) {
    for (const r of list) {
      const prev = map.get(r.username);
      if (!prev) map.set(r.username, r.at ? { username: r.username, at: r.at } : { username: r.username });
      else if (r.at && (!prev.at || r.at < prev.at)) prev.at = r.at;
    }
  }
  return [...map.values()];
}

export interface IgListResult { refs: IgRef[]; rowsSeen: number; rowsDropped: number; warnings: string[] }

function parseIgList(text: string, preferKey: string, label: string): IgListResult {
  const out: IgListResult = { refs: [], rowsSeen: 0, rowsDropped: 0, warnings: [] };
  const root = safeJson(text);
  if (root === undefined) {
    out.warnings.push(`${label} file is not valid JSON.`);
    return out;
  }
  const entries = unwrapEntries(root, preferKey);
  if (!entries) {
    out.warnings.push(`${label} file has an unexpected shape; nothing read.`);
    return out;
  }
  const refs: IgRef[] = [];
  for (const entry of entries) {
    out.rowsSeen++;
    const ref = entryToRef(entry);
    if (ref) refs.push(ref);
  }
  out.refs = mergeIgRefs(refs);
  out.rowsDropped = out.rowsSeen - out.refs.length;
  return out;
}

/** followers_N.json (bare array) or old followers.json ({"relationships_followers": [...]}). */
export function parseInstagramFollowersJson(text: string): IgListResult {
  return parseIgList(text, 'relationships_followers', 'Followers');
}

/** following.json ({"relationships_following": [...]}); handles both entry shapes. */
export function parseInstagramFollowingJson(text: string): IgListResult {
  return parseIgList(text, 'relationships_following', 'Following');
}

/** Cheap fallback for the HTML export: usernames from profile links, no dates. */
export function parseInstagramHtml(text: string): IgListResult {
  const out: IgListResult = { refs: [], rowsSeen: 0, rowsDropped: 0, warnings: [] };
  const re = /href="(https?:\/\/(?:www\.)?instagram\.com\/[^"]+)"/gi;
  const refs: IgRef[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text ?? ''))) {
    out.rowsSeen++;
    const username = igUsername(m[1]);
    if (username) refs.push({ username });
  }
  out.refs = mergeIgRefs(refs);
  out.rowsDropped = out.rowsSeen - out.refs.length;
  return out;
}

export interface IgProfile { username?: string; name?: string; isPrivate?: boolean }

/** personal_information.json. Allow-list: Username, Name, Private Account. Email / phone are never read. */
export function parseInstagramProfileJson(text: string): IgProfile | null {
  const root = safeJson(text) as { profile_user?: unknown } | undefined;
  const first = root && Array.isArray(root.profile_user) ? root.profile_user[0] : undefined;
  const map = first && typeof first === 'object' ? (first as { string_map_data?: unknown }).string_map_data : undefined;
  if (!map || typeof map !== 'object') return null;
  const val = (...keys: string[]): string | undefined => {
    const wanted = keys.map((k) => k.toLowerCase());
    for (const [k, v] of Object.entries(map as Record<string, unknown>)) {
      if (!wanted.includes(fixMojibake(k).trim().toLowerCase())) continue;
      const value = v && typeof v === 'object' ? (v as { value?: unknown }).value : undefined;
      if (typeof value === 'string' && value.trim()) return value;
    }
    return undefined;
  };
  const out: IgProfile = {};
  const u = val('Username', 'Nombre de usuario', "Nom d'utilisateur", 'Benutzername', 'Nome de usuário', 'Nome utente');
  const username = u ? igUsername(u) : null;
  if (username) out.username = username;
  const n = val('Name', 'Nombre', 'Nom', 'Nome');
  const name = n ? cleanText(fixMojibake(n)) : '';
  if (name) out.name = name;
  const p = val('Private Account');
  if (p) out.isPrivate = /^true$/i.test(p.trim());
  return out.username || out.name ? out : null;
}

/** "instagram-jane.doe-2026-12-05-aB3x.zip" -> "jane.doe". */
export function igUsernameFromZipName(fileName: string): string | null {
  const base = (fileName ?? '').split(/[\\/]/).pop() ?? '';
  const m = base.match(/^instagram-([a-z0-9._]+)-\d{4}-\d{2}-\d{2}/i);
  return m ? igUsername(m[1]) : null;
}
