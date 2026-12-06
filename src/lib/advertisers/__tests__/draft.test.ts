import { describe, expect, it } from 'vitest';
import { draftCampaign, keywordDraft } from '../draft';

const TEXT = `Puzzle Pals launch campaign
Puzzle Pals is a cozy co-op puzzle game for two players on mobile. We want TikTok and YouTube Shorts creators to film themselves and a friend solving the first level together.
Hook: "we thought this would be easy". Avoid spoilers past level 3. Launch date 2027-01-20.`;
const NOW = new Date('2026-12-05T12:00:00Z');

describe('campaign draft', () => {
  it('keyword fallback fills title, brief, category, platforms and a future date from the text', () => {
    const d = keywordDraft(TEXT, NOW);
    expect(d.title).toBe('Puzzle Pals launch campaign');
    expect(d.brief).toContain('co-op puzzle game');
    expect(d.category).toBe('gaming');
    expect(d.platforms).toEqual(['tiktok', 'youtube']);
    expect(d.deadline).toBe('2027-01-20');
    expect(d.source).toBe('keywords');
  });
  it('uses Claude JSON when available, but only keeps a date the text contains and valid values', async () => {
    const generate = async () => JSON.stringify({
      title: 'Two friends vs Puzzle Pals', brief: 'Film you and a friend solving level one together. Open with "we thought this would be easy". No spoilers past level 3.',
      category: 'gaming', platforms: ['tiktok', 'youtube', 'myspace'], referenceNotes: 'Duet-style reaction videos', suggestedRatePer1k: 3, deadline: '2027-02-01',
    });
    const d = await draftCampaign({ text: TEXT }, { now: NOW, generate });
    expect(d).toMatchObject({ title: 'Two friends vs Puzzle Pals', category: 'gaming', platforms: ['tiktok', 'youtube'], suggestedRatePer1k: 3, source: 'ai' });
    expect(d.deadline).toBe('2027-01-20'); // the invented 2027-02-01 is not in the text
  });
  it('falls back to keywords when AI is off or replies with junk, and rejects empty or huge text', async () => {
    expect((await draftCampaign({ text: TEXT }, { now: NOW, generate: async () => null })).source).toBe('keywords');
    expect((await draftCampaign({ text: TEXT }, { now: NOW, generate: async () => 'sorry' })).source).toBe('keywords');
    await expect(draftCampaign({ text: 'hi' })).rejects.toMatchObject({ status: 400 });
    await expect(draftCampaign({ text: 'x'.repeat(12_001) })).rejects.toMatchObject({ status: 413 });
  });
});
