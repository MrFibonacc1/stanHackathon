// City and metro-area keys, shared by People to meet and match preferences.

/** Towns that count as one metro area. */
const METROS: string[][] = [
  ['toronto', 'mississauga', 'brampton', 'markham', 'vaughan', 'scarborough', 'north york', 'etobicoke', 'richmond hill', 'oakville', 'pickering', 'ajax'],
  ['vancouver', 'burnaby', 'surrey', 'richmond', 'north vancouver'],
  ['new york', 'brooklyn', 'queens', 'manhattan', 'bronx', 'jersey city'],
  ['san francisco', 'oakland', 'san jose', 'palo alto', 'berkeley', 'mountain view'],
  ['los angeles', 'santa monica', 'pasadena', 'long beach', 'burbank'],
  ['kitchener', 'waterloo', 'cambridge'],
];
/** "Greater Toronto Area, Canada" -> "toronto"; null when there is no usable city. */
export function cityKey(location: string | undefined): string | null {
  const c = (location ?? '').toLowerCase().split(',')[0].replace(/\b(greater|metropolitan|metro|area|region|city of|bay)\b/g, ' ').replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!c) return null;
  return METROS.find((m) => m.includes(c))?.[0] ?? c;
}
