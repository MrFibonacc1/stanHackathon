// Read and save a member's match preferences (GET/POST /api/match-prefs). Server only.
import type { MatchPrefsResult } from '../api-client';
import { resolveId } from '../graph/traverse';
import { StoreError, checkMember, getStore } from '../store';
import { cleanPrefs, prefOptions, readPrefs, writePrefs } from './index';

async function member(viewerRaw: unknown) {
  const index = await getStore().getIndex();
  const id = typeof viewerRaw === 'string' ? resolveId(index, viewerRaw.trim().toLowerCase()) : undefined;
  if (!id || !index.people.get(id)?.isUploader) throw new StoreError('Only members who have added their web have match preferences.', 404);
  return { index, id };
}

export async function matchPrefsFor(viewerRaw: unknown): Promise<MatchPrefsResult> {
  const { index, id } = await member(viewerRaw);
  return { prefs: readPrefs(id), options: prefOptions(index, id) };
}

/** Members prove it with their token; seed personas may save without one (demo). */
export async function saveMatchPrefs(viewerRaw: unknown, token: unknown, prefsRaw: unknown): Promise<MatchPrefsResult> {
  const { index, id } = await member(viewerRaw);
  const m = checkMember(id, typeof token === 'string' ? token : null);
  if (!m || (!m.isSeed && !m.tokenOk)) throw new StoreError('That token does not match this member.', 403);
  writePrefs(id, cleanPrefs(prefsRaw));
  return { prefs: readPrefs(id), options: prefOptions(index, id) };
}
