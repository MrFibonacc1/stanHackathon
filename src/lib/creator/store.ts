// Creator profiles on disk: <WEFT_DATA_DIR or ./data>/creators/<member>.json, one file per member.
// Holds the tagged posts (trimmed, see posts.ts), corrections and Nango connection ids. Never OAuth tokens.
// Must not import the graph store: the store reads niches from here when it builds the index.
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { CampaignCategoryId, CreatorPlatform, CreatorPost, NicheProfile, PostTag } from '../api-client';
import type { PersonId } from '../types';
import type { StoredCorrection } from './tagger';
import { mirrorWrite } from '../data/files';

export interface CreatorRecord {
  version: 1;
  personId: PersonId;
  /** Nango connection per platform, recorded from the signed auth webhook. */
  connections: Partial<Record<CreatorPlatform, { connectionId: string; connectedAt: string }>>;
  bio?: string;
  posts: CreatorPost[];
  tags: PostTag[];
  source?: 'ai' | 'keywords';
  corrections: StoredCorrection[];
  profile?: NicheProfile;
}

export function creatorsDir(): string {
  const dataDir = process.env.WEFT_DATA_DIR ? path.resolve(process.env.WEFT_DATA_DIR) : path.join(process.cwd(), 'data');
  return path.join(dataDir, 'creators');
}
function fileFor(id: PersonId): string {
  return path.join(creatorsDir(), `${encodeURIComponent(id).replace(/\*/g, '%2A').slice(0, 200)}.json`);
}

export function emptyRecord(personId: PersonId): CreatorRecord {
  return { version: 1, personId, connections: {}, posts: [], tags: [], corrections: [] };
}

export function loadCreator(personId: PersonId): CreatorRecord | null {
  try {
    const data = JSON.parse(fs.readFileSync(fileFor(personId), 'utf8')) as CreatorRecord;
    if (!data || data.version !== 1 || data.personId !== personId) return null;
    return { ...emptyRecord(personId), ...data };
  } catch { return null; }
}

export function saveCreator(record: CreatorRecord): void {
  const file = fileFor(record.personId);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(record));
  fs.renameSync(tmp, file);
  mirrorWrite(file);
}

/** Main + secondary niches of every member with a profile, main first. Read by the graph store for interest hubs and fit. */
export function readCreatorNiches(): Map<PersonId, CampaignCategoryId[]> {
  const out = new Map<PersonId, CampaignCategoryId[]>();
  let files: string[] = [];
  try { files = fs.readdirSync(creatorsDir()).filter((f) => f.endsWith('.json')); } catch { return out; }
  for (const f of files) {
    try {
      const r = JSON.parse(fs.readFileSync(path.join(creatorsDir(), f), 'utf8')) as CreatorRecord;
      if (r?.version !== 1 || typeof r.personId !== 'string' || !r.profile?.main) continue;
      out.set(r.personId, [r.profile.main.niche, ...(r.profile.secondary ?? []).map((s) => s.niche)]);
    } catch { /* unreadable file: skip */ }
  }
  return out;
}
