// Optional AI rewording of a roadmap skeleton. Claude only rewrites text; structure, weeks, kinds and
// every person / video come from the skeleton. Ids the model invents are dropped; any failure keeps the template.
import type { PersonLite, Roadmap } from '../api-client';
import { FIELD_LABELS } from '../taxonomy';
import { roadmapPeople, roadmapVideos } from './skeleton';

export type TextGenerator = (opts: { system: string; prompt: string; maxTokens?: number }) => Promise<string | null>;

const MAX_TITLE = 90;
const MAX_DETAIL = 420;
const MAX_SUMMARY = 500;
const MAX_IDEAS = 5;

export const ROADMAP_SYSTEM = [
  'You rewrite a networking roadmap so it reads warmly and concretely. You receive FACTS as JSON.',
  'Rules: use only the facts. Never invent people, shared history, events, numbers or claims that someone knows someone.',
  'Only mention people listed in FACTS.people, by name, and refer to them by id in "people" arrays.',
  'Only use video ids listed in FACTS.videos. The user does every outreach themselves; never say Stan Campaigns will contact anyone.',
  'Keep each step id, its week and kind unchanged; rewrite only title (max 12 words, imperative) and detail (1-2 sentences).',
  'Reply with strict JSON only, no prose, no code fences:',
  '{"summary": string, "steps": [{"id": string, "title": string, "detail": string, "people"?: string[], "videoIds"?: string[]}],',
  ' "contentIdeas": [{"title": string, "why": string, "videoIds"?: string[]}]}',
].join('\n');

export function buildRoadmapPrompt(r: Roadmap, goal?: string): string {
  const people = [...roadmapPeople(r).values()].map((p) => ({ id: p.id, name: p.name, position: p.position, company: p.company }));
  const facts = {
    goal: goal ?? null,
    target: { label: r.target.label, id: r.target.person?.id ?? null, inWeb: r.target.inWeb, company: r.target.company ?? null, fields: r.target.fields.map((f) => FIELD_LABELS[f]) },
    distance: r.distance,
    ladder: r.ladder.map((l) => ({ id: l.person.id, name: l.person.name, why: l.why, hop: l.hop })),
    stages: r.stages.map((s) => ({
      title: s.title, weeks: s.weeks, goal: s.goal,
      steps: s.steps.map((st) => ({ id: st.id, week: st.week, kind: st.kind, title: st.title, detail: st.detail, people: st.people?.map((p) => p.id), videoIds: st.videoIds })),
    })),
    contentIdeas: r.contentIdeas,
    people,
    videos: [...roadmapVideos(r)],
    draftSummary: r.summary,
  };
  return `FACTS:\n${JSON.stringify(facts)}\n\nRewrite the summary, every step's title and detail, and the content ideas. JSON only.`;
}

function extractJson(raw: string): unknown {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = (fenced ? fenced[1] : raw).trim();
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(body.slice(start, end + 1)); } catch { return null; }
}

const text = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null;
  const s = v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return s && s.length <= max ? s : null;
};
const ids = (v: unknown): string[] | null => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : null);

/**
 * Applies the model's JSON to the skeleton. Returns null when nothing usable came back.
 * Person and video ids not in the skeleton are dropped; a step whose people all get dropped keeps the template's.
 */
export function applyRoadmapWording(skeleton: Roadmap, raw: string | null | undefined): Roadmap | null {
  if (!raw) return null;
  const data = extractJson(raw);
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const d = data as Record<string, unknown>;
  const people = roadmapPeople(skeleton);
  const videos = roadmapVideos(skeleton);
  let changed = false;

  const out: Roadmap = structuredClone(skeleton);
  const summary = text(d.summary, MAX_SUMMARY);
  if (summary) { out.summary = summary; changed = true; }

  const byId = new Map<string, Record<string, unknown>>();
  if (Array.isArray(d.steps)) {
    for (const s of d.steps) if (s && typeof s === 'object' && typeof (s as { id?: unknown }).id === 'string') byId.set((s as { id: string }).id, s as Record<string, unknown>);
  }
  for (const stage of out.stages) {
    for (const step of stage.steps) {
      const ai = byId.get(step.id);
      if (!ai) continue;
      const title = text(ai.title, MAX_TITLE);
      const detail = text(ai.detail, MAX_DETAIL);
      if (title && detail) {
        step.title = title;
        step.detail = detail;
        changed = true;
      }
      const ps = ids(ai.people);
      if (ps) {
        const kept = [...new Set(ps)].map((id) => people.get(id)).filter((p): p is PersonLite => !!p);
        if (kept.length) step.people = kept;
      }
      const vs = ids(ai.videoIds);
      if (vs) {
        const kept = [...new Set(vs)].filter((id) => videos.has(id));
        if (kept.length) step.videoIds = kept;
        else if (!step.videoIds?.length) delete step.videoIds;
      }
    }
  }

  if (Array.isArray(d.contentIdeas)) {
    const ideas: Roadmap['contentIdeas'] = [];
    for (const c of d.contentIdeas.slice(0, MAX_IDEAS)) {
      if (!c || typeof c !== 'object') continue;
      const cc = c as Record<string, unknown>;
      const title = text(cc.title, MAX_TITLE);
      const why = text(cc.why, MAX_DETAIL);
      if (!title || !why) continue;
      const vs = (ids(cc.videoIds) ?? []).filter((id) => videos.has(id));
      ideas.push({ title, why, ...(vs.length ? { videoIds: [...new Set(vs)] } : {}) });
    }
    if (ideas.length) { out.contentIdeas = ideas; changed = true; }
  }

  if (!changed) return null;
  out.source = 'ai';
  return out;
}

/** AI wording when enabled and valid, else the template skeleton unchanged. Never throws. */
export async function wordRoadmap(
  skeleton: Roadmap, opts: { enabled: boolean; generate: TextGenerator; goal?: string },
): Promise<Roadmap> {
  if (!opts.enabled) return skeleton;
  try {
    const raw = await opts.generate({ system: ROADMAP_SYSTEM, prompt: buildRoadmapPrompt(skeleton, opts.goal), maxTokens: 1800 });
    return applyRoadmapWording(skeleton, raw) ?? skeleton;
  } catch {
    return skeleton;
  }
}
