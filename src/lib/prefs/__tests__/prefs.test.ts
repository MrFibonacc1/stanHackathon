// Match preferences and growth-campaign groups, against the real seed personas.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { GrowthCampaign } from '../../api-client';
import { matchesFor } from '../../circle';
import { findGrowthPartners } from '../../growth/match';
import { discoverGrowthCampaigns } from '../../growth';
import { saveGrowth } from '../../growth/store';
import { getStore } from '../../store';
import { groupSuggestions, groupView, inviteToGroup, respondToGroup } from '../../teams/group';
import { groupCampaign, groupHref } from '../../teams/group-campaign';
import { cleanPrefs, prefBoost, prefMatcher, prefOptions, readPrefs, writePrefs } from '..';
import { matchPrefsFor, saveMatchPrefs } from '../api';

const LENA = 'li:lena-park-films', MAYA = 'li:maya-chen-to';

let tmp: string;
beforeAll(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'weft-prefs-')); process.env.WEFT_DATA_DIR = tmp; });
beforeEach(() => { for (const f of fs.readdirSync(tmp)) fs.rmSync(path.join(tmp, f), { force: true }); });
afterAll(() => { delete process.env.WEFT_DATA_DIR; fs.rmSync(tmp, { recursive: true, force: true }); });

describe('match preferences', () => {
  it('keeps only known fields', () => {
    expect(cleanPrefs({ near: true, sameSchool: 'yes', schools: ['  Carleton  University ', 3, ''], niches: ['comedy', 'nope'], strict: true, extra: 1 }))
      .toEqual({ near: true, schools: ['Carleton University'], niches: ['comedy'], strict: true });
    expect(cleanPrefs(null)).toEqual({});
  });

  it('saves per member and returns the options from their own data', async () => {
    expect((await matchPrefsFor(LENA)).prefs).toEqual({});
    const saved = await saveMatchPrefs(LENA, undefined, { sameCompany: true, strict: false });
    expect(saved.prefs).toEqual({ sameCompany: true });
    expect(readPrefs(LENA)).toEqual({ sameCompany: true });
    expect(readPrefs(MAYA)).toEqual({});
    expect(Array.isArray(saved.options.schools) && Array.isArray(saved.options.companies)).toBe(true);
    await expect(matchPrefsFor('li:nobody-here')).rejects.toMatchObject({ status: 404 });
  });

  it('is off until something is turned on, and boosts by hits', async () => {
    const index = await getStore().getIndex();
    expect(prefMatcher(index, LENA, {})).toBeNull();
    expect(prefBoost([])).toBe(1);
    expect(prefBoost(['a', 'b', 'c', 'd'])).toBeCloseTo(1.45);
  });

  it('same company: hits name the company, and strict keeps only people who match', async () => {
    const index = await getStore().getIndex();
    const companies = prefOptions(index, LENA).companies;
    if (!companies.length) return;
    const m = prefMatcher(index, LENA, { sameCompany: true })!;
    const open = findGrowthPartners(index, LENA, 'comedy', 12);
    writePrefs(LENA, { sameCompany: true, strict: true });
    const strict = findGrowthPartners(index, LENA, 'comedy', 12);
    expect(strict.length).toBeLessThanOrEqual(open.length);
    for (const p of strict) {
      expect(p.prefHits?.length).toBeGreaterThan(0);
      expect(m.hits(p.person.id)).toEqual(p.prefHits);
      expect(companies).toEqual(expect.arrayContaining(p.prefHits!));
    }
    const people = await matchesFor(LENA, { limit: 20 });
    expect(people.every((x) => (x.prefHits?.length ?? 0) > 0)).toBe(true);
  });

  it('niche preference marks people in that niche', async () => {
    const index = await getStore().getIndex();
    writePrefs(LENA, { niches: ['comedy'] });
    const partners = findGrowthPartners(index, LENA, 'comedy', 12);
    expect(partners.some((p) => p.prefHits?.includes('Comedy'))).toBe(true);
  });
});

describe('groups on growth campaigns', () => {
  const growth = (): GrowthCampaign => ({
    id: 'g_testgrowth01', createdAt: '2026-12-01T00:00:00.000Z', owner: { id: LENA, name: 'Lena Park', isUploader: true },
    category: 'comedy', platforms: ['tiktok'], matches: [], source: 'template',
  });

  it('uses the same group calls with the growth id', async () => {
    saveGrowth({ campaign: growth(), history: {} });
    const found = await groupCampaign('g_testgrowth01');
    expect(found?.campaign).toMatchObject({ id: 'g_testgrowth01', category: 'comedy' });
    expect(found?.prefer).toEqual([LENA]);
    expect(await groupCampaign('g_missing0000')).toBeNull();
    expect(groupHref('g_testgrowth01')).toBe('/campaigns/grow/g_testgrowth01');
    expect(groupHref('some-brand-campaign')).toBe('/campaigns/some-brand-campaign');

    const c = found!.campaign;
    const g = await inviteToGroup(c, LENA, undefined, MAYA);
    expect(g.members.map((m) => [m.person.id, m.status])).toEqual([[LENA, 'leader'], [MAYA, 'invited']]);
    const joined = await respondToGroup(c, MAYA, undefined, g.groupId, true);
    expect(joined.members.map((m) => m.status)).toEqual(['leader', 'joined']);
    expect(joined.compatibility?.score).toBeGreaterThan(0);
    expect((await groupView(c, LENA)).campaignId).toBe('g_testgrowth01');
    const list = await discoverGrowthCampaigns(MAYA);
    expect(list).toMatchObject([{ id: 'g_testgrowth01', mine: false, joined: true, invited: false, openSpots: 2 }]);
    expect(list[0].members.map((m) => m.id)).toEqual([LENA, MAYA]);
    expect('matches' in list[0]).toBe(false);
    expect(await discoverGrowthCampaigns(LENA, 'gaming')).toEqual([]);
    const { suggestions } = await groupSuggestions(c, LENA, 6, { prefer: found!.prefer });
    expect(suggestions.every((s) => s.person.id !== MAYA && s.person.id !== LENA)).toBe(true);
  });
});
