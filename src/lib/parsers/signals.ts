// Relationship signals from the optional LinkedIn export files: messages, endorsements,
// recommendations and invitations. Everything here ends up as plain numbers in `LiSignals`.
//
// Privacy: the CSV reader below copies only the columns named in an allow-list. Message bodies,
// subjects, conversation ids and titles, recommendation text and invitation notes are skipped over
// in place and never become strings. Names are used in memory to match rows to connections and
// are not part of the output.
import type { LiConnectionRow, LiSignals } from '../types';
import { parseLinkedInDate } from './linkedin';
import { liSlugFromUrl } from './normalize';

// ---------- column-selective CSV reader ----------

const QUOTE = 34;
const COMMA = 44;
const LF = 10;
const CR = 13;

/** Small RFC 4180 scanner. Fields that are not wanted are stepped over without being copied. */
class CsvScanner {
  pos: number;
  constructor(readonly text: string, pos = 0) {
    this.pos = pos;
  }

  /** Reads one record into `out`. `want === null` keeps every column. Returns the field count, or -1 at the end. */
  next(out: string[], want: readonly boolean[] | null): number {
    const t = this.text;
    const n = t.length;
    let i = this.pos;
    if (i >= n) return -1;
    out.length = 0;
    let col = 0;
    for (;;) {
      const keep = want === null || want[col] === true;
      let val = '';
      if (i < n && t.charCodeAt(i) === QUOTE) {
        i++;
        let start = i;
        for (;;) {
          const q = t.indexOf('"', i);
          if (q === -1) {
            if (keep) val += t.slice(start);
            i = n;
            break;
          }
          if (t.charCodeAt(q + 1) === QUOTE) {
            if (keep) val += t.slice(start, q + 1);
            i = q + 2;
            start = i;
            continue;
          }
          if (keep) val += t.slice(start, q);
          i = q + 1;
          break;
        }
        while (i < n) {
          const c = t.charCodeAt(i);
          if (c === COMMA || c === LF || c === CR) break;
          i++;
        }
      } else {
        const start = i;
        while (i < n) {
          const c = t.charCodeAt(i);
          if (c === COMMA || c === LF || c === CR) break;
          i++;
        }
        if (keep) val = t.slice(start, i);
      }
      if (keep) out[col] = val;
      col++;
      if (i >= n) break;
      if (t.charCodeAt(i) === COMMA) {
        i++;
        continue;
      }
      i += t.charCodeAt(i) === CR && t.charCodeAt(i + 1) === LF ? 2 : 1;
      break;
    }
    this.pos = i;
    return col;
  }
}

interface CsvReader {
  /** false when no header row with all the marker columns was found. */
  found: boolean;
  /** Advances to the next data row; false at the end. */
  next(): boolean;
  /** Value of the first of these (lowercase) columns that is present and non-empty in the current row. */
  get(...names: string[]): string;
  /** Characters consumed so far, and the total, for progress. */
  pos(): number;
  size: number;
}

/**
 * Opens a CSV for reading only the `wanted` columns (lowercase header names). The header is the
 * first of the leading records that has every `markers` column; a preamble before it is skipped.
 */
function openCsv(text: string, markers: string[], wanted: string[]): CsvReader {
  const src = typeof text === 'string' ? text : '';
  const scan = new CsvScanner(src, src.charCodeAt(0) === 0xfeff ? 1 : 0);
  const cols = new Map<string, number>();
  const row: string[] = [];
  let found = false;
  for (let i = 0; i < 15 && !found; i++) {
    if (scan.next(row, null) === -1) break;
    const names = row.map((h) => (h ?? '').trim().toLowerCase());
    if (!markers.every((mk) => names.includes(mk))) continue;
    names.forEach((h, idx) => {
      if (h && !cols.has(h)) cols.set(h, idx);
    });
    found = true;
  }
  const want: boolean[] = [];
  for (const w of wanted) {
    const idx = cols.get(w);
    if (idx !== undefined) want[idx] = true;
  }
  return {
    found,
    size: src.length,
    pos: () => scan.pos,
    next() {
      if (!found) return false;
      for (;;) {
        const nf = scan.next(row, want);
        if (nf === -1) return false;
        if (nf > 1 || row[0]) return true; // skip blank lines
      }
    },
    get(...names) {
      for (const nm of names) {
        const idx = cols.get(nm);
        if (idx === undefined) continue;
        const v = row[idx];
        if (v && v.trim()) return v.trim();
      }
      return '';
    },
  };
}

// ---------- names ----------

/**
 * Full-name key for matching rows that carry no profile URL: case, accents, emoji and punctuation
 * are ignored ("Zoë 🚀 Müller" -> "zoe muller"). Returns '' when nothing usable is left.
 */
export function liNameKey(...parts: (string | undefined)[]): string {
  return parts
    .filter(Boolean)
    .join(' ')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** A person named in a signal file: by profile slug when the file has a URL, by name key otherwise. */
export interface LiPersonRef { slug?: string; nameKey: string; n: number }

function addRef(map: Map<string, LiPersonRef>, slug: string | null, nameKey: string, n = 1): void {
  if (!slug && !nameKey) return;
  const key = slug ? `u:${slug}` : `n:${nameKey}`;
  const prev = map.get(key);
  if (prev) prev.n += n;
  else map.set(key, slug ? { slug, nameKey, n } : { nameKey, n });
}

// ---------- messages.csv ----------

interface MessagePair { from: string; to: string; n: number; last?: string }
interface MessagePerson { rows: number; nameKey: string }

/** Running message counts. Holds participant keys, name keys, counts and dates; never any text. */
export interface LiMessageTally {
  /** Messages seen (drafts and spam excluded). */
  rows: number;
  /** One-to-one messages that were counted. Group messages are not. */
  counted: number;
  /** "<from>\n<to>" -> count and latest day. Keys are "u:<slug>" or "n:<name key>". */
  pairs: Map<string, MessagePair>;
  people: Map<string, MessagePerson>;
}

export function createMessageTally(): LiMessageTally {
  return { rows: 0, counted: 0, pairs: new Map(), people: new Map() };
}

const MESSAGE_COLUMNS = ['from', 'sender profile url', 'to', 'recipient profile urls', 'date', 'folder', 'is message draft'];
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function messageDay(raw: string): string | undefined {
  const head = raw.slice(0, 10);
  if (DAY_RE.test(head)) return head;
  const d = parseLinkedInDate(raw);
  return d && DAY_RE.test(d) ? d : undefined;
}

function seen(t: LiMessageTally, key: string, nameKey: string): void {
  const p = t.people.get(key);
  if (!p) t.people.set(key, { rows: 1, nameKey });
  else {
    p.rows++;
    if (!p.nameKey && nameKey) p.nameKey = nameKey;
  }
}

function tallyRow(t: LiMessageTally, r: CsvReader): void {
  if (/^(yes|true)$/i.test(r.get('is message draft')) || /^(spam|drafts?)$/i.test(r.get('folder'))) return;
  const fromSlug = liSlugFromUrl(r.get('sender profile url'));
  const fromName = liNameKey(r.get('from'));
  const from = fromSlug ? `u:${fromSlug}` : fromName ? `n:${fromName}` : '';
  if (!from) return;
  t.rows++;
  seen(t, from, fromName);

  const toSlugs = r.get('recipient profile urls').split(/[,;\s]+/).map((u) => liSlugFromUrl(u)).filter((s): s is string => !!s);
  if (toSlugs.length > 1) {
    // Group conversation: only note who took part (helps find the uploader's side).
    for (const s of new Set(toSlugs)) seen(t, `u:${s}`, '');
    return;
  }
  const toName = liNameKey(r.get('to'));
  const to = toSlugs.length ? `u:${toSlugs[0]}` : toName ? `n:${toName}` : '';
  if (!to || to === from) return;
  seen(t, to, toName);
  const day = messageDay(r.get('date'));
  const key = `${from}\n${to}`;
  const pair = t.pairs.get(key);
  if (!pair) t.pairs.set(key, day ? { from, to, n: 1, last: day } : { from, to, n: 1 });
  else {
    pair.n++;
    if (day && (!pair.last || day > pair.last)) pair.last = day;
  }
  t.counted++;
}

/** Counts messages per pair of participants. Subject, content and conversation columns are never read. */
export function parseLinkedInMessagesCsv(text: string, into: LiMessageTally = createMessageTally()): LiMessageTally {
  const r = openCsv(text, ['conversation id'], MESSAGE_COLUMNS);
  while (r.next()) tallyRow(into, r);
  return into;
}

const MESSAGE_BATCH = 4000;

/**
 * Same as parseLinkedInMessagesCsv, but hands control back to the browser every few thousand
 * rows so a large archive does not freeze the page. `onProgress` gets a 0..1 fraction.
 */
export async function tallyLinkedInMessages(
  text: string, into: LiMessageTally = createMessageTally(), onProgress?: (fraction: number, rows: number) => void,
): Promise<LiMessageTally> {
  const r = openCsv(text, ['conversation id'], MESSAGE_COLUMNS);
  let inBatch = 0;
  while (r.next()) {
    tallyRow(into, r);
    if (++inBatch >= MESSAGE_BATCH) {
      inBatch = 0;
      onProgress?.(r.size ? r.pos() / r.size : 1, into.rows);
      await new Promise<void>((res) => setTimeout(res, 0));
    }
  }
  onProgress?.(1, into.rows);
  return into;
}

// ---------- endorsements, recommendations, invitations ----------

export interface LiRefsResult { people: LiPersonRef[]; rows: number }

/** Endorsement_Received_Info.csv (`side: 'received'`, the endorser) or Endorsement_Given_Info.csv (`'given'`, the endorsee). */
export function parseLinkedInEndorsementsCsv(text: string, side: 'received' | 'given'): LiRefsResult {
  const who = side === 'received' ? 'endorser' : 'endorsee';
  const urlCols = [`${who} public url`, `${who} profile url`, `${who} url`];
  const r = openCsv(text, [`${who} first name`], [`${who} first name`, `${who} last name`, ...urlCols, 'endorsement status']);
  const map = new Map<string, LiPersonRef>();
  let rows = 0;
  while (r.next()) {
    rows++;
    const status = r.get('endorsement status').toUpperCase();
    if (status && status !== 'ACCEPTED') continue;
    addRef(map, liSlugFromUrl(r.get(...urlCols)), liNameKey(r.get(`${who} first name`), r.get(`${who} last name`)));
  }
  return { people: [...map.values()], rows };
}

/** Recommendations_Received.csv / Recommendations_Given.csv: names only. The Text column is never read. */
export function parseLinkedInRecommendationsCsv(text: string): LiRefsResult {
  const r = openCsv(text, ['first name', 'last name'], ['first name', 'last name', 'status']);
  const map = new Map<string, LiPersonRef>();
  let rows = 0;
  while (r.next()) {
    rows++;
    if (/^(pending|draft|rejected|withdrawn|deleted)/i.test(r.get('status'))) continue;
    addRef(map, null, liNameKey(r.get('first name'), r.get('last name')));
  }
  return { people: [...map.values()], rows };
}

export interface LiInvite extends LiPersonRef { by: 'me' | 'them' }

/** Invitations.csv: who sent the connection request. The Message column is never read. */
export function parseLinkedInInvitationSignals(text: string): { invites: LiInvite[]; rows: number } {
  const r = openCsv(text, ['direction'], ['from', 'to', 'direction', 'inviterprofileurl', 'inviteeprofileurl']);
  const map = new Map<string, LiInvite>();
  let rows = 0;
  while (r.next()) {
    rows++;
    const dir = r.get('direction').toUpperCase();
    if (dir !== 'OUTGOING' && dir !== 'INCOMING') continue;
    const mine = dir === 'OUTGOING';
    const slug = liSlugFromUrl(r.get(mine ? 'inviteeprofileurl' : 'inviterprofileurl'));
    const nameKey = liNameKey(r.get(mine ? 'to' : 'from'));
    if (!slug && !nameKey) continue;
    const key = slug ? `u:${slug}` : `n:${nameKey}`;
    if (!map.has(key)) map.set(key, { ...(slug ? { slug } : {}), nameKey, n: 1, by: mine ? 'me' : 'them' });
  }
  return { invites: [...map.values()], rows };
}

// ---------- matching to connections ----------

export interface LiSignalSources {
  messages?: LiMessageTally;
  endorsementsReceived?: LiPersonRef[];
  endorsementsGiven?: LiPersonRef[];
  recommendationsReceived?: LiPersonRef[];
  recommendationsGiven?: LiPersonRef[];
  invitations?: LiInvite[];
}

/** What we know about the uploader from the other files, to tell which side of a message is theirs. */
export interface LiOwnerHint { slug?: string; name?: string }

export interface SignalSummary {
  /** Connections with at least one signal of any kind. */
  connectionsWithSignals: number;
  /** Connections with at least one message in either direction. */
  messaged: number;
  /** Connections where both sides have written. */
  twoWayMessages: number;
  /** Messages counted across those connections. */
  messages: number;
  /** Endorsements matched to connections, both directions. */
  endorsements: number;
  /** Connections with an endorsement in either direction. */
  endorsed: number;
  /** Connections with a recommendation in either direction. */
  recommendations: number;
  /** Connections where we know who sent the invitation. */
  invitations: number;
  /** Names that two or more connections share, so name-only rows for them were skipped. */
  ambiguousNames: number;
}

export interface LiSignalsResult { signals: Map<string, LiSignals>; summary: SignalSummary; warnings: string[] }

/**
 * Turns the tallies into per-connection `LiSignals`, keyed by connection slug. Rows match by
 * profile slug when the file has one, otherwise by exact normalized full name, and a name shared
 * by two connections is skipped rather than guessed.
 */
export function buildLiSignals(
  connections: Pick<LiConnectionRow, 'slug' | 'firstName' | 'lastName'>[], sources: LiSignalSources, owner: LiOwnerHint = {},
): LiSignalsResult {
  const slugs = new Set<string>();
  const byName = new Map<string, string[]>();
  for (const c of connections) {
    slugs.add(c.slug);
    const nk = liNameKey(c.firstName, c.lastName);
    if (!nk) continue;
    const list = byName.get(nk);
    if (!list) byName.set(nk, [c.slug]);
    else if (!list.includes(c.slug)) list.push(c.slug);
  }
  const ambiguous = new Set<string>();
  const match = (slug: string | undefined, nameKey: string): string | null => {
    if (slug) return slugs.has(slug) ? slug : null;
    const list = nameKey ? byName.get(nameKey) : undefined;
    if (!list) return null;
    if (list.length > 1) {
      ambiguous.add(nameKey);
      return null;
    }
    return list[0];
  };

  const signals = new Map<string, LiSignals>();
  const sig = (slug: string): LiSignals => {
    let s = signals.get(slug);
    if (!s) signals.set(slug, (s = {}));
    return s;
  };
  const warnings: string[] = [];

  const t = sources.messages;
  if (t && t.pairs.size) {
    const me = findOwner(t, slugs, byName, owner);
    if (!me) {
      warnings.push('messages.csv: could not tell which side of the conversations is you, so messages were not counted. Add Profile.csv from the same export.');
    } else {
      for (const p of t.pairs.values()) {
        const fromMe = me.has(p.from);
        if (fromMe === me.has(p.to)) continue;
        const other = fromMe ? p.to : p.from;
        const slug = other.startsWith('u:') ? match(other.slice(2), '') : match(undefined, other.slice(2));
        if (!slug) continue;
        const s = sig(slug);
        if (fromMe) s.messagesSent = (s.messagesSent ?? 0) + p.n;
        else s.messagesReceived = (s.messagesReceived ?? 0) + p.n;
        if (p.last && (!s.lastMessageAt || p.last > s.lastMessageAt)) s.lastMessageAt = p.last;
      }
    }
  }
  for (const ref of sources.endorsementsReceived ?? []) {
    const slug = match(ref.slug, ref.nameKey);
    if (slug) sig(slug).endorsementsReceived = (sig(slug).endorsementsReceived ?? 0) + ref.n;
  }
  for (const ref of sources.endorsementsGiven ?? []) {
    const slug = match(ref.slug, ref.nameKey);
    if (slug) sig(slug).endorsementsGiven = (sig(slug).endorsementsGiven ?? 0) + ref.n;
  }
  for (const ref of sources.recommendationsReceived ?? []) {
    const slug = match(ref.slug, ref.nameKey);
    if (slug) sig(slug).recommendationReceived = true;
  }
  for (const ref of sources.recommendationsGiven ?? []) {
    const slug = match(ref.slug, ref.nameKey);
    if (slug) sig(slug).recommendationGiven = true;
  }
  for (const inv of sources.invitations ?? []) {
    const slug = match(inv.slug, inv.nameKey);
    if (slug && !sig(slug).invitedBy) sig(slug).invitedBy = inv.by;
  }

  const summary: SignalSummary = {
    connectionsWithSignals: signals.size, messaged: 0, twoWayMessages: 0, messages: 0,
    endorsements: 0, endorsed: 0, recommendations: 0, invitations: 0, ambiguousNames: ambiguous.size,
  };
  for (const s of signals.values()) {
    const sent = s.messagesSent ?? 0;
    const got = s.messagesReceived ?? 0;
    if (sent + got) summary.messaged++;
    if (sent && got) summary.twoWayMessages++;
    summary.messages += sent + got;
    const end = (s.endorsementsReceived ?? 0) + (s.endorsementsGiven ?? 0);
    summary.endorsements += end;
    if (end) summary.endorsed++;
    if (s.recommendationReceived || s.recommendationGiven) summary.recommendations++;
    if (s.invitedBy) summary.invitations++;
  }
  if (ambiguous.size) {
    warnings.push(
      `${ambiguous.size} ${ambiguous.size === 1 ? 'name is' : 'names are'} shared by more than one of your connections, so rows that list only that name were skipped.`,
    );
  }
  return { signals, summary, warnings };
}

/**
 * Finds the participant keys that are the uploader. Order: own profile slug, own name, then the
 * one participant who is in nearly every message and is not one of the uploader's connections.
 */
function findOwner(
  t: LiMessageTally, slugs: Set<string>, byName: Map<string, string[]>, hint: LiOwnerHint,
): Set<string> | null {
  const isConnection = (key: string, p: MessagePerson) => (key.startsWith('u:') ? slugs.has(key.slice(2)) : byName.has(p.nameKey));
  const me = new Set<string>();
  const hintSlug = hint.slug ? liSlugFromUrl(hint.slug) : null;
  if (hintSlug && t.people.has(`u:${hintSlug}`)) me.add(`u:${hintSlug}`);
  const hintName = hint.name ? liNameKey(hint.name) : '';
  if (!me.size && hintName) {
    for (const [key, p] of t.people) if (p.nameKey === hintName && !(key.startsWith('u:') && slugs.has(key.slice(2)))) me.add(key);
  }
  if (!me.size) {
    // Group the keys of one person (rows with and without a URL) by name before counting.
    const groups = new Map<string, { keys: string[]; rows: number; connection: boolean }>();
    for (const [key, p] of t.people) {
      const id = p.nameKey || key;
      let g = groups.get(id);
      if (!g) groups.set(id, (g = { keys: [], rows: 0, connection: false }));
      g.keys.push(key);
      g.rows += p.rows;
      if (isConnection(key, p)) g.connection = true;
    }
    const floor = t.rows * 0.9;
    const frequent = [...groups.values()].filter((g) => g.rows >= floor);
    const outsiders = frequent.filter((g) => !g.connection);
    const pick = outsiders.length === 1 ? outsiders[0] : frequent.length === 1 ? frequent[0] : null;
    if (!pick) return null;
    for (const key of pick.keys) me.add(key);
  }
  // The same person also appears under other keys (rows without a URL, or with one).
  const names = new Set<string>();
  for (const key of me) {
    const nk = t.people.get(key)?.nameKey;
    if (nk) names.add(nk);
  }
  for (const [key, p] of t.people) {
    if (p.nameKey && names.has(p.nameKey) && !(key.startsWith('u:') && slugs.has(key.slice(2)))) me.add(key);
  }
  return me;
}

/** Sets `signals` on the matching rows (in place) and returns the counts. Rows with no signal are left untouched. */
export function attachLiSignals(
  connections: LiConnectionRow[], sources: LiSignalSources, owner: LiOwnerHint = {},
): { summary: SignalSummary; warnings: string[] } {
  const { signals, summary, warnings } = buildLiSignals(connections, sources, owner);
  for (const c of connections) {
    const s = signals.get(c.slug);
    if (s) c.signals = s;
  }
  return { summary, warnings };
}
