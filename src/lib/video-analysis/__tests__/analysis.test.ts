import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { analyzeVideo, getAnalysis, patternsFrom, templateStats, tipsFrom } from '../index';
import type { VideoAnalysis } from '../../api-client';
import { templateScript } from '../../campaigns/script';
import type { Campaign } from '../../api-client';

const reply = {
  summary: 'Two friends play hide and seek in a game; one hides as a lamp and gets found by accident.',
  language: 'English', durationSeconds: 42,
  hook: { firstWords: 'Bro, there is no way you find me here.', delivery: { tone: 'cocky, joking', pace: 'fast', energy: 'high', notes: 'whispered then laughs' }, onScreen: 'Player disguised as a lamp in a living room', technique: 'Bold claim', whyItHooks: 'Sets up a challenge the viewer wants to see fail.' },
  speakers: [
    { id: 'S1', label: 'main creator', voice: 'young male, energetic', speakingSharePct: 70, lines: [{ start: '0:00', text: 'Bro, there is no way you find me here.' }, { start: '0:31', text: 'NO WAY.' }] },
    { id: 'S2', label: 'friend', voice: 'calm, deadpan', speakingSharePct: 30, lines: [{ start: '0:28', text: 'Is that lamp breathing?' }] },
  ],
  moments: [{ start: '0:28', end: '0:33', type: 'funny', description: 'The friend notices the lamp breathing.', whyItWorks: 'Payoff of the opening claim.' }],
  structure: { beats: [{ start: '0:00', label: 'Claim' }, { start: '0:10', label: 'Search' }, { start: '0:28', label: 'Reveal' }], pacing: 'fast cuts', cutsPerMinuteEstimate: 24 },
  viralityTriggers: [{ trigger: 'Unexpected twist', evidence: 'The hider is found by a silly detail.', at: '0:28' }],
  scriptTakeaways: ['Open with a confident claim the video then tests.', 'Put the payoff in the last 15 seconds.'],
  editing: { template: 'versus', templateLabel: 'Hider vs seeker', layout: 'Full-screen gameplay', captions: 'Word-by-word animated', sound: 'Game audio', cutsPerMinute: 24, zoomsOrPunchIns: true, loops: false, editingNotes: 'Zooms on the reveal.' },
};
let calls = 0;
const fake = (async (_u: RequestInfo | URL, init?: RequestInit) => {
  calls++;
  const body = JSON.parse(String(init?.body));
  expect(body.contents[0].parts[0].file_data.file_uri).toBe('https://www.youtube.com/watch?v=AbCdEfGhIjK');
  expect(body.generationConfig.responseMimeType).toBe('application/json');
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] } }] }), { status: 200 });
}) as typeof fetch;
const video = { platform: 'youtube' as const, id: 'youtube:AbCdEfGhIjK', url: 'https://www.youtube.com/watch?v=AbCdEfGhIjK', durationSec: 42 };
const saved = { ...process.env };
let tmp: string;
beforeAll(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'weft-analysis-')); process.env.WEFT_DATA_DIR = tmp; delete process.env.GEMINI_API_KEY; });
afterAll(() => { process.env = { ...saved }; fs.rmSync(tmp, { recursive: true, force: true }); });

describe('video analysis', () => {
  it('needs a key, YouTube and a real video', async () => {
    await expect(analyzeVideo(video, { fetch: fake })).rejects.toMatchObject({ status: 503 });
    process.env.GEMINI_API_KEY = 'test';
    await expect(analyzeVideo({ ...video, platform: 'tiktok', id: 'tiktok:1' }, { fetch: fake })).rejects.toMatchObject({ status: 501 });
    await expect(analyzeVideo({ ...video, sample: true }, { fetch: fake })).rejects.toMatchObject({ status: 400 });
    await expect(analyzeVideo({ ...video, durationSec: 301 }, { fetch: fake })).rejects.toThrow(/don't know that right now/);
  });
  it('reads the first 10 seconds, every voice, moments and triggers from the link, and caches it', async () => {
    const a = await analyzeVideo(video, { fetch: fake });
    expect(a.hook.firstWords).toContain('no way you find me');
    expect(a.hook.delivery).toMatchObject({ tone: 'cocky, joking', pace: 'fast', energy: 'high' });
    expect(a.speakerCount).toBe(2);
    expect(a.speakers[1].lines[0]).toEqual({ start: '0:28', text: 'Is that lamp breathing?' });
    expect(a.moments[0].type).toBe('funny');
    expect(getAnalysis(video.id)?.summary).toBe(reply.summary);
    const before = calls;
    await analyzeVideo(video, { fetch: fake });
    expect(calls).toBe(before); // cached
  });
  it('stops at the daily limit', async () => {
    process.env.VIDEO_ANALYSIS_DAILY_MAX = '1';
    await expect(analyzeVideo({ ...video, id: 'youtube:ZzZzZzZzZzZ' }, { fetch: fake })).rejects.toMatchObject({ status: 429 });
    delete process.env.VIDEO_ANALYSIS_DAILY_MAX;
  });
  it('ranks editing templates by how their videos performed', () => {
    const base = getAnalysis(video.id)!;
    expect(base.editing).toMatchObject({ template: 'versus', templateLabel: 'Hider vs seeker' });
    const mk = (id: string, template: string): VideoAnalysis => ({ ...base, videoId: id, editing: { ...base.editing!, template: template as 'versus' } });
    const now = Date.parse('2026-12-06T00:00:00Z');
    const vids = new Map([
      ['a', { title: 'A', url: 'u', latestViews: 9_000_000, publishedAt: '2026-11-26T00:00:00Z', firstSeenAt: '' }],
      ['b', { title: 'B', url: 'u', latestViews: 1_000_000, publishedAt: '2026-11-26T00:00:00Z', firstSeenAt: '' }],
      ['c', { title: 'C', url: 'u', latestViews: 400_000, publishedAt: '2026-11-26T00:00:00Z', firstSeenAt: '' }],
    ]);
    const stats = templateStats([mk('a', 'ranking'), mk('b', 'ranking'), mk('c', 'versus')], vids, now);
    expect(stats.map((t) => t.id)).toEqual(['ranking', 'versus']);
    expect(stats[0]).toMatchObject({ videos: 2, avgViews: 5_000_000, totalViews: 10_000_000, avgViewsPerDay: 500_000 });
    expect(stats[0].examples[0].views).toBe(9_000_000);
    expect(stats[0].style.captions).toBe('word-by-word');
  });
  it('turns analyses into campaign tips and script hooks', () => {
    const tips = tipsFrom('c1', [video.id]);
    expect(tips.status).toBe('ready');
    expect(tips.hooks[0].technique).toBe('Bold claim');
    expect(tips.triggers[0].trigger).toBe('Unexpected twist');
    expect(patternsFrom(tips.analyses).length).toBeGreaterThan(0);
    const campaign = { id: 'c1', title: 'Hide in plain sight', brand: 'Game Co', brief: 'Play our hide and seek game with a friend.', niche: 'creator_media', reward: 'x', introBonus: 'y', createdAt: '2026-12-05T00:00:00Z' } as Campaign;
    const s = templateScript({ campaign, viewer: { id: 'li:a', name: 'Ana B', isUploader: true }, partner: { id: 'li:b', name: 'Ben C', isUploader: true }, trendTips: { hookTechnique: 'Bold claim', hookExample: tips.hooks[0].example, lines: [] } });
    expect(s.hook).toMatch(/bold claim/);
  });
});

describe('TikTok analysis', () => {
  it('downloads the TikTok through Apify and sends the file itself to the model', async () => {
    process.env.GEMINI_API_KEY = 'test';
    const tt = { platform: 'tiktok' as const, id: 'tiktok:7300000000000000009', url: 'https://www.tiktok.com/@maker/video/7300000000000000009', durationSec: 20 };
    await expect(analyzeVideo(tt, { fetch: fake })).rejects.toMatchObject({ status: 503 }); // no APIFY_TOKEN
    process.env.APIFY_TOKEN = 'apify_test';
    process.env.TIKTOK_PRICE_PER_RESULT_USD = '0.001';
    const { setApifyClientFactory } = await import('../../viral/collectors/tiktok');
    setApifyClientFactory(() => ({
      actor: () => ({ call: async () => ({ status: 'SUCCEEDED', defaultDatasetId: 'd', usageTotalUsd: 0.004 }) }),
      dataset: () => ({ listItems: async () => ({ items: [{ id: '7300000000000000009', mediaUrls: ['https://api.apify.com/v2/key-value-stores/s/records/v.mp4'] }] }) }),
    }));
    const seen: string[] = [];
    const f = (async (u: RequestInfo | URL, init?: RequestInit) => {
      const url = String(u);
      seen.push(url);
      if (url.startsWith('https://api.apify.com/')) return new Response(new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]), { status: 200, headers: { 'content-type': 'video/mp4' } });
      const body = JSON.parse(String(init?.body));
      expect(body.contents[0].parts[0].inline_data).toEqual({ mime_type: 'video/mp4', data: Buffer.from([0, 0, 0, 24, 102, 116, 121, 112]).toString('base64') });
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] } }] }), { status: 200 });
    }) as typeof fetch;
    try {
      const a = await analyzeVideo(tt, { fetch: f });
      expect(a.url).toBe(tt.url);
      expect(a.hook.firstWords).toContain('no way you find me');
      expect(seen[0]).toBe('https://api.apify.com/v2/key-value-stores/s/records/v.mp4');
    } finally {
      setApifyClientFactory();
      delete process.env.APIFY_TOKEN; delete process.env.TIKTOK_PRICE_PER_RESULT_USD;
    }
  });
});
