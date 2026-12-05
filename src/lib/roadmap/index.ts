// Reach roadmap: a factual skeleton from the web (skeleton.ts), optionally reworded by Claude (wording.ts).
import type { Roadmap, ViralNiche, ViralVideo } from '../api-client';
import type { GraphIndex } from '../graph/types';
import type { PersonId } from '../types';
import { buildRoadmapSkeleton, type NicheVideos, type RoadmapInput } from './skeleton';
import { wordRoadmap, type TextGenerator } from './wording';

export {
  buildRoadmapSkeleton, parseRoadmapInput, RoadmapError, stageWeeks, roadmapPeople, roadmapVideos,
  HORIZONS, DEFAULT_HORIZON, ROADMAP_LIMITS, type NicheVideos, type RoadmapInput, type Horizon,
} from './skeleton';
export { applyRoadmapWording, buildRoadmapPrompt, wordRoadmap, ROADMAP_SYSTEM, type TextGenerator } from './wording';

/** Viral tracker niches (with their top videos) in the shape the skeleton reads. */
export function toNicheVideos(niches: (ViralNiche & { top: ViralVideo[] })[]): NicheVideos[] {
  return niches.map((n) => ({
    name: n.name, label: n.label, ...(n.field ? { field: n.field } : {}),
    videos: n.top.map((v) => ({ id: v.id, title: v.title, sample: v.sample })),
  }));
}

export async function buildRoadmap(
  index: GraphIndex, viewerId: PersonId, input: RoadmapInput, niches: NicheVideos[],
  ai: { enabled: boolean; generate: TextGenerator },
): Promise<Roadmap> {
  const skeleton = buildRoadmapSkeleton(index, viewerId, input, niches);
  return wordRoadmap(skeleton, { ...ai, goal: input.goal });
}
