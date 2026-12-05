// Identity and hub normalizers. Source: docs/plan/graph-model.md sections 2 and 4.
import { FIELDS } from './taxonomy';
import type { HubId, HubKind, IdentityKey, ParsedUpload, PersonId } from './types';

/** "https://www.linkedin.com/in/Ali-K/?x=1" -> "ali-k". Also accepts a bare slug. */
export function liSlugFromUrl(urlOrSlug: string): string | null {
  if (typeof urlOrSlug !== 'string') return null;
  let s = urlOrSlug.trim();
  if (!s) return null;
  try {
    s = decodeURIComponent(s);
  } catch {
    /* keep the raw text when it is not valid percent-encoding */
  }
  s = s.toLowerCase().split(/[?#]/)[0];

  let slug: string;
  const match = s.match(/(?:^|\/)in\/([^/]+)/);
  if (match) slug = match[1];
  else if (s.includes('/') || s.includes('linkedin.com')) return null; // a URL, but not a profile URL
  else slug = s;

  slug = slug.replace(/^@+/, '').trim();
  // "|" and ">" are separators in edge ids, so they can never be part of a slug.
  if (!slug || /[\s/|>]/.test(slug)) return null;
  return slug;
}

const IG_RESERVED = new Set(['p', 'reel', 'reels', 'explore', 'stories', 'accounts', 'direct', 'tv']);

/** "@Ali.K" or "https://instagram.com/Ali.K/" -> "ali.k". */
export function igUsername(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  let s = raw.trim().toLowerCase();
  if (!s) return null;
  const at = s.indexOf('instagram.com/');
  if (at >= 0) {
    // "instagram.com/_u/<name>" is the app-link form newer exports (and the upload form) use.
    s = s.slice(at + 'instagram.com/'.length).replace(/^_u\//, '').split(/[/?#]/)[0];
    if (IG_RESERVED.has(s)) return null;
  }
  s = s.replace(/^@+/, '').replace(/\.+$/, '');
  if (!/^[a-z0-9._]{1,30}$/.test(s)) return null;
  return s;
}

export function liKey(slug: string): IdentityKey {
  return `li:${slug.trim().toLowerCase()}`;
}

export function igKey(username: string): IdentityKey {
  return `ig:${username.trim().toLowerCase()}`;
}

/** LinkedIn key if present, else Instagram key. Throws when the uploader gave neither. */
export function uploaderIdFor(u: ParsedUpload['uploader']): PersonId {
  const slug = u.linkedin ? liSlugFromUrl(u.linkedin) : null;
  if (slug) return liKey(slug);
  const handle = u.instagram ? igUsername(u.instagram) : null;
  if (handle) return igKey(handle);
  throw new Error('An uploader needs a LinkedIn profile URL or an Instagram handle.');
}

// ---------- hubs ----------

const JUNK_LABELS = new Set([
  'self employed', 'selfemployed', 'self', 'freelance', 'freelancer', 'freelancing', 'independent',
  'stealth', 'stealth startup', 'stealth mode', 'confidential', 'n a', 'na', 'none', 'null', 'unknown',
  'student', 'unemployed', 'retired', 'various', 'tbd', 'private', 'personal', 'home', 'open to work',
]);

/** Dropped from the end of company names (repeatedly), e.g. "Shopify Inc." -> "shopify". */
const COMPANY_SUFFIXES = new Set([
  'inc', 'incorporated', 'ltd', 'llc', 'llp', 'corp', 'corporation', 'co', 'company', 'limited', 'canada', 'group',
]);

const COMPANY_ALIASES: Record<string, string> = {
  'royal bank of canada': 'rbc',
  'rbc royal bank': 'rbc',
  'rbc capital markets': 'rbc',
  'td bank': 'td',
  'td bank group': 'td',
  'td canada trust': 'td',
  'toronto dominion bank': 'td',
  'bank of montreal': 'bmo',
  'bmo financial': 'bmo',
  'bmo financial group': 'bmo',
  'canadian imperial bank of commerce': 'cibc',
  'bank of nova scotia': 'scotiabank',
  'facebook': 'meta',
  'meta platforms': 'meta',
  'amazon com': 'amazon',
  'alphabet': 'google',
};

const SCHOOL_ALIASES: Record<string, string> = {
  'u of t': 'university of toronto',
  'uoft': 'university of toronto',
  'utoronto': 'university of toronto',
  'university of toronto st george': 'university of toronto',
  'toronto metropolitan university': 'tmu',
  'toronto metropolitan': 'tmu',
  'ryerson university': 'tmu',
  'ryerson': 'tmu',
  'uwaterloo': 'university of waterloo',
  'waterloo': 'university of waterloo',
  'uw': 'university of waterloo',
  'university of western ontario': 'western university',
  'western': 'western university',
  'uwo': 'western university',
  'mcmaster': 'mcmaster university',
  'queens': 'queens university',
  'mcgill': 'mcgill university',
  'ubc': 'university of british columbia',
  'york': 'york university',
  'yorku': 'york university',
  'mit': 'massachusetts institute of technology',
};

const DEGREE_ALIASES: Record<string, string> = {
  'cs': 'computer science',
  'comp sci': 'computer science',
  'compsci': 'computer science',
  'computer sciences': 'computer science',
  'ece': 'electrical and computer engineering',
  'econ': 'economics',
  'bba': 'business administration',
  'business': 'business administration',
  'commerce': 'business administration',
};

function cleanLabel(label: string): string {
  return label
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // accents
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** "hub:<kind>:<slug>", or null when the label is junk ("Self-employed", "N/A", empty). */
export function hubSlug(kind: HubKind, label: string): HubId | null {
  if (typeof label !== 'string') return null;
  if (kind === 'follows') {
    // Keyed by the exact username: "ali.k" and "ali_k" are different accounts.
    const handle = igUsername(label);
    return handle ? `hub:follows:${handle}` : null;
  }
  let s = cleanLabel(label);
  if (!s || JUNK_LABELS.has(s)) return null;

  if (kind === 'field') {
    // Field hubs are keyed by FieldId; accept either the id ("data_ai") or its label ("Data & AI").
    const field = FIELDS.find((f) => cleanLabel(f.id) === s || cleanLabel(f.label) === s);
    return field ? `hub:field:${field.id}` : null;
  }

  s = s.replace(/^the /, '');
  if (kind === 'company') {
    if (COMPANY_ALIASES[s]) s = COMPANY_ALIASES[s];
    const tokens = s.split(' ');
    while (tokens.length > 1 && COMPANY_SUFFIXES.has(tokens[tokens.length - 1])) tokens.pop();
    s = tokens.join(' ');
    if (COMPANY_ALIASES[s]) s = COMPANY_ALIASES[s];
  } else if (kind === 'school') {
    if (SCHOOL_ALIASES[s]) s = SCHOOL_ALIASES[s];
  } else if (kind === 'degree') {
    if (DEGREE_ALIASES[s]) s = DEGREE_ALIASES[s];
  }

  if (!s || JUNK_LABELS.has(s)) return null;
  return `hub:${kind}:${s.replace(/ /g, '-')}`;
}
