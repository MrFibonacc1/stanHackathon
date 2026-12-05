import Papa from 'papaparse';
import type { LiConnectionRow, LiEducationRow, LiPositionRow } from '../types';
import { cleanText, liSlugFromUrl, stripBom } from './normalize';

type Row = Record<string, string>;

const MONTHS: Record<string, string> = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
};
const pad = (n: number | string) => String(n).padStart(2, '0');

/**
 * LinkedIn date strings -> ISO. "05 Dec 2024" -> "2024-12-05", "Jan 2022" -> "2022-01",
 * "2023" -> "2023", "12/5/24, 3:04 PM" -> "2024-12-05". Anything else -> undefined.
 */
export function parseLinkedInDate(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const s = raw.trim();
  if (!s) return undefined;
  let m = s.match(/^(\d{1,2})[\s-]+([A-Za-z]{3})[A-Za-z]*\.?,?[\s-]+(\d{4})$/);
  if (m) {
    const mon = MONTHS[m[2].toLowerCase()];
    const d = Number(m[1]);
    return mon && d >= 1 && d <= 31 ? `${m[3]}-${mon}-${pad(d)}` : undefined;
  }
  m = s.match(/^([A-Za-z]{3})[A-Za-z]*\.?\s+(\d{1,2}),\s*(\d{4})$/); // "Dec 5, 2024"
  if (m) {
    const mon = MONTHS[m[1].toLowerCase()];
    return mon ? `${m[3]}-${mon}-${pad(m[2])}` : undefined;
  }
  m = s.match(/^([A-Za-z]{3})[A-Za-z]*\.?\s+(\d{4})$/);
  if (m) {
    const mon = MONTHS[m[1].toLowerCase()];
    return mon ? `${m[2]}-${mon}` : undefined;
  }
  m = s.match(/^(\d{4})$/);
  if (m) return m[1];
  m = s.match(/^(\d{4})-(\d{2})(?:-(\d{2}))?/);
  if (m) return m[3] ? `${m[1]}-${m[2]}-${m[3]}` : `${m[1]}-${m[2]}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})\b/); // US style, Invitations "Sent At"
  if (m) {
    const mo = Number(m[1]);
    const d = Number(m[2]);
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    return mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? `${y}-${pad(mo)}-${pad(d)}` : undefined;
  }
  return undefined;
}

/**
 * Parses a CSV whose header may be preceded by a preamble ("Notes: ..."). The header is the
 * first of the leading lines that contains every one of `headerMarkers` (lowercase).
 * Returned rows are keyed by lowercased, trimmed header names.
 */
function parseCsv(text: string, headerMarkers: string[]): { rows: Row[]; fields: string[]; headerFound: boolean } {
  const body = stripBom(text ?? '');
  let offset = 0;
  let headerFound = false;
  let pos = 0;
  for (let i = 0; i < 15 && pos <= body.length; i++) {
    // Lines may end in \n, \r\n or a bare \r (CSV re-saved by older Mac spreadsheet apps).
    const nl = /\r\n|\r|\n/g;
    nl.lastIndex = pos;
    const hit = nl.exec(body);
    const end = hit ? hit.index : body.length;
    const line = body.slice(pos, end).toLowerCase();
    if (headerMarkers.every((mk) => line.includes(mk))) {
      offset = pos;
      headerFound = true;
      break;
    }
    if (!hit) break;
    pos = end + hit[0].length;
  }
  const res = Papa.parse<Row>(body.slice(offset), {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.replace(/^﻿/, '').trim().toLowerCase(),
  });
  return { rows: res.data ?? [], fields: res.meta?.fields ?? [], headerFound };
}

const get = (row: Row, ...names: string[]): string => {
  for (const n of names) {
    const v = row[n];
    if (typeof v === 'string' && v.trim()) return v;
  }
  return '';
};

// ---------- Connections.csv ----------

export interface LiConnectionsResult {
  connections: LiConnectionRow[];
  rowsSeen: number;
  /** rowsSeen - connections.length (no URL + duplicates). */
  rowsDropped: number;
  droppedNoUrl: number;
  duplicates: number;
  /** false for exports after 2026-12-20, which no longer carry Company / Position. */
  hasCompanyColumns: boolean;
  warnings: string[];
}

export function parseLinkedInConnectionsCsv(text: string): LiConnectionsResult {
  const warnings: string[] = [];
  const { rows, fields } = parseCsv(text, ['first name']);
  const out: LiConnectionsResult = {
    connections: [], rowsSeen: 0, rowsDropped: 0, droppedNoUrl: 0, duplicates: 0,
    hasCompanyColumns: fields.includes('company') || fields.includes('position'),
    warnings,
  };
  if (!fields.includes('first name') && !fields.includes('url')) {
    warnings.push('Connections file: could not find the header row (expected "First Name, Last Name, URL, ...").');
    return out;
  }
  if (!fields.some((f) => f === 'url' || f === 'profile url')) {
    warnings.push('Connections file has no URL column (very old export format); connections cannot be identified.');
  }
  const bySlug = new Map<string, LiConnectionRow>();
  for (const row of rows) {
    out.rowsSeen++;
    const slug = liSlugFromUrl(get(row, 'url', 'profile url'));
    if (!slug) {
      out.droppedNoUrl++;
      continue;
    }
    // Allow-list: the email column is never read.
    const rec: LiConnectionRow = {
      slug,
      firstName: cleanText(row['first name']),
      lastName: cleanText(row['last name']),
    };
    const company = cleanText(row['company']);
    const position = cleanText(get(row, 'position', 'title'));
    const connectedOn = parseLinkedInDate(row['connected on']);
    if (company) rec.company = company;
    if (position) rec.position = position;
    if (connectedOn) rec.connectedOn = connectedOn;

    const prev = bySlug.get(slug);
    if (!prev) {
      bySlug.set(slug, rec);
      continue;
    }
    out.duplicates++;
    if (!prev.firstName && rec.firstName) prev.firstName = rec.firstName;
    if (!prev.lastName && rec.lastName) prev.lastName = rec.lastName;
    if (!prev.company && rec.company) prev.company = rec.company;
    if (!prev.position && rec.position) prev.position = rec.position;
    if (rec.connectedOn && (!prev.connectedOn || rec.connectedOn < prev.connectedOn)) prev.connectedOn = rec.connectedOn;
  }
  out.connections = [...bySlug.values()];
  out.rowsDropped = out.rowsSeen - out.connections.length;
  if (out.droppedNoUrl) warnings.push(`${out.droppedNoUrl} connection row(s) skipped: no profile URL.`);
  if (out.connections.length && !out.hasCompanyColumns) {
    warnings.push('This LinkedIn export has no Company / Position columns; company and field webs will be thinner.');
  }
  return out;
}

// ---------- Profile.csv ----------

export interface LiProfile { firstName: string; lastName: string; name: string; headline?: string; industry?: string; location?: string }

export function parseLinkedInProfileCsv(text: string): LiProfile | null {
  const { rows } = parseCsv(text, ['first name']);
  const row = rows[0];
  if (!row) return null;
  const firstName = cleanText(row['first name']);
  const lastName = cleanText(row['last name']);
  const p: LiProfile = { firstName, lastName, name: `${firstName} ${lastName}`.trim() };
  const headline = cleanText(row['headline']);
  const industry = cleanText(row['industry']);
  const location = cleanText(get(row, 'geo location', 'location'));
  if (headline) p.headline = headline;
  if (industry) p.industry = industry;
  if (location) p.location = location;
  return p.name || p.headline || p.location ? p : null;
}

// ---------- Positions.csv ----------

export function parseLinkedInPositionsCsv(text: string): LiPositionRow[] {
  const { rows } = parseCsv(text, ['company name']);
  const out: LiPositionRow[] = [];
  for (const row of rows) {
    const company = cleanText(row['company name']);
    const title = cleanText(row['title']);
    if (!company && !title) continue;
    const rec: LiPositionRow = { company, title };
    const start = parseLinkedInDate(row['started on']);
    const end = parseLinkedInDate(row['finished on']);
    if (start) rec.start = start;
    if (end) rec.end = end;
    out.push(rec);
  }
  return out;
}

// ---------- Education.csv ----------

/** "BSc in Computer Science" / "Bachelor of Science - BS, Computer Science" -> "Computer Science". */
function fieldOfStudyFrom(degree: string): string | undefined {
  let m = degree.match(/^[^,]{2,},\s*(.{3,})$/);
  if (m) return m[1].trim();
  m = degree.match(/\s+in\s+(.{3,})$/i);
  if (m) return m[1].trim();
  m = degree.match(/^(?:B\.?\s?Sc?\.?|B\.?A\.?|B\.?Eng\.?|B\.?A\.?Sc\.?|B\.?Comm?\.?|B\.?B\.?A\.?|M\.?\s?Sc?\.?|M\.?A\.?|M\.?Eng\.?|M\.?B\.?A\.?|Ph\.?D\.?|H\.?B\.?Sc\.?)\s+(?:\(Hons?\.?\)\s+)?([A-Z].{2,})$/);
  if (m) return m[1].trim();
  return undefined;
}

export function parseLinkedInEducationCsv(text: string): LiEducationRow[] {
  const { rows } = parseCsv(text, ['school name']);
  const out: LiEducationRow[] = [];
  for (const row of rows) {
    const school = cleanText(row['school name']);
    if (!school) continue;
    const rec: LiEducationRow = { school };
    const degree = cleanText(row['degree name']);
    const explicitField = cleanText(get(row, 'field of study', 'fields of study'));
    const start = parseLinkedInDate(row['start date']);
    const end = parseLinkedInDate(row['end date']);
    if (degree) rec.degree = degree;
    const fos = explicitField || (degree ? fieldOfStudyFrom(degree) : undefined);
    if (fos) rec.fieldOfStudy = fos;
    if (start) rec.start = start;
    if (end) rec.end = end;
    out.push(rec);
  }
  return out;
}

// ---------- Skills.csv ----------

export function parseLinkedInSkillsCsv(text: string): string[] {
  const { rows, fields } = parseCsv(text, ['name']);
  const key = fields.includes('name') ? 'name' : fields[0];
  const seen = new Set<string>();
  const out: string[] = [];
  if (!key) return out;
  for (const row of rows) {
    const s = cleanText(row[key]);
    const k = s.toLowerCase();
    if (!s || seen.has(k)) continue;
    seen.add(k);
    out.push(s);
  }
  return out;
}

// ---------- Invitations.csv ----------

export interface LiInvitationsResult { ownSlug?: string; ownName?: string; rows: number }

/** Only reads the uploader's own profile URL / name. The Message column is never read. */
export function parseLinkedInInvitationsCsv(text: string): LiInvitationsResult {
  const { rows } = parseCsv(text, ['direction']);
  const votes = new Map<string, { n: number; name: string }>();
  for (const row of rows) {
    const dir = (row['direction'] ?? '').trim().toUpperCase();
    let url = '';
    let name = '';
    if (dir === 'OUTGOING') {
      url = row['inviterprofileurl'] ?? '';
      name = row['from'] ?? '';
    } else if (dir === 'INCOMING') {
      url = row['inviteeprofileurl'] ?? '';
      name = row['to'] ?? '';
    }
    const slug = liSlugFromUrl(url);
    if (!slug) continue;
    const v = votes.get(slug) ?? { n: 0, name: cleanText(name) };
    v.n++;
    votes.set(slug, v);
  }
  let best: [string, { n: number; name: string }] | undefined;
  for (const e of votes) if (!best || e[1].n > best[1].n) best = e;
  const out: LiInvitationsResult = { rows: rows.length };
  if (best) {
    out.ownSlug = best[0];
    if (best[1].name) out.ownName = best[1].name;
  }
  return out;
}
