import { describe, expect, it } from 'vitest';
import { hubSlug, igKey, igUsername, liKey, liSlugFromUrl, uploaderIdFor } from '../../normalize';
import { FIELD_IDS, FIELD_LABELS, inferFields, inferSeniority } from '../../taxonomy';

describe('identity normalizers', () => {
  it('extracts LinkedIn slugs', () => {
    expect(liSlugFromUrl('https://www.linkedin.com/in/Ali-K/')).toBe('ali-k');
    expect(liSlugFromUrl('linkedin.com/in/ali-k?trk=abc#x')).toBe('ali-k');
    expect(liSlugFromUrl('https://ca.linkedin.com/in/jos%C3%A9-p/')).toBe('josé-p');
    expect(liSlugFromUrl('  Ali-K ')).toBe('ali-k');
    expect(liSlugFromUrl('https://www.linkedin.com/company/shopify')).toBeNull();
    expect(liSlugFromUrl('')).toBeNull();
    expect(liSlugFromUrl('two words')).toBeNull();
  });

  it('extracts Instagram usernames', () => {
    expect(igUsername('@Ali.K')).toBe('ali.k');
    expect(igUsername('https://www.instagram.com/Ali.K/?hl=en')).toBe('ali.k');
    expect(igUsername('ali_k.')).toBe('ali_k');
    expect(igUsername('https://instagram.com/p/abc')).toBeNull();
    expect(igUsername('not a handle!')).toBeNull();
    expect(igUsername('')).toBeNull();
  });

  it('builds keys and uploader ids', () => {
    expect(liKey('Ali-K')).toBe('li:ali-k');
    expect(igKey('Ali.K')).toBe('ig:ali.k');
    expect(uploaderIdFor({ name: 'A', linkedin: 'https://linkedin.com/in/Ali-K', instagram: '@ali' })).toBe('li:ali-k');
    expect(uploaderIdFor({ name: 'A', instagram: '@Ali' })).toBe('ig:ali');
    expect(() => uploaderIdFor({ name: 'A' })).toThrow();
  });
});

describe('hubSlug', () => {
  it('normalizes company names', () => {
    expect(hubSlug('company', 'Shopify Inc.')).toBe('hub:company:shopify');
    expect(hubSlug('company', 'The Shopify Group')).toBe('hub:company:shopify');
    expect(hubSlug('company', 'SHOPIFY')).toBe('hub:company:shopify');
    expect(hubSlug('company', 'Royal Bank of Canada')).toBe('hub:company:rbc');
    expect(hubSlug('company', 'RBC')).toBe('hub:company:rbc');
    expect(hubSlug('company', 'Ernst & Young LLP')).toBe('hub:company:ernst-and-young');
  });

  it('applies school and degree aliases', () => {
    expect(hubSlug('school', 'U of T')).toBe('hub:school:university-of-toronto');
    expect(hubSlug('school', 'UofT')).toBe('hub:school:university-of-toronto');
    expect(hubSlug('school', 'University of Toronto')).toBe('hub:school:university-of-toronto');
    expect(hubSlug('school', 'Ryerson University')).toBe('hub:school:tmu');
    expect(hubSlug('school', 'Toronto Metropolitan University')).toBe('hub:school:tmu');
    expect(hubSlug('degree', 'Comp Sci')).toBe('hub:degree:computer-science');
  });

  it('rejects junk labels', () => {
    for (const junk of ['Self-employed', 'Freelance', 'Stealth', 'Confidential', 'N/A', 'Student', '', '   ', '--']) {
      expect(hubSlug('company', junk)).toBeNull();
    }
  });

  it('keys field hubs by FieldId', () => {
    expect(hubSlug('field', 'data_ai')).toBe('hub:field:data_ai');
    expect(hubSlug('field', FIELD_LABELS.data_ai)).toBe('hub:field:data_ai');
    expect(hubSlug('field', 'astrology')).toBeNull();
  });
});

describe('taxonomy', () => {
  it('has a label for all 12 fields', () => {
    expect(FIELD_IDS).toHaveLength(12);
    for (const id of FIELD_IDS) expect(FIELD_LABELS[id]).toBeTruthy();
  });

  it('infers fields from titles, whole tokens only', () => {
    expect(inferFields('Software Engineer', 'Shopify')).toEqual(['software']);
    expect(inferFields('Senior Product Designer', 'Acme')).toEqual(['design']);
    expect(inferFields('Product Manager', 'Acme')).toEqual(['product']);
    expect(inferFields('Co-Founder & CEO', 'Acme')).toEqual(['founder_exec']);
    expect(inferFields('Registered Nurse', 'Toronto General Hospital')).toEqual(['health']);
    // "ai" must not match inside "maintainer", "pr" not inside "president", "ui" not inside "recruiter".
    expect(inferFields('Trail Maintainer', '')).toEqual([]);
    expect(inferFields('AI Researcher', 'Vector')).toEqual(['data_ai', 'education_research']);
    expect(inferFields('Recruiter', 'Acme')).toEqual(['ops_people']);
  });

  it('keeps at most two fields and needs a score of 2', () => {
    expect(inferFields('Machine Learning Engineer and Designer', 'Acme').length).toBe(2);
    expect(inferFields('Barista', 'Design Studio')).toEqual(['design']); // two company hits
    expect(inferFields('Barista', 'Acme Labs')).toEqual([]); // one company hit is not enough
    expect(inferFields(undefined, undefined)).toEqual([]);
  });

  it('counts "analyst" as finance only at a finance company', () => {
    expect(inferFields('Analyst', 'RBC Capital Markets')).toContain('finance');
    expect(inferFields('Analyst', 'Acme')).not.toContain('finance');
  });

  it('infers seniority', () => {
    expect(inferSeniority('Co-Founder & CTO')).toBe('founder');
    expect(inferSeniority('VP Engineering')).toBe('exec');
    expect(inferSeniority('Head of Design')).toBe('director');
    expect(inferSeniority('Engineering Manager')).toBe('manager');
    expect(inferSeniority('Software Engineering Intern')).toBe('student');
    expect(inferSeniority('Software Engineer')).toBe('ic');
    expect(inferSeniority('Product Owner')).toBe('ic');
    expect(inferSeniority('')).toBeUndefined();
  });
});
