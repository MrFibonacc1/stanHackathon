// Gap analysis: how much of the viewer's web bonds (close, same group) versus bridges (crosses into
// other groups), per-field coverage, and insights that name the real people who can close each gap.
import type { GapAnalysis } from '../api-client';
import type { FieldId, PersonId } from '../types';
import type { GraphIndex } from './types';
import { FIELD_IDS, FIELD_LABELS } from '../taxonomy';
import { fieldStatus, viewerProfile } from './profile';
import type { DirectContact, ViewerProfile } from './profile';

type Insight = GapAnalysis['insights'][number];

const EMPTY: GapAnalysis = {
  bridgingScore: 0, bondingScore: 0,
  totals: { direct: 0, bridges: 0, anchors: 0, explorers: 0, dormant: 0 },
  confidence: { high: 0, medium: 0, low: 0 },
  fields: [], insights: [],
};

function emptyAnalysis(): GapAnalysis {
  return {
    ...EMPTY, totals: { ...EMPTY.totals }, confidence: { ...EMPTY.confidence },
    fields: FIELD_IDS.map((field) => ({ field, label: FIELD_LABELS[field], direct: 0, secondDegree: 0, share: 0, status: 'missing' as const })),
    insights: [],
  };
}

function names(list: DirectContact[]): string {
  const n = list.map((c) => c.person.name);
  if (n.length <= 1) return n[0] ?? '';
  return `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
}
const ids = (list: DirectContact[]): PersonId[] => list.map((c) => c.person.id);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Direct contacts who lead to the most 2nd-degree people in a field, weighted by how solid the tie is. */
export function doorOpeners(profile: ViewerProfile, field: FieldId, limit = 3): DirectContact[] {
  return profile.contacts
    .filter((c) => (c.behindFields.get(field) ?? 0) > 0 && c.tie !== 'dormant')
    .sort((a, b) =>
      (b.behindFields.get(field) ?? 0) * b.strength - (a.behindFields.get(field) ?? 0) * a.strength ||
      (a.person.id < b.person.id ? -1 : 1))
    .slice(0, limit);
}

/** 0..1: how evenly the viewer's contacts spread across fields (normalised entropy). */
function fieldDiversity(profile: ViewerProfile): number {
  let total = 0;
  for (const n of profile.fieldDirect.values()) total += n;
  if (total === 0) return 0;
  let h = 0;
  for (const n of profile.fieldDirect.values()) {
    if (n > 0) h -= (n / total) * Math.log(n / total);
  }
  return h / Math.log(FIELD_IDS.length);
}

/**
 * bridgingScore = 100 * (0.45 * field diversity + 0.35 * share of reach outside the viewer's home fields
 *                        + 0.20 * bridge density), where reach = direct contacts + 0.4 * 2nd degree.
 * bondingScore  = 100 * (0.5 * tie depth (strong = 1, moderate = 0.5) + 0.3 * share inside the viewer's
 *                        own group + 0.2 * share of ties backed by real evidence).
 */
export function analyzeGaps(index: GraphIndex, viewerId: PersonId): GapAnalysis {
  const profile = viewerProfile(index, viewerId);
  if (!profile) return emptyAnalysis();
  const contacts = profile.contacts;
  const direct = contacts.length;

  const totals = { direct, bridges: 0, anchors: 0, explorers: 0, dormant: 0 };
  const confidence = { high: 0, medium: 0, low: 0 };
  let depth = 0;
  let inGroup = 0;
  for (const c of contacts) {
    if (c.role === 'bridge') totals.bridges++;
    else if (c.role === 'anchor') totals.anchors++;
    else if (c.role === 'explorer') totals.explorers++;
    else totals.dormant++;
    confidence[c.confidence]++;
    depth += c.tie === 'strong' ? 1 : c.tie === 'moderate' ? 0.5 : 0;
    if (c.inGroup) inGroup++;
  }

  const fields: GapAnalysis['fields'] = FIELD_IDS.map((field) => {
    const d = profile.fieldDirect.get(field) ?? 0;
    return {
      field, label: FIELD_LABELS[field], direct: d, secondDegree: profile.fieldSecond.get(field) ?? 0,
      share: profile.fielded > 0 ? Math.round((d / profile.fielded) * 1000) / 1000 : 0,
      status: fieldStatus(profile, field),
    };
  });
  if (direct === 0) {
    return {
      bridgingScore: 0, bondingScore: 0, totals, confidence, fields,
      insights: [{ kind: 'action', title: 'Add your connections', body: 'There are no direct contacts in your web yet. Upload your LinkedIn or Instagram export to see where you are strong and who can open doors.' }],
    };
  }

  // Share of fielded reach that sits outside the viewer's home fields.
  const home = new Set(profile.homeFields);
  let reach = 0;
  let cross = 0;
  for (const c of contacts) {
    if (c.person.fields.length === 0) continue;
    reach += 1;
    if (!c.person.fields.some((f) => home.has(f))) cross += 1;
  }
  for (const sd of profile.second.values()) {
    if (sd.person.fields.length === 0) continue;
    reach += 0.4;
    if (!sd.person.fields.some((f) => home.has(f))) cross += 0.4;
  }
  const crossShare = reach > 0 ? cross / reach : 0;
  const bridgeDensity = Math.min(1, totals.bridges / Math.max(1, direct * 0.15));
  const bridgingScore = Math.round(100 * (0.45 * fieldDiversity(profile) + 0.35 * crossShare + 0.2 * bridgeDensity));
  const evidence = (confidence.high + confidence.medium) / direct;
  const bondingScore = Math.round(100 * (0.5 * (depth / direct) + 0.3 * (inGroup / direct) + 0.2 * evidence));

  // ---------- insights ----------
  const insights: Insight[] = [];
  const byField = [...fields].sort((a, b) => b.direct - a.direct);
  const top = byField[0];
  const inField = (f: FieldId) => contacts.filter((c) => c.person.fields.includes(f));

  // What is strong.
  if (top && top.direct > 0) {
    const closest = inField(top.field).slice(0, 3);
    insights.push({
      kind: 'strength', title: top.status === 'strong' ? `Strong in ${top.label}` : `Your biggest field: ${top.label}`,
      body: `${plural(top.direct, 'direct contact')} in ${top.label} (${Math.round(top.share * 100)}% of the contacts whose field we know)${top.secondDegree > 0 ? `, plus ${top.secondDegree} one introduction away` : ''}. Closest: ${names(closest)}.`,
      personIds: ids(closest),
    });
  }
  const anchors = contacts.filter((c) => c.role === 'anchor').slice(0, 3);
  if (anchors.length > 0) {
    insights.push({
      kind: 'strength', title: `${plural(totals.anchors, 'anchor')} you can lean on`,
      body: `Your closest ties are ${names(anchors)}. These are the people most likely to say yes when you ask for an introduction.`,
      personIds: ids(anchors),
    });
  }

  // Where the gaps are.
  const missing = fields.filter((f) => f.status === 'missing');
  const thin = fields.filter((f) => f.status === 'thin');
  const topShare = top ? top.share : 0;
  if (topShare >= 0.6 && profile.fielded >= 5) {
    insights.push({
      kind: 'gap', title: `Your web leans heavily on ${top.label}`,
      body: `${Math.round(topShare * 100)}% of your contacts work in ${top.label}. The same circle tends to hear the same news; new opportunities usually arrive through people outside it.`,
    });
  }
  if (missing.length > 0 || thin.length > 0) {
    const parts: string[] = [];
    if (missing.length > 0) parts.push(`no direct contacts in ${missing.slice(0, 4).map((f) => f.label).join(', ')}${missing.length > 4 ? ` and ${missing.length - 4} more` : ''}`);
    if (thin.length > 0) parts.push(`comparatively few in ${thin.slice(0, 4).map((f) => `${f.label} (${f.direct})`).join(', ')}`);
    const few = thin.flatMap((f) => inField(f.field)).filter((c, i, all) => all.indexOf(c) === i).slice(0, 4);
    insights.push({
      kind: 'gap', title: missing.length > 0 ? `${plural(missing.length, 'field')} with no direct contact` : 'Thin coverage in some fields',
      body: `You have ${parts.join(' and ')}.${few.length > 0 ? ` Your way in today: ${names(few)}.` : ''}`,
      personIds: few.length > 0 ? ids(few) : undefined,
    });
  }
  if (confidence.low / direct >= 0.7) {
    insights.push({
      kind: 'gap', title: 'Most tie strengths are estimates',
      body: `${confidence.low} of your ${direct} ties rest on a connection date alone. Adding your LinkedIn messages, endorsements and recommendations files (only counts leave your device) makes the warmest paths far more accurate.`,
    });
  }

  // Concrete actions, naming the people.
  const gapTarget = [...missing, ...thin]
    .filter((f) => f.secondDegree > 0)
    .sort((a, b) => b.secondDegree - a.secondDegree)[0];
  if (gapTarget) {
    const openers = doorOpeners(profile, gapTarget.field);
    if (openers.length > 0) {
      const detail = openers.map((c) => `${c.person.name} (${c.behindFields.get(gapTarget.field)})`).join(', ');
      insights.push({
        kind: 'action', title: `Ask ${names(openers.slice(0, 2))} for a way into ${gapTarget.label}`,
        body: `${plural(gapTarget.secondDegree, 'person', 'people')} in ${gapTarget.label} ${gapTarget.secondDegree === 1 ? 'is' : 'are'} one introduction away. People they know there: ${detail}.`,
        personIds: ids(openers),
      });
    }
  }
  const weakBridges = contacts
    .filter((c) => c.role === 'bridge' && c.tie !== 'strong')
    .sort((a, b) => b.bridgeScore - a.bridgeScore || (a.person.id < b.person.id ? -1 : 1))
    .slice(0, 3);
  if (weakBridges.length > 0) {
    insights.push({
      kind: 'action', title: `Warm up your bridges: ${names(weakBridges)}`,
      body: 'These contacts open people or fields nobody else in your web does, but the ties are light. A short message now keeps the door open.',
      personIds: ids(weakBridges),
    });
  }
  const sleepers = contacts
    .filter((c) => c.tie === 'dormant')
    .sort((a, b) => b.bridgeScore - a.bridgeScore || b.strength - a.strength || (a.person.id < b.person.id ? -1 : 1))
    .slice(0, 3);
  if (sleepers.length > 0) {
    insights.push({
      kind: 'action', title: `Wake up ${plural(totals.dormant, 'dormant tie')}`,
      body: `Old connections with no sign of recent contact. Start with ${names(sleepers)}.`,
      personIds: ids(sleepers),
    });
  }
  // Only this product can offer this one: each friend who adds their web turns their contacts into warm intros.
  const invite = contacts.filter((c) => !c.person.isUploader && c.tie !== 'dormant' && c.person.id.startsWith('li:')).slice(0, 3);
  if (invite.length > 0) {
    insights.push({
      kind: 'action', title: 'Invite your closest contacts to add their web',
      body: `Each friend who joins turns their contacts into people one introduction away from you. Start with ${names(invite)}.`,
      personIds: ids(invite),
    });
  }

  // Keep 4-6 with a mix: at most 2 strengths, 2 gaps, then actions.
  const pick = (kind: Insight['kind'], n: number) => insights.filter((i) => i.kind === kind).slice(0, n);
  const strengths = pick('strength', 2);
  const gaps = pick('gap', 2);
  const actions = pick('action', 6 - strengths.length - gaps.length);
  let chosen = [...strengths, ...gaps, ...actions];
  if (chosen.length < 4) {
    const rest = insights.filter((i) => !chosen.includes(i));
    chosen = [...chosen, ...rest].slice(0, 6);
  }
  if (chosen.length < 4) {
    chosen.push({
      kind: 'gap', title: `${plural(direct, 'direct contact')} so far`,
      body: 'A small web limits who you can reach through an introduction. Add another export, or connect your other account, to widen it.',
    });
  }
  return { bridgingScore, bondingScore, totals, confidence, fields, insights: chosen.slice(0, 6) };
}
