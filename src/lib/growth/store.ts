// Growth campaigns on disk: <WEFT_DATA_DIR or ./data>/growth.json. Server only.
// Each record keeps the public campaign plus, per partner, which videos and formats earlier idea rounds used
// (so regenerating gives different ideas). The history never leaves the server.
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { GrowthCampaign } from '../api-client';
import type { PersonId } from '../types';
import type { IdeaHistory } from './ideas';
import { mirrorWrite } from '../data/files';

export interface StoredGrowth { campaign: GrowthCampaign; history: Record<PersonId, IdeaHistory> }
interface GrowthFile { version: 1; items: StoredGrowth[] }

/** Oldest records are dropped beyond this, so the file stays small. */
export const MAX_STORED = 500;

export function growthFile(): string {
  const dataDir = process.env.WEFT_DATA_DIR ? path.resolve(process.env.WEFT_DATA_DIR) : path.join(process.cwd(), 'data');
  return path.join(dataDir, 'growth.json');
}

function readAll(): StoredGrowth[] {
  try {
    const data = JSON.parse(fs.readFileSync(growthFile(), 'utf8')) as GrowthFile;
    return data?.version === 1 && Array.isArray(data.items) ? data.items.filter((x) => x?.campaign?.id) : [];
  } catch { return []; }
}

function writeAll(items: StoredGrowth[]): void {
  const file = growthFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  const body: GrowthFile = { version: 1, items: items.slice(-MAX_STORED) };
  fs.writeFileSync(tmp, JSON.stringify(body));
  fs.renameSync(tmp, file);
  mirrorWrite(file);
}

export function newGrowthId(): string {
  return `g_${randomBytes(8).toString('base64url')}`;
}

export function isGrowthId(id: unknown): id is string {
  return typeof id === 'string' && /^g_[A-Za-z0-9_-]{4,40}$/.test(id);
}

/** Inserts or replaces by id. */
export function saveGrowth(record: StoredGrowth): void {
  const items = readAll().filter((x) => x.campaign.id !== record.campaign.id);
  items.push(record);
  writeAll(items);
}

export function loadGrowth(id: string): StoredGrowth | null {
  return readAll().find((x) => x.campaign.id === id) ?? null;
}

/** The owner's campaigns, newest first. */
export function listGrowthByOwner(ownerId: PersonId): GrowthCampaign[] {
  return readAll().filter((x) => x.campaign.owner.id === ownerId).map((x) => x.campaign)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
}

/** Every growth campaign, newest first. */
export function listAllGrowth(): GrowthCampaign[] {
  return readAll().map((x) => x.campaign).sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
}

export function deleteGrowth(id: string): boolean {
  const items = readAll();
  const next = items.filter((x) => x.campaign.id !== id);
  if (next.length === items.length) return false;
  writeAll(next);
  return true;
}
