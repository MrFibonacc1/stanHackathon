// Builds the in-memory web index from all stored uploads. Pure: same input, same output.
import { hubSlug, igKey, igUsername, liKey, liSlugFromUrl } from '../normalize';
import { FIELD_LABELS, inferFields, inferSeniority } from '../taxonomy';
import { CAMPAIGN_CATEGORIES, type CampaignCategoryId } from '../api-client';
import type { Edge, Hub, HubId, HubKind, IdentityKey, IgSignals, LiSignals, Membership, Person, PersonId, Upload } from '../types';
import type { Adj, GraphIndex, HubLink, HubMember, InterestSource } from './types';
import {
  YEAR_MS, cleanIgSignals, cleanSignals, flipSignals, igConfidence, igPair, igStrength, liConfidence, liStrength, liTie,
  mergeSignals, tieFromStrength, validDate,
} from './strength';
import type { LiContext } from './strength';
import { knownSchools, schoolFromCompany } from './schools';

function earlier(a: string | undefined, b: string | undefined): string | undefined {
  const ta = validDate(a);
  const tb = validDate(b);
  if (ta === null) return tb === null ? undefined : b;
  if (tb === null) return a;
  return tb < ta ? b : a;
}

function pushUnique<T>(list: T[], value: T): void {
  if (!list.includes(value)) list.push(value);
}

function profileUrlFor(key: string): string | undefined {
  if (key.startsWith('li:')) return `https://www.linkedin.com/in/${encodeURIComponent(key.slice(3))}`;
  if (key.startsWith('ig:')) return `https://www.instagram.com/${key.slice(3)}/`;
  return undefined;
}

interface Owner { upload: Upload; id: PersonId; li: IdentityKey | null; ig: IdentityKey | null }

/** A "follows" hub (an account two or more uploaders follow) larger than this says nothing about anyone. */
export const FOLLOWS_HUB_MAX = 150;
/** ...and neither does an account followed by more than this share of all uploaders, once there are enough of them. */
const FOLLOWS_HUB_MAX_SHARE = 0.6;
const FOLLOWS_HUB_SHARE_MIN_UPLOADERS = 10;

export interface BuildIndexOptions {
  /** Detected creator niches per uploader (main first), from src/lib/creator. They join interest hubs like self-picked niches. */
  creatorNiches?: ReadonlyMap<PersonId, readonly CampaignCategoryId[]>;
}

/**
 * @param now clock for age-based strengths; pass a fixed value in tests.
 */
export function buildIndex(uploads: Upload[], version: number, now: number = Date.now(), options: BuildIndexOptions = {}): GraphIndex {
  // ---- 1. identity: the only merges are an uploader's own LinkedIn + Instagram keys ----
  const alias = new Map<string, PersonId>();
  const owners: Owner[] = [];
  for (const upload of uploads ?? []) {
    const u = upload?.data?.uploader;
    if (!u) continue;
    const slug = u.linkedin ? liSlugFromUrl(u.linkedin) : null;
    const handle = u.instagram ? igUsername(u.instagram) : null;
    const li = slug ? liKey(slug) : null;
    const ig = handle ? igKey(handle) : null;
    const stored = typeof upload.uploaderId === 'string' ? upload.uploaderId.trim().toLowerCase() : '';
    const id = li ?? ig ?? (/^(li|ig):\S+$/.test(stored) ? stored : null);
    if (!id) continue; // nothing to anchor this upload to
    owners.push({ upload, id, li, ig });
  }
  for (const o of owners) {
    if (o.li && o.ig && !alias.has(o.ig)) alias.set(o.ig, o.li); // li key is canonical
  }
  const resolve = (key: string): PersonId => alias.get(key) ?? key;
  for (const o of owners) {
    o.id = resolve(o.id);
    const stored = typeof o.upload.uploaderId === 'string' ? o.upload.uploaderId.trim().toLowerCase() : '';
    if (stored && stored !== o.id && !alias.has(stored)) alias.set(stored, o.id);
  }

  // ---- 2. people ----
  const people = new Map<PersonId, Person>();
  const ensure = (id: PersonId, key: string, name: string): Person => {
    let p = people.get(id);
    if (!p) {
      p = { id, keys: [], name: name || key.slice(3), isUploader: false, profileUrl: profileUrlFor(id), fields: [], seenBy: [] };
      people.set(id, p);
    }
    pushUnique(p.keys, key as IdentityKey);
    alias.set(key, id);
    return p;
  };

  const uploaderIds: PersonId[] = [];
  const hasSelfPositions = new Set<PersonId>();
  for (const o of owners) {
    const u = o.upload.data.uploader;
    const p = ensure(o.id, o.li ?? o.ig ?? o.id, (u.name ?? '').trim());
    if (o.li) ensure(o.id, o.li, '');
    if (o.ig) ensure(o.id, o.ig, '');
    p.isUploader = true;
    if ((u.name ?? '').trim()) p.name = u.name.trim();
    if (u.headline) p.headline = u.headline;
    if (u.location) p.location = u.location;
    pushUnique(uploaderIds, o.id);

    const positions = o.upload.data.linkedin?.positions ?? [];
    if (positions.length > 0) {
      hasSelfPositions.add(o.id);
      const current = positions
        .filter((pos) => !pos.end && pos.company)
        .sort((a, b) => (validDate(b.start) ?? 0) - (validDate(a.start) ?? 0))[0];
      p.company = current?.company;
      p.position = current?.title;
    }
  }

  // ---- 3. contacts and edges ----
  const edges = new Map<string, Edge>();
  /** `signals` describe the relationship from `a`'s side; they are stored from the edge source's side. */
  const liEdge = (a: PersonId, b: PersonId, since: string | undefined, by: PersonId, signals?: LiSignals) => {
    const [source, target] = a < b ? [a, b] : [b, a];
    const id = `li|${source}|${target}`;
    let e = edges.get(id);
    if (!e) {
      e = { id, layer: 'li', source, target, directed: false, mutual: true, strength: 0, attestedBy: [] };
      edges.set(id, e);
    }
    e.since = earlier(e.since, since);
    pushUnique(e.attestedBy, by);
    if (signals) {
      const merged = mergeSignals(e.signals, a === source ? signals : flipSignals(signals));
      if (merged) e.signals = merged;
    }
  };
  const igEdge = (from: PersonId, to: PersonId, since: string | undefined, by: PersonId) => {
    const id = `ig|${from}>${to}`;
    let e = edges.get(id);
    if (!e) {
      e = { id, layer: 'ig', source: from, target: to, directed: true, mutual: false, strength: 0, attestedBy: [] };
      edges.set(id, e);
    }
    e.since = earlier(e.since, since);
    pushUnique(e.attestedBy, by);
  };

  /** Date of the contact row that currently supplies a person's company/position. */
  const attrDate = new Map<PersonId, number>();
  for (const o of owners) {
    const data = o.upload.data;
    for (const row of data.linkedin?.connections ?? []) {
      const slug = row?.slug ? liSlugFromUrl(row.slug) : null;
      if (!slug) continue;
      const key = liKey(slug);
      const cid = resolve(key);
      if (cid === o.id) continue; // never a self-edge
      const name = `${row.firstName ?? ''} ${row.lastName ?? ''}`.trim();
      const c = ensure(cid, key, name);
      if (!c.isUploader && name && c.name === slug) c.name = name;
      pushUnique(c.seenBy, o.id);
      liEdge(o.id, cid, validDate(row.connectedOn) === null ? undefined : row.connectedOn, o.id, cleanSignals(row.signals));

      // Self-uploaded data wins; otherwise the row with the most recent connectedOn.
      if (!hasSelfPositions.has(cid) && (row.company || row.position)) {
        const rowDate = validDate(row.connectedOn) ?? 0;
        const prev = attrDate.get(cid);
        if (prev === undefined || rowDate > prev) {
          c.company = row.company || undefined;
          c.position = row.position || undefined;
          attrDate.set(cid, rowDate);
        }
      }
    }
    for (const ref of data.instagram?.followers ?? []) {
      const handle = ref?.username ? igUsername(ref.username) : null;
      if (!handle) continue;
      const key = igKey(handle);
      const fid = resolve(key);
      if (fid === o.id) continue;
      pushUnique(ensure(fid, key, handle).seenBy, o.id);
      igEdge(fid, o.id, validDate(ref.at) === null ? undefined : ref.at, o.id);
    }
    for (const ref of data.instagram?.following ?? []) {
      const handle = ref?.username ? igUsername(ref.username) : null;
      if (!handle) continue;
      const key = igKey(handle);
      const fid = resolve(key);
      if (fid === o.id) continue;
      pushUnique(ensure(fid, key, handle).seenBy, o.id);
      igEdge(o.id, fid, validDate(ref.at) === null ? undefined : ref.at, o.id);
    }
  }

  // Instagram interaction counts: only for accounts the uploader is joined to by a follow (either way).
  const igSignals = new Map<string, IgSignals>();
  for (const o of owners) {
    const raw = o.upload.data.instagram?.signals;
    if (!raw || typeof raw !== 'object') continue;
    for (const [username, value] of Object.entries(raw)) {
      const handle = igUsername(username);
      if (!handle) continue;
      const other = alias.get(igKey(handle));
      if (!other || other === o.id) continue;
      if (!edges.has(`ig|${o.id}>${other}`) && !edges.has(`ig|${other}>${o.id}`)) continue;
      const clean = cleanIgSignals(value);
      if (clean) igSignals.set(`${o.id}>${other}`, clean);
    }
  }

  for (const p of people.values()) {
    const title = p.position ?? p.headline;
    p.fields = inferFields(title, p.company);
    p.seniority = inferSeniority(title);
  }

  // ---- 4. hubs and memberships ----
  const memberMap = new Map<string, Membership>();
  const interestSources = new Map<PersonId, Map<HubId, InterestSource[]>>();
  const creatorNiches = new Map<PersonId, CampaignCategoryId[]>();
  const creatorNicheOf = (o: Owner): CampaignCategoryId[] => {
    const src = options.creatorNiches;
    if (!src?.size) return [];
    const stored = typeof o.upload.uploaderId === 'string' ? o.upload.uploaderId.trim().toLowerCase() : '';
    for (const key of [o.id, o.li, o.ig, stored]) {
      const list = key ? src.get(key) : undefined;
      if (list?.length) return [...new Set(list)].filter((id) => CAMPAIGN_CATEGORIES.some((c) => c.id === id));
    }
    return [];
  };
  const ownerIds = new Set(owners.map((o) => o.id));
  const followsCap = owners.length >= FOLLOWS_HUB_SHARE_MIN_UPLOADERS
    ? Math.min(FOLLOWS_HUB_MAX, Math.floor(owners.length * FOLLOWS_HUB_MAX_SHARE))
    : FOLLOWS_HUB_MAX;
  const labelVotes = new Map<HubId, Map<string, number>>();
  const kindOf = new Map<HubId, HubKind>();
  const join = (personId: PersonId, kind: HubKind, label: string | undefined, current: boolean, source: Membership['source']) => {
    if (!label) return;
    const hubId = hubSlug(kind, label);
    if (!hubId) return;
    kindOf.set(hubId, kind);
    const display = kind === 'field' ? label : label.trim();
    const votes = labelVotes.get(hubId) ?? new Map<string, number>();
    votes.set(display, (votes.get(display) ?? 0) + 1);
    labelVotes.set(hubId, votes);
    const key = `${personId}|${hubId}`;
    const existing = memberMap.get(key);
    if (existing) existing.current = existing.current || current;
    else memberMap.set(key, { personId, hubId, current, source });
  };

  for (const o of owners) {
    const data = o.upload.data;
    for (const pos of data.linkedin?.positions ?? []) join(o.id, 'company', pos.company, !pos.end, 'self');
    for (const edu of data.linkedin?.education ?? []) {
      const end = validDate(edu.end);
      const current = end === null || end > now;
      join(o.id, 'school', edu.school, current, 'self');
      join(o.id, 'degree', edu.fieldOfStudy, current, 'self');
    }
    const interests = (list: unknown, source: InterestSource) => {
      if (!Array.isArray(list)) return;
      for (const label of list) {
        if (typeof label !== 'string') continue;
        join(o.id, 'interest', label, true, 'self');
        const hubId = hubSlug('interest', label);
        if (!hubId) continue;
        const mine = interestSources.get(o.id) ?? new Map<HubId, InterestSource[]>();
        interestSources.set(o.id, mine);
        const sources = mine.get(hubId) ?? [];
        pushUnique(sources, source);
        mine.set(hubId, sources);
      }
    };
    interests(data.linkedin?.skills, 'skill');
    interests(data.niches, 'niche');
    interests(data.instagram?.topics, 'topic');
    const detected = creatorNicheOf(o);
    if (detected.length) {
      creatorNiches.set(o.id, detected);
      interests(detected.map((id) => CAMPAIGN_CATEGORIES.find((c) => c.id === id)!.label), 'niche');
    }
    // Accounts this uploader follows, except other uploaders (those are people, not shared tastes).
    for (const ref of data.instagram?.following ?? []) {
      const handle = ref?.username ? igUsername(ref.username) : null;
      if (!handle || ownerIds.has(resolve(igKey(handle)))) continue;
      join(o.id, 'follows', `@${handle}`, true, 'self');
    }
  }
  // School inferred from a contact's company ("University of Waterloo" as their employer): see schools.ts.
  const schools = knownSchools(owners.flatMap((o) => (o.upload.data.linkedin?.education ?? []).map((e) => e.school ?? '')));
  const selfSchooled = new Set(owners.filter((o) => (o.upload.data.linkedin?.education ?? []).length > 0).map((o) => o.id));
  for (const p of people.values()) {
    if (hasSelfPositions.has(p.id) || selfSchooled.has(p.id)) continue;
    const school = schoolFromCompany(p.company, schools);
    if (!school) continue;
    join(p.id, 'school', school, true, 'inferred');
    p.schoolInferred = school;
  }
  for (const p of people.values()) {
    if (!hasSelfPositions.has(p.id)) join(p.id, 'company', p.company, true, 'contact_row');
    for (const f of p.fields) join(p.id, 'field', FIELD_LABELS[f], true, 'inferred');
  }

  const byHub = new Map<HubId, Membership[]>();
  for (const m of memberMap.values()) {
    const list = byHub.get(m.hubId);
    if (list) list.push(m);
    else byHub.set(m.hubId, [m]);
  }
  const hubs = new Map<HubId, Hub>();
  const memberships: Membership[] = [];
  const personHubs = new Map<PersonId, HubLink[]>();
  const hubMembers = new Map<HubId, HubMember[]>();
  const soloCompanies: GraphIndex['soloCompanies'] = new Map();
  for (const [hubId, list] of byHub) {
    let label = hubId;
    let best = 0;
    for (const [candidate, count] of labelVotes.get(hubId) ?? []) {
      if (count > best) {
        best = count;
        label = candidate;
      }
    }
    if (list.length < 2) { // a hub of one connects nobody; company search still needs to find it
      if (kindOf.get(hubId) === 'company') soloCompanies.set(hubId, { label, personId: list[0].personId, current: list[0].current });
      continue;
    }
    if (kindOf.get(hubId) === 'follows' && list.length > followsCap) continue; // everyone follows it: not a shared taste
    const hub: Hub = { id: hubId, kind: kindOf.get(hubId) as HubKind, label, size: list.length };
    hubs.set(hubId, hub);
    hubMembers.set(hubId, list.map((m) => ({ personId: m.personId, current: m.current })));
    for (const m of list) {
      memberships.push(m);
      const links = personHubs.get(m.personId);
      if (links) links.push({ hub, current: m.current });
      else personHubs.set(m.personId, [{ hub, current: m.current }]);
    }
  }

  // ---- 5. strengths ----
  const sharesHub = (a: PersonId, b: PersonId, kind: HubKind, currentOnly: boolean): boolean => {
    const mine = personHubs.get(a);
    const theirs = personHubs.get(b);
    if (!mine || !theirs) return false;
    return mine.some(
      (x) =>
        x.hub.kind === kind &&
        (!currentOnly || x.current) &&
        theirs.some((y) => y.hub === x.hub && (!currentOnly || y.current)),
    );
  };
  for (const e of edges.values()) {
    const sinceMs = validDate(e.since);
    if (e.layer === 'li') {
      const context: LiContext = {
        years: sinceMs === null ? null : Math.max(0, (now - sinceMs) / YEAR_MS),
        bothAttest: e.attestedBy.includes(e.source) && e.attestedBy.includes(e.target),
        sameCompany: sharesHub(e.source, e.target, 'company', true),
        sameSchool: sharesHub(e.source, e.target, 'school', false),
        igMutual: edges.has(`ig|${e.source}>${e.target}`) && edges.has(`ig|${e.target}>${e.source}`),
        signals: e.signals,
      };
      e.strength = liStrength(context, now);
      e.confidence = liConfidence(context);
      e.tie = liTie(context, e.strength, now);
    } else {
      e.mutual = edges.has(`ig|${e.target}>${e.source}`);
      // Stored strength is for travelling follower -> followee. The reverse direction
      // (followee reaching a follower) is stronger: see igReverseStrength in traverse.ts.
      // DMs, comments and likes between the two count for the pair, so for both follow directions.
      const pair = igPair(igSignals.get(`${e.source}>${e.target}`), igSignals.get(`${e.target}>${e.source}`));
      const years = sinceMs === null ? null : Math.max(0, (now - sinceMs) / YEAR_MS);
      e.strength = igStrength(e.mutual, years, pair, now);
      e.confidence = igConfidence(e.mutual, pair);
      e.tie = tieFromStrength(e.strength);
    }
  }

  // ---- 6. adjacency ----
  const liAdj = new Map<PersonId, Adj[]>();
  const igOut = new Map<PersonId, Adj[]>();
  const igIn = new Map<PersonId, Adj[]>();
  const link = (map: Map<PersonId, Adj[]>, from: PersonId, to: PersonId, edge: Edge) => {
    const list = map.get(from);
    if (list) list.push({ to, edge });
    else map.set(from, [{ to, edge }]);
  };
  for (const e of edges.values()) {
    if (e.layer === 'li') {
      link(liAdj, e.source, e.target, e);
      link(liAdj, e.target, e.source, e);
    } else {
      link(igOut, e.source, e.target, e);
      link(igIn, e.target, e.source, e);
    }
  }

  return {
    version, builtAt: now, people, alias, hubs, edges, memberships,
    liAdj, igOut, igIn, personHubs, hubMembers, uploaderIds, soloCompanies, igSignals, interestSources, creatorNiches,
    cache: { hops: new Map(), searches: new Map(), profiles: new Map() },
  };
}
