// Reach roadmap (docs/plan/lenses-and-roadmap.md section 2): skeleton facts, horizons, outside targets, AI validation.
import { describe, expect, it, vi } from 'vitest';
import { lensFixture } from '../../graph/__tests__/lens-fixture';
import { hopMap } from '../../graph/traverse';
import type { Roadmap } from '../../api-client';
import {
  RoadmapError, applyRoadmapWording, buildRoadmap, buildRoadmapSkeleton, parseRoadmapInput, roadmapPeople, stageWeeks,
  type NicheVideos,
} from '../index';

const index = lensFixture();
const NICHES: NicheVideos[] = [
  { name: 'finance', label: 'Finance', field: 'finance', videos: [{ id: 'yt:f1' }, { id: 'yt:f2' }] },
  { name: 'tech', label: 'Tech', field: 'software', videos: [{ id: 'yt:t1' }] },
  { name: 'comedy', label: 'Comedy', field: 'creator_media', videos: [{ id: 'yt:c1' }] },
];
const allSteps = (r: Roadmap) => r.stages.flatMap((s) => s.steps);

describe('roadmap input', () => {
  it('requires a target or a description, caps lengths, accepts only 4/8/12 weeks', () => {
    expect(() => parseRoadmapInput({})).toThrow(RoadmapError);
    expect(() => parseRoadmapInput({ targetText: '   ' })).toThrow(/Pick someone/);
    expect(() => parseRoadmapInput({ targetText: 'x'.repeat(201) })).toThrow(/200/);
    expect(() => parseRoadmapInput({ target: 'li:t', goal: 'g'.repeat(201) })).toThrow(/goal/);
    expect(() => parseRoadmapInput({ target: 'li:t', horizonWeeks: 5 })).toThrow(/4, 8 or 12/);
    expect(parseRoadmapInput({ target: ' LI:T ' })).toEqual({ target: 'li:t', horizonWeeks: 8 });
    expect(parseRoadmapInput({ targetText: 'a VC', horizonWeeks: 12, goal: 'pitch' })).toEqual({ targetText: 'a VC', horizonWeeks: 12, goal: 'pitch' });
  });

  it('404s an unknown target id', () => {
    try {
      buildRoadmapSkeleton(index, 'li:v', { target: 'li:ghost', horizonWeeks: 8 });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(RoadmapError);
      expect((err as RoadmapError).status).toBe(404);
    }
  });
});

describe('roadmap skeleton: a target in the web', () => {
  const r = buildRoadmapSkeleton(index, 'li:v', { target: 'li:t', goal: 'design feedback', horizonWeeks: 8 }, NICHES);
  const social = hopMap(index, 'li:v', 'intro').dist;

  it('states the real distance and path', () => {
    expect(r.target).toMatchObject({ inWeb: true, label: 'Tara Target', person: { id: 'li:t' } });
    expect(r.distance.hops).toBe(2);
    expect(r.distance.explanation).toContain('Ann Able');
    expect(r.source).toBe('template');
  });

  it('ladder: real, reachable people, those linked to the target first', () => {
    expect(r.ladder.length).toBeGreaterThan(0);
    expect(r.ladder[0].person.id).toBe('li:a');
    const linked = (id: string) => index.edges.has(`li|${id < 'li:t' ? id : 'li:t'}|${id < 'li:t' ? 'li:t' : id}`)
      || (index.hubMembers.get('hub:company:acme') ?? []).some((m) => m.personId === id && m.current);
    let seenUnlinked = false;
    for (const l of r.ladder) {
      expect(index.people.has(l.person.id)).toBe(true);
      expect(l.person.id).not.toBe('li:v');
      expect(l.person.id).not.toBe('li:t');
      expect(l.hop).not.toBeNull();
      expect(social.get(l.person.id)).toBeDefined();
      if (!linked(l.person.id)) seenUnlinked = true;
      else expect(seenUnlinked, `${l.person.id} is linked to the target but listed after an unlinked rung`).toBe(false);
    }
  });

  it('steps: three stages, weeks inside the horizon and in order, the ask in the final week through the introducer', () => {
    expect(r.stages.map((s) => s.title)).toEqual(['Get closer', 'Build visibility', 'Make the ask']);
    const steps = allSteps(r);
    let last = 0;
    for (const s of steps) {
      expect(s.week).toBeGreaterThanOrEqual(Math.max(1, last));
      expect(s.week).toBeLessThanOrEqual(8);
      last = s.week;
      for (const p of s.people ?? []) expect(index.people.has(p.id)).toBe(true);
    }
    const ask = steps[steps.length - 1];
    expect(ask).toMatchObject({ kind: 'reach_out', week: 8 });
    expect(ask.people?.map((p) => p.id)).toEqual(['li:a', 'li:t']);
    expect(ask.detail).toContain('design feedback');
    expect(new Set(steps.map((s) => s.id)).size).toBe(steps.length);
  });

  it('every horizon keeps all steps inside it', () => {
    for (const h of [4, 8, 12] as const) {
      const rr = buildRoadmapSkeleton(index, 'li:v', { target: 'li:t', horizonWeeks: h }, NICHES);
      for (const s of allSteps(rr)) {
        expect(s.week).toBeGreaterThanOrEqual(1);
        expect(s.week).toBeLessThanOrEqual(h);
      }
      const [s1, s2, s3] = stageWeeks(h);
      expect(s1[0]).toBe(1);
      expect(s2[0]).toBe(s1[1] + 1);
      expect(s3[0]).toBe(s2[1] + 1);
      expect(s3[1]).toBe(h);
    }
  });

  it('a direct contact gets a direct ask', () => {
    const rr = buildRoadmapSkeleton(index, 'li:v', { target: 'li:a', horizonWeeks: 4 });
    const ask = allSteps(rr).at(-1);
    expect(ask).toMatchObject({ kind: 'reach_out', title: 'Message Ann directly', week: 4 });
  });
});

describe('roadmap skeleton: a described target outside the web', () => {
  const r = buildRoadmapSkeleton(index, 'li:v', { targetText: 'a famous venture capital investor', horizonWeeks: 12 }, NICHES);

  it('never invents a person, and has no known distance', () => {
    expect(r.target.inWeb).toBe(false);
    expect(r.target.person).toBeUndefined();
    expect(r.target.fields).toContain('finance');
    expect(r.distance.hops).toBeNull();
  });

  it('ladder: the closest reachable real people in the target field', () => {
    const ids = r.ladder.map((l) => l.person.id);
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) {
      expect(index.people.get(id)?.fields).toContain('finance');
      expect(hopMap(index, 'li:v', 'intro').dist.get(id)).toBeDefined();
    }
    expect(ids).toContain('li:b'); // the viewer's own banker friend is the nearest
  });

  it('content ideas use the matching viral niche videos', () => {
    const withVideos = r.contentIdeas.find((c) => c.videoIds?.length);
    expect(withVideos?.videoIds).toEqual(['yt:f1', 'yt:f2']);
    const videoStep = allSteps(r).find((s) => s.kind === 'content' && s.videoIds);
    expect(videoStep?.videoIds).toEqual(['yt:f1', 'yt:f2']);
    expect(allSteps(r).at(-1)).toMatchObject({ kind: 'reach_out', week: 12 });
  });

  it('a full name of someone in the web resolves to that person', () => {
    const rr = buildRoadmapSkeleton(index, 'li:v', { targetText: 'Tara Target, head of design', horizonWeeks: 8 });
    expect(rr.target).toMatchObject({ inWeb: true, person: { id: 'li:t' } });
  });
});

describe('roadmap wording', () => {
  const skeleton = buildRoadmapSkeleton(index, 'li:v', { target: 'li:t', horizonWeeks: 8 }, NICHES);
  const steps = allSteps(skeleton);
  const videoStep = steps.find((s) => s.videoIds?.length);

  it('the template reads on its own: summary, titles and details filled', () => {
    expect(skeleton.summary).toMatch(/Tara Target is 2 steps away today\. Over 8 weeks/);
    for (const s of steps) {
      expect(s.title.length).toBeGreaterThan(5);
      expect(s.detail.length).toBeGreaterThan(20);
      expect(s.detail).not.toMatch(/undefined|null|\$\{/);
    }
  });

  it('AI output: invented person and video ids are dropped, real ones kept', () => {
    const raw = JSON.stringify({
      summary: 'Warm up Ann, post twice, then ask Ann.',
      steps: [
        { id: steps[0].id, title: 'Have coffee with Ann', detail: 'Ann knows Tara from Acme.', people: ['li:a', 'li:fake'] },
        ...(videoStep ? [{ id: videoStep.id, title: 'Try a trending format', detail: 'Use these as a model.', videoIds: ['yt:t1', 'yt:invented'] }] : []),
        { id: 'nope', title: 'Ghost step', detail: 'Should be ignored entirely.' },
      ],
      contentIdeas: [{ title: 'A teardown', why: 'Shows skill.', videoIds: ['yt:invented'] }],
    });
    const out = applyRoadmapWording(skeleton, raw) as Roadmap;
    expect(out.source).toBe('ai');
    expect(out.summary).toBe('Warm up Ann, post twice, then ask Ann.');
    const first = allSteps(out)[0];
    expect(first.title).toBe('Have coffee with Ann');
    expect(first.people?.map((p) => p.id)).toEqual(['li:a']);
    if (videoStep) expect(allSteps(out).find((s) => s.id === videoStep.id)?.videoIds).toEqual(['yt:t1']);
    expect(allSteps(out).map((s) => s.id)).toEqual(steps.map((s) => s.id));
    expect(allSteps(out).map((s) => s.week)).toEqual(steps.map((s) => s.week));
    expect(out.contentIdeas).toEqual([{ title: 'A teardown', why: 'Shows skill.' }]);
    const known = roadmapPeople(skeleton);
    for (const p of roadmapPeople(out).keys()) expect(known.has(p)).toBe(true);
  });

  it('bad or empty AI output falls back to the template', () => {
    expect(applyRoadmapWording(skeleton, 'not json')).toBeNull();
    expect(applyRoadmapWording(skeleton, '{"steps": [{"id": "zzz", "title": "x", "detail": "y"}]}')).toBeNull();
    expect(applyRoadmapWording(skeleton, null)).toBeNull();
  });

  it('buildRoadmap: uses the generator when enabled, the template on failure or when disabled', async () => {
    const good = vi.fn(async () => '```json\n{"summary": "A short plan."}\n```');
    const ai = await buildRoadmap(index, 'li:v', { target: 'li:t', horizonWeeks: 8 }, NICHES, { enabled: true, generate: good });
    expect(good).toHaveBeenCalledOnce();
    expect(ai).toMatchObject({ source: 'ai', summary: 'A short plan.' });

    const failing = vi.fn(async () => null);
    const t1 = await buildRoadmap(index, 'li:v', { target: 'li:t', horizonWeeks: 8 }, NICHES, { enabled: true, generate: failing });
    expect(t1).toEqual(skeleton);

    const throwing = vi.fn(async () => { throw new Error('boom'); });
    expect((await buildRoadmap(index, 'li:v', { target: 'li:t', horizonWeeks: 8 }, NICHES, { enabled: true, generate: throwing })).source).toBe('template');

    const unused = vi.fn(async () => '{"summary": "x"}');
    const t2 = await buildRoadmap(index, 'li:v', { target: 'li:t', horizonWeeks: 8 }, NICHES, { enabled: false, generate: unused });
    expect(unused).not.toHaveBeenCalled();
    expect(t2.source).toBe('template');
  });
});
