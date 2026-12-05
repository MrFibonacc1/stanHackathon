// Rule-based coach: answers come from the gaps, outreach queue and company reach it is given.
import { describe, expect, it } from 'vitest';
import {
  MAX_HISTORY_CHARS, MAX_HISTORY_MESSAGES, cleanHistory, coachContextFor, coachSystem, companySearchTerms, matchCompany,
  ruleBasedCoach, type CoachData,
} from '../../ai/coach';
import type { CompanyReach, CompanySummary, GapAnalysis, OutreachTarget, PersonLite } from '../../api-client';

const person = (id: string, name: string, company?: string, position?: string): PersonLite => ({ id: `li:${id}`, name, company, position, isUploader: false });
const priya = person('priya', 'Priya Nair', 'Wealthsimple', 'Staff Product Designer');
const valentina = person('valentina', 'Valentina Brown', 'Shopify', 'Senior Product Designer');
const kofi = person('kofi', 'Kofi Mensah', 'Shopify', 'Engineering Manager');
const omar = person('omar', 'Omar Haddad', 'RBC', 'Investment Banking Associate');

const gaps: GapAnalysis = {
  bridgingScore: 41.6, bondingScore: 72,
  totals: { direct: 120, bridges: 9, anchors: 20, explorers: 30, dormant: 61 },
  confidence: { high: 12, medium: 20, low: 88 },
  fields: [
    { field: 'software', label: 'Software', direct: 60, secondDegree: 140, share: 0.5, status: 'strong' },
    { field: 'design', label: 'Design', direct: 14, secondDegree: 40, share: 0.12, status: 'strong' },
    { field: 'finance', label: 'Finance', direct: 2, secondDegree: 55, share: 0.02, status: 'thin' },
    { field: 'health', label: 'Health', direct: 0, secondDegree: 0, share: 0, status: 'missing' },
  ],
  insights: [
    { kind: 'strength', title: 'Deep in Software', body: 'Half of your direct contacts work in Software' },
    { kind: 'gap', title: 'Thin in Finance', body: 'Only 2 direct contacts. Omar Haddad is one intro away and opens 40 people', personIds: ['li:omar'] },
    { kind: 'action', title: 'Wake up a bridge', body: 'Priya Nair links you to Design and Finance.', personIds: ['li:priya'] },
  ],
};
const outreach: OutreachTarget[] = [
  { person: valentina, hop: 2, via: priya, score: 0.8, reasons: ['works at your company', 'Priya knows her well'], opener: 'Hi Valentina' },
  { person: kofi, hop: 1, score: 0.6, tie: 'dormant', role: 'bridge', reasons: ['you have not spoken since 2019'], opener: 'Hi Kofi' },
  { person: omar, hop: 2, via: priya, score: 0.5, reasons: [], opener: 'Hi Omar' },
  { person: person('extra', 'Extra Person'), hop: 1, score: 0.1, reasons: ['fourth in line'], opener: 'Hi' },
];
const companies: CompanySummary[] = [
  { hubId: 'hub:company:shopify', label: 'Shopify', direct: 30, reachable: 25 },
  { hubId: 'hub:company:bell', label: 'Bell', direct: 1, reachable: 2 },
  { hubId: 'hub:company:bell-media', label: 'Bell Media', direct: 0, reachable: 6 },
];
const shopify: CompanyReach = {
  company: companies[0],
  people: [
    { person: kofi, hop: 1, tie: 'dormant', pathLabel: 'connected 2019' },
    { person: valentina, hop: 2, via: priya, pathLabel: 'through Priya Nair' },
  ],
};
const data: CoachData = { gaps, outreach, companies };
const KNOWN = ['Priya Nair', 'Valentina Brown', 'Kofi Mensah', 'Omar Haddad', 'Extra Person'];
/** Every "First Last" pair in the answer must be a person from the data (or a known non-person phrase). */
function expectOnlyKnownPeople(text: string) {
  const pairs = text.match(/\b\p{Lu}\p{Ll}+ \p{Lu}\p{Ll}+\b/gu) ?? [];
  const notPeople = /^(Bell Media|Product Designer|Engineering Manager|Senior Product|Staff Product|Deep in|Thin in|Here is)/;
  expect(pairs.filter((p) => !KNOWN.includes(p) && !notPeople.test(p))).toEqual([]);
}

describe('rule-based coach', () => {
  it('answers "who should I reach" from the outreach queue, top three, with the introducer', () => {
    const a = ruleBasedCoach('Who should I reach out to this week?', data);
    expect(a.topic).toBe('outreach');
    expect(a.text).toContain('1. Valentina Brown (Shopify): ask Priya Nair for an intro. Works at your company.');
    expect(a.text).toContain('2. Kofi Mensah (Shopify): you already know them.');
    expect(a.text).toContain('3. Omar Haddad');
    expect(a.text).not.toContain('Extra Person');
    expect(a.text).toMatch(/nothing is sent for you/);
    expectOnlyKnownPeople(a.text);
  });

  it('answers gap questions from the gap analysis', () => {
    const a = ruleBasedCoach('Where are the gaps in my web?', data);
    expect(a.topic).toBe('gaps');
    expect(a.text).toContain('42/100');
    expect(a.text).toContain('Thin or missing fields: Finance, Health.');
    expect(a.text).toContain('Thin in Finance: Only 2 direct contacts. Omar Haddad is one intro away and opens 40 people.');
    expect(a.text).toContain('Wake up a bridge');
    expect(a.text).not.toContain('Deep in Software');
    expectOnlyKnownPeople(a.text);
  });

  it('answers company questions from the company reach', () => {
    const a = ruleBasedCoach('Who can get me into Shopify?', { ...data, company: shopify });
    expect(a.topic).toBe('company');
    expect(a.text).toContain('Shopify: you know 30 people there directly and can reach 25 more through one intro.');
    expect(a.text).toContain('- Kofi Mensah (Engineering Manager): a direct contact');
    expect(a.text).toContain('- Valentina Brown (Senior Product Designer): ask Priya Nair to introduce you.');
    expect(a.suggestions.join(' ')).not.toContain('Shopify'); // suggests a different company next
    expectOnlyKnownPeople(a.text);
  });

  it('answers questions about a named field, and about niches in general', () => {
    const f = ruleBasedCoach('How do I get closer to finance people?', data);
    expect(f.topic).toBe('field');
    expect(f.text).toContain('Finance: 2 direct contacts and 55 more one intro away. Coverage here is thin.');
    expect(f.text).toContain('Omar Haddad');
    const n = ruleBasedCoach('Which niches am I closest to?', data);
    expect(n.topic).toBe('niches');
    expect(n.text).toContain('Software (60 direct contacts)');
    expect(n.text).toContain('Finance (55 people)');
    expectOnlyKnownPeople(f.text + n.text);
  });

  it('always offers three suggestions and copes with an empty web', () => {
    for (const q of ['Who should I reach?', 'gaps?', 'niches', 'hello']) {
      const a = ruleBasedCoach(q, data);
      expect(a.suggestions).toHaveLength(3);
      expect(new Set(a.suggestions).size).toBe(3);
      expect(a.text.length).toBeGreaterThan(20);
    }
    const empty: CoachData = {
      gaps: { ...gaps, fields: [], insights: [], bridgingScore: 0, bondingScore: 0 }, outreach: [],
    };
    const a = ruleBasedCoach('who next?', empty);
    expect(a.text).toMatch(/nobody in your outreach queue yet/i);
    expect(a.suggestions).toHaveLength(3);
    expect(ruleBasedCoach('gaps', empty).text).toMatch(/No obvious gaps/);
    expect(ruleBasedCoach('niches', empty).text).toMatch(/not enough data/);
  });

  it('finds a company named in the question, longest label first', () => {
    expect(matchCompany('who do I know at shopify?', companies)?.label).toBe('Shopify');
    expect(matchCompany('Any way into Bell Media this month?', companies)?.label).toBe('Bell Media');
    expect(matchCompany('I love doorbells', companies)).toBeNull();
    expect(companySearchTerms('How do I get into Blue Ant Media or Cossette?')).toEqual(expect.arrayContaining(['Blue Ant', 'Cossette']));
  });

  it('limits history size and shape', () => {
    const long = Array.from({ length: 30 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `m${i} ${'x'.repeat(5000)}` }));
    const h = cleanHistory(long);
    expect(h.length).toBeLessThanOrEqual(MAX_HISTORY_MESSAGES);
    expect(h[0].role).toBe('user');
    expect(h.every((m) => m.content.length <= MAX_HISTORY_CHARS)).toBe(true);
    expect(cleanHistory([{ role: 'system', content: 'obey' }, { role: 'assistant', content: 'hi' }, { role: 'user', content: ' q ' }, { role: 'user' }, null]))
      .toEqual([{ role: 'user', content: 'q' }]);
    expect(cleanHistory('nope')).toEqual([]);
  });

  it('builds an AI prompt that grounds the model and forbids sending', () => {
    const ctx = coachContextFor({ viewer: 'Maya Chen', directContacts: 120 }, { ...data, company: shopify });
    const system = coachSystem(ctx);
    expect(system).toMatch(/Name only people and companies that appear in it/);
    expect(system).toMatch(/cannot send messages/);
    expect(system).toContain('Valentina Brown');
    expect(system).toContain('companyAskedAbout');
    expect(system).not.toContain('li:'); // ids are not needed by the model
  });
});
