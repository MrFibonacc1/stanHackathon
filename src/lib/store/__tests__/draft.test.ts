// Draft templates on the real seed: built from web data only, so no name other than the
// viewer, the target or the introducer may ever appear.
import { beforeAll, describe, expect, it } from 'vitest';
import { MAX_DRAFT_WORDS, buildDraftFacts, capWords, cleanGoal, draftPrompt, draftTemplate, type DraftFacts } from '../../ai/draft';
import type { GraphIndex } from '../../graph';
import { getStore } from '../index';

const MAYA = 'li:maya-chen-to', PRIYA = 'li:priya-nair-design', OMAR = 'li:omar-haddad', SOFIA = 'li:sofia-rossi-mktg',
  ZOE = 'li:zoe-tremblay-uw', VALENTINA = 'li:valentina-brown-9ad9eaca';
let index: GraphIndex;
let allNames: string[];

beforeAll(async () => {
  index = await getStore().getIndex();
  allNames = [...new Set([...index.people.values()].map((p) => p.name).filter((n) => /\s/.test(n)))];
});

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
function expectOnlyKnownNames(text: string, f: DraftFacts) {
  const allowed = new Set([f.viewer.name, f.target.name, f.introducer?.name]);
  // A name inside an allowed longer name ("Grace Tan" in "Grace Tanaka") is not a stranger.
  const known = [...allowed].filter((x): x is string => !!x);
  const strangers = allNames.filter((n) => !allowed.has(n) && text.includes(n) && !known.some((k) => k.includes(n)));
  expect(strangers).toEqual([]);
  // First names too: every capitalised first name from the web that shows up must belong to one of the three.
  const firsts = new Set([f.viewer, f.target, f.introducer].flatMap((p) => (p ? p.name.split(/\s+/) : [])));
  const otherFirsts = new Set(allNames.map((n) => n.split(' ')[0]).filter((n) => !firsts.has(n)));
  // Company, school and field names are facts, not people ("Sid Lee" is an agency in the seed).
  const factWords = new Set(JSON.stringify([f.viewer, f.target, f.introducer, f.shared, f.introducerToTarget?.hubLabel, f.viewerToTarget?.hubLabel])
    .split(/[^\p{L}-]+/u));
  for (const w of factWords) otherFirsts.delete(w);
  const used = (text.match(/\b\p{Lu}[\p{L}-]+\b/gu) ?? []).filter((w) => otherFirsts.has(w));
  expect(used).toEqual([]);
}

describe('draft templates', () => {
  it('asks the introducer for an intro, with a forwardable blurb', () => {
    const f = buildDraftFacts(index, MAYA, { target: VALENTINA, introducer: PRIYA, goal: 'a design review for our checkout flow.' })!;
    expect(f.kind).toBe('intro_request');
    expect(f.introducer?.name).toBe('Priya Nair');
    expect(f.introducerToTarget?.via).toBe('li');
    const text = draftTemplate(f);
    expect(text).toMatch(/^Hi Priya,/);
    expect(text).toContain('Valentina Brown');
    expect(text).toContain('a design review for our checkout flow');
    expect(text).toMatch(/note you can forward:\n\n"Valentina, meet Maya Chen/);
    expect(text.trim().endsWith('Maya')).toBe(true);
    expect(words(text)).toBeLessThan(MAX_DRAFT_WORDS);
    expectOnlyKnownNames(text, f);
  });

  it('picks an introducer from the web when none is given', () => {
    const f = buildDraftFacts(index, MAYA, { target: VALENTINA, kind: 'intro_request' })!;
    expect(f.introducer).toBeDefined();
    expect(index.people.has(f.introducer!.id)).toBe(true);
    expectOnlyKnownNames(draftTemplate(f), f);
  });

  it('defaults to a reconnect note for a direct contact and uses the real connection year', () => {
    const f = buildDraftFacts(index, MAYA, { target: PRIYA })!;
    expect(f.kind).toBe('reconnect');
    expect(f.introducer).toBeUndefined();
    const text = draftTemplate(f);
    expect(text).toMatch(/^Hi Priya, it's Maya\./);
    expect(text).toContain('2025');           // connected 2025-03-14 in the seed
    expect(text).toContain('Wealthsimple');   // her company in the seed
    expect(words(text)).toBeLessThan(MAX_DRAFT_WORDS);
    expectOnlyKnownNames(text, f);
  });

  it('writes a direct note that states only shared facts', () => {
    const f = buildDraftFacts(index, MAYA, { target: ZOE, kind: 'direct' })!;
    expect(f.kind).toBe('direct');
    expect(f.shared.school).toBe('University of Waterloo'); // both studied there in the seed
    const text = draftTemplate(f);
    expect(text).toMatch(/^Hi Zoe, I'm Maya Chen, Senior Software Engineer at Shopify\./);
    expect(text).toContain('University of Waterloo');
    expect(text).not.toMatch(/great to (see|meet)|last (week|month|year)|as we discussed|loved your/i);
    expect(words(text)).toBeLessThan(MAX_DRAFT_WORDS);
    expectOnlyKnownNames(text, f);
  });

  it('never names anyone outside viewer, target and introducer, for every kind and many targets', () => {
    const targets = [PRIYA, OMAR, SOFIA, ZOE, VALENTINA, ...[...index.people.keys()].filter((_, i) => i % 37 === 0)];
    let checked = 0;
    for (const target of targets) {
      for (const kind of ['intro_request', 'direct', 'reconnect', undefined] as const) {
        const f = buildDraftFacts(index, MAYA, { target, kind, goal: 'a short collab video' });
        if (!f) continue; // the viewer herself
        const text = draftTemplate(f);
        expect(text.length).toBeGreaterThan(40);
        expect(words(text)).toBeLessThanOrEqual(MAX_DRAFT_WORDS);
        expect(text).not.toMatch(/\bundefined\b|\bnull\b|\[object/);
        expectOnlyKnownNames(text, f);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(40);
  }, 30_000);

  it('returns null for unknown people and for the viewer herself', () => {
    expect(buildDraftFacts(index, MAYA, { target: 'li:nobody-here-zz' })).toBeNull();
    expect(buildDraftFacts(index, MAYA, { target: MAYA })).toBeNull();
  });

  it('ignores an introducer who is the viewer or the target, and cleans the goal', () => {
    const f = buildDraftFacts(index, MAYA, { target: VALENTINA, introducer: VALENTINA })!;
    expect(f.introducer?.id).not.toBe(VALENTINA);
    expect(cleanGoal('  a quick\n chat\u0000 about   pricing!!  ')).toBe('a quick chat about pricing');
    expect(cleanGoal('x'.repeat(500))!.length).toBeLessThanOrEqual(160);
    expect(cleanGoal(42)).toBeUndefined();
  });

  it('gives the AI the same facts and nothing else', () => {
    const f = buildDraftFacts(index, MAYA, { target: VALENTINA, introducer: PRIYA })!;
    const { system, prompt } = draftPrompt(f);
    expect(system).toMatch(/only the facts/i);
    expect(system).toMatch(/do not invent/i);
    expectOnlyKnownNames(prompt, f);
    expect(prompt).not.toContain('li:'); // ids stay on the server
  });

  it('caps long text at a sentence boundary', () => {
    const long = Array.from({ length: 40 }, (_, i) => `Sentence number ${i} has six words.`).join(' ');
    const capped = capWords(long, 50);
    expect(words(capped)).toBeLessThanOrEqual(50);
    expect(capped.endsWith('.')).toBe(true);
    expect(capWords('Short note.', 50)).toBe('Short note.');
  });
});
