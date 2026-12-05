// Browser-safe parsers for LinkedIn and Instagram data exports. No Node APIs.
// Everything is built from allow-lists: emails, phone numbers and message text are never copied.
// Messages, endorsements and recommendations are only counted (see ./signals); Instagram DMs,
// likes, comments and story likes likewise (see ./igsignals).
import JSZip from 'jszip';
import type { IgRef, IgSignals, LiConnectionRow, LiEducationRow, LiPositionRow, ParsedUpload } from '../types';
import { classifyByName, sniffContent, type FileKind } from './detect';
import {
  buildIgSignals, createDmTally, isInboxPath, parseIgActivity, parseIgTopics, tallyIgThread, MAX_TOPICS,
  type IgActivityCounts, type IgSignalSources, type IgSignalSummary,
} from './igsignals';
import {
  igUsernameFromZipName, mergeIgRefs, parseInstagramFollowersJson, parseInstagramFollowingJson,
  parseInstagramHtml, parseInstagramProfileJson,
} from './instagram';
import {
  parseLinkedInConnectionsCsv, parseLinkedInEducationCsv, parseLinkedInInvitationsCsv,
  parseLinkedInPositionsCsv, parseLinkedInProfileCsv, parseLinkedInSkillsCsv,
} from './linkedin';
import { cleanText, igUsername, liSlugFromUrl } from './normalize';
import {
  attachLiSignals, createMessageTally, parseLinkedInEndorsementsCsv, parseLinkedInInvitationSignals,
  parseLinkedInRecommendationsCsv, tallyLinkedInMessages, type LiInvite, type LiPersonRef, type LiSignalSources,
  type SignalSummary,
} from './signals';

export * from './linkedin';
export * from './signals';
export * from './instagram';
export * from './igsignals';
export { classifyByName, sniffContent, type FileKind } from './detect';
export { liSlugFromUrl, igUsername } from './normalize';

/**
 * `kind` is one of: connections, profile, positions, education, skills, invitations, messages,
 * "endorsements received", "endorsements given", "recommendations received", "recommendations given",
 * followers, following, html, ignored, unknown. For messages, `rows` is the number of messages counted.
 */
export interface DetectedFile { name: string; source: 'linkedin' | 'instagram' | 'unknown'; kind: string; rows: number }
export interface ParseSummary {
  files: DetectedFile[];
  linkedin?: { connections: number; positions: number; education: number; skills: number };
  /** Present when at least one signal file (messages, endorsements, recommendations, invitations) was read. Counts only. */
  signals?: SignalSummary;
  instagram?: { followers: number; following: number; mutual: number };
  /** Present when at least one Instagram closeness file (DMs, likes, comments, story likes) was read. Counts only. */
  igSignals?: IgSignalSummary;
  /** The uploader's own Instagram interest topics. */
  igTopics?: string[];
  warnings: string[];
  /** Best guesses read from the files, to prefill the form. `linkedin` (own slug) is an addition to the contract. */
  guess: { name?: string; linkedin?: string; instagram?: string; headline?: string; location?: string };
}
export interface UploaderInput { name: string; linkedin?: string; instagram?: string; headline?: string; location?: string; niches?: string[] }
export type PartialUpload = Pick<ParsedUpload, 'linkedin' | 'instagram' | 'stats'>;
export type ProgressFn = (pct: number, label: string) => void;

/** JSZip holds the whole archive in memory; refuse anything bigger than this. */
export const MAX_ZIP_BYTES = 500 * 1024 * 1024;
const MAX_TEXT_BYTES = 150 * 1024 * 1024;

interface VFile { name: string; kind: FileKind; text: string; zipName?: string; path?: string }

const tick = () => new Promise<void>((r) => setTimeout(r, 0));
const baseName = (p: string) => p.split(/[\\/]/).pop() ?? p;
const USED: ReadonlySet<FileKind> = new Set<FileKind>([
  'li.connections', 'li.profile', 'li.positions', 'li.education', 'li.skills', 'li.invitations',
  'li.messages', 'li.endorsements_received', 'li.endorsements_given', 'li.recommendations_received', 'li.recommendations_given',
  'ig.followers', 'ig.following', 'ig.profile', 'ig.html',
  'ig.dm', 'ig.likes', 'ig.comments', 'ig.story_likes', 'ig.topics',
]);
/** How often to hand control back to the browser while counting DM threads. */
const DM_BATCH = 25;

/** State shared while opening files: DMs are counted as they are read, so their text is never kept. */
interface OpenCtx { dms: ReturnType<typeof createDmTally>; progress: (fraction: number, label: string) => void }

async function isZip(file: Blob): Promise<boolean> {
  try {
    const b = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    return b[0] === 0x50 && b[1] === 0x4b && (b[2] === 0x03 || b[2] === 0x05) && (b[3] === 0x04 || b[3] === 0x06);
  } catch {
    return false;
  }
}

/**
 * Decodes a loose file. Exports are UTF-8, but a CSV re-saved by a spreadsheet app may be UTF-16
 * (with a byte-order mark) or Windows-1252; reading those as UTF-8 garbles every name.
 */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    try {
      return new TextDecoder('windows-1252').decode(bytes);
    } catch {
      return new TextDecoder('utf-8').decode(bytes);
    }
  }
}

async function readText(file: Blob): Promise<string> {
  return decodeText(new Uint8Array(await file.arrayBuffer()));
}

/**
 * Reads only the entries we use from a zip (media and contacts are never opened). Most files are
 * matched by basename; Instagram DMs are matched by path and counted on the spot.
 */
async function expandZip(
  data: ArrayBuffer | Uint8Array, zipName: string, out: VFile[], summary: ParseSummary, ctx: OpenCtx, depth = 0,
): Promise<void> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(data);
  } catch {
    summary.files.push({ name: zipName, source: 'unknown', kind: 'unknown', rows: 0 });
    summary.warnings.push(`${zipName}: could not be opened as a zip file.`);
    return;
  }
  let found = 0;
  let sawIgHtml = false;
  let sawLists = false;
  const entries = Object.values(zip.files).filter((e) => !e.dir);
  let dmBatch = 0;
  for (let idx = 0; idx < entries.length; idx++) {
    const entry = entries[idx];
    const path = entry.name;
    const base = baseName(path);
    if (path.includes('__MACOSX/') || base.startsWith('.')) continue;
    if (depth === 0 && /\.zip$/i.test(base)) {
      await expandZip(await entry.async('uint8array'), zipName, out, summary, ctx, depth + 1);
      found++;
      continue;
    }
    const kind = classifyByName(base);
    if (!USED.has(kind)) continue;
    // The Threads app has its own followers.json / following.json; those are not Instagram follows.
    if ((kind === 'ig.followers' || kind === 'ig.following') && /(^|\/)threads\//i.test(path)) continue;
    if (kind === 'ig.dm') {
      if (!isInboxPath(path) || !/(^|\/)inbox\//i.test(path)) continue; // message requests are not conversations
      tallyIgThread(await entry.async('string'), path, ctx.dms);
      found++;
      if (++dmBatch >= DM_BATCH) {
        dmBatch = 0;
        ctx.progress(idx / entries.length, `Counting messages (${ctx.dms.messages.toLocaleString('en-US')})`);
        await tick();
      }
      continue;
    }
    if (kind === 'ig.html') sawIgHtml = true;
    if (kind === 'ig.followers' || kind === 'ig.following' || kind === 'ig.html') sawLists = true;
    out.push({ name: base, kind, text: await entry.async('string'), zipName, path });
    found++;
    await tick();
  }
  const source = /linkedin/i.test(zipName) ? 'linkedin' : /^instagram-/i.test(zipName) ? 'instagram' : 'unknown';
  if (!found) {
    summary.files.push({ name: zipName, source, kind: 'unknown', rows: 0 });
    summary.warnings.push(
      source === 'instagram'
        ? `${zipName}: no followers/following files inside. Re-export with "Followers and following" ticked, format JSON, date range All time.`
        : source === 'linkedin'
          ? `${zipName}: no Connections.csv inside. Request the export again with "Connections" ticked.`
          : `${zipName}: no LinkedIn or Instagram export files found inside.`,
    );
  } else if (source === 'instagram' && depth === 0 && !sawLists) {
    summary.warnings.push(`${zipName}: no followers/following files inside. Re-export with "Followers and following" ticked, format JSON, date range All time.`);
  }
  if (sawIgHtml) summary.warnings.push('Instagram export is in HTML format: dates are missing. Re-export as JSON for best results.');
}

function mergeConnections(lists: LiConnectionRow[][]): LiConnectionRow[] {
  if (lists.length === 1) return lists[0];
  const map = new Map<string, LiConnectionRow>();
  for (const list of lists) {
    for (const r of list) {
      const prev = map.get(r.slug);
      if (!prev) {
        map.set(r.slug, { ...r });
        continue;
      }
      if (!prev.firstName && r.firstName) prev.firstName = r.firstName;
      if (!prev.lastName && r.lastName) prev.lastName = r.lastName;
      if (!prev.company && r.company) prev.company = r.company;
      if (!prev.position && r.position) prev.position = r.position;
      if (r.connectedOn && (!prev.connectedOn || r.connectedOn < prev.connectedOn)) prev.connectedOn = r.connectedOn;
    }
  }
  return [...map.values()];
}

function dedupeBy<T>(items: T[], key: (t: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((it) => {
    const k = key(it).toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

const KIND_LABEL: Record<FileKind, string> = {
  'li.connections': 'connections', 'li.profile': 'profile', 'li.positions': 'positions', 'li.education': 'education',
  'li.skills': 'skills', 'li.invitations': 'invitations', 'li.messages': 'messages',
  'li.endorsements_received': 'endorsements received', 'li.endorsements_given': 'endorsements given',
  'li.recommendations_received': 'recommendations received', 'li.recommendations_given': 'recommendations given',
  'ig.followers': 'followers', 'ig.following': 'following',
  'ig.dm': 'messages', 'ig.likes': 'likes', 'ig.comments': 'comments', 'ig.story_likes': 'story likes', 'ig.topics': 'topics',
  'ig.profile': 'profile', 'ig.html': 'html', 'li.ignored': 'ignored', 'ig.ignored': 'ignored', unknown: 'unknown',
};
const sourceOf = (k: FileKind): DetectedFile['source'] => (k.startsWith('li.') ? 'linkedin' : k.startsWith('ig.') ? 'instagram' : 'unknown');

/** Accepts zips and/or loose files from either platform, in any mix. Never throws on bad input. */
export async function parseFiles(
  files: File[], onProgress?: ProgressFn,
): Promise<{ partial: PartialUpload; summary: ParseSummary }> {
  const summary: ParseSummary = { files: [], warnings: [], guess: {} };
  const progress: ProgressFn = (pct, label) => {
    try {
      onProgress?.(Math.max(0, Math.min(100, Math.round(pct))), label);
    } catch {
      /* a broken progress callback must not break parsing */
    }
  };
  const vfiles: VFile[] = [];
  let zipIgUsername: string | undefined;
  const list = Array.from(files ?? []);
  const ctx: OpenCtx = { dms: createDmTally(), progress: () => {} };

  // 1. Open: expand zips, read and classify loose files.
  for (let i = 0; i < list.length; i++) {
    const file = list[i];
    const name = file.name || `file-${i + 1}`;
    progress((i / Math.max(1, list.length)) * 40, `Opening ${name}`);
    await tick();
    try {
      if (/\.zip$/i.test(name) || (await isZip(file))) {
        zipIgUsername ??= igUsernameFromZipName(name) ?? undefined;
        if (file.size > MAX_ZIP_BYTES) {
          summary.files.push({ name, source: /^instagram-/i.test(name) ? 'instagram' : 'unknown', kind: 'unknown', rows: 0 });
          summary.warnings.push(`${name} is too large to open in the browser. Upload just the followers_and_following JSON files, or re-export with only that category.`);
          continue;
        }
        const lo = (i / Math.max(1, list.length)) * 40;
        ctx.progress = (fraction, label) => progress(lo + fraction * (40 / Math.max(1, list.length)), label);
        await expandZip(await file.arrayBuffer(), name, vfiles, summary, ctx);
        continue;
      }
      const byName = classifyByName(name);
      if (byName === 'li.ignored' || byName === 'ig.ignored') {
        // Recognized but private or unused (contacts, blocked lists): never read.
        summary.files.push({ name, source: sourceOf(byName), kind: 'ignored', rows: 0 });
        continue;
      }
      if (file.size > MAX_TEXT_BYTES || !/\.(csv|json|html?|txt)$/i.test(name)) {
        summary.files.push({ name, source: 'unknown', kind: 'unknown', rows: 0 });
        continue;
      }
      const text = await readText(file);
      const sniffed = sniffContent(text, byName);
      // Content wins when it is conclusive; otherwise trust the filename.
      const kind: FileKind = sniffed !== 'unknown' ? sniffed : byName;
      if (kind === 'ig.html') summary.warnings.push(`${name}: Instagram HTML export, dates are missing. Re-export as JSON for best results.`);
      if (!USED.has(kind)) {
        summary.files.push({ name, source: sourceOf(kind), kind: KIND_LABEL[kind], rows: 0 });
        continue;
      }
      if (kind === 'ig.dm') {
        // A folder drop keeps the inbox path; a single loose file does not.
        const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || name;
        if (isInboxPath(rel)) tallyIgThread(text, rel, ctx.dms);
        continue;
      }
      vfiles.push({ name, kind, text });
    } catch {
      summary.files.push({ name, source: 'unknown', kind: 'unknown', rows: 0 });
      summary.warnings.push(`${name}: could not be read.`);
    }
  }

  // 2. Parse.
  const connLists: LiConnectionRow[][] = [];
  let positions: LiPositionRow[] = [];
  let education: LiEducationRow[] = [];
  let skills: string[] = [];
  const followerLists: IgRef[][] = [];
  const followingLists: IgRef[][] = [];
  let sawLi = false;
  let sawIg = false;
  let rowsSeen = 0;
  let igName: string | undefined;
  let igOwn: string | undefined;
  let invName: string | undefined;
  let profileName: string | undefined;
  const sources: LiSignalSources = {};
  let sawSignals = false;
  const igSources: IgSignalSources = ctx.dms.files ? { dms: ctx.dms } : {};
  let igTopics: string[] = [];
  const addActivity = (key: 'likes' | 'comments' | 'storyLikes', text: string): number => {
    const into: IgActivityCounts = (igSources[key] ??= { counts: new Map(), rows: 0 });
    const before = into.rows;
    parseIgActivity(text, into);
    return into.rows - before;
  };
  const addRefs = (key: 'endorsementsReceived' | 'endorsementsGiven' | 'recommendationsReceived' | 'recommendationsGiven', refs: LiPersonRef[]) => {
    sources[key] = (sources[key] ?? []).concat(refs);
    sawSignals = true;
  };

  for (let i = 0; i < vfiles.length; i++) {
    const vf = vfiles[i];
    progress(40 + (i / vfiles.length) * 55, `Reading ${vf.name}`);
    await tick();
    let rows = 0;
    try {
      switch (vf.kind) {
        case 'li.connections': {
          const r = parseLinkedInConnectionsCsv(vf.text);
          connLists.push(r.connections);
          rowsSeen += r.rowsSeen;
          rows = r.connections.length;
          summary.warnings.push(...r.warnings);
          sawLi = true;
          break;
        }
        case 'li.profile': {
          const p = parseLinkedInProfileCsv(vf.text);
          if (p) {
            if (p.name) summary.guess.name = profileName = p.name;
            if (p.headline) summary.guess.headline = p.headline;
            if (p.location) summary.guess.location = p.location;
            rows = 1;
          }
          sawLi = true;
          break;
        }
        case 'li.positions': {
          const r = parseLinkedInPositionsCsv(vf.text);
          positions = positions.concat(r);
          rows = r.length;
          sawLi = true;
          break;
        }
        case 'li.education': {
          const r = parseLinkedInEducationCsv(vf.text);
          education = education.concat(r);
          rows = r.length;
          sawLi = true;
          break;
        }
        case 'li.skills': {
          const r = parseLinkedInSkillsCsv(vf.text);
          skills = skills.concat(r);
          rows = r.length;
          sawLi = true;
          break;
        }
        case 'li.invitations': {
          const r = parseLinkedInInvitationsCsv(vf.text);
          if (r.ownSlug) summary.guess.linkedin = r.ownSlug;
          invName ??= r.ownName;
          rows = r.rows;
          const inv: LiInvite[] = parseLinkedInInvitationSignals(vf.text).invites;
          sources.invitations = (sources.invitations ?? []).concat(inv);
          sawSignals = true;
          break;
        }
        case 'li.messages': {
          // Only sender, recipient, date and folder columns are read; subject and content are skipped in place.
          const tally = (sources.messages ??= createMessageTally());
          const before = tally.counted;
          const base = 40 + (i / vfiles.length) * 55;
          const span = 55 / vfiles.length;
          await tallyLinkedInMessages(vf.text, tally, (fraction, n) => {
            progress(base + fraction * span, `Counting messages (${n.toLocaleString('en-US')})`);
          });
          rows = tally.counted - before;
          sawSignals = true;
          break;
        }
        case 'li.endorsements_received':
        case 'li.endorsements_given': {
          const received = vf.kind === 'li.endorsements_received';
          const r = parseLinkedInEndorsementsCsv(vf.text, received ? 'received' : 'given');
          addRefs(received ? 'endorsementsReceived' : 'endorsementsGiven', r.people);
          rows = r.rows;
          break;
        }
        case 'li.recommendations_received':
        case 'li.recommendations_given': {
          const r = parseLinkedInRecommendationsCsv(vf.text);
          addRefs(vf.kind === 'li.recommendations_received' ? 'recommendationsReceived' : 'recommendationsGiven', r.people);
          rows = r.rows;
          break;
        }
        case 'ig.followers':
        case 'ig.following':
        case 'ig.html': {
          const isFollowing = vf.kind === 'ig.following' || (vf.kind === 'ig.html' && /^following/i.test(vf.name));
          const r = vf.kind === 'ig.html'
            ? parseInstagramHtml(vf.text)
            : isFollowing ? parseInstagramFollowingJson(vf.text) : parseInstagramFollowersJson(vf.text);
          (isFollowing ? followingLists : followerLists).push(r.refs);
          rowsSeen += r.rowsSeen;
          rows = r.refs.length;
          summary.warnings.push(...r.warnings);
          sawIg = true;
          break;
        }
        case 'ig.likes':
          rows = addActivity('likes', vf.text);
          break;
        case 'ig.comments':
          rows = addActivity('comments', vf.text);
          break;
        case 'ig.story_likes':
          rows = addActivity('storyLikes', vf.text);
          break;
        case 'ig.topics': {
          const t = parseIgTopics(vf.text);
          igTopics = [...new Map([...igTopics, ...t].map((x) => [x.toLowerCase(), x])).values()].slice(0, MAX_TOPICS);
          rows = t.length;
          break;
        }
        case 'ig.profile': {
          const p = parseInstagramProfileJson(vf.text);
          if (p) {
            igOwn ??= p.username;
            igName ??= p.name;
            rows = 1;
          }
          break;
        }
      }
    } catch {
      summary.warnings.push(`${vf.name}: could not be parsed.`);
    }
    summary.files.push({ name: vf.name, source: sourceOf(vf.kind), kind: KIND_LABEL[vf.kind], rows });
    vf.text = ''; // let the raw file (and any message text in it) be collected
  }

  if (ctx.dms.files) {
    summary.files.push({ name: 'messages/inbox', source: 'instagram', kind: 'messages', rows: ctx.dms.messages });
  }

  // 3. Merge.
  progress(96, 'Putting it together');
  await tick();
  const partial: PartialUpload = { stats: { rowsSeen: 0, rowsDropped: 0 } };
  let kept = 0;
  if (sawLi) {
    const connections = mergeConnections(connLists);
    if (sawSignals && connections.length) {
      const r = attachLiSignals(connections, sources, { slug: summary.guess.linkedin, name: profileName ?? invName });
      summary.signals = r.summary;
      summary.warnings.push(...r.warnings);
    }
    positions = dedupeBy(positions, (p) => `${p.company}|${p.title}|${p.start ?? ''}`);
    education = dedupeBy(education, (e) => `${e.school}|${e.degree ?? ''}|${e.start ?? ''}`);
    skills = dedupeBy(skills, (s) => s);
    partial.linkedin = { connections, positions, education, skills };
    summary.linkedin = { connections: connections.length, positions: positions.length, education: education.length, skills: skills.length };
    kept += connections.length;
    if (!connLists.length) summary.warnings.push('No Connections.csv found in the LinkedIn files; your LinkedIn web will be empty.');
  }
  if (sawIg) {
    const followers = mergeIgRefs(...followerLists);
    const following = mergeIgRefs(...followingLists);
    const followerSet = new Set(followers.map((f) => f.username));
    let mutual = 0;
    for (const f of following) if (followerSet.has(f.username)) mutual++;
    partial.instagram = { followers, following };
    summary.instagram = { followers: followers.length, following: following.length, mutual };
    if (igSources.dms || igSources.likes || igSources.comments || igSources.storyLikes) {
      const own = igOwn ?? zipIgUsername;
      const r = buildIgSignals({ followers, following }, igSources, { username: own, names: [igName, profileName, invName] });
      if (Object.keys(r.signals).length) partial.instagram.signals = r.signals;
      summary.igSignals = r.summary;
      summary.warnings.push(...r.warnings);
    }
    if (igTopics.length) {
      partial.instagram.topics = igTopics;
      summary.igTopics = igTopics;
    }
    kept += followers.length + following.length;
    if (!followerLists.length) summary.warnings.push('Instagram: no followers file found (only following).');
    if (!followingLists.length) summary.warnings.push('Instagram: no following file found (only followers).');
  }
  if (!sawIg && (igSources.dms || igSources.likes || igSources.comments || igSources.storyLikes || igTopics.length)) {
    summary.warnings.push('Instagram messages, likes, comments and topics are only used together with followers_1.json and following.json. Add them to count these.');
  }
  if (!connLists.length && (sources.messages || sources.endorsementsReceived || sources.endorsementsGiven || sources.recommendationsReceived || sources.recommendationsGiven)) {
    summary.warnings.push('Messages, endorsements and recommendations are only used together with Connections.csv. Add it to count them.');
  }
  partial.stats = { rowsSeen, rowsDropped: Math.max(0, rowsSeen - kept) };

  const ig = igOwn ?? zipIgUsername;
  if (ig) summary.guess.instagram = ig;
  if (!summary.guess.name) {
    const n = invName ?? igName;
    if (n) summary.guess.name = n;
  }
  if (!summary.guess.headline) {
    const cur = positions.find((p) => !p.end && p.title) ?? positions.find((p) => p.title);
    if (cur) summary.guess.headline = cur.company ? `${cur.title} at ${cur.company}` : cur.title;
  }
  if (!sawLi && !sawIg) {
    summary.warnings.push(
      list.length
        ? 'No LinkedIn or Instagram export files were recognized. Drop a LinkedIn export zip (or Connections.csv) and/or an Instagram export zip (or followers_1.json and following.json).'
        : 'No files selected.',
    );
  }
  summary.warnings = [...new Set(summary.warnings)];
  progress(100, 'Done');
  return { partial, summary };
}

/** True when parseFiles found something that can be uploaded. */
export function hasUsableData(partial: PartialUpload): boolean {
  return Boolean(
    partial.linkedin?.connections.length || partial.instagram?.followers.length || partial.instagram?.following.length,
  );
}

/**
 * Combines parsed data with what the user typed into the final payload. Normalizes the slug/handle.
 * Throws an Error with a user-readable message if neither a valid LinkedIn URL/slug nor Instagram handle is given.
 */
export function finalizeUpload(partial: PartialUpload, uploader: UploaderInput): ParsedUpload {
  const linkedin = uploader.linkedin ? liSlugFromUrl(uploader.linkedin) ?? undefined : undefined;
  const instagram = uploader.instagram ? igUsername(uploader.instagram) ?? undefined : undefined;
  if (!linkedin && !instagram) {
    throw new Error('Add your LinkedIn profile URL or your Instagram handle so your web can join with others.');
  }
  const name = cleanText(uploader.name) || (instagram ? `@${instagram}` : (linkedin as string));
  const headline = cleanText(uploader.headline);
  const location = cleanText(uploader.location);

  const out: ParsedUpload = {
    version: 1,
    uploader: { name },
    consent: { acceptedAt: new Date().toISOString(), shareContactsInWeb: true },
    stats: { ...partial.stats },
  };
  if (linkedin) out.uploader.linkedin = linkedin;
  if (instagram) out.uploader.instagram = instagram;
  if (headline) out.uploader.headline = headline;
  if (location) out.uploader.location = location;
  if (partial.linkedin) {
    out.linkedin = {
      connections: partial.linkedin.connections.filter((c) => c.slug !== linkedin),
      positions: partial.linkedin.positions,
      education: partial.linkedin.education,
      skills: partial.linkedin.skills,
    };
  }
  if (partial.instagram) {
    out.instagram = {
      followers: partial.instagram.followers.filter((r) => r.username !== instagram),
      following: partial.instagram.following.filter((r) => r.username !== instagram),
    };
    const signals: Record<string, IgSignals> = {};
    for (const [u, sig] of Object.entries(partial.instagram.signals ?? {})) if (u !== instagram) signals[u] = { ...sig };
    if (Object.keys(signals).length) out.instagram.signals = signals;
    if (partial.instagram.topics?.length) out.instagram.topics = [...partial.instagram.topics];
  }
  const niches = dedupeBy((uploader.niches ?? []).map((n) => cleanText(n)).filter(Boolean), (n) => n);
  if (niches.length) out.niches = niches;
  return out;
}
