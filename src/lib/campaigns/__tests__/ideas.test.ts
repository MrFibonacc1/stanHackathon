import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { campaignIdeas, pickIdea } from '../ideas';
import type { Campaign } from '../../api-client';
import type { CastMember } from '../ideas';

const campaign = { id: 'ideas-test', title: 'Hide in plain sight', brand: 'Meccha Chameleon', brief: 'An indie hide and seek game where you paint yourself to blend in. Film a round with friends.', niche: 'creator_media', category: 'gaming', reward: 'x', introBonus: 'y', createdAt: '2026-12-01T00:00:00Z' } as Campaign;
const cast: CastMember[] = [
  { name: 'Noah Brooks', role: { id: 'skeptic', label: 'The skeptic', why: '' } },
  { name: 'Jay Patel', role: { id: 'hype', label: 'The hype', why: '' } },
  { name: 'Ava Martin', role: { id: 'wildcard', label: 'The wildcard', why: '' } },
];
let tmp: string;
const saved = process.env.ANTHROPIC_API_KEY;
beforeAll(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'weft-ideas-')); process.env.WEFT_DATA_DIR = tmp; delete process.env.ANTHROPIC_API_KEY; });
afterAll(() => { delete process.env.WEFT_DATA_DIR; if (saved) process.env.ANTHROPIC_API_KEY = saved; fs.rmSync(tmp, { recursive: true, force: true }); });

describe('campaign ideas', () => {
  it('gives 4-5 solo ideas from templates without an AI key, mentioning the brand', async () => {
    const r = await campaignIdeas(campaign, 'li:noah-brooks-takes', 'solo', [], { generate: async () => null });
    expect(r.source).toBe('template');
    expect(r.ideas.length).toBeGreaterThanOrEqual(4);
    expect(r.ideas.length).toBeLessThanOrEqual(5);
    expect(r.ideas[0].beats.length).toBeGreaterThanOrEqual(4);
    expect(JSON.stringify(r.ideas)).toContain('Meccha Chameleon');
  });
  it('team ideas say who is on camera, by name and part, in every beat', async () => {
    const r = await campaignIdeas(campaign, 'li:noah-brooks-takes', 'team', cast, { generate: async () => null });
    const text = JSON.stringify(r.ideas);
    expect(text).toContain('Jay (hype)');
    expect(text).toContain('Noah (skeptic)');
    expect(text).not.toMatch(/editor|edits|plans the/i);
    for (const idea of r.ideas) expect(idea.beats.filter((b) => /Noah|Jay|Ava|Both|Everyone/.test(b)).length).toBeGreaterThanOrEqual(3);
  });
  it('uses valid AI ideas, and a pick is saved and returned', async () => {
    const ai = JSON.stringify({ ideas: [1, 2, 3, 4].map((i) => ({ title: `Idea ${i}`, format: 'POV', hook: 'Hook line', beats: ['a', 'b', 'c', 'd'], why: 'Because.' })) });
    const r = await campaignIdeas({ ...campaign, id: 'ideas-ai' }, 'li:noah-brooks-takes', 'solo', [], { generate: async () => ai });
    expect(r.source).toBe('ai');
    const picked = pickIdea('ideas-ai', 'li:noah-brooks-takes', 'solo', r.ideas[1].id);
    expect(picked.picked).toBe(r.ideas[1].id);
    expect((await campaignIdeas({ ...campaign, id: 'ideas-ai' }, 'li:noah-brooks-takes', 'solo', [])).picked).toBe(r.ideas[1].id);
    expect(() => pickIdea('ideas-ai', 'li:noah-brooks-takes', 'solo', 'nope')).toThrow(/not in your list/);
  });
});
