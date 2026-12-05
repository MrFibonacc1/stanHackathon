// Field taxonomy: plain keyword data plus two small inference helpers. No LLM.
// Source: docs/plan/graph-model.md section 4.
import type { FieldId, Seniority } from './types';

export interface FieldDef {
  id: FieldId;
  label: string;
  /** A hit in the job title scores 2. */
  title: string[];
  /** A hit in the company name scores 1. */
  company: string[];
}

export const FIELDS: FieldDef[] = [
  {
    id: 'software', label: 'Software',
    title: ['software', 'engineer', 'engineering', 'developer', 'programmer', 'swe', 'frontend', 'front end',
      'backend', 'back end', 'full stack', 'fullstack', 'devops', 'sre', 'mobile', 'ios', 'android', 'qa', 'architect'],
    company: ['labs', 'software', 'technologies'],
  },
  {
    id: 'data_ai', label: 'Data & AI',
    title: ['data', 'machine learning', 'ml', 'ai', 'analytics', 'data scientist', 'nlp', 'deep learning', 'bi', 'quantitative'],
    company: ['ai', 'analytics'],
  },
  {
    id: 'product', label: 'Product',
    title: ['product manager', 'product owner', 'pm', 'product lead', 'program manager', 'technical program', 'head of product'],
    company: [],
  },
  {
    id: 'design', label: 'Design',
    title: ['designer', 'ux', 'ui', 'design', 'creative director', 'art director', 'illustrator', 'graphic', 'motion'],
    company: ['studio', 'design'],
  },
  {
    id: 'marketing', label: 'Marketing',
    title: ['marketing', 'growth', 'seo', 'brand', 'social media', 'content strategist', 'communications', 'pr', 'community', 'copywriter'],
    company: ['agency', 'media'],
  },
  {
    id: 'sales', label: 'Sales',
    title: ['sales', 'account executive', 'business development', 'bdr', 'sdr', 'partnerships', 'customer success', 'account manager'],
    company: [],
  },
  {
    id: 'finance', label: 'Finance',
    // "analyst" also counts here, but only together with a finance company (handled in inferFields).
    title: ['finance', 'investment', 'banker', 'banking', 'accountant', 'accounting', 'cpa', 'cfa', 'venture', 'vc',
      'private equity', 'wealth', 'trader', 'audit'],
    company: ['bank', 'capital', 'financial', 'rbc', 'td', 'bmo', 'cibc', 'scotiabank', 'ventures'],
  },
  {
    id: 'founder_exec', label: 'Founders & Execs',
    title: ['founder', 'co-founder', 'cofounder', 'ceo', 'entrepreneur', 'owner', 'managing partner'],
    company: [],
  },
  {
    id: 'creator_media', label: 'Creators & Media',
    title: ['creator', 'influencer', 'youtuber', 'photographer', 'videographer', 'filmmaker', 'editor', 'journalist',
      'podcast', 'producer', 'writer', 'streamer'],
    company: ['productions', 'films', 'records'],
  },
  {
    id: 'health', label: 'Health',
    title: ['nurse', 'physician', 'doctor', 'md', 'medical', 'clinical', 'pharmacist', 'dentist', 'healthcare', 'biotech', 'therapist'],
    company: ['hospital', 'health', 'clinic', 'pharma'],
  },
  {
    id: 'education_research', label: 'Education & Research',
    title: ['teacher', 'professor', 'lecturer', 'teaching assistant', 'tutor', 'phd', 'postdoc', 'researcher', 'instructor'],
    company: ['university', 'college', 'school', 'institute'],
  },
  {
    id: 'ops_people', label: 'Operations & People',
    title: ['operations', 'hr', 'recruiter', 'talent', 'people', 'supply chain', 'logistics', 'project manager',
      'consultant', 'strategy', 'chief of staff'],
    company: ['consulting', 'staffing'],
  },
];

export const FIELD_IDS: FieldId[] = FIELDS.map((f) => f.id);

export const FIELD_LABELS: Record<FieldId, string> = Object.fromEntries(
  FIELDS.map((f) => [f.id, f.label]),
) as Record<FieldId, string>;

export function isFieldId(value: string): value is FieldId {
  return (FIELD_IDS as string[]).includes(value);
}

/** Lowercase and reduce to space-separated tokens, so keywords only match whole words. */
function tokenText(raw: string | undefined | null): string {
  if (!raw) return '';
  return raw.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Whole-token (or whole-phrase) containment: "ai" never matches inside "maintain". */
function hasKeyword(text: string, keyword: string): boolean {
  if (!text) return false;
  return ` ${text} `.includes(` ${tokenText(keyword)} `);
}

/** Top 2 fields with a score of at least 2 (title hit = 2, company hit = 1). */
export function inferFields(position?: string | null, company?: string | null): FieldId[] {
  const title = tokenText(position);
  const comp = tokenText(company);
  if (!title && !comp) return [];

  const scored: { id: FieldId; score: number; order: number }[] = [];
  FIELDS.forEach((field, order) => {
    let score = 0;
    for (const kw of field.title) if (hasKeyword(title, kw)) score += 2;
    let companyHit = false;
    for (const kw of field.company) {
      if (hasKeyword(comp, kw)) {
        score += 1;
        companyHit = true;
      }
    }
    if (field.id === 'finance' && companyHit && hasKeyword(title, 'analyst')) score += 2;
    if (score >= 2) scored.push({ id: field.id, score, order });
  });

  scored.sort((a, b) => b.score - a.score || a.order - b.order);
  return scored.slice(0, 2).map((s) => s.id);
}

const SENIORITY_RULES: { level: Seniority; keywords: string[] }[] = [
  { level: 'founder', keywords: ['founder', 'co-founder', 'cofounder', 'owner'] },
  { level: 'exec', keywords: ['ceo', 'cto', 'cfo', 'coo', 'cmo', 'chief', 'vp', 'vice president', 'president'] },
  { level: 'director', keywords: ['director', 'head of'] },
  { level: 'manager', keywords: ['manager', 'lead'] },
  { level: 'student', keywords: ['intern', 'student', 'candidate'] },
];

/** Undefined when there is no title at all; otherwise falls back to "ic". */
export function inferSeniority(position?: string | null): Seniority | undefined {
  // "Product Owner" is a role name, not ownership of a business.
  const title = tokenText(position).replace(/\bproduct owner\b/g, 'product');
  if (!title) return undefined;
  for (const rule of SENIORITY_RULES) {
    if (rule.keywords.some((kw) => hasKeyword(title, kw))) return rule.level;
  }
  return 'ic';
}
