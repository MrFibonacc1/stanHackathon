// Cross-checks the engine against a deliberately naive implementation on random small webs.
// A fabricated path is the worst possible bug, so every step of every path is verified to exist.
import { describe, expect, it } from 'vitest';
import { buildIndex, findMatches, getGraphFor, getHops, getPath, getShortestPath, rankIntroducers } from '../index';
import { hopOf } from '../traverse';
import type { GraphIndex } from '../types';
import type { HubKind, PathResult, WebId } from '../../types';
import { NOW, upload, type UploadSpec } from './fixtures';

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const COMPANIES = ['Shopify', 'RBC', 'Tiny Studio', 'Acme Labs'];
const TITLES = ['Software Engineer', 'Designer', 'Accountant', 'Founder', 'Marketing Lead', ''];
const SCHOOLS = ['University of Toronto', 'Ryerson', 'McGill'];

function randomWeb(seed: number): GraphIndex {
  const rand = rng(seed);
  const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
  const some = <T,>(xs: T[], p: number) => xs.filter(() => rand() < p);
  const date = () => `20${10 + Math.floor(rand() * 17)}-0${1 + Math.floor(rand() * 9)}-1${Math.floor(rand() * 9)}`;
  const uploaders = ['u0', 'u1', 'u2', 'u3', 'u4', 'u5'];
  const pool = Array.from({ length: 16 }, (_, i) => `p${i}`);
  const handles = Array.from({ length: 10 }, (_, i) => `h${i}`);
  // a contact's company/title is a property of the contact, the same in every uploader's rows
  const attrs = new Map(pool.map((slug) => [slug, { company: pick(COMPANIES), position: pick(TITLES) }]));

  const specs: UploadSpec[] = uploaders.map((u, i) => {
    const hasLi = i !== 5; // u5 is Instagram-only
    const hasIg = i !== 0; // u0 is LinkedIn-only
    const igNames = [...handles, ...uploaders.filter((x) => x !== u && x !== 'u0').map((x) => `${x}.ig`)];
    return {
      name: `Uploader ${i}`,
      li: hasLi ? u : undefined,
      ig: hasIg ? `${u}.ig` : undefined,
      conns: hasLi
        ? [
            ...some(pool, 0.22).map((slug) => ({ slug, ...attrs.get(slug), on: date() })),
            ...some(uploaders.filter((x) => x !== u && x !== 'u5'), 0.2).map((slug) => ({ slug, on: date() })),
          ]
        : undefined,
      positions: hasLi ? [{ company: pick(COMPANIES), title: pick(TITLES) }, { company: pick(COMPANIES), title: 'Intern', end: '2019-01-01' }] : undefined,
      education: hasLi ? [{ school: pick(SCHOOLS), fieldOfStudy: pick(['Computer Science', 'Economics']) }] : undefined,
      skills: hasLi ? some(['Climbing', 'Chess', 'Photography'], 0.4) : undefined,
      followers: hasIg ? some(igNames, 0.2).map((username) => ({ username, at: date() })) : undefined,
      following: hasIg ? some(igNames, 0.2).map((username) => ({ username, at: date() })) : undefined,
    };
  });
  return buildIndex(specs.map(upload), seed, NOW);
}

// ---------- the naive reference ----------

const BASE: Record<HubKind, number> = { company: 0.35, school: 0.3, degree: 0.15, interest: 0.12, field: 0.08, follows: 0.1 };
const ATTRIBUTE_WEBS: WebId[] = ['school', 'degree', 'company', 'field', 'interest'];
const WEBS: WebId[] = ['direct', 'following', 'followers', ...ATTRIBUTE_WEBS, 'all'];
interface Hop { to: string; strength: number }

/** Every single hop out of `id`, straight from the stored edges and memberships. */
function naiveHops(index: GraphIndex, web: WebId, id: string): Hop[] {
  const out: Hop[] = [];
  for (const e of index.edges.values()) {
    if (e.layer === 'li' && (web === 'direct' || web === 'all')) {
      if (e.source === id) out.push({ to: e.target, strength: e.strength });
      if (e.target === id) out.push({ to: e.source, strength: e.strength });
    }
    if (e.layer === 'ig') {
      const reverseExists = index.edges.has(`ig|${e.target}>${e.source}`);
      expect(e.mutual).toBe(reverseExists);
      // travelling with the follow
      if (e.source === id && (web === 'following' || web === 'all')) out.push({ to: e.target, strength: e.strength });
      // travelling against the follow: the follower pays attention to us
      if (e.target === id && (web === 'followers' || web === 'all')) {
        out.push({ to: e.source, strength: reverseExists ? e.strength : Math.min(0.95, e.strength + 0.2) });
      }
    }
  }
  for (const mine of index.memberships) {
    if (mine.personId !== id) continue;
    const hub = index.hubs.get(mine.hubId);
    // "follows" hubs (an account two uploaders follow) are for matching only; no web travels through them.
    if (!hub || hub.kind === 'follows' || !(web === 'all' || web === hub.kind)) continue;
    const factor = (current: boolean) => (hub.kind === 'company' && !current ? 0.6 : 1);
    for (const theirs of index.memberships) {
      if (theirs.hubId !== mine.hubId || theirs.personId === id) continue;
      out.push({ to: theirs.personId, strength: (BASE[hub.kind] / (1 + Math.log10(hub.size))) * factor(mine.current) * factor(theirs.current) });
    }
  }
  return out;
}

/** Fewest hops and lowest cost to everyone, by exhaustive search over simple paths of up to 4 hops. */
function naiveSearch(hopsOf: (id: string) => Hop[], start: string) {
  const dist = new Map<string, number>();
  const cost = new Map<string, number>();
  const onPath = new Set([start]);
  const walk = (node: string, depth: number, total: number) => {
    if (depth === 4) return;
    for (const hop of hopsOf(node)) {
      if (onPath.has(hop.to)) continue;
      const c = total + 0.35 - Math.log(hop.strength);
      const d = depth + 1;
      if (d < (dist.get(hop.to) ?? Infinity)) dist.set(hop.to, d);
      if (c < (cost.get(hop.to) ?? Infinity)) cost.set(hop.to, c);
      onPath.add(hop.to);
      walk(hop.to, d, c);
      onPath.delete(hop.to);
    }
  };
  walk(start, 0, 0);
  return { dist, cost };
}

function verifyPath(index: GraphIndex, hopsOf: (id: string) => Hop[], path: PathResult, viewer: string, target: string) {
  expect(path.found).toBe(true);
  expect(path.steps).toHaveLength(path.hops);
  expect(path.people).toHaveLength(path.hops + 1);
  expect(path.people[0].id).toBe(viewer);
  expect(path.people[path.hops].id).toBe(target);
  expect(new Set(path.people.map((p) => p.id)).size).toBe(path.people.length); // no person twice
  let score = 1;
  path.steps.forEach((step, i) => {
    expect(step.from).toBe(path.people[i].id);
    expect(step.to).toBe(path.people[i + 1].id);
    // the step must exist in the stored data, with exactly this strength
    const real = hopsOf(step.from).filter((h) => h.to === step.to);
    expect(real.some((h) => Math.abs(h.strength - step.strength) < 1e-9)).toBe(true);
    if (step.via === 'attr') {
      const members = (index.hubMembers.get(step.hub?.id ?? '') ?? []).map((m) => m.personId);
      expect(members).toContain(step.from);
      expect(members).toContain(step.to);
    } else {
      expect(step.hub).toBeUndefined();
      const [a, b] = [step.from, step.to].sort();
      const edgeId =
        step.via === 'li' ? `li|${a}|${b}`
        : step.via === 'ig_followed_by' ? `ig|${step.to}>${step.from}`
        : `ig|${step.from}>${step.to}`;
      expect(index.edges.has(edgeId)).toBe(true);
      if (step.via === 'ig_mutual') expect(index.edges.has(`ig|${step.to}>${step.from}`)).toBe(true);
      if (step.via === 'ig_follows') expect(index.edges.has(`ig|${step.to}>${step.from}`)).toBe(false);
      if (step.via === 'ig_followed_by') expect(index.edges.has(`ig|${step.from}>${step.to}`)).toBe(false);
    }
    expect(step.label.length).toBeGreaterThan(0);
    score *= step.strength;
  });
  expect(path.score).toBeCloseTo(score, 9);
  expect(path.explanation).toContain('Weakest link:');
  return path.steps.reduce((sum, s) => sum + 0.35 - Math.log(s.strength), 0);
}

describe('engine agrees with a naive reference on random webs', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    it(`seed ${seed}: hop counts, shortest and warmest paths`, () => {
      const index = randomWeb(seed);
      const everyone = [...index.people.keys()];
      const viewers = [...index.uploaderIds, everyone[everyone.length - 1]]; // uploaders plus one plain contact
      let pathsChecked = 0;
      let warmerThanShortest = 0;

      for (const web of WEBS) {
        const cache = new Map<string, Hop[]>();
        const hopsOf = (id: string) => {
          let h = cache.get(id);
          if (!h) cache.set(id, (h = naiveHops(index, web, id)));
          return h;
        };
        for (const viewer of viewers) {
          const naive = naiveSearch(hopsOf, viewer);
          for (const target of everyone) {
            if (target === viewer) continue;
            const expected = naive.dist.get(target) ?? null;
            expect(hopOf(index, viewer, web, target)).toBe(expected);
            const shortest = getShortestPath(index, viewer, target, web);
            const warmest = getPath(index, viewer, target, web);
            // perWeb reports the hops of the path the person panel shows for that web (the warmest one).
            expect(getHops(index, viewer, target).perWeb[web]).toBe(warmest.found ? warmest.hops : null);
            if (expected === null) {
              expect(shortest.found).toBe(false);
              expect(warmest.found).toBe(false);
              continue;
            }
            expect(shortest.hops).toBe(expected);
            verifyPath(index, hopsOf, shortest, viewer, target);
            const warmCost = verifyPath(index, hopsOf, warmest, viewer, target);
            expect(warmCost).toBeCloseTo(naive.cost.get(target) as number, 9);
            expect(warmest.hops).toBeGreaterThanOrEqual(shortest.hops);
            if (warmest.hops > shortest.hops) warmerThanShortest++;
            pathsChecked++;
          }
        }
      }
      expect(pathsChecked).toBeGreaterThan(300);
      expect(warmerThanShortest).toBeGreaterThan(0); // the interesting case really occurs

      // social is the fewest hops through real ties; best is the closest shown path, the field web only as a last resort
      for (const target of everyone) {
        const h = getHops(index, viewers[0], target);
        const social = (['direct', 'following', 'followers'] as const)
          .map((w) => hopOf(index, viewers[0], w, target)).filter((x): x is number => typeof x === 'number');
        expect(h.social).toBe(social.length ? Math.min(...social) : null);
        const nums = (ws: WebId[]) => ws.map((w) => h.perWeb[w]).filter((x): x is number => typeof x === 'number');
        const notField = nums(WEBS.filter((w) => w !== 'field'));
        const fallback = nums(['field']);
        expect(h.best?.hops ?? null).toBe(notField.length ? Math.min(...notField) : fallback.length ? fallback[0] : null);
        if (h.best) expect(h.perWeb[h.best.web]).toBe(h.best.hops);
      }
    });

    it(`seed ${seed}: slices and introducers only contain real links`, () => {
      const index = randomWeb(seed);
      for (const viewer of index.uploaderIds) {
        // A match card's hop is the length of the route it draws, and its introducer is the friend on that route.
        for (const m of findMatches(index, viewer, { limit: 100 })) {
          if (!m.path) continue;
          expect(m.hop).toBe(m.path.hops);
          expect(m.via?.id).toBe(m.path.hops >= 2 ? m.path.people[1].id : undefined);
        }
        for (const web of WEBS) {
          const g = getGraphFor(index, viewer, { web, maxHops: 3 });
          const kinds = new Map(g.nodes.map((n) => [n.id, n]));
          for (const n of g.nodes) {
            if (n.kind === 'person') expect(n.hop).toBe(hopOf(index, viewer, web, n.id));
          }
          for (const l of g.links) {
            const [a, b] = [l.source, l.target].sort();
            if (kinds.get(l.target)?.kind === 'cluster') continue;
            if (l.layer === 'li') expect(index.edges.has(`li|${a}|${b}`)).toBe(true);
            else if (l.layer === 'ig') {
              expect(index.edges.has(`ig|${l.source}>${l.target}`)).toBe(true); // drawn follower -> followee
              expect(l.mutual).toBe(index.edges.has(`ig|${l.target}>${l.source}`));
            } else {
              expect((index.hubMembers.get(l.target) ?? []).some((m) => m.personId === l.source)).toBe(true);
            }
          }
          // every reachable person in range is shown (these webs are far below the budget)
          const inRange = [...index.people.keys()].filter((id) => {
            const h = hopOf(index, viewer, web, id);
            return typeof h === 'number' && h <= 3;
          });
          expect(g.nodes.filter((n) => n.kind === 'person').map((n) => n.id).sort()).toEqual(inRange.sort());
          expect(g.stats.truncated).toBe(false);
        }

        const social = new Map<string, Hop[]>();
        for (const target of index.people.keys()) {
          const ranked = rankIntroducers(index, viewer, target, 50);
          let last = Infinity;
          for (const r of ranked) {
            expect(r.score).toBeLessThanOrEqual(last);
            last = r.score;
            expect(r.reasons.length).toBeGreaterThanOrEqual(2);
            expect(r.path.people[0].id).toBe(viewer);
            expect(r.path.people[1].id).toBe(r.introducer.id);
            expect(r.path.people[r.path.people.length - 1].id).toBe(target);
            expect(r.path.hops).toBeLessThanOrEqual(3);
            expect(r.introducer.id).not.toBe(target);
            expect(r.path.people.slice(1).some((p) => p.id === viewer)).toBe(false); // never back through the viewer
            verifyPath(index, (id) => {
              let h = social.get(id);
              if (!h) social.set(id, (h = naiveHops(index, 'all', id)));
              return h;
            }, r.path, viewer, target);
            // the first step is a real social link, not a shared attribute
            expect(r.path.steps[0].via).not.toBe('attr');
            // onward steps never lean on a broad field / interest / degree hub
            for (const s of r.path.steps) if (s.hub) expect(['company', 'school']).toContain(s.hub.kind);
          }
        }
      }
    });
  }
});
