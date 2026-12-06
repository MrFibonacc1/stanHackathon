// School inferred from a contact's company. LinkedIn's Connections export has no education for connections, but
// many list their university as their "company" (students, teaching and research assistants, staff). Such a tie
// is always marked inferred, never stated as fact. Pure.

const SCHOOL_WORDS = /\b(university|universite|universidad|universitat|college|polytechnic|polytechnique|institute of technology|school of (business|engineering|medicine|law|management|computer science)|secondary school|high school|collegiate institute|academy)\b/;
/** Organisations with a school word in the name that are not schools. */
const NOT_SCHOOLS = /\b(health network|hospital|credit union|painters|press|ventures|capital|consulting|recruit|college pro|driving|online academy|academy of (motion|recording)|khan academy)\b/;

/** Short names people write instead of the full one. Keys and values are cleaned (lowercase, no punctuation). */
const ALIASES: Record<string, string> = {
  'uoft': 'university of toronto', 'u of t': 'university of toronto', 'utoronto': 'university of toronto',
  'uwaterloo': 'university of waterloo', 'uw': 'university of waterloo',
  'ubc': 'university of british columbia', 'mcgill': 'mcgill university', 'uottawa': 'university of ottawa',
  'western': 'western university', 'uwo': 'western university', 'queens': 'queens university', 'tmu': 'toronto metropolitan university',
  'ryerson': 'toronto metropolitan university', 'ryerson university': 'toronto metropolitan university',
  'mit': 'massachusetts institute of technology', 'uiuc': 'university of illinois urbana champaign',
  'umass amherst': 'university of massachusetts amherst', 'ucla': 'university of california los angeles',
  'uc berkeley': 'university of california berkeley', 'nyu': 'new york university', 'cmu': 'carnegie mellon university',
  'georgia tech': 'georgia institute of technology', 'caltech': 'california institute of technology',
};

export const cleanSchool = (label: string): string => label.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/&/g, ' and ').replace(/['’`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

export interface KnownSchool { label: string; clean: string }

/** Schools from uploaders' own education, longest name first so "University of Waterloo" wins over "Waterloo". */
export function knownSchools(labels: Iterable<string>): KnownSchool[] {
  const seen = new Map<string, string>();
  for (const label of labels) {
    const clean = cleanSchool(label ?? '');
    if (clean.length >= 6 && !seen.has(clean)) seen.set(clean, label.trim());
  }
  return [...seen.entries()].map(([clean, label]) => ({ clean, label })).sort((a, b) => b.clean.length - a.clean.length);
}

/**
 * The school a contact's company names, or null. A known school (from someone's own education) wins and is
 * returned under that school's label, so both land in the same hub; otherwise a company that reads as a school
 * is its own school. "Carleton University - Sprott School of Business" -> "Carleton University".
 */
export function schoolFromCompany(company: string | undefined, known: KnownSchool[]): string | null {
  const c = cleanSchool(company ?? '');
  if (c.length < 3 || NOT_SCHOOLS.test(c)) return null;
  const padded = ` ${c} `;
  for (const k of known) if (padded.includes(` ${k.clean} `)) return k.label;
  const alias = ALIASES[c];
  if (alias) return known.find((k) => k.clean === alias)?.label ?? titleCase(alias);
  if (!SCHOOL_WORDS.test(c)) return null;
  // Keep the school part of "X University - Department of Y" / "X University | Lab".
  const head = ((company ?? '').split(/\s+[-–—|·:]\s+|,\s+/).find((part) => SCHOOL_WORDS.test(cleanSchool(part))) ?? company ?? '').trim();
  return coreName(head) || head || null;
}

/** Words after a school's name that name a part of it, not the school. */
const UNIT = /^(Athletics|Libraries|Library|Advancement|Department|School|College|Medical|Center|Centre|Master|Masters|Student|Students|Alumni|Faculty|Institute|Lab|Labs|Research|Career|Careers|Housing|Press|Health|Graduate|Undergraduate|Engineering|Business|Computer|Extension|Online|Libraries)$/;
/** "University of Michigan Athletics" -> "University of Michigan"; "The Data Mine-Purdue University" -> "Purdue University". */
function coreName(text: string): string | null {
  const of = text.match(/((?:[A-Z][\w'.]+ )?University of [A-Z][\w'.]+(?:[ -][A-Z][\w'.]+){0,2})/);
  if (of) {
    const words = of[1].split(' ');
    while (words.length > 3 && UNIT.test(words[words.length - 1])) words.pop();
    const cut = words.findIndex((w, i) => i > 2 && UNIT.test(w));
    return (cut > 0 ? words.slice(0, cut) : words).join(' ');
  }
  const named = text.match(/((?:[A-Z][\w'.&]+ ){1,3}(?:State |Polytechnic |Technical )?University)\b/);
  if (named) return named[1].replace(/^(The|At|And) /, '');
  return null;
}

const titleCase = (s: string) => s.replace(/\b[a-z]/g, (m) => m.toUpperCase()).replace(/\b(Of|And|The)\b/g, (m) => m.toLowerCase());

/**
 * True when the school tie is a guess for any of these people (taken from where they work, not from their own
 * education). Wording must then stay neutral: "ties to X", never "went to X".
 */
export function schoolGuessed(
  people: { get(id: string): { schoolInferred?: string } | undefined }, label: string | undefined, ...ids: string[]
): boolean {
  return !!label && ids.some((id) => people.get(id)?.schoolInferred === label);
}
