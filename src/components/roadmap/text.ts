import type { Roadmap } from '@/lib/api-client';

export const distanceHeadline = (hops: number | null, explanation = '') =>
  hops === null
    ? 'Not in your web yet'
    : hops <= 0
      ? 'That is you'
      : hops === 1
        // One step can be only a shared school, company or field, with no real connection.
        ? /aren't connected|not connected|same (school|company|field)|share an? /i.test(explanation) ? 'One step, not connected yet' : 'A direct friend'
        : `${hops} steps away`;

/** Plain-text version of a roadmap for the clipboard. Video titles by id when known. */
export function roadmapToText(r: Roadmap, videoTitle: (id: string) => string | undefined = () => undefined): string {
  const lines: string[] = [];
  lines.push(`Roadmap to ${r.target.label}`);
  lines.push(`Distance today: ${distanceHeadline(r.distance.hops, r.distance.explanation)}. ${r.distance.explanation}`);
  if (r.summary) lines.push('', r.summary);
  if (r.ladder.length) {
    lines.push('', 'Ladder (closest to you first):');
    r.ladder.forEach((l, i) => lines.push(`${i + 1}. ${l.person.name}${l.person.position ? `, ${l.person.position}` : ''}: ${l.why}`));
  }
  for (const s of r.stages) {
    lines.push('', `${s.title} (${s.weeks}): ${s.goal}`);
    for (const st of s.steps) {
      lines.push(`- Week ${st.week}: ${st.title}. ${st.detail}`);
      const vids = (st.videoIds ?? []).map((id) => videoTitle(id) ?? id);
      if (vids.length) lines.push(`  Inspiration: ${vids.join('; ')}`);
    }
  }
  if (r.contentIdeas.length) {
    lines.push('', 'Content ideas:');
    r.contentIdeas.forEach((c) => lines.push(`- ${c.title}: ${c.why}`));
  }
  return lines.join('\n');
}
