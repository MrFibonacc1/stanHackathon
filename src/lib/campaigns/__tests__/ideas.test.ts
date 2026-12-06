import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { campaignIdeas, pickIdea } from '../ideas';
import type { Campaign, PersonLite } from '../../api-client';

const campaign = { id: 'ideas-test', title: 'Hide in plain sight', brand: 'Meccha Chameleon', brief: 'An indie hide and seek game where you paint yourself to blend in. Film a round with friends.', niche: 'creator_media', category: 'gaming', reward: 'x', introBonus: 'y', createdAt: '2026-12-01T00:00:00Z' } as Campaign;
const mates: PersonLite[] = [{ id: 'li:jay-patel-live', name: 'Jay Patel', isUploader: true }];
let tmp: string;
const saved = process.env.ANTHROPIC_API_KEY;
beforeAll(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'weft-ideas-')); process.env.WEFT_DATA_DIR = tmp; delete process.env.ANTHROPIC_API_KEY; });
afterAll(() => { delete process.env.WEFT_DATA_DIR; if (saved) process.env.ANTHROPIC_API_KEY = saved; fs.rmSync(tmp, { recursive: true, force: true }); });

describe('campaign ideas', () => {
  it('gives 4-5 solo ideas from templates without an AI key, mentioning the brand', async () => {
    const r = await campaignIdeas(campaign, 'li:noah-brooks-plans', 'solo', [], { generate: async () => null });
    expect(r.source).toBe('template');
    expect(r.ideas.length).toBeGreaterThanOrEqual(4);
    expect(r.ideas.length).toBeLessThanOrEqual(5);
    expect(r.ideas[0].beats.length).toBeGreaterThanOrEqual(4);
    expect(JSON.stringify(r.ideas)).toContain('Meccha Chameleon');
  });
  it('team ideas name the teammate', async () => {
    const r = await campaignIdeas(campaign, 'li:noah-brooks-plans', 'team', mates, { generate: async () => null });
    expect(JSON.stringify(r.ideas)).toContain('Jay');
  });
  it('uses valid AI ideas, and a pick is saved and returned', async () => {
    const ai = JSON.stringify({ ideas: [1, 2, 3, 4].map((i) => ({ title: `Idea ${i}`, format: 'POV', hook: 'Hook line', beats: ['a', 'b', 'c', 'd'], why: 'Because.' })) });
    const r = await campaignIdeas({ ...campaign, id: 'ideas-ai' }, 'li:noah-brooks-plans', 'solo', [], { generate: async () => ai });
    expect(r.source).toBe('ai');
    const picked = pickIdea('ideas-ai', 'li:noah-brooks-plans', 'solo', r.ideas[1].id);
    expect(picked.picked).toBe(r.ideas[1].id);
    expect((await campaignIdeas({ ...campaign, id: 'ideas-ai' }, 'li:noah-brooks-plans', 'solo', [])).picked).toBe(r.ideas[1].id);
    expect(() => pickIdea('ideas-ai', 'li:noah-brooks-plans', 'solo', 'nope')).toThrow(/not in your list/);
  });
});
