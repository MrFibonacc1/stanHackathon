// Closeness signals from the optional Instagram export files: DMs, liked posts and comments,
// comments the uploader wrote, story likes, and the uploader's own interest topics.
// Everything here ends up as plain numbers in `IgSignals`, keyed by username.
//
// Privacy: message text, reactions, shared links and media are never copied out of the parsed JSON.
// Participant display names are held in memory only to tell the two sides of a 1:1 thread apart and
// to map a thread to a username; they are not part of the output. Group threads are not counted.
// Only accounts the uploader follows or is followed by can carry signals, so the output never names
// anyone outside the lists that are uploaded anyway.
import type { IgRef, IgSignals } from '../types';
import { fixMojibake, igTimestampToIso } from './instagram';
import { cleanText, igUsername, stripBom } from './normalize';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

function safeJson(text: string): unknown {
  try {
    return JSON.parse(stripBom(text ?? '').trim());
  } catch {
    return undefined;
  }
}

/** Display-name key: case, accents, emoji, spaces and punctuation ignored ("Zoë Müller 🚀" -> "zoemuller"). */
export function igNameKey(name: unknown): string {
  if (typeof name !== 'string') return '';
  return fixMojibake(name).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

/** Username with dots and underscores removed, for comparing with a squashed display name or folder. */
const squash = (u: string) => u.replace(/[._]/g, '');

// ---------- DMs ----------

/** One 1:1 conversation, merged across its message_N.json files. Name keys and counts only. */
interface DmThread {
  /** Inbox folder name, e.g. "lena.films_1712345678"; empty for loose files without a path. */
  folder: string;
  /** Name keys of the two participants. */
  people: string[];
  /** Name key -> messages sent by that participant. */
  sent: Map<string, number>;
  last?: string;
}

/** Running DM counts. Holds folder names, participant name keys, counts and dates; never any text. */
export interface IgDmTally {
  threads: Map<string, DmThread>;
  /** Threads with three or more participants. Skipped. */
  groupThreads: number;
  /** Messages read in 1:1 threads. */
  messages: number;
  /** message_N.json files read. */
  files: number;
}

export function createDmTally(): IgDmTally {
  return { threads: new Map(), groupThreads: 0, messages: 0, files: 0 };
}

/** "your_instagram_activity/messages/inbox/lena.films_1712/message_1.json" -> "lena.films_1712". */
export function inboxFolder(path: string): string {
  const parts = (path ?? '').split(/[\\/]/);
  const i = parts.findIndex((p) => p.toLowerCase() === 'inbox');
  return i >= 0 && i + 2 < parts.length ? parts[i + 1] : '';
}

/** True for a DM file in the inbox (or a loose message file); false for message requests and other folders. */
export function isInboxPath(path: string): boolean {
  const p = (path ?? '').toLowerCase();
  return !/(^|\/)messages\//.test(p) || /(^|\/)messages\/inbox\//.test(p);
}

/**
 * Counts one message_N.json. Only participant names, sender names and timestamps are read; the
 * content, share, photo, reaction and call fields are never touched. `path` gives the inbox folder.
 */
export function tallyIgThread(text: string, path: string, into: IgDmTally = createDmTally()): IgDmTally {
  const root = safeJson(text);
  if (!isObj(root)) return into;
  into.files++;
  const people = [...new Set((Array.isArray(root.participants) ? root.participants : [])
    .map((p) => (isObj(p) ? igNameKey(p.name) : ''))
    .filter(Boolean))];
  if (people.length >= 3) {
    const key = inboxFolder(path) || `group:${into.files}`;
    if (!into.threads.has(`skip:${key}`)) {
      into.groupThreads++;
      into.threads.set(`skip:${key}`, { folder: '', people: [], sent: new Map() });
    }
    return into;
  }
  if (people.length !== 2) return into;
  const folder = inboxFolder(path);
  const key = folder ? `f:${folder}` : `p:${[...people].sort().join('|')}`;
  let t = into.threads.get(key);
  if (!t) into.threads.set(key, (t = { folder, people, sent: new Map() }));
  for (const m of Array.isArray(root.messages) ? root.messages : []) {
    if (!isObj(m)) continue;
    const who = igNameKey(m.sender_name);
    if (!who || !t.people.includes(who)) continue;
    t.sent.set(who, (t.sent.get(who) ?? 0) + 1);
    into.messages++;
    const day = igTimestampToIso(m.timestamp_ms ?? m.timestamp);
    if (day && (!t.last || day > t.last)) t.last = day;
  }
  return into;
}

// ---------- likes, comments, story likes ----------

/** Username -> count and latest day, from one activity file. */
export interface IgActivityCounts { counts: Map<string, { n: number; last?: string }>; rows: number }

const OWNER_LABELS = new Set(['username', 'media owner', 'owner', 'author', 'owner username']);

/** The account an activity entry is about. Never the reaction, comment text or link. */
function activityOwner(e: Obj): string | null {
  if (typeof e.title === 'string' && e.title.trim()) {
    const u = igUsername(fixMojibake(e.title));
    if (u) return u;
  }
  if (isObj(e.string_map_data)) {
    for (const [k, v] of Object.entries(e.string_map_data)) {
      if (!OWNER_LABELS.has(fixMojibake(k).trim().toLowerCase()) || !isObj(v) || typeof v.value !== 'string') continue;
      const u = igUsername(v.value);
      if (u) return u;
    }
  }
  // Newer exports: [{ label_values: [{ label: "Owner", dict: [{ dict: [{ label: "Username", value }] }] }] }]
  const stack: unknown[] = Array.isArray(e.label_values) ? [...e.label_values] : [];
  for (let guard = 0; stack.length && guard < 200; guard++) {
    const lv = stack.pop();
    if (!isObj(lv)) continue;
    const label = typeof lv.label === 'string' ? lv.label.trim().toLowerCase() : '';
    if (OWNER_LABELS.has(label) && typeof lv.value === 'string') {
      const u = igUsername(lv.value);
      if (u) return u;
    }
    if (Array.isArray(lv.dict)) stack.push(...lv.dict);
    if (Array.isArray(lv.vec)) stack.push(...lv.vec);
  }
  return null;
}

function activityTime(e: Obj): string | undefined {
  const sld = Array.isArray(e.string_list_data) && isObj(e.string_list_data[0]) ? e.string_list_data[0] : undefined;
  const smd = isObj(e.string_map_data) && isObj(e.string_map_data.Time) ? e.string_map_data.Time : undefined;
  return igTimestampToIso(sld?.timestamp ?? smd?.timestamp ?? e.timestamp);
}

/** The entry list: a bare array, or the first array under a top-level key (likes_media_likes, comments_reels_comments, ...). */
function activityEntries(root: unknown): unknown[] {
  if (Array.isArray(root)) return root;
  if (isObj(root)) for (const v of Object.values(root)) if (Array.isArray(v)) return v;
  return [];
}

/**
 * liked_posts.json, liked_comments.json, post_comments_N.json, reels_comments.json or story_likes.json:
 * how often the uploader interacted with each account. Only the owner username and the time are read.
 */
export function parseIgActivity(text: string, into: IgActivityCounts = { counts: new Map(), rows: 0 }): IgActivityCounts {
  for (const e of activityEntries(safeJson(text))) {
    if (!isObj(e)) continue;
    into.rows++;
    const u = activityOwner(e);
    if (!u) continue;
    const day = activityTime(e);
    const prev = into.counts.get(u);
    if (!prev) into.counts.set(u, day ? { n: 1, last: day } : { n: 1 });
    else {
      prev.n++;
      if (day && (!prev.last || day > prev.last)) prev.last = day;
    }
  }
  return into;
}

// ---------- topics ----------

export const MAX_TOPICS = 40;
const TOPIC_KEYS = new Set(['name', 'topic', 'value']);

/**
 * The uploader's own interest topics: other_categories_used_to_reach_you.json or the older
 * your_topics.json. These describe the uploader only. Returns cleaned, de-duplicated names.
 */
export function parseIgTopics(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (raw: unknown) => {
    if (typeof raw !== 'string') return;
    const s = cleanText(fixMojibake(raw));
    if (!s || s.length > 60 || /https?:|www\.|\.com\b|@/i.test(s)) return;
    const k = s.toLowerCase();
    if (seen.has(k) || out.length >= MAX_TOPICS) return;
    seen.add(k);
    out.push(s);
  };
  const walk = (v: unknown, depth: number, topical: boolean): void => {
    if (depth > 6 || out.length >= MAX_TOPICS) return;
    if (Array.isArray(v)) {
      for (const x of v) walk(x, depth + 1, topical);
      return;
    }
    if (!isObj(v)) {
      if (topical) add(v);
      return;
    }
    // { label: "Name", vec: [{ value }] } and { string_map_data: { Name: { value } } }
    const label = typeof v.label === 'string' ? v.label.trim().toLowerCase() : '';
    if (label && TOPIC_KEYS.has(label)) {
      if (typeof v.value === 'string') add(v.value);
      if (Array.isArray(v.vec)) walk(v.vec, depth + 1, true);
      return;
    }
    if (topical && typeof v.value === 'string') {
      add(v.value);
      return;
    }
    for (const [k, x] of Object.entries(v)) {
      const key = k.trim().toLowerCase();
      if (key === 'href' || key === 'timestamp' || key === 'media_list_data') continue;
      if (TOPIC_KEYS.has(key) && typeof x === 'string') add(x);
      else if (TOPIC_KEYS.has(key) && isObj(x) && typeof x.value === 'string') add(x.value);
      else if (typeof x === 'object' && x !== null) walk(x, depth + 1, topical || key === 'vec');
    }
  };
  walk(safeJson(text), 0, false);
  return out;
}

// ---------- matching to accounts ----------

export interface IgSignalSources {
  dms?: IgDmTally;
  likes?: IgActivityCounts;
  comments?: IgActivityCounts;
  storyLikes?: IgActivityCounts;
}

/** What we know about the uploader, to tell which side of a thread is theirs. */
export interface IgOwnerHint { username?: string; names?: (string | undefined)[] }

export interface IgSignalSummary {
  /** Accounts with at least one signal. */
  accounts: number;
  /** Accounts with at least one DM in either direction. */
  dmPeople: number;
  /** Accounts where both sides have written. */
  twoWayDms: number;
  /** DMs counted across those accounts. */
  dms: number;
  likes: number;
  comments: number;
  storyLikes: number;
  /** Group threads skipped. */
  groupThreads: number;
  /** 1:1 threads that could not be tied to an account you follow or that follows you. */
  unmatchedThreads: number;
}

export interface IgSignalsResult { signals: Record<string, IgSignals>; summary: IgSignalSummary; warnings: string[] }

/**
 * Turns the tallies into `IgSignals` keyed by username. A DM thread maps to an account by its inbox
 * folder name first, then by a display name that matches exactly one followed / following username.
 * Accounts outside followers and following get nothing.
 */
export function buildIgSignals(
  known: { followers: IgRef[]; following: IgRef[] }, sources: IgSignalSources, owner: IgOwnerHint = {},
): IgSignalsResult {
  const self = owner.username ? igUsername(owner.username) : null;
  const accounts = new Set<string>();
  for (const r of [...known.followers, ...known.following]) if (r.username !== self) accounts.add(r.username);
  const bySquash = new Map<string, string[]>();
  for (const u of accounts) {
    const k = squash(u);
    const list = bySquash.get(k);
    if (!list) bySquash.set(k, [u]);
    else list.push(u);
  }
  const unique = (k: string): string | null => {
    const list = k ? bySquash.get(k) : undefined;
    return list && list.length === 1 ? list[0] : null;
  };

  const out: Record<string, IgSignals> = {};
  const sig = (u: string): IgSignals => (out[u] ??= {});
  const warnings: string[] = [];
  const summary: IgSignalSummary = {
    accounts: 0, dmPeople: 0, twoWayDms: 0, dms: 0, likes: 0, comments: 0, storyLikes: 0,
    groupThreads: sources.dms?.groupThreads ?? 0, unmatchedThreads: 0,
  };

  const t = sources.dms;
  const threads = t ? [...t.threads.values()].filter((th) => th.people.length === 2) : [];
  if (threads.length) {
    const me = findDmOwner(threads, owner);
    for (const th of threads) {
      const folderUser = folderAccount(th.folder, accounts, unique);
      let mine = me && th.people.includes(me) ? me : null;
      // Unknown owner: the participant whose name spells the folder's account is the other side.
      if (!mine && folderUser) {
        const them = th.people.filter((p) => p === squash(folderUser));
        if (them.length === 1) mine = th.people.find((p) => p !== them[0]) ?? null;
      }
      const other = mine ? th.people.find((p) => p !== mine) : undefined;
      const username = folderUser ?? (other ? unique(other) : null);
      if (!mine || !other || !username) {
        summary.unmatchedThreads++;
        continue;
      }
      const sent = th.sent.get(mine) ?? 0;
      const got = th.sent.get(other) ?? 0;
      if (!sent && !got) continue;
      const s = sig(username);
      if (sent) s.dmSent = (s.dmSent ?? 0) + sent;
      if (got) s.dmReceived = (s.dmReceived ?? 0) + got;
      if (th.last && (!s.lastDmAt || th.last > s.lastDmAt)) s.lastDmAt = th.last;
    }
    if (!me && summary.unmatchedThreads === threads.length) {
      warnings.push('Instagram messages: could not tell which side of the conversations is you, so DMs were not counted. Add personal_information.json from the same export.');
    }
  }

  const addCounts = (src: IgActivityCounts | undefined, field: 'likesGiven' | 'commentsGiven' | 'storyLikes') => {
    for (const [u, c] of src?.counts ?? []) {
      if (!accounts.has(u)) continue;
      const s = sig(u);
      s[field] = (s[field] ?? 0) + c.n;
    }
  };
  addCounts(sources.likes, 'likesGiven');
  addCounts(sources.comments, 'commentsGiven');
  addCounts(sources.storyLikes, 'storyLikes');

  for (const s of Object.values(out)) {
    const sent = s.dmSent ?? 0;
    const got = s.dmReceived ?? 0;
    if (sent + got) summary.dmPeople++;
    if (sent && got) summary.twoWayDms++;
    summary.dms += sent + got;
    summary.likes += s.likesGiven ?? 0;
    summary.comments += s.commentsGiven ?? 0;
    summary.storyLikes += s.storyLikes ?? 0;
  }
  summary.accounts = Object.keys(out).length;
  return { signals: out, summary, warnings };
}

/** "lena.films_1712345678" -> "lena.films" when that account is in the lists (exactly, or unambiguously without dots). */
function folderAccount(folder: string, accounts: Set<string>, unique: (k: string) => string | null): string | null {
  if (!folder) return null;
  const prefix = folder.replace(/_\d+$/, '').toLowerCase();
  if (!prefix) return null;
  if (accounts.has(prefix)) return prefix;
  return unique(squash(prefix));
}

/**
 * The uploader's name key. Order: a known name of theirs (profile files) that takes part in the
 * threads, then the one name present in nearly every 1:1 thread.
 */
function findDmOwner(threads: DmThread[], hint: IgOwnerHint): string | null {
  const inThreads = new Map<string, number>();
  for (const th of threads) for (const p of th.people) inThreads.set(p, (inThreads.get(p) ?? 0) + 1);
  for (const n of hint.names ?? []) {
    const k = igNameKey(n);
    if (k && inThreads.has(k)) return k;
  }
  if (hint.username) {
    const k = squash(hint.username.toLowerCase());
    if (inThreads.has(k)) return k;
  }
  if (threads.length < 2) return null;
  const ranked = [...inThreads.entries()].sort((a, b) => b[1] - a[1]);
  const [top, second] = ranked;
  // The owner is in (nearly) every thread; nobody else is in as many.
  return top[1] >= Math.ceil(threads.length * 0.9) && (!second || second[1] < top[1]) ? top[0] : null;
}
