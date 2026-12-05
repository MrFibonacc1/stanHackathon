// A compact, JSON-safe summary of the viewer's web for AI prompts. Names, titles and companies only:
// no ids, profile URLs, usernames-as-keys or interaction counts.
import type { PersonId } from '../types';
import type { GraphIndex } from './types';
import { FIELD_LABELS } from '../taxonomy';
import { analyzeGaps } from './gaps';
import { getOutreach } from './outreach';
import { viewerProfile } from './profile';

export function buildCoachContext(index: GraphIndex, viewerId: PersonId): Record<string, unknown> {
  const profile = viewerProfile(index, viewerId);
  if (!profile) return { known: false };
  const gaps = analyzeGaps(index, viewerId);
  const ties = { strong: 0, moderate: 0, weak: 0, dormant: 0 };
  for (const c of profile.contacts) ties[c.tie]++;
  const v = profile.viewer;
  const drop = <T extends Record<string, unknown>>(o: T): T => {
    for (const k of Object.keys(o)) if (o[k] === undefined || o[k] === null) delete o[k];
    return o;
  };

  const introducers = profile.contacts
    .filter((c) => c.reach > 0 && c.tie !== 'dormant')
    .sort((a, b) => b.reach * b.strength - a.reach * a.strength || (a.person.id < b.person.id ? -1 : 1))
    .slice(0, 5)
    .map((c) => drop({
      name: c.person.name, company: c.person.company, tie: c.tie,
      opensPeople: c.reach, onlyThroughThem: c.exclusiveReach,
      opensFields: [...c.behindFields.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([f]) => FIELD_LABELS[f]),
    }));

  return {
    known: true,
    viewer: drop({
      name: v.name, headline: v.headline, position: v.position, company: v.company,
      fields: v.fields.map((f) => FIELD_LABELS[f]),
    }),
    counts: {
      direct: profile.contacts.length, oneIntroAway: profile.second.size,
      membersInWeb: index.uploaderIds.length,
    },
    ties,
    roles: { bridges: gaps.totals.bridges, anchors: gaps.totals.anchors, explorers: gaps.totals.explorers, dormant: gaps.totals.dormant },
    confidence: gaps.confidence,
    scores: { bridging: gaps.bridgingScore, bonding: gaps.bondingScore },
    topFields: [...gaps.fields].sort((a, b) => b.direct - a.direct).filter((f) => f.direct > 0).slice(0, 5)
      .map((f) => ({ field: f.label, direct: f.direct, oneIntroAway: f.secondDegree, status: f.status })),
    gaps: gaps.fields.filter((f) => f.status !== 'strong').sort((a, b) => a.direct - b.direct || b.secondDegree - a.secondDegree).slice(0, 6)
      .map((f) => ({ field: f.label, direct: f.direct, oneIntroAway: f.secondDegree, status: f.status })),
    outreach: getOutreach(index, viewerId, 8).map((t) => drop({
      name: t.person.name, position: t.person.position, company: t.person.company,
      how: t.hop === 1 ? 'direct contact' : 'through an introduction', introducer: t.via?.name,
      tie: t.tie, role: t.role, reasons: t.reasons,
    })),
    introducers,
    insights: gaps.insights.map((i) => ({ kind: i.kind, title: i.title })),
  };
}
