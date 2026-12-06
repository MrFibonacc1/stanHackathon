import { describe, expect, it } from 'vitest';
import { knownSchools, schoolFromCompany } from '../schools';

const known = knownSchools(['Carleton University', 'University of Waterloo', 'University of Massachusetts Amherst']);

describe('school inferred from a company', () => {
  it('maps a company that names a known school to that school', () => {
    expect(schoolFromCompany('Carleton University', known)).toBe('Carleton University');
    expect(schoolFromCompany('Sprott School of Business at Carleton University', known)).toBe('Carleton University');
    expect(schoolFromCompany('Faculty of Engineering and Design - Carleton University', known)).toBe('Carleton University');
    expect(schoolFromCompany('UMass Amherst', known)).toBe('University of Massachusetts Amherst');
    expect(schoolFromCompany('UofT', known)).toBe('University of Toronto');
  });
  it('recognises other schools and trims departments', () => {
    expect(schoolFromCompany('University of Michigan Athletics', known)).toBe('University of Michigan');
    expect(schoolFromCompany('The Data Mine-Purdue University', known)).toBe('Purdue University');
    expect(schoolFromCompany('Pomona College', known)).toBe('Pomona College');
    expect(schoolFromCompany('Carleton College', known)).toBe('Carleton College');   // not Carleton University
  });
  it('leaves ordinary companies and look-alikes alone', () => {
    for (const c of ['Shopify', 'Google', 'University Health Network', 'College Pro Painters', 'Waterloo Brewing', '', undefined]) {
      expect(schoolFromCompany(c, known)).toBeNull();
    }
  });
});
