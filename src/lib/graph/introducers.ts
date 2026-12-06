// "Who should make the intro?" Ranks the viewer's own contacts by how well they can reach a target.
import { schoolGuessed } from './schools';
import type { IntroducerRank, PersonId } from '../types';
import type { GraphIndex, Step } from './types';
import { FIELD_LABELS } from '../taxonomy';
import { buildPathResult, layeredSearch, traceSteps, warmestLayer } from './path';
import { resolveId, socialSteps } from './traverse';

function year(since: string | undefined): string | null {
  if (!since) return null;
  const t = Date.parse(since);
  return Number.isNaN(t) ? null : String(new Date(t).getUTCFullYear());
}

/** Why the viewer can ask this person. */
function viewerReason(step: Step): string {
  switch (step.via) {
    case 'li': {
      const y = year(step.since);
      return y ? `connected to you since ${y}` : 'connected to you on LinkedIn';
    }
    case 'ig_mutual': return 'you follow each other on Instagram';
    case 'ig_followed_by': return 'follows you on Instagram';
    default: return 'you follow them on Instagram';
  }
}

/** Why this person can reach the target. `steps` runs introducer -> ... -> target. */
function targetReason(index: GraphIndex, steps: Step[], targetName: string): string {
  if (steps.length > 1) {
    const via = index.people.get(steps[0].to)?.name ?? steps[0].to;
    // "knows" only when every link on the way is a real two-sided tie; a shared employer or a one-way follow is not.
    const known = steps.every((s) => s.via === 'li' || s.via === 'ig_mutual');
    return known ? `knows ${targetName} through ${via}` : `is linked to ${targetName} through ${via}`;
  }
  const step = steps[0];
  switch (step.via) {
    case 'li': {
      const y = year(step.since);
      return y ? `connected to ${targetName} since ${y}` : `connected to ${targetName} on LinkedIn`;
    }
    case 'ig_mutual': return `follows ${targetName} and is followed back`;
    case 'ig_follows': return `follows ${targetName} on Instagram`;
    case 'ig_followed_by': return `${targetName} follows them on Instagram`;
    case 'attr': {
      const hub = step.hub;
      if (hub?.kind === 'school') {
        return schoolGuessed(index.people, hub.label, step.from, step.to) ? `has ties to ${hub.label} like ${targetName}` : `went to ${hub.label} like ${targetName}`;
      }
      if (hub?.kind === 'company') {
        return step.bothCurrent === false ? `worked at ${hub.label} like ${targetName}` : `works with ${targetName} at ${hub.label}`;
      }
      return `shares ${hub?.label ?? 'a background'} with ${targetName}`;
    }
  }
}

/**
 * Candidates are the viewer's first-degree social contacts that can reach the target within two hops
 * (through LinkedIn, Instagram, a shared company or a shared school; never through the viewer).
 * score = s(viewer, c) * pathScore(c -> target) * (1 + 0.25 * sharedFields) * (uploader ? 1.1 : 1)
 */
export function rankIntroducers(index: GraphIndex, viewerRaw: PersonId, targetRaw: PersonId, limit = 5): IntroducerRank[] {
  const viewerId = resolveId(index, viewerRaw);
  const targetId = resolveId(index, targetRaw);
  if (!viewerId || !targetId || viewerId === targetId) return [];
  const target = index.people.get(targetId);
  if (!target) return [];

  // Strongest social step from the viewer to each direct contact.
  const firstSteps = new Map<PersonId, Step>();
  for (const s of socialSteps(index, 'social', viewerId)) {
    const prev = firstSteps.get(s.to);
    if (!prev || s.strength > prev.strength) firstSteps.set(s.to, s);
  }
  firstSteps.delete(targetId);
  if (firstSteps.size === 0) return [];

  const toTarget = layeredSearch(index, targetId, 'intro', { maxHops: 2, reverse: true, blocked: new Set([viewerId]) });

  const ranked: IntroducerRank[] = [];
  for (const [candidateId, first] of firstSteps) {
    const layer = warmestLayer(toTarget, candidateId);
    if (layer < 1) continue;
    const onward = traceSteps(toTarget, candidateId, layer);
    if (onward.length === 0) continue;
    const candidate = index.people.get(candidateId);
    if (!candidate) continue;

    const path = buildPathResult(index, viewerId, 'all', [first, ...onward]);
    const onwardScore = onward.reduce((acc, s) => acc * s.strength, 1);
    const shared = candidate.fields.filter((f) => target.fields.includes(f));
    const score = first.strength * onwardScore * (1 + 0.25 * shared.length) * (candidate.isUploader ? 1.1 : 1);

    const reasons = [viewerReason(first), targetReason(index, onward, target.name)];
    if (shared.length > 0) reasons.push(`both in ${shared.map((f) => FIELD_LABELS[f]).join(' and ')}`);

    ranked.push({ introducer: path.people[1], score, reasons, path });
  }
  ranked.sort((a, b) => b.score - a.score || a.introducer.name.localeCompare(b.introducer.name) || (a.introducer.id < b.introducer.id ? -1 : 1));
  return ranked.slice(0, Math.max(0, Math.floor(Number(limit) || 5)));
}
