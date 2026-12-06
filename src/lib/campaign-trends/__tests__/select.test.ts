// Selection: text grade → rank → de-dupe / channel cap → watch to confirm → rescue vague titles.
import { describe, expect, it } from 'vitest';
import type { MatchSpec, VideoMatch } from '../../api-client';
import { selectOnTopic } from '../index';
import { brandInTitle, isEnglish, titleKey, type Candidate } from '../relevance';

const spec: MatchSpec = { subject: 'People playing a hide-and-seek video game.', productType: 'hide-and-seek video game', include: [], exclude: ['real-life hide and seek'], kinds: ['gameplay'], source: 'ai' };
const campaign = { title: 'Hide', brief: 'A hide and seek game.', brand: 'Meccha Chameleon', category: 'gaming' as const };
const mk = (id: string, title: string, views: number, channel = `c-${id}`, query = 'q1') => ({
  v: { id, snippet: { title, channelId: channel }, statistics: { viewCount: String(views) } },
  cand: { id, title, channel, tags: [], description: '', views, query } as Candidate,
});
const pool = () => new Map([
  mk('a', 'Meccha Chameleon funny round', 900_000, 'ch1', 'meccha chameleon gameplay'),
  mk('b', 'Prop hunt game with friends', 5_000_000),
  mk('c', 'Hindi hide and seek game', 8_000_000),
  mk('d', 'Real life hide and seek', 9_000_000),
  mk('e', 'This is the coolest way to hide', 3_000_000, 'ch5', 'meccha chameleon gameplay'),
  mk('f', 'Prop hunt game with friends pt-2', 4_000_000),
].map((x) => [x.v.id, x] as const));
const grade = async (_c: unknown, _s: unknown, items: Candidate[]) => new Map<string, VideoMatch>(items.map((c) => [c.id, {
  grade: (c.id === 'a' ? 3 : c.id === 'd' || c.id === 'e' ? 1 : 2) as VideoMatch['grade'], kind: 'gameplay', product: c.id === 'a', by: 'ai', query: c.query,
}]));
const watch = (async (url: string) => {
  const id = url.split('v=')[1];
  return { model: 'fake', parsed: { onTopic: id !== 'd', shows: 'x', language: id === 'c' ? 'Hindi' : 'English', kind: 'funny_moments' } };
}) as never;

describe('selectOnTopic', () => {
  it('text only: product first, off-topic out, near-duplicate titles collapsed', async () => {
    const s = await selectOnTopic(campaign, spec, pool(), { verify: false, grade });
    expect(s.kept.map((x) => x.v.id)).toEqual(['a', 'c', 'b']); // f is a re-post of b; d and e are grade 1
  });
  it('watching drops non-English, keeps on-topic, and rescues a vague title from the product search', async () => {
    const s = await selectOnTopic(campaign, spec, pool(), { verify: true, grade, watch });
    expect(s.kept.map((x) => x.v.id)).toEqual(['a', 'b', 'e']);
    expect(s.watchedOk.has('e')).toBe(true);
    expect(s.grades.get('c')!.grade).toBe(0);
    expect(s.grades.get('a')!.kind).toBe('funny_moments'); // the watched kind wins
  });
});

describe('helpers', () => {
  it('spots a two-word brand in a title, with spelling variants', () => {
    expect(brandInTitle('Meccha Chameleon', 'Ranking the funniest Mecha Chameleon moments')).toBe(true);
    expect(brandInTitle('Ninja', 'Ninja reacts to Fortnite')).toBe(false); // one common word is not enough
  });
  it('collapses series titles and reads language names', () => {
    expect(titleKey('Top 3 funniest moments pt-15 #shorts')).toBe(titleKey('Top 3 funniest moments pt-18 #gaming'));
    expect(isEnglish('English')).toBe(true);
    expect(isEnglish('Hindi (romanized)')).toBe(false);
  });
});
