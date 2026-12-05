// Private copies of the slug / username normalizers (the engine agent owns
// src/lib/normalize.ts; the coordinator de-duplicates later). Same behaviour.

const IG_RE = /^[a-z0-9._]{1,30}$/;
const IG_RESERVED = new Set(['p', 'reel', 'reels', 'explore', 'stories', 'accounts', 'direct', 'tv', '_u']);

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** "https://www.linkedin.com/in/Ali-K/" -> "ali-k". Accepts a bare slug too. */
export function liSlugFromUrl(urlOrSlug: string): string | null {
  if (typeof urlOrSlug !== 'string') return null;
  let raw = urlOrSlug.trim();
  if (!raw) return null;
  let slug: string | null = null;
  const looksLikeUrl = /linkedin\.com/i.test(raw) || /^https?:\/\//i.test(raw);
  if (looksLikeUrl) {
    if (!/^https?:\/\//i.test(raw)) raw = 'https://' + raw.replace(/^\/+/, '');
    try {
      const u = new URL(raw);
      if (!/(^|\.)linkedin\.com$/i.test(u.hostname)) return null;
      const m = u.pathname.match(/\/in\/([^/]+)/i);
      if (!m) return null;
      slug = m[1];
    } catch {
      return null;
    }
  } else {
    // bare slug, maybe typed as "/in/ali-k/" or "in/ali-k" or "@ali-k"
    const m = raw.match(/(?:^|\/)in\/([^/?#]+)/i);
    slug = m ? m[1] : raw.replace(/^@/, '').replace(/^\/+|\/+$/g, '');
    if (/[\s/?#]/.test(slug)) return null;
  }
  slug = safeDecode(slug).trim().replace(/\/+$/, '').normalize('NFC').toLowerCase();
  if (!slug || /\s/.test(slug)) return null;
  return slug;
}

/** "@Ali.K" or a profile URL -> "ali.k". */
export function igUsername(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  let s = raw.trim();
  if (!s) return null;
  if (/instagram\.com/i.test(s) || /^https?:\/\//i.test(s)) {
    if (!/^https?:\/\//i.test(s)) s = 'https://' + s.replace(/^\/+/, '');
    try {
      const u = new URL(s);
      if (!/(^|\.)instagram\.com$/i.test(u.hostname)) return null;
      const segs = u.pathname.split('/').filter(Boolean);
      if (segs[0] === '_u') segs.shift();
      s = segs[0] ?? '';
      // Links to posts, reels, login pages etc. are not profiles (the HTML export has a few).
      if (IG_RESERVED.has(s.toLowerCase())) return null;
    } catch {
      return null;
    }
  }
  s = safeDecode(s).replace(/^@+/, '').replace(/\/+$/, '').trim().toLowerCase();
  return IG_RE.test(s) ? s : null;
}

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)+/gi;
const PHONE_RE = /(?:\+|\b)\d[\d\s().-]{8,}\d\b/g;

/** Trim, collapse whitespace, NFC, and remove anything that looks like an email or phone number. */
export function cleanText(v: unknown): string {
  if (typeof v !== 'string') return '';
  let s = v;
  if (s.includes('@')) s = s.replace(EMAIL_RE, '');
  if (/\d{4}/.test(s)) s = s.replace(PHONE_RE, (m) => (m.replace(/\D/g, '').length >= 9 ? '' : m));
  return s.replace(/\s+/g, ' ').trim().normalize('NFC');
}

export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}
