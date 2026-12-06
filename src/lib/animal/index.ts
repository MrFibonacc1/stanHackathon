// A personal animal for everyone, used as their picture when they have not uploaded one.
// Pure and safe on the client: it needs only what a PersonLite carries (id, name, role, company), so any list
// can show it without another request. The same person always gets the same animal.
// Species comes from the kind of work they do, build from how senior the role reads, colour from their id.

export type AnimalSpecies =
  | 'fox' | 'octopus' | 'dolphin' | 'lion' | 'parrot' | 'owl' | 'rabbit' | 'peacock' | 'bear' | 'beaver'
  | 'cat' | 'fish' | 'turtle' | 'penguin' | 'wolf' | 'bee';
export type AnimalBuild = 'small' | 'tall' | 'strong' | 'round';

export interface PersonalAnimal {
  species: AnimalSpecies;
  label: string;                 // "Fox"
  build: AnimalBuild;
  /** Body colour and a lighter accent, as CSS colours that read on light and dark backgrounds. */
  color: string;
  accent: string;
  /** One plain line on why, from their own role: "Builds things: Software Engineer". */
  why: string;
}

export interface AnimalInput { id: string; name?: string; position?: string; company?: string; headline?: string }

const FAMILIES: { species: AnimalSpecies; label: string; trait: string; words: RegExp }[] = [
  { species: 'lion', label: 'Lion', trait: 'Leads the pack', words: /\b(founder|co-?founder|ceo|cto|coo|cfo|chief|president|owner|partner|vp|vice president|head of|director|executive)\b/ },
  { species: 'fox', label: 'Fox', trait: 'Builds things', words: /\b(engineer|developer|programmer|software|devops|sre|architect|full ?stack|backend|frontend|firmware|hardware|robotics)\b/ },
  { species: 'cat', label: 'Cat', trait: 'Curious about data', words: /\b(data|analyst\w*|analytics|scientist|machine learning|ml|ai|research|researcher|statistic\w*|quant)\b/ },
  { species: 'octopus', label: 'Octopus', trait: 'Makes things look right', words: /\b(design|designer|ux|ui|artist|illustrat\w*|animator\w*|creative|architect\w*|photograph\w*)\b/ },
  { species: 'parrot', label: 'Parrot', trait: 'Makes content people watch', words: /\b(creator|content|youtuber|streamer|influencer|video|film|editor|producer|journalist|writer|podcast|host|media)\b/ },
  { species: 'peacock', label: 'Peacock', trait: 'Gets things noticed', words: /\b(marketing|marketer|brand|growth|social media|communications|pr|public relations|advertis\w*|seo|campaign)\b/ },
  { species: 'dolphin', label: 'Dolphin', trait: 'Brings people together', words: /\b(sales|account|business development|bd|recruit\w*|talent|partnership\w*|customer|success|community|hr|human resources|people)\b/ },
  { species: 'owl', label: 'Owl', trait: 'Thinks before acting', words: /\b(finance|financial|accountant|accounting|audit\w*|bank\w*|invest\w*|consult\w*|strategy|legal|lawyer|counsel|professor|teacher|lecturer|educat\w*)\b/ },
  { species: 'beaver', label: 'Beaver', trait: 'Keeps things running', words: /\b(operations|ops|project manager|program manager|product manager|product owner|logistics|supply|manager|coordinator|administrator|admin)\b/ },
  { species: 'bear', label: 'Bear', trait: 'Looks after people', words: /\b(nurse|doctor|physician|medical|health|care|therap\w*|pharmac\w*|clinic\w*|support|social work)\b/ },
  { species: 'rabbit', label: 'Rabbit', trait: 'Just getting started', words: /\b(student|intern|trainee|apprentice|graduate|undergrad|co-?op|junior)\b/ },
];
const ANY: { species: AnimalSpecies; label: string; trait: string }[] = [
  { species: 'fish', label: 'Fish', trait: 'Goes with the flow' },
  { species: 'turtle', label: 'Turtle', trait: 'Steady and patient' },
  { species: 'penguin', label: 'Penguin', trait: 'Good in a group' },
  { species: 'wolf', label: 'Wolf', trait: 'Loyal to the team' },
  { species: 'bee', label: 'Bee', trait: 'Always busy' },
];
const HUES = [205, 330, 150, 265, 25, 45, 175, 355, 95, 230];

/** Small stable hash of a string (FNV-1a), so the same person always gets the same picks. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

export function personalAnimal(p: AnimalInput): PersonalAnimal {
  const role = `${p.position ?? ''} ${p.headline ?? ''}`.toLowerCase();
  const h = hash(p.id || p.name || 'someone');
  // The earliest role word in the title wins ("Software Engineer Intern" reads as an engineer first), except
  // that a starting-out word always makes a rabbit only when nothing else matches.
  const found = FAMILIES.filter((f) => f.species !== 'rabbit').map((f) => ({ f, at: role.search(f.words) })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at)[0]?.f
    ?? (FAMILIES.find((f) => f.species === 'rabbit')!.words.test(role) ? FAMILIES.find((f) => f.species === 'rabbit')! : undefined);
  const pick = found ?? ANY[h % ANY.length];
  const build: AnimalBuild =
    /\b(intern|student|trainee|junior|apprentice|assistant|co-?op)\b/.test(role) ? 'small'
    : /\b(senior|staff|principal|lead|head|director|vp|chief|founder|ceo|cto|president|partner)\b/.test(role) ? (h % 2 ? 'strong' : 'tall')
    : (['round', 'tall', 'small', 'strong'] as const)[(h >>> 8) % 4];
  const hue = HUES[(h >>> 4) % HUES.length];
  const title = (p.position ?? p.headline ?? '').trim();
  return {
    species: pick.species, label: pick.label, build,
    color: `hsl(${hue} 72% 58%)`, accent: `hsl(${hue} 80% 82%)`,
    why: found && title ? `${pick.trait}: ${title}` : pick.trait,
  };
}
